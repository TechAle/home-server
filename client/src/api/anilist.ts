import type {
  AniListAuthStatus,
  AniListCredentialInput,
  AniListOAuthStart,
  AniListTokenResult,
  AniSkipTimes,
  AnimeMedia,
  MarkWatchedResult,
  ToWatch,
} from '../types/api';
import {request} from './client';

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

/** Resolve the source page of an episode for the current source. */
export async function resolveEpisodeSource(
  title: string,
  episode: number,
  year?: number | null,
): Promise<string> {
  const params = new URLSearchParams({
    title,
    episode: String(episode),
  });
  if (year && Number.isFinite(year)) {
    params.set('year', String(year));
  }
  const data = await request<{url: string}>(
    `/anime/source?${params.toString()}`,
  );
  return data.url;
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
