import { randomUUID } from "node:crypto";
import { ntfyConfig, publishToNtfy } from "./ntfy.js";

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

const MAX_RECENT = 30;
const recent: AppNotification[] = [];
let lastSentAt: string | null = null;
let lastError = "";

export interface NotificationStatus {
  configured: boolean;
  url: string;
  topic: string;
  recent: AppNotification[];
  lastSentAt: string | null;
  lastError: string;
}

/** Publish a notification to ntfy and keep it for the debug screen. */
export async function broadcast(
  input: Omit<AppNotification, "id" | "createdAt"> & Partial<Pick<AppNotification, "id" | "createdAt">>,
): Promise<AppNotification> {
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

  try {
    const delivered = await publishToNtfy(notification);
    lastSentAt = delivered ? notification.createdAt : null;
    lastError = delivered ? "" : "ntfy non configurato";
  } catch (error) {
    lastSentAt = null;
    lastError = (error as Error).message || "invio ntfy fallito";
  }

  return notification;
}

export function notificationStatus(): NotificationStatus {
  const config = ntfyConfig();
  return {
    configured: Boolean(config),
    url: config?.url ?? "",
    topic: config?.topic ?? "",
    recent: [...recent],
    lastSentAt,
    lastError,
  };
}

export function getRecentNotifications(): AppNotification[] {
  return [...recent];
}

/** Test helper: clear the in-memory copy. */
export function resetNotificationsForTests(): void {
  recent.length = 0;
  lastSentAt = null;
  lastError = "";
}
