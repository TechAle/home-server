import {useMutation, useQuery, useQueryClient} from '@tanstack/react-query';
import {
  fetchSkills,
  syncProjects,
  updateSkills,
  type SkillUpdates,
} from '../api/skills';
import {queryKeys} from './keys';
import {useAuthStore} from '../store/auth';

/** Ratings for every current stack/language (GET /skills). */
export function useSkills() {
  const token = useAuthStore(state => state.token);
  return useQuery({
    queryKey: queryKeys.skills.catalog,
    queryFn: fetchSkills,
    enabled: Boolean(token),
    staleTime: 30_000,
    retry: false,
  });
}

export function useUpdateSkills() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (updates: SkillUpdates) => updateSkills(updates),
    onSuccess: catalog => {
      queryClient.setQueryData(queryKeys.skills.catalog, catalog);
    },
  });
}

export function useSyncProjects() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: syncProjects,
    onSuccess: () => {
      queryClient.invalidateQueries({queryKey: queryKeys.skills.catalog});
    },
  });
}
