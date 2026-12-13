/**
 * Episode downloads: start a job, poll its progress, stream the finished file.
 * The file route is reachable without a Bearer header only with a valid signed
 * URL, because <video> range requests do not carry custom headers.
 */
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import type { Request } from "express";
import { route } from "../../rules.js";
import {
  deleteDownload,
  downloadFilePath,
  getDownload,
  listDownloads,
  startDownload,
  type DownloadView,
} from "../anime/downloads.js";
import { assertMediaPage, resolveEmbed, resolveMedia } from "../anime/sources.js";
import { getStream, proxyStream, registerStream } from "../anime/stream-proxy.js";
import { nextEpisodeLink } from "../anilist/resolvers.js";
import { fetchSkipTimes } from "../anime/skip-times.js";

function readBody(req: Request): Record<string, unknown> {
  const body: unknown = req.body;
  if (!body || typeof body !== "object" || Array.isArray(body)) return {};
  return body as Record<string, unknown>;
}

function notFound(): Error & { status: number } {
  return Object.assign(new Error("Download not found."), { status: 404 });
}

/** Origin the client used, so the WebView can reach the same server. */
function requestOrigin(req: Request): string {
  const host = req.get("host")?.trim();
  if (!host) return "";
  const protocol = (req.protocol || "http").split(",")[0].trim();
  return `${protocol}://${host}`;
}

export default class AnimeDownloadManager {
  /** Resolve the signed MP4 so the client can download it locally. */
  media = route("/anime/media", ["POST"])(async (req) => {
    const body = readBody(req);
    const page = assertMediaPage(
      typeof body.url === "string" ? body.url : "",
    );
    const media = await resolveMedia(page.toString());
    // The same file is exposed through /anime/stream for the WebView, which
    // cannot send headers and sometimes gets a 503 from the CDN directly.
    const origin = requestOrigin(req);
    const streamUrl = origin
      ? `${origin}/anime/stream/${registerStream(media)}.mp4`
      : undefined;
    return { ...media, streamUrl };
  });

  /** Range-capable proxy of a resolved MP4 for the player WebView. */
  stream = route("/anime/stream/:file", ["GET", "HEAD"])(async (req, res) => {
    const id = req.params.file.replace(/\.mp4$/i, "");
    const source = getStream(id);
    if (!source) {
      throw Object.assign(
        new Error("Stream not found or expired: reopen the episode."),
        { status: 404 },
      );
    }
    await proxyStream(source, req, res);
  });

  /** Resolve the player document shown in the WebView (both sources). */
  embed = route("/anime/embed", ["POST"])(async (req) => {
    const body = readBody(req);
    const page = assertMediaPage(
      typeof body.url === "string" ? body.url : "",
    );
    const embed = await resolveEmbed(page.toString());
    return { embedUrl: embed.url, headers: embed.headers };
  });

  /** Resolve the source page of any episode, for the picker and downloads. */
  source = route("/anime/source", ["GET"])(async (req) => {
    const title =
      typeof req.query.title === "string" ? req.query.title.trim() : "";
    const episode = Number(req.query.episode);
    const year = Number(req.query.year);
    if (!title || !Number.isInteger(episode) || episode <= 0) {
      throw Object.assign(
        new Error("title and a positive episode are required."),
        { status: 400 },
      );
    }
    const links = await nextEpisodeLink(
      title,
      episode - 1,
      Number.isFinite(year) && year > 0 ? year : null,
    );
    if (!links[0]) {
      throw Object.assign(new Error("Episode not found."), { status: 404 });
    }
    return { url: links[0] };
  });

  /** Intro/outro/recap timestamps for a downloaded episode. */
  skipTimes = route("/anime/skip-times", ["GET"])(async (req) => {
    const malId = Number(req.query.malId);
    const episode = Number(req.query.episode);
    const duration = Number(req.query.duration);
    if (
      !Number.isInteger(malId) ||
      malId <= 0 ||
      !Number.isInteger(episode) ||
      episode <= 0 ||
      !Number.isFinite(duration) ||
      duration <= 0
    ) {
      throw Object.assign(
        new Error("malId, episode and duration must be positive numbers."),
        { status: 400 },
      );
    }
    const refresh =
      req.query.refresh === "1" || req.query.refresh === "true";
    return fetchSkipTimes(malId, episode, duration, {
      cacheEnabled: !refresh,
    });
  });

  start = route("/anime/download", ["POST"])(async (req): Promise<DownloadView> => {
    const body = readBody(req);
    return startDownload({
      url: typeof body.url === "string" ? body.url : "",
      title: typeof body.title === "string" ? body.title : "",
      episode: Number(body.episode),
      mediaId: Number(body.mediaId),
      episodeBase: typeof body.episodeBase === "string" ? body.episodeBase : "",
      status: typeof body.status === "string" ? body.status : "CURRENT",
      animeProgress: Number(body.animeProgress),
    });
  });

  status = route("/anime/download/:id", ["GET"])(async (req): Promise<DownloadView> => {
    const view = getDownload(req.params.id);
    if (!view) throw notFound();
    return view;
  });

  list = route("/anime/downloads", ["GET"])(async (req): Promise<DownloadView[]> => {
    const title = typeof req.query.title === "string" ? req.query.title.trim() : "";
    return listDownloads(title || undefined);
  });

  remove = route("/anime/download/:id", ["DELETE"])(async (req) => {
    await deleteDownload(req.params.id);
    return { ok: true };
  });

  file = route("/downloads/:file", ["GET", "HEAD"])(async (req, res) => {
    const path = downloadFilePath(req.params.file);
    if (!path) throw notFound();

    let size: number;
    try {
      size = (await stat(path)).size;
    } catch {
      throw notFound();
    }

    res.setHeader("Content-Type", "video/mp4");
    res.setHeader("Accept-Ranges", "bytes");

    const range = req.headers.range;
    if (!range) {
      res.setHeader("Content-Length", String(size));
      res.status(200);
      if (req.method === "HEAD") {
        res.end();
        return;
      }
      res.flushHeaders();
      createReadStream(path).pipe(res);
      return;
    }

    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (!match) {
      res.status(416).setHeader("Content-Range", `bytes */${size}`).end();
      return;
    }

    let start: number;
    let end: number;
    if (match[1] === "") {
      const suffix = Number(match[2]);
      if (!Number.isInteger(suffix) || suffix <= 0) {
        res.status(416).setHeader("Content-Range", `bytes */${size}`).end();
        return;
      }
      start = Math.max(0, size - suffix);
      end = size - 1;
    } else {
      start = Number(match[1]);
      end = match[2] ? Number(match[2]) : size - 1;
    }

    if (
      !Number.isInteger(start) ||
      !Number.isInteger(end) ||
      start < 0 ||
      start >= size ||
      end < start
    ) {
      res.status(416).setHeader("Content-Range", `bytes */${size}`).end();
      return;
    }

    end = Math.min(end, size - 1);
    res.status(206);
    res.setHeader("Content-Range", `bytes ${start}-${end}/${size}`);
    res.setHeader("Content-Length", String(end - start + 1));
    if (req.method === "HEAD") {
      res.end();
      return;
    }
    res.flushHeaders();
    createReadStream(path, { start, end }).pipe(res);
  });
}
