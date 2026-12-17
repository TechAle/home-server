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
  /** AniList release year, used to resolve AnimeUnity episodes. */
  year?: number | null;
  /** Episodes available to download. */
  episodes: number;
  /** Source anime URL without the episode part. */
  episodeBase: string;
  link: string[];
  nextEpisode: NextEpisode | null;
}

export type AnimeDownloadStatus = 'queued' | 'downloading' | 'done' | 'error';

/** An episode the client can download locally. */
export interface AnimeDownloadRequest {
  title: string;
  progress: number;
  year?: number | null;
  episodes: number;
  episodeBase: string;
  mediaId: number;
  malId?: number | null;
  status: AnimeListStatus;
}

export type ToWatch = Record<string, AnimeToWatch>;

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

/** One skill returned by GET /skills, keyed by slug. */
export interface SkillEntry {
  name: string;
  /** 1..5 in 0.5 steps, or null when not rated. */
  score: number | null;
  favourite: boolean;
  /** Free-text note, empty when missing. */
  description: string;
}

export type SkillsCatalog = Record<string, SkillEntry>;

/** POST /projects/sync result. */
export interface ProjectSyncSummary {
  synced: boolean;
  count: number;
  removed: number;
  skipped: string[];
  synced_at: string | null;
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
