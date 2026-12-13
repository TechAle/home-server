/**
 * Stream proxy for remote MP4 sources.
 *
 * The signed VixCloud MP4 plays as a WebKit media document only from a plain
 * URL: the app's WebView got `503` on the CDN directly, while the same URL is
 * fetched fine server-side (the download queue uses it). `/anime/stream/:id`
 * forwards Range requests to the CDN so the WebView can seek, and keeps the
 * signed URL out of the client.
 */
import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import type { Request, Response } from "express";

export interface StreamSource {
  url: string;
  headers: Record<string, string>;
}

interface StreamEntry extends StreamSource {
  expiresAt: number;
}

const TTL_MS = 6 * 60 * 60 * 1000;
const HEADER_TIMEOUT_MS = 20_000;
const entries = new Map<string, StreamEntry>();

const FORWARD_REQUEST_HEADERS = [
  "range",
  "if-range",
  "if-none-match",
  "if-modified-since",
] as const;

const FORWARD_RESPONSE_HEADERS = [
  "content-type",
  "content-length",
  "content-range",
  "accept-ranges",
  "etag",
  "last-modified",
  "cache-control",
] as const;

/** Store a resolved media URL and return the opaque stream id. */
export function registerStream(source: StreamSource, now = Date.now()): string {
  for (const [id, entry] of entries) {
    if (entry.expiresAt <= now) entries.delete(id);
  }
  const id = randomUUID();
  entries.set(id, { ...source, expiresAt: now + TTL_MS });
  return id;
}

/** The media behind a stream id, or null when unknown/expired. */
export function getStream(id: string, now = Date.now()): StreamSource | null {
  const entry = entries.get(id);
  if (!entry) return null;
  if (entry.expiresAt <= now) {
    entries.delete(id);
    return null;
  }
  return { url: entry.url, headers: entry.headers };
}

/** Proxy the media, forwarding Range so the player can seek. */
export async function proxyStream(
  source: StreamSource,
  req: Request,
  res: Response,
): Promise<void> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), HEADER_TIMEOUT_MS);

  let upstream: Awaited<ReturnType<typeof fetch>>;
  try {
    const headers: Record<string, string> = { ...source.headers };
    for (const name of FORWARD_REQUEST_HEADERS) {
      const value = req.headers[name];
      if (typeof value === "string" && value) headers[name] = value;
    }
    upstream = await fetch(source.url, {
      headers,
      redirect: "follow",
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeout);
  }

  res.status(upstream.status);
  for (const name of FORWARD_RESPONSE_HEADERS) {
    const value = upstream.headers.get(name);
    if (value) res.setHeader(name, value);
  }
  // The CDN marks the MP4 as an attachment; WKWebView would download it
  // instead of showing its media player.
  res.setHeader("Content-Disposition", "inline");

  if (
    !upstream.body ||
    req.method === "HEAD" ||
    upstream.status === 204 ||
    upstream.status === 304
  ) {
    res.end();
    if (upstream.body) await upstream.body.cancel().catch(() => {});
    return;
  }

  res.flushHeaders();
  const body = Readable.fromWeb(
    upstream.body as unknown as Parameters<typeof Readable.fromWeb>[0],
  );
  res.on("close", () => {
    controller.abort();
    body.destroy();
  });
  body.on("error", () => res.destroy());
  body.pipe(res);
}
