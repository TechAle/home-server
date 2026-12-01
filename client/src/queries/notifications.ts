import {useMutation, useQuery, useQueryClient} from '@tanstack/react-query';
import {
  fetchNotificationStatus,
  runAiringCheck,
  sendTestNotification,
  updateNotificationConfig,
} from '../api/notifications';
import {queryKeys} from './keys';

/** ntfy bridge configuration and the last published notifications. */
export function useNotificationStatus() {
  return useQuery({
    queryKey: queryKeys.notifications.status,
    queryFn: fetchNotificationStatus,
    staleTime: 10_000,
  });
}

function useNotificationMutation<TArgs, TResult>(
  mutationFn: (args: TArgs) => Promise<TResult>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: queryKeys.notifications.status,
      }),
  });
}

export function useSendTestNotification() {
  return useNotificationMutation(sendTestNotification);
}

export function useRunAiringCheck() {
  return useNotificationMutation(runAiringCheck);
}

export function useUpdateNotificationConfig() {
  return useNotificationMutation(updateNotificationConfig);
}
