import {fetchAniSkipTimes} from '../api/anilist';
import {errorMessage} from '../lib/errors';
import {useLocalDownloads} from '../store/downloads';
import type {AniSkipTimes} from '../types/api';
import type {LocalDownload, LocalSkipData} from '../types/downloads';
import {readVideoDuration} from './metadata';

const inFlight = new Map<string, {task: Promise<void>; force: boolean}>();

const patch = (id: string, changes: Partial<LocalDownload>) =>
  useLocalDownloads.getState().patchJob(id, changes);

function toSkipData(times: AniSkipTimes, duration: number): LocalSkipData {
  if (!times.found) {
    return {
      status: 'not-found',
      duration,
      fetchedAt: times.fetchedAt,
    };
  }
  return {
    status: 'ok',
    intro: times.intro,
    outro: times.outro,
    recap: times.recap,
    episodeLength: times.episodeLength,
    duration,
    fetchedAt: times.fetchedAt,
  };
}

/**
 * Read the local duration and (re)fetch AniSkip for one completed download.
 * Safe to call in the background: errors are stored on the job, never thrown
 * to the download queue.
 */
export function refreshSkipTimes(
  id: string,
  {force = false, duration: knownDuration}: {force?: boolean; duration?: number} = {},
): Promise<void> {
  const job = useLocalDownloads.getState().jobs.find(item => item.id === id);
  if (!job || job.status !== 'done') return Promise.resolve();
  if (!force && job.skip?.status === 'ok') return Promise.resolve();
  if (!job.malId) return Promise.resolve();

  const running = inFlight.get(id);
  if (running) {
    // A forced refresh (Debug) must not be swallowed by an automatic lookup:
    // wait for it, then bypass the server cache with a second request.
    if (!force || running.force) return running.task;
    return running.task.then(() =>
      refreshSkipTimes(id, {force: true, duration: knownDuration}),
    );
  }

  const task = (async () => {
    const previous = job.skip;
    patch(id, {
      skip: {
        ...(previous ?? {}),
        status: 'loading',
        duration: knownDuration,
        error: undefined,
      },
    });
    try {
      const duration = knownDuration ?? (await readVideoDuration(job.filePath));
      if (!duration) {
        patch(id, {
          skip: {
            ...(previous ?? {}),
            status: 'error',
            error: 'Durata del video non disponibile.',
          },
        });
        return;
      }
      const times = await fetchAniSkipTimes({
        malId: job.malId as number,
        episode: job.episode,
        duration,
        refresh: force,
      });
      patch(id, {skip: toSkipData(times, duration)});
    } catch (error) {
      patch(id, {
        skip: {
          ...(previous ?? {}),
          status: 'error',
          error: errorMessage(error),
        },
      });
    }
  })().finally(() => {
    inFlight.delete(id);
  });

  inFlight.set(id, {task, force});
  return task;
}

export interface ActiveSkip {
  kind: 'intro' | 'outro' | 'recap';
  end: number;
}

/** Which skippable segment contains `seconds`, if any. */
export function activeSkip(
  skip: LocalSkipData | undefined,
  seconds: number,
): ActiveSkip | null {
  if (!skip || !Number.isFinite(seconds)) return null;
  // Outro first: a few community submissions put both OP and ED on the same
  // last interval, and in that case the credits are the safer label.
  const segments: Array<['intro' | 'outro' | 'recap', LocalSkipData['intro']]> = [
    ['outro', skip.outro],
    ['intro', skip.intro],
    ['recap', skip.recap],
  ];
  for (const [kind, interval] of segments) {
    if (interval && seconds >= interval.start && seconds < interval.end - 0.5) {
      return {kind, end: interval.end};
    }
  }
  return null;
}

export interface RefreshSkipTimesResult {
  done: number;
  updated: number;
  errors: number;
  skipped: number;
}

/** Debug action: refresh every completed download that has a MAL id. */
export async function refreshAllSkipTimes(): Promise<RefreshSkipTimesResult> {
  const done = useLocalDownloads
    .getState()
    .jobs.filter(job => job.status === 'done');
  const eligible = done.filter(job => Boolean(job.malId));
  let updated = 0;
  let errors = 0;

  for (const job of eligible) {
    await refreshSkipTimes(job.id, {force: true});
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
