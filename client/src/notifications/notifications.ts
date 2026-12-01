import AsyncStorage from '@react-native-async-storage/async-storage';
import {create} from 'zustand';
import {createJSONStorage, persist} from 'zustand/middleware';
import {pollNotifications as fetchNotifications} from '../api/notifications';
import {errorMessage} from '../lib/errors';
import {showNativeNotification} from './native';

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

export type NotificationStatus = 'idle' | 'polling' | 'error';

interface NotificationsState {
  items: AppNotification[];
  status: NotificationStatus;
  lastError: string;
  lastSeen: string;
  lastPollAt: string | null;
  hydrated: boolean;
  addMany: (items: AppNotification[]) => void;
  setStatus: (status: NotificationStatus, error?: string) => void;
  setLastSeen: (value: string) => void;
  setLastPollAt: (value: string) => void;
  setHydrated: () => void;
  clear: () => void;
}

const MAX_ITEMS = 100;
export const POLL_INTERVAL_MS = 30_000;

export const useNotifications = create<NotificationsState>()(
  persist(
    set => ({
      items: [],
      status: 'idle',
      lastError: '',
      lastSeen: '',
      lastPollAt: null,
      hydrated: false,
      addMany: incoming =>
        set(state => {
          const byId = new Map(state.items.map(item => [item.id, item]));
          for (const item of incoming) byId.set(item.id, item);
          const items = [...byId.values()]
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
            .slice(0, MAX_ITEMS);
          return {items};
        }),
      setStatus: (status, error = '') => set({status, lastError: error}),
      setLastSeen: value => set({lastSeen: value}),
      setLastPollAt: value => set({lastPollAt: value}),
      setHydrated: () => set({hydrated: true}),
      clear: () => set({items: []}),
    }),
    {
      name: 'home-server:notifications',
      version: 2,
      storage: createJSONStorage(() => AsyncStorage),
      partialize: state => ({items: state.items, lastSeen: state.lastSeen}),
      onRehydrateStorage: () => state => {
        state?.setHydrated();
      },
    },
  ),
);

let pollTimer: ReturnType<typeof setInterval> | null = null;
let polling = false;
let active = false;
let currentToken = '';
let currentBaseUrl = '';

/** Poll the server once; only new notifications trigger a native notification. */
export async function pollNotificationsNow(): Promise<void> {
  if (!active || polling || !currentToken || !currentBaseUrl) return;
  polling = true;

  const state = useNotifications.getState();
  const since = state.lastSeen || undefined;
  const hadSince = Boolean(since);

  try {
    const {notifications, serverTime} = await fetchNotifications(since);
    if (notifications.length > 0) {
      const existing = new Set(state.items.map(item => item.id));
      const fresh = notifications.filter(item => !existing.has(item.id));
      state.addMany(notifications);
      if (hadSince) {
        for (const notification of fresh) {
          void showNativeNotification(notification.title, notification.body);
        }
      }
      const newest = notifications.reduce(
        (max, notification) =>
          notification.createdAt > max ? notification.createdAt : max,
        since ?? '',
      );
      state.setLastSeen(newest || serverTime);
    } else if (!since) {
      // First poll: remember the server clock so the history is not replayed.
      state.setLastSeen(serverTime);
    }

    state.setStatus('polling');
    state.setLastPollAt(serverTime);
  } catch (error) {
    state.setStatus('error', errorMessage(error));
  } finally {
    polling = false;
  }
}

/** Start (or refresh) the periodic POST subscription for this session. */
export function startNotificationPolling(token: string, baseUrl: string): void {
  if (!token || !baseUrl) {
    stopNotificationPolling();
    return;
  }
  if (active && token === currentToken && baseUrl === currentBaseUrl) {
    void pollNotificationsNow();
    return;
  }

  stopNotificationPolling();
  currentToken = token;
  currentBaseUrl = baseUrl;
  active = true;
  void pollNotificationsNow();
  pollTimer = setInterval(() => {
    void pollNotificationsNow();
  }, POLL_INTERVAL_MS);
}

export function stopNotificationPolling(): void {
  active = false;
  currentToken = '';
  currentBaseUrl = '';
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
  useNotifications.getState().setStatus('idle');
}

export function isNotificationPollingActive(): boolean {
  return active;
}
