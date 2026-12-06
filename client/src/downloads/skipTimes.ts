import {fetchAniSkipTimes} from '../api/anilist';
import {errorMessage} from '../lib/errors';
import {useLocalDownloads} from '../store/downloads';
import type {AniSkipTimes} from '../types/api';
import type {LocalSkipData} from '../types/downloads';
import {setDownloadSkip} from './jobs';
import {readVideoDuration} from './metadata';
import {toSkipData} from './skip';

export interface SkipDeps {
  readDuration: (path: string) => Promise<number | null>;
  fetchTimes: (input: {
    malId: number;
    episode: number;
    duration: number;
    refresh: boolean;
  }) => Promise<AniSkipTimes>;
  writeSkip: (id: string, skip: LocalSkipData) => void;
}

/** Production wiring: local file duration, AniSkip, and the job store. */
export const skipDeps: SkipDeps = {
  readDuration: readVideoDuration,
  fetchTimes: fetchAniSkipTimes,
  writeSkip: setDownloadSkip,
};

const inFlight = new Map<string, {task: Promise<void>; force: boolean}>();

/** Test helper: drop pending lookups between tests. */
export function resetSkipRefreshForTests(): void {
  inFlight.clear();
}

/**
 * Read the local duration and (re)fetch AniSkip for one completed download.
 * Safe to call in the background: errors are stored on the job, never thrown
 * to the download queue.
 */
export function refreshSkipTimes(
  id: string,
  deps: SkipDeps,
  {
    force = false,
    duration: knownDuration,
  }: {force?: boolean; duration?: number} = {},
): Promise<void> {
  const job = useLocalDownloads.getState().jobs.find(item => item.id === id);
  if (!job || job.status !== 'done') return Promise.resolve();
  if (!force && job.skip?.status === 'ok') return Promise.resolve();
  const malId = job.malId;
  if (!malId) return Promise.resolve();

  const running = inFlight.get(id);
  if (running) {
    // A forced refresh (Debug) must not be swallowed by an automatic lookup:
    // wait for it, then bypass the server cache with a second request.
    if (!force || running.force) return running.task;
    return running.task.then(() =>
      refreshSkipTimes(id, deps, {force: true, duration: knownDuration}),
    );
  }

  const task = (async () => {
    const previous = job.skip;
    deps.writeSkip(id, {
      ...(previous ?? {}),
      status: 'loading',
      duration: knownDuration,
      error: undefined,
    });
    try {
      const duration =
        knownDuration ?? (await deps.readDuration(job.filePath));
      if (!duration) {
        deps.writeSkip(id, {
          ...(previous ?? {}),
          status: 'error',
          error: 'Durata del video non disponibile.',
        });
        return;
      }
      const times = await deps.fetchTimes({
        malId,
        episode: job.episode,
        duration,
        refresh: force,
      });
      deps.writeSkip(id, toSkipData(times, duration));
    } catch (error) {
      deps.writeSkip(id, {
        ...(previous ?? {}),
        status: 'error',
        error: errorMessage(error),
      });
    }
  })().finally(() => {
    inFlight.delete(id);
  });

  inFlight.set(id, {task, force});
  return task;
}

export interface RefreshSkipTimesResult {
  done: number;
  updated: number;
  errors: number;
  skipped: number;
}

/** Debug action: refresh every completed download that has a MAL id. */
export async function refreshAllSkipTimes(
  deps: SkipDeps,
): Promise<RefreshSkipTimesResult> {
  const done = useLocalDownloads
    .getState()
    .jobs.filter(job => job.status === 'done');
  const eligible = done.filter(job => Boolean(job.malId));
  let updated = 0;
  let errors = 0;

  for (const job of eligible) {
    await refreshSkipTimes(job.id, deps, {force: true});
    const current = useLocalDownloads
      .getState()
      .jobs.find(item => item.id === job.id);
    if (current?.skip?.status === 'ok') {
      updated += 1;
    } else if (current?.skip?.status === 'error') {
      errors += 1;
    }
  }

  return {
    done: done.length,
    updated,
    errors,
    skipped: done.length - eligible.length,
  };
}
