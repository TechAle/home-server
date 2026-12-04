import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { serverRoot } from "../../config.js";

export interface NtfyConfig {
  url: string;
  topic: string;
  token: string;
}

interface SavedConfig {
  topic?: string;
  url?: string;
}

const configPath = join(serverRoot, "data", "notifications-config.json");
let loaded = false;
let saved: SavedConfig | null = null;

function loadSaved(): SavedConfig | null {
  if (loaded) return saved;
  loaded = true;
  try {
    const parsed: unknown = JSON.parse(readFileSync(configPath, "utf8"));
    saved = parsed && typeof parsed === "object" ? (parsed as SavedConfig) : null;
  } catch {
    saved = null;
  }
  return saved;
}

/** Runtime topic (saved from Debug) wins over the .env default. */
export function ntfyConfig(): NtfyConfig | null {
  const override = loadSaved();
  const envTopic = (process.env.NTFY_TOPIC ?? "").trim();
  const topic =
    override && typeof override.topic === "string"
      ? override.topic.trim()
      : envTopic;
  if (!topic) return null;

  const envUrl =
    (process.env.NTFY_URL ?? "https://ntfy.sh").trim() || "https://ntfy.sh";
  const url =
    override && typeof override.url === "string" && override.url.trim()
      ? override.url.trim()
      : envUrl;

  return {
    url: url.replace(/\/+$/, ""),
    topic,
    token: (process.env.NTFY_TOKEN ?? "").trim(),
  };
}

/** Persist the topic/url edited from the Debug screen. Empty topic disables ntfy. */
export function saveNtfyConfig(input: {
  topic: unknown;
  url?: unknown;
}): NtfyConfig | null {
  const topic = typeof input.topic === "string" ? input.topic.trim() : "";
  if (topic && !/^[A-Za-z0-9_-]{1,64}$/.test(topic)) {
    throw Object.assign(
      new Error("Invalid ntfy topic: use 1-64 letters, numbers, - or _."),
      { status: 400 },
    );
  }

  let url: string | undefined;
  if (input.url !== undefined) {
    url = typeof input.url === "string" ? input.url.trim() : "";
    if (url && !/^https?:\/\//i.test(url)) {
      throw Object.assign(new Error("Invalid ntfy URL."), { status: 400 });
    }
    url = url.replace(/\/+$/, "");
  }

  const current = loadSaved();
  const next: SavedConfig = { topic };
  if (url !== undefined) {
    if (url) next.url = url;
  } else if (current?.url) {
    next.url = current.url;
  }

  saved = next;
  loaded = true;
  mkdirSync(dirname(configPath), { recursive: true });
  const temporary = `${configPath}.tmp`;
  writeFileSync(temporary, JSON.stringify(next), "utf8");
  renameSync(temporary, configPath);

  return ntfyConfig();
}

/**
 * Node's fetch only accepts Latin-1 header values. ntfy decodes RFC 2047
 * encoded words, so non-ASCII titles keep their characters instead of making
 * the request throw before it is sent.
 */
export function encodeNtfyHeader(value: string): string {
  if (/^[\x20-\x7E]*$/.test(value)) return value;

  const words: string[] = [];
  let chunk = '';
  for (const character of value) {
    if (chunk && Buffer.byteLength(chunk + character, 'utf8') > 45) {
      words.push(chunk);
      chunk = character;
    } else {
      chunk += character;
    }
  }
  if (chunk) words.push(chunk);

  return words
    .map(part => `=?UTF-8?B?${Buffer.from(part, 'utf8').toString('base64')}?=`)
    .join(' ');
}

/** Publish to ntfy; returns false when the bridge is not configured. */
export async function publishToNtfy(notification: {
  title: string;
  body: string;
  type: string;
}): Promise<boolean> {
  const config = ntfyConfig();
  if (!config) return false;

  const headers: Record<string, string> = {
    Title: encodeNtfyHeader(notification.title),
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

/** Test helper. */
export function resetNtfyConfigForTests(): void {
  loaded = true;
  saved = null;
}
