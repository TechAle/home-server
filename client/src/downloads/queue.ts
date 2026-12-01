import {Platform} from 'react-native';
import {resolveAnimeMedia} from '../api/anilist';
import {errorMessage} from '../lib/errors';
import type {
  LocalDownload,
  TransferAdapter,
  TransferEvents,
  TransferResult,
} from '../types/downloads';
import {MAX_CONCURRENT_DOWNLOADS} from './constants';
import {ensureDownloadsDir, fileUri, removeFile} from './paths';
import {useLocalDownloads} from '../store/downloads';
import {refreshSkipTimes} from './skipTimes';
import {androidTransfer} from './transfers/android';
import {macosTransfer} from './transfers/macos';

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
  onDone?: (id: string) => void,
): DownloadQueue {
  const activeTasks = new Map<string, () => Promise<void> | void>();
  const starting = new Set<string>();
  const cancelled = new Set<string>();
  const lastProgress = new Map<string, number>();
  let pumping = false;

  const patch = (id: string, changes: Partial<LocalDownload>) =>
    useLocalDownloads.getState().patchJob(id, changes);

  function reportProgress(id: string, bytes: number, total: number): void {
    const now = Date.now();
    if (now - (lastProgress.get(id) ?? 0) < 1000) {
      return;
    }
    lastProgress.set(id, now);
    patch(id, {
      bytes,
      ...(total > 0 ? {total} : null),
    });
  }

  function finishJob(
    id: string,
    bytes: number,
    total: number,
    location?: string,
  ): void {
    const job = useLocalDownloads.getState().jobs.find(item => item.id === id);
    if (!job) {
      return;
    }
    const filePath = location
      ? location.replace(/^file:\/\//, '')
      : job.filePath;
    lastProgress.delete(id);
    activeTasks.delete(id);
    patch(id, {
      status: 'done',
      bytes,
      total: total || bytes,
      filePath,
      playUrl: fileUri(filePath),
      error: undefined,
    });
    onDone?.(id);
    void pump();
  }

  function failJob(id: string, error: unknown): void {
    const job = useLocalDownloads.getState().jobs.find(item => item.id === id);
    if (!job) {
      return;
    }
    lastProgress.delete(id);
    activeTasks.delete(id);
    patch(id, {
      status: 'error',
      error: errorMessage(error),
    });
    void removeFile(job.filePath);
    void pump();
  }

  function eventsFor(id: string): TransferEvents {
    return {
      started: total =>
        patch(id, {
          status: 'downloading',
          ...(total && total > 0 ? {total} : null),
        }),
      progress: (bytes, total) => reportProgress(id, bytes, total),
      done: (result: TransferResult) =>
        finishJob(id, result.bytes, result.total, result.location),
      error: error => failJob(id, error),
    };
  }

  async function startJob(job: LocalDownload): Promise<void> {
    if (activeTasks.has(job.id) || starting.has(job.id)) {
      return;
    }
    starting.add(job.id);
    cancelled.delete(job.id);
    // Native queues keep the job "queued" until the system scheduler starts it.
    if (!adapter.queuesNatively) {
      patch(job.id, {
        status: 'downloading',
        bytes: 0,
        total: 0,
        error: undefined,
      });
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
          .filter(job => job.status === 'queued')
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
      jobs.some(job => job.status === 'queued') &&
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
          patch(job.id, {
            status: 'queued',
            bytes: 0,
            total: 0,
            error: undefined,
          });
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
        patch(job.id, {
          status: 'queued',
          bytes: 0,
          total: 0,
          error: undefined,
        });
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
  id => {
    void refreshSkipTimes(id);
  },
);
