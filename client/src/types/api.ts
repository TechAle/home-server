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
