import type {AniSkipTimes} from '../types/api';
import type {LocalSkipData} from '../types/downloads';

const END_TOLERANCE_SECONDS = 0.5;

export interface ActiveSkip {
  kind: 'intro' | 'outro' | 'recap';
  end: number;
}

/**
 * Which skippable segment contains `seconds`, if any. Outro first: a few
 * community submissions put both OP and ED on the same last interval, and in
 * that case the credits are the safer label.
 */
export function activeSkip(
  skip: LocalSkipData | undefined,
  seconds: number,
): ActiveSkip | null {
  if (!skip || !Number.isFinite(seconds)) {
    return null;
  }
  const segments: Array<['intro' | 'outro' | 'recap', LocalSkipData['intro']]> =
    [
      ['outro', skip.outro],
      ['intro', skip.intro],
      ['recap', skip.recap],
    ];
  for (const [kind, interval] of segments) {
    if (
      interval &&
      seconds >= interval.start &&
      seconds < interval.end - END_TOLERANCE_SECONDS
    ) {
      return {kind, end: interval.end};
    }
  }
  return null;
}

/** Map the server response to the skip data stored on a download job. */
export function toSkipData(
  times: AniSkipTimes,
  duration: number,
): LocalSkipData {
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
