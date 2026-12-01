import type { AppNotification } from "./hub.js";

export interface NtfyConfig {
  url: string;
  topic: string;
  token: string;
}

export function ntfyConfig(): NtfyConfig | null {
  const topic = (process.env.NTFY_TOPIC ?? "").trim();
  if (!topic) return null;
  return {
    url: ((process.env.NTFY_URL ?? "https://ntfy.sh").trim() || "https://ntfy.sh").replace(/\/+$/, ""),
    topic,
    token: (process.env.NTFY_TOKEN ?? "").trim(),
  };
}

/** Publish to ntfy; returns false when the bridge is not configured. */
export async function publishToNtfy(notification: AppNotification): Promise<boolean> {
  const config = ntfyConfig();
  if (!config) return false;

  const headers: Record<string, string> = {
    Title: notification.title,
    Tags: notification.type === "episode-aired" ? "tv" : "bell",
    Priority: "default",
  };
  if (config.token) headers.Authorization = `Bearer ${config.token}`;

  const response = await fetch(`${config.url}/${encodeURIComponent(config.topic)}`, {
    method: "POST",
    headers,
    body: notification.body,
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    throw new Error(`ntfy answered ${response.status}`);
  }
  return true;
}
