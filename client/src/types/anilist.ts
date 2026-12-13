import type {AnimeListStatus} from './api';

/** Episode picked in AniList, before choosing stream or local file. */
export interface EpisodeSelection {
  title: string;
  url: string;
  mediaId: number;
  idMal?: number | null;
  progress: number;
  episode: number;
  status: AnimeListStatus;
  episodes: number;
  year?: number | null;
  episodeBase: string;
}

/** Episode selection plus how the player should open it. */
export interface EpisodeStream extends EpisodeSelection {
  mode: 'stream' | 'file';
  playUrl?: string;
}
