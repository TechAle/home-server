import { randomUUID } from "node:crypto";
import { loadHistory, saveHistory } from "./history.js";

export type NotificationType = "episode-aired" | "test";

export interface AppNotification {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  mediaId?: number;
  episode?: number;
  createdAt: string;
}

const MAX_RECENT = 200;
let recent: AppNotification[] = [];
let loaded = false;

async function ensureLoaded(): Promise<void> {
  if (loaded) return;
  recent = (await loadHistory()).slice(0, MAX_RECENT);
  loaded = true;
}

/** Send a notification to the poll history and keep it for late clients. */
export async function broadcast(
  input: Omit<AppNotification, "id" | "createdAt"> & Partial<Pick<AppNotification, "id" | "createdAt">>,
): Promise<AppNotification> {
  await ensureLoaded();

  const notification: AppNotification = {
    id: input.id ?? randomUUID(),
    type: input.type,
    title: input.title,
    body: input.body,
    mediaId: input.mediaId,
    episode: input.episode,
    createdAt: input.createdAt ?? new Date().toISOString(),
  };

  recent.unshift(notification);
  if (recent.length > MAX_RECENT) recent.length = MAX_RECENT;
  await saveHistory(recent);
  return notification;
}

export async function getRecentNotifications(): Promise<AppNotification[]> {
  await ensureLoaded();
  return [...recent];
}

/**
 * Notifications created at or after `since` (inclusive, so two notifications in
 * the same millisecond are not lost; clients deduplicate by id). Without
 * `since`, returns the recent history for a first-time client.
 */
export async function pollNotifications(since?: string): Promise<AppNotification[]> {
  await ensureLoaded();
  if (!since) return [...recent];
  return recent.filter(item => item.createdAt >= since);
}

/** Test helper: clear the in-memory copy (history path is configured separately). */
export function resetNotificationsForTests(): void {
  recent = [];
  loaded = false;
}
