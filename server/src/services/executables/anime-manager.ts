/**
 * Anime endpoints: the client asks for source pages, player metadata and skip
 * times; all video traffic stays on the client. Downloads are resolved as a
 * signed MP4 URL and saved by the app itself, never by this server.
 */
import type { Request } from "express";
import { route } from "../../rules.js";
import { assertMediaPage, resolveEmbed, resolveMedia } from "../anime/sources.js";
import { nextEpisodeLink } from "../anilist/resolvers.js";
import { fetchSkipTimes } from "../anime/skip-times.js";

function readBody(req: Request): Record<string, unknown> {
  const body: unknown = req.body;
  if (!body || typeof body !== "object" || Array.isArray(body)) return {};
  return body as Record<string, unknown>;
}

export default class AnimeManager {
  /** Resolve the signed MP4 so the client can download it locally. */
  media = route("/anime/media", ["POST"])(async (req) => {
    const body = readBody(req);
    const page = assertMediaPage(
      typeof body.url === "string" ? body.url : "",
    );
    return resolveMedia(page.toString());
  });

  /** Resolve the player document and, for VixCloud, its HLS playlist. */
  embed = route("/anime/embed", ["POST"])(async (req) => {
    const body = readBody(req);
    const page = assertMediaPage(
      typeof body.url === "string" ? body.url : "",
    );
    const embed = await resolveEmbed(page.toString());
    return {
      embedUrl: embed.url,
      headers: embed.headers,
      hlsUrl: embed.hlsUrl ?? null,
    };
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

  /** Intro/outro/recap timestamps for an episode. */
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
}
