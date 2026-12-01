export interface AuthUser {
  id: number;
  username: string;
}

export interface AuthSession {
  token: string;
  expiresAt: string;
  user: AuthUser;
}

export interface MeResponse {
  user: AuthUser;
}

export interface ComputerInfo {
  system: string;
  node_name: string;
  release: string;
  version: string;
  machine: string;
  processor: string;
  hostname: string;
  ip_address: string;
  external_ip: string | number;
}

export interface MemoryUsage {
  total_memory: number;
  used_memory: number;
  free_memory: number;
  memory_percent: number;
}

export interface DiskUsage {
  total_gib: number;
  used_gib: number;
  free_gib: number;
  percent_used: number;
}

export interface SystemResourceInfo {
  cpu_temperature: number;
  cpu_usage_percent: number;
  ram: {
    total_mib: number;
    used_mib: number;
    free_mib: number;
    percent_used: number;
  };
  disk: DiskUsage;
}

export interface NextEpisode {
  episode: number | null;
  airingAt: number | null;
  airingAtIso: string | null;
}

export type AnimeListStatus = 'CURRENT' | 'PLANNING' | 'REPEATING';

export interface AnimeToWatch {
  mediaId: number;
  /** MyAnimeList id, used for community skip times (AniSkip). */
  idMal?: number | null;
  status: AnimeListStatus;
  progress: number;
  /** Episodes available to download. */
  episodes: number;
  /** AniSaturn anime URL without `/ep-N`. */
  episodeBase: string;
  link: string[];
  nextEpisode: NextEpisode | null;
}

export type AnimeDownloadStatus = 'queued' | 'downloading' | 'done' | 'error';

/** An episode the client can download locally. */
export interface AnimeDownloadRequest {
  title: string;
  progress: number;
  episodes: number;
  episodeBase: string;
  mediaId: number;
  malId?: number | null;
  status: AnimeListStatus;
}

export interface AnimeDownload {
  id: string;
  title: string;
  episode: number;
  status: AnimeDownloadStatus;
  progress: number;
  bytes: number;
  total: number;
  error?: string;
  playUrl?: string;
  mediaId: number;
  episodeBase: string;
  animeStatus: string;
  animeProgress: number;
}

export type ToWatch = Record<string, AnimeToWatch>;

/** Payload for POST /anime/download. */
export interface AnimeDownloadStart {
  url: string;
  title: string;
  episode: number;
  mediaId: number;
  episodeBase: string;
  status: string;
  animeProgress: number;
}

/** Generic `{ok}` acknowledgment returned by action endpoints. */
export interface OkResponse {
  ok: boolean;
}

/** Signed MP4 returned by POST /anime/media. */
export interface AnimeMedia {
  url: string;
  headers: Record<string, string>;
}

export interface MarkWatchedResult {
  mediaId: number;
  progress: number;
  status: string;
}

export interface FoundryStatus {
  online: boolean;
  service: string;
  error?: string;
}

export type NotificationType = 'episode-aired' | 'test';

export interface AppNotification {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  mediaId?: number;
  episode?: number;
  createdAt: string;
}

export interface NotificationStatus {
  configured: boolean;
  url: string;
  topic: string;
  recent: AppNotification[];
  lastSentAt: string | null;
  lastError: string;
}

/** Runtime ntfy overrides accepted by PUT /notifications/config. */
export interface NotificationConfigUpdate {
  topic: string;
  url?: string;
}

export interface NotificationCheckResult {
  notified: number;
}

/** AniList token state shown by the Debug screen. */
export interface AniListAuthStatus {
  configured: boolean;
  tokenSource: 'runtime' | 'env' | 'none';
  tokenPreview: string;
  clientId: string;
  clientSecretConfigured: boolean;
  redirectUri: string;
  authorizeUrl: string;
  tokenUpdatedAt: string | null;
}

export interface AniListOAuthStart {
  authorizeUrl: string;
  redirectUri: string;
}

export interface AniListCredentialInput {
  token?: string;
  code?: string;
}

export interface AniListTokenResult extends AniListAuthStatus {
  verified: boolean;
  verifyError: string;
}

export interface SkipInterval {
  start: number;
  end: number;
}

/** Response of /anime/skip-times (AniSkip). */
export interface AniSkipTimes {
  found: boolean;
  intro?: SkipInterval;
  outro?: SkipInterval;
  recap?: SkipInterval;
  episodeLength?: number;
  fetchedAt: string;
  source: 'aniskip';
}
