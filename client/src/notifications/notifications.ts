import AsyncStorage from '@react-native-async-storage/async-storage';
import {create} from 'zustand';
import {createJSONStorage, persist} from 'zustand/middleware';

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

export type NotificationStatus =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'disconnected'
  | 'error';

interface NotificationsState {
  items: AppNotification[];
  status: NotificationStatus;
  connectedAt: string | null;
  lastError: string;
  hydrated: boolean;
  addMany: (items: AppNotification[]) => void;
  setStatus: (status: NotificationStatus, error?: string) => void;
  setHydrated: () => void;
  clear: () => void;
}

const MAX_ITEMS = 50;

export const useNotifications = create<NotificationsState>()(
  persist(
    set => ({
      items: [],
      status: 'idle',
      connectedAt: null,
      lastError: '',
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
      setStatus: (status, error = '') =>
        set(state => ({
          status,
          lastError: error,
          connectedAt:
            status === 'connected'
              ? state.connectedAt ?? new Date().toISOString()
              : null,
        })),
      setHydrated: () => set({hydrated: true}),
      clear: () => set({items: []}),
    }),
    {
      name: 'home-server:notifications',
      version: 1,
      storage: createJSONStorage(() => AsyncStorage),
      partialize: state => ({items: state.items}),
      onRehydrateStorage: () => state => {
        state?.setHydrated();
      },
    },
  ),
);

let socket: WebSocket | null = null;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let reconnectDelay = 1_000;
let failedAttempts = 0;
let stopped = true;
let currentToken = '';
let currentBaseUrl = '';

function socketUrl(baseUrl: string, token: string): string {
  const wsBase = baseUrl.replace(/^http/i, 'ws');
  return `${wsBase}/notifications?token=${encodeURIComponent(token)}`;
}

function setStatus(
  status: NotificationStatus,
  error = '',
): void {
  useNotifications.getState().setStatus(status, error);
}

function clearReconnect(): void {
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
}

function scheduleReconnect(): void {
  if (stopped || reconnectTimer) return;
  if (failedAttempts >= 5) {
    stopped = true;
    setStatus('error', 'Connessione persa. Premi “Riconnetti”.');
    return;
  }

  const delay = reconnectDelay;
  reconnectDelay = Math.min(reconnectDelay * 2, 30_000);
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    openSocket();
  }, delay);
}

function openSocket(): void {
  if (stopped || !currentToken || !currentBaseUrl) return;

  setStatus('connecting');
  let next: WebSocket;
  try {
    next = new WebSocket(socketUrl(currentBaseUrl, currentToken));
  } catch (error) {
    setStatus('disconnected', error instanceof Error ? error.message : '');
    scheduleReconnect();
    return;
  }
  socket = next;

  next.onopen = () => {
    failedAttempts = 0;
    reconnectDelay = 1_000;
    setStatus('connected');
  };

  next.onmessage = event => {
    try {
      const payload = JSON.parse(String(event.data)) as {
        type?: string;
        notifications?: AppNotification[];
        notification?: AppNotification;
      };
      if (payload.type === 'history' && payload.notifications) {
        useNotifications.getState().addMany(payload.notifications);
      } else if (payload.type === 'notification' && payload.notification) {
        useNotifications.getState().addMany([payload.notification]);
      }
    } catch {
      // Ignore non-JSON frames (pong, future server messages).
    }
  };

  next.onerror = () => {
    setStatus('disconnected', 'Errore di connessione al server.');
  };

  next.onclose = () => {
    if (socket === next) socket = null;
    if (stopped) return;
    failedAttempts += 1;
    setStatus('disconnected');
    scheduleReconnect();
  };
}

/** Open (or reuse) the notification subscription for the current session. */
export function connectNotifications(token: string, baseUrl: string): void {
  if (!token || !baseUrl) {
    disconnectNotifications();
    return;
  }
  if (
    socket &&
    currentToken === token &&
    currentBaseUrl === baseUrl &&
    (socket.readyState === 0 || socket.readyState === 1)
  ) {
    return;
  }

  clearReconnect();
  if (socket) {
    socket.onclose = null;
    socket.close();
    socket = null;
  }
  currentToken = token;
  currentBaseUrl = baseUrl;
  stopped = false;
  failedAttempts = 0;
  reconnectDelay = 1_000;
  openSocket();
}

/** Reconnect after the app comes back to the foreground or the network returns. */
export function ensureNotificationConnection(token: string, baseUrl: string): void {
  if (!token || !baseUrl) return;
  if (stopped || !socket || socket.readyState >= 2) {
    stopped = false;
    failedAttempts = 0;
    reconnectDelay = 1_000;
    connectNotifications(token, baseUrl);
  }
}

export function disconnectNotifications(): void {
  stopped = true;
  currentToken = '';
  currentBaseUrl = '';
  clearReconnect();
  if (socket) {
    socket.onclose = null;
    socket.close();
    socket = null;
  }
  setStatus('idle');
}
