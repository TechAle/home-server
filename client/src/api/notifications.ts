import type {AppNotification} from '../notifications/notifications';
import {request} from './client';

export interface NotificationStatus {
  subscribers: number;
  recent: AppNotification[];
}

/** Broadcast a test notification to every subscribed client. */
export function sendTestNotification(): Promise<AppNotification> {
  return request<AppNotification>('/notifications/test', {method: 'POST'});
}

/** Run the hourly "new episode" check immediately (debug panel). */
export function runAiringCheck(): Promise<{notified: number}> {
  return request<{notified: number}>('/notifications/check', {method: 'POST'});
}

export function fetchNotificationStatus(): Promise<NotificationStatus> {
  return request<NotificationStatus>('/notifications/status');
}
