import type {AppNotification} from '../notifications/notifications';
import {request} from './client';

export interface NotificationPoll {
  notifications: AppNotification[];
  serverTime: string;
}

export interface NotificationStatus {
  recent: AppNotification[];
  serverTime: string;
}

/** Broadcast a test notification to every subscribed client. */
export function sendTestNotification(): Promise<AppNotification> {
  return request<AppNotification>('/notifications/test', {method: 'POST'});
}

/** Run the hourly "new episode" check immediately (debug screen). */
export function runAiringCheck(): Promise<{notified: number}> {
  return request<{notified: number}>('/notifications/check', {method: 'POST'});
}

/** POST-based subscription: return notifications created at/after `since`. */
export function pollNotifications(since?: string): Promise<NotificationPoll> {
  return request<NotificationPoll>('/notifications/poll', {
    method: 'POST',
    body: since ? {since} : {},
  });
}

export function fetchNotificationStatus(): Promise<NotificationStatus> {
  return request<NotificationStatus>('/notifications/status');
}
