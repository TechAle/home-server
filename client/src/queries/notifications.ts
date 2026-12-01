import {useQuery} from '@tanstack/react-query';
import {fetchNotificationStatus} from '../api/notifications';
import {queryKeys} from './keys';

/** ntfy bridge configuration and the last published notifications. */
export function useNotificationStatus() {
  return useQuery({
    queryKey: queryKeys.notifications.status,
    queryFn: fetchNotificationStatus,
    staleTime: 10_000,
  });
}
