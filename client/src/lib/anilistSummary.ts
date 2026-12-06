import type {AnimeToWatch, ToWatch} from '../types/api';

export type AnimeFilter = 'all' | 'watching' | 'planning' | 'rewatch';

export interface AniListSummary {
  watching: number;
  planning: number;
  waiting: number;
}

export interface AniListSelection {
  summary: AniListSummary;
  visible: Array<[string, AnimeToWatch]>;
}

function isWatching(item: AnimeToWatch): boolean {
  return item.status === 'CURRENT' || item.status === 'REPEATING';
}

/** The next episode is known, but no link is available yet. */
function isWaiting(item: AnimeToWatch): boolean {
  return Boolean(item.nextEpisode) && item.link.length === 0;
}

/**
 * One definition of the AniList list rules: summary counts and the filtered
 * entries used by the list screen. Order follows `Object.entries`.
 */
export function selectAniList(
  data: ToWatch | undefined,
  filter: AnimeFilter,
): AniListSelection {
  const entries = Object.entries(data ?? {});
  const summary: AniListSummary = {
    watching: entries.filter(([, item]) => isWatching(item)).length,
    planning: entries.filter(([, item]) => item.status === 'PLANNING').length,
    waiting: entries.filter(([, item]) => isWaiting(item)).length,
  };
  const visible = entries.filter(([, item]) => {
    if (filter === 'watching') {
      return isWatching(item);
    }
    if (filter === 'planning') {
      return item.status === 'PLANNING';
    }
    if (filter === 'rewatch') {
      return item.status === 'REPEATING';
    }
    return true;
  });

  return {summary, visible};
}
