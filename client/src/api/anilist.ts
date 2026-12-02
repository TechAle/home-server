import type {
  AniListAuthStatus,
  AniListCredentialInput,
  AniListOAuthStart,
  AniListTokenResult,
  AniSkipTimes,
  AnimeDownload,
  AnimeDownloadStart,
  AnimeMedia,
  MarkWatchedResult,
  OkResponse,
  ToWatch,
} from '../types/api';
import {useSettingsStore} from '../store/settings';
import {request} from './client';

function withAbsolutePlayUrl(job: AnimeDownload): AnimeDownload {
  if (!job.playUrl || /^https?:\/\//i.test(job.playUrl)) {
    return job;
  }
  return {...job, playUrl: `${useSettingsStore.getState().baseUrl}${job.playUrl}`};
}

export function fetchAnimeLinks(): Promise<ToWatch> {
  return request<ToWatch>('/get_anime');
}

export function fetchAniSkipTimes(input: {
  malId: number;
  episode: number;
  duration: number;
  refresh?: boolean;
}): Promise<AniSkipTimes> {
  const params = new URLSearchParams({
    malId: String(input.malId),
    episode: String(input.episode),
    duration: String(input.duration),
  });
  if (input.refresh) {
    params.set('refresh', '1');
  }
  return request<AniSkipTimes>(`/anime/skip-times?${params.toString()}`);
}

export function fetchAniListStatus(): Promise<AniListAuthStatus> {
  return request<AniListAuthStatus>('/anilist/status');
}

/** Start the browser flow; the server callback saves the token automatically. */
export function startAniListOAuth(): Promise<AniListOAuthStart> {
  return request<AniListOAuthStart>('/anilist/oauth/start', {method: 'POST'});
}

/** Save a token or exchange an OAuth code/redirect URL. */
export function updateAniListToken(
  input: AniListCredentialInput,
): Promise<AniListTokenResult> {
  return request<AniListTokenResult>('/anilist/config', {
    method: 'PUT',
    body: input,
  });
}

/** Remove the runtime token and fall back to server/.env. */
export function clearAniListToken(): Promise<AniListAuthStatus> {
  return request<AniListAuthStatus>('/anilist/config', {method: 'DELETE'});
}

/** Resolve the signed MP4 on the server; the bytes are downloaded by the client. */
export function resolveAnimeMedia(pageUrl: string): Promise<AnimeMedia> {
  return request<AnimeMedia>('/anime/media', {
    method: 'POST',
    body: {url: pageUrl},
  });
}

export function startAnimeDownload(
  input: AnimeDownloadStart,
): Promise<AnimeDownload> {
  return request<AnimeDownload>('/anime/download', {
    method: 'POST',
    body: input,
  }).then(withAbsolutePlayUrl);
}

export async function fetchAnimeDownload(id: string): Promise<AnimeDownload> {
  const job = await request<AnimeDownload>(`/anime/download/${encodeURIComponent(id)}`);
  return withAbsolutePlayUrl(job);
}

export async function fetchAnimeDownloads(title: string): Promise<AnimeDownload[]> {
  const jobs = await request<AnimeDownload[]>(
    `/anime/downloads?title=${encodeURIComponent(title)}`,
  );
  return jobs.map(withAbsolutePlayUrl);
}

/** The completed library across every anime. */
export async function fetchAllAnimeDownloads(): Promise<AnimeDownload[]> {
  const jobs = await request<AnimeDownload[]>('/anime/downloads');
  return jobs.map(withAbsolutePlayUrl);
}

export function deleteAnimeDownload(id: string): Promise<OkResponse> {
  return request<OkResponse>(`/anime/download/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export function markAnimeRewatch(
  mediaId: number,
  progress: number,
): Promise<MarkWatchedResult> {
  return request<MarkWatchedResult>('/anime/rewatch', {
    method: 'POST',
    body: {mediaId, progress},
  });
}

/** Mark the given progress on the user's AniList entry. */
export function markAnimeWatched(
  mediaId: number,
  progress: number,
  status: 'CURRENT' | 'REPEATING' = 'CURRENT',
): Promise<MarkWatchedResult> {
  return request<MarkWatchedResult>('/anime/watched', {
    method: 'POST',
    body: {mediaId, progress, status},
  });
}
