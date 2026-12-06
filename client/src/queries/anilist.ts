import {useMutation, useQuery, useQueryClient} from '@tanstack/react-query';
import {
  clearAniListToken,
  fetchAniListStatus,
  fetchAnimeLinks,
  markAnimeRewatch,
  markAnimeWatched,
  startAniListOAuth,
  updateAniListToken,
} from '../api/anilist';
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


