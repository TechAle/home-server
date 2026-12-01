import type {
  AppNotification,
  NotificationCheckResult,
  NotificationConfigUpdate,
  NotificationStatus,
} from '../types/api';
import {request} from './client';

/** Publish a test notification through the server's ntfy bridge. */
export function sendTestNotification(): Promise<AppNotification> {
  return request<AppNotification>('/notifications/test', {method: 'POST'});
}

/** Run the hourly "new episode" check immediately (debug screen). */
export function runAiringCheck(): Promise<NotificationCheckResult> {
  return request<NotificationCheckResult>('/notifications/check', {method: 'POST'});
}

export function fetchNotificationStatus(): Promise<NotificationStatus> {
  return request<NotificationStatus>('/notifications/status');
}

/** Change the ntfy topic/URL at runtime; the server persists it. */
export function updateNotificationConfig(
  input: NotificationConfigUpdate,
): Promise<NotificationStatus> {
  return request<NotificationStatus>('/notifications/config', {
    method: 'PUT',
    body: input,
  });
}
