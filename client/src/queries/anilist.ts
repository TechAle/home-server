import {useMutation, useQuery, useQueryClient} from '@tanstack/react-query';
import type {QueryClient} from '@tanstack/react-query';
import {
  clearAniListToken,
  deleteAnimeDownload,
  fetchAllAnimeDownloads,
  fetchAniListStatus,
  fetchAnimeDownload,
  fetchAnimeDownloads,
  fetchAnimeLinks,
  markAnimeRewatch,
  markAnimeWatched,
  startAniListOAuth,
  startAnimeDownload,
  updateAniListToken,
} from '../api/anilist';
import type {AnimeDownload} from '../types/api';
import {queryKeys} from './keys';
import {useAuthStore} from '../store/auth';

/** Token state shown by the Debug screen. Never includes the token itself. */
export function useAniListStatus() {
  return useQuery({
    queryKey: queryKeys.anilist.status,
    queryFn: fetchAniListStatus,
    staleTime: 30_000,
    retry: false,
  });
}

export function useStartAniListOAuth() {
  return useMutation({mutationFn: startAniListOAuth});
}

export function useUpdateAniListToken() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: updateAniListToken,
    onSuccess: () => {
      queryClient.invalidateQueries({queryKey: queryKeys.anilist.status});
      queryClient.invalidateQueries({queryKey: queryKeys.anilist.toWatch});
    },
  });
}

export function useClearAniListToken() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: clearAniListToken,
    onSuccess: () => {
      queryClient.invalidateQueries({queryKey: queryKeys.anilist.status});
      queryClient.invalidateQueries({queryKey: queryKeys.anilist.toWatch});
    },
  });
}

/** The server caches AniSaturn for six hours; keep the client copy fresh too. */
export function useAnimeLinks() {
  const token = useAuthStore(state => state.token);
  return useQuery({
    queryKey: queryKeys.anilist.toWatch,
    queryFn: fetchAnimeLinks,
    enabled: Boolean(token),
    staleTime: 5 * 60_000,
  });
}

/** Persist the watched progress on AniList and refresh the list. */
export function useMarkWatched() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      mediaId,
      progress,
      status,
    }: {
      mediaId: number;
      progress: number;
      status?: 'CURRENT' | 'REPEATING';
    }) => markAnimeWatched(mediaId, progress, status),
    onSuccess: () =>
      queryClient.invalidateQueries({queryKey: queryKeys.anilist.toWatch}),
  });
}

/** Move an anime to AniList's REPEATING status from a given progress. */
export function useRewatchAnime() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({mediaId, progress}: {mediaId: number; progress: number}) =>
      markAnimeRewatch(mediaId, progress),
    onSuccess: () =>
      queryClient.invalidateQueries({queryKey: queryKeys.anilist.toWatch}),
  });
}

/** Start a server-side download; the returned job is polled separately. */
export function useStartAnimeDownload() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: startAnimeDownload,
    onSuccess: (_job, input) => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.anilist.downloads(input.title),
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.anilist.downloadsAll,
      });
    },
  });
}

export function useAnimeDownload(id: string | null) {
  return useQuery({
    queryKey: queryKeys.anilist.download(id ?? ''),
    queryFn: () => fetchAnimeDownload(id as string),
    enabled: Boolean(id),
    refetchInterval: query =>
      query.state.data?.status === 'downloading' ||
      query.state.data?.status === 'queued'
        ? 1000
        : false,
  });
}

/** Poll the episode list while at least one download is running. */
export function useAnimeDownloads(title: string) {
  return useQuery({
    queryKey: queryKeys.anilist.downloads(title),
    queryFn: () => fetchAnimeDownloads(title),
    enabled: Boolean(title),
    refetchInterval: query =>
      (query.state.data ?? []).some(
        job => job.status === 'downloading' || job.status === 'queued',
      )
        ? 1500
        : false,
  });
}

/** Imperative, cached read for the player when jumping to another episode. */
export function getAnimeDownloads(
  queryClient: QueryClient,
  title: string,
): Promise<AnimeDownload[]> {
  return queryClient.fetchQuery({
    queryKey: queryKeys.anilist.downloads(title),
    queryFn: () => fetchAnimeDownloads(title),
    staleTime: 5_000,
  });
}

/** All completed downloads, used by the "Tutti" library view. */
export function useAllAnimeDownloads(enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.anilist.downloadsAll,
    queryFn: fetchAllAnimeDownloads,
    enabled,
    staleTime: 0,
  });
}

export function useDeleteAnimeDownload() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: deleteAnimeDownload,
    onSuccess: () => {
      queryClient.invalidateQueries({queryKey: ['anilist', 'downloads']});
      queryClient.invalidateQueries({queryKey: queryKeys.anilist.downloadsAll});
    },
  });
}
