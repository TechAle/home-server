import type {AnimeDownloadStatus, SkipInterval} from './api';

export type LocalDownloadStatus = AnimeDownloadStatus;

export type SkipStatus = 'loading' | 'ok' | 'not-found' | 'error';

/** Intro/outro data saved with a completed download. */
export interface LocalSkipData {
  status: SkipStatus;
  intro?: SkipInterval;
  outro?: SkipInterval;
  recap?: SkipInterval;
  /** Episode length returned by AniSkip. */
  episodeLength?: number;
  /** Local duration used for the lookup. */
  duration?: number;
  fetchedAt?: string;
  error?: string;
}

/** A download owned by this device, keyed by title + episode. */
export interface LocalDownload {
  id: string;
  title: string;
  episode: number;
  mediaId: number;
  /** MyAnimeList id, used to fetch skip times. */
  malId?: number | null;
  /** AniList release year, used to resolve AnimeUnity episodes. */
  year?: number | null;
  episodeBase: string;
  animeStatus: string;
  animeProgress: number;
  filePath: string;
  playUrl?: string;
  status: LocalDownloadStatus;
  bytes: number;
  total: number;
  error?: string;
  createdAt: number;
  skip?: LocalSkipData;
}

export interface LocalDownloadsState {
  jobs: LocalDownload[];
  addJob: (job: LocalDownload) => void;
  patchJob: (id: string, patch: Partial<LocalDownload>) => void;
  removeJob: (id: string) => void;
}

/** Signed MP4 resolved by the server. */
export interface DownloadMedia {
  url: string;
  headers: Record<string, string>;
}

export interface TransferResult {
  bytes: number;
  total: number;
  location?: string;
}

export interface TransferEvents {
  /** The native scheduler actually started this job (Android queue). */
  started: (total?: number) => void;
  progress: (bytes: number, total: number) => void;
  done: (result: TransferResult) => void;
  error: (error: unknown) => void;
}

/**
 * Platform transfer. Desktop starts through the JS queue; Android hands every
 * job to the system downloader and lets it serialise them.
 */
export interface TransferAdapter {
  readonly queuesNatively: boolean;
  start: (
    job: LocalDownload,
    media: DownloadMedia,
    events: TransferEvents,
  ) => Promise<() => void> | (() => void);
  /** Reattach to native tasks after a restart (Android). */
  restore?: (
    eventsFor: (id: string) => TransferEvents,
    jobs: LocalDownload[],
    onAttached: (id: string, cancel: () => Promise<void> | void) => void,
  ) => Promise<Set<string>>;
}
