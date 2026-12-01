import {request} from './client';

export interface AppNotification {
  id: string;
  type: 'episode-aired' | 'test';
  title: string;
  body: string;
  mediaId?: number;
  episode?: number;
  createdAt: string;
}

export interface NotificationStatus {
  configured: boolean;
  url: string;
  topic: string;
  recent: AppNotification[];
  lastSentAt: string | null;
  lastError: string;
}

/** Publish a test notification through the server's ntfy bridge. */
export function sendTestNotification(): Promise<AppNotification> {
  return request<AppNotification>('/notifications/test', {method: 'POST'});
}

/** Run the hourly "new episode" check immediately (debug screen). */
export function runAiringCheck(): Promise<{notified: number}> {
  return request<{notified: number}>('/notifications/check', {method: 'POST'});
}

export function fetchNotificationStatus(): Promise<NotificationStatus> {
  return request<NotificationStatus>('/notifications/status');
}

/** Change the ntfy topic/URL at runtime; the server persists it. */
export function updateNotificationConfig(input: {
  topic: string;
  url?: string;
}): Promise<NotificationStatus> {
  return request<NotificationStatus>('/notifications/config', {
    method: 'PUT',
    body: input,
  });
}
