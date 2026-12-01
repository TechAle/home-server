import { randomUUID } from "node:crypto";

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

export type Subscriber = (payload: unknown) => void;

const subscribers = new Set<Subscriber>();
const recent: AppNotification[] = [];
const MAX_RECENT = 30;

export function subscribe(send: Subscriber): () => void {
  subscribers.add(send);
  return () => {
    subscribers.delete(send);
  };
}

export function subscriberCount(): number {
  return subscribers.size;
}

export function recentNotifications(): AppNotification[] {
  return [...recent];
}

/** Send a notification to every connected client and keep it for late joiners. */
export function broadcast(
  input: Omit<AppNotification, "id" | "createdAt"> & Partial<Pick<AppNotification, "id" | "createdAt">>,
): AppNotification {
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
  if (recent.length > MAX_RECENT) recent.pop();

  for (const send of subscribers) {
    try {
      send({ type: "notification", notification });
    } catch {
      // A broken socket is removed by its close handler.
    }
  }

  return notification;
}
