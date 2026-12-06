import {Platform} from 'react-native';
import {resolveAnimeMedia} from '../api/anilist';
import type {
  LocalDownload,
  TransferAdapter,
  TransferEvents,
  TransferResult,
} from '../types/downloads';
import {MAX_CONCURRENT_DOWNLOADS} from './constants';
import {ensureDownloadsDir, removeFile} from './paths';
import {useLocalDownloads} from '../store/downloads';
import {usePlaybackStore} from '../store/playback';
import {refreshSkipTimes, skipDeps} from './skipTimes';
import {
  completeDownload,
  failDownload,
  reportProgress as reportJobProgress,
  retryDownload,
  startDownload,
  type DownloadJobDeps,
} from './jobs';
import {androidTransfer} from './transfers/android';
import {macosTransfer} from './transfers/macos';

const jobDeps: DownloadJobDeps = {
  removeFile,
  clearPlayback: id => usePlaybackStore.getState().clear(id),
  refreshSkip: id => {
    void refreshSkipTimes(id, skipDeps);
  },
};

export interface DownloadQueue {
  schedule: (job: LocalDownload | undefined) => void;
  pump: () => Promise<void>;
  cancel: (id: string) => Promise<void>;
  /** Reattach persisted jobs to the platform transfer after a restart. */
  restore: () => Promise<void>;
}

/**
 * Owns the mutable queue state (running tasks, progress throttling, pump
 * flag) behind a small closure-based API. Platform details live in the
 * transfer adapter, so the queue only sees progress/done/error events.
 */
export function createDownloadQueue(
  adapter: TransferAdapter,
  concurrency = MAX_CONCURRENT_DOWNLOADS,
): DownloadQueue {
  const activeTasks = new Map<string, () => Promise<void> | void>();
  const starting = new Set<string>();
  const cancelled = new Set<string>();
  const lastProgress = new Map<string, number>();
  let pumping = false;

  function reportProgress(id: string, bytes: number, total: number): void {
    const now = Date.now();
    if (now - (lastProgress.get(id) ?? 0) < 1000) {
      return;
    }
    lastProgress.set(id, now);
    reportJobProgress(id, bytes, total);
  }

  function finishJob(
    id: string,
    bytes: number,
    total: number,
    location?: string,
  ): void {
    if (!useLocalDownloads.getState().jobs.some(item => item.id === id)) {
      return;
    }
    lastProgress.delete(id);
    activeTasks.delete(id);
    completeDownload(id, {bytes, total, location}, jobDeps);
    void pump();
  }

  function failJob(id: string, error: unknown): void {
    if (!useLocalDownloads.getState().jobs.some(item => item.id === id)) {
      return;
    }
    lastProgress.delete(id);
    activeTasks.delete(id);
    failDownload(id, error, jobDeps);
    void pump();
  }

  function eventsFor(id: string): TransferEvents {
    return {
      started: total => startDownload(id, total),
      progress: (bytes, total) => reportProgress(id, bytes, total),
      done: (result: TransferResult) =>
        finishJob(id, result.bytes, result.total, result.location),
      error: error => failJob(id, error),
    };
  }

  async function startJob(job: LocalDownload): Promise<void> {
    if (starting.has(job.id)) {
      return;
    }
    // A job can be queued again while an older transfer for the same id is
    // still registered (retry, restore or a test reusing the id). Stop the
    // stale task, otherwise the queued job can never leave the queue.
    const stale = activeTasks.get(job.id);
    if (stale) {
      activeTasks.delete(job.id);
      await Promise.resolve(stale()).catch(() => {});
    }
    starting.add(job.id);
    cancelled.delete(job.id);
    // Native queues keep the job "queued" until the system scheduler starts it.
    if (!adapter.queuesNatively) {
      startDownload(job.id, undefined, true);
    }

    try {
      const media = await resolveAnimeMedia(
        `${job.episodeBase}/ep-${job.episode}`,
      );
      await ensureDownloadsDir();
      // The user may have cancelled while the media URL was resolving.
      if (cancelled.delete(job.id)) {
        return;
      }
      const stop = await adapter.start(job, media, eventsFor(job.id));
      if (cancelled.delete(job.id)) {
        await Promise.resolve(stop()).catch(() => {});
        return;
      }
      activeTasks.set(job.id, stop);
    } catch (error) {
      failJob(job.id, error);
    } finally {
      starting.delete(job.id);
    }
  }

  async function pump(): Promise<void> {
    // Android tasks are already queued natively, so the queue keeps moving
    // even while the JS runtime is suspended.
    if (adapter.queuesNatively) {
      return;
    }
    if (pumping) {
      return;
    }
    pumping = true;
    try {
      // Start a few transfers in parallel, like a browser's download manager.
      // Failures still let the next queued job start.
      for (;;) {
        const jobs = useLocalDownloads.getState().jobs;
        const active = jobs.filter(job => job.status === 'downloading').length;
        if (active >= concurrency) {
          break;
        }
        const next = jobs
          .filter(job => job.status === 'queued' && !starting.has(job.id))
          .sort((a, b) => a.createdAt - b.createdAt)[0];
        if (!next) {
          break;
        }
        await startJob(next);
      }
    } finally {
      pumping = false;
    }
    const jobs = useLocalDownloads.getState().jobs;
    if (
      jobs.some(
        job => job.status === 'queued' && !starting.has(job.id),
      ) &&
      jobs.filter(job => job.status === 'downloading').length < concurrency
    ) {
      void pump();
    }
  }

  function schedule(job: LocalDownload | undefined): void {
    if (!job) {
      return;
    }
    if (adapter.queuesNatively) {
      void startJob(job);
    } else {
      void pump();
    }
  }

  async function cancel(id: string): Promise<void> {
    cancelled.add(id);
    starting.delete(id);
    const stop = activeTasks.get(id);
    activeTasks.delete(id);
    if (stop) {
      await Promise.resolve(stop()).catch(() => {});
    }
  }

  async function restore(): Promise<void> {
    const jobs = useLocalDownloads.getState().jobs;

    if (!adapter.restore) {
      for (const job of jobs) {
        if (job.status === 'downloading') {
          // A desktop download cannot survive a restart: queue it again.
          retryDownload(job.id);
        }
      }
      return;
    }

    const attached = await adapter.restore(eventsFor, jobs, (id, stop) =>
      activeTasks.set(id, stop),
    );

    for (const job of useLocalDownloads.getState().jobs) {
      if (attached.has(job.id)) {
        continue;
      }
      // Native queue lost this job (app updated/killed): start it again.
      if (job.status === 'downloading') {
        retryDownload(job.id);
      }
      const current = useLocalDownloads
        .getState()
        .jobs.find(item => item.id === job.id);
      if (
        current &&
        (current.status === 'queued' || current.status === 'downloading')
      ) {
        schedule(current);
      }
    }
  }

  return {schedule, pump, cancel, restore};
}

export const downloadQueue = createDownloadQueue(
  Platform.OS === 'android' ? androidTransfer : macosTransfer,
  MAX_CONCURRENT_DOWNLOADS,
);
