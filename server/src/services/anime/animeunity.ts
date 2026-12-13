/**
 * AnimeUnity (animeunity.to) source.
 *
 * The site is a Laravel/Inertia app: an episode page carries a `data-page`
 * JSON prop with `anime`, `episode`, `video` and `embedUrl`. The VixCloud
 * embed exposes a signed MP4 in `window.downloadUrl`, so the existing download
 * flow can keep working without an HLS remux.
 */
import {
  pickAnime,
  searchQueries,
  type AnimeSearchResult,
  type FetchLike,
} from "../anilist/links.js";

const BASE = "https://www.animeunity.to";
const VIXCLOUD = "https://vixcloud.cc";
const USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/157.0.0.0 Safari/537.36";
const REQUEST_SPACING_MS = 250;
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;

function httpError(status: number, message: string): Error & { status: number } {
  return Object.assign(new Error(message), { status });
}

function decodeEntities(value: string): string {
  return value
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

export interface AnimeUnityResult extends AnimeSearchResult {
  id: number;
  slug: string;
}

export interface AnimeUnityVideo {
  id: number;
  language: string;
  scws_id: number;
  runtime?: number;
}

export interface AnimeUnityEpisode {
  id: number;
  number: string;
  seq_number_start?: number;
  seq_number_end?: number;
  videos: AnimeUnityVideo[];
}

export interface AnimeUnityPageData {
  anime: { id: number; slug: string; title: string };
  episode: AnimeUnityEpisode;
  video: AnimeUnityVideo;
  embedUrl: string;
}

export interface AnimeUnityMedia {
  url: string;
  headers: Record<string, string>;
}

const ANIMEUNITY_HOSTS = new Set([
  "animeunity.to",
  "www.animeunity.to",
  "animeunity.cv",
  "www.animeunity.cv",
  "animeunity.co",
  "www.animeunity.co",
]);

export function assertAnimeUnityPage(value: string): URL {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw httpError(400, "Invalid AnimeUnity episode URL.");
  }
  if (url.protocol !== "https:" || !ANIMEUNITY_HOSTS.has(url.hostname)) {
    throw httpError(400, "Only AnimeUnity episode URLs are allowed.");
  }
  if (!/^\/anime\/[^/]+(?:\/\d+)?\/?$/.test(url.pathname)) {
    throw httpError(400, "Not an AnimeUnity anime page.");
  }
  return url;
}

/** Parse the Inertia `data-page` prop of an episode page. */
export function parseAnimeUnityPage(html: string): AnimeUnityPageData {
  const match = /data-page="([^"]+)"/.exec(html);
  if (!match?.[1]) {
    throw httpError(502, "AnimeUnity page data not found.");
  }

  let data: { props?: Record<string, unknown> } | null;
  try {
    data = JSON.parse(decodeEntities(match[1])) as { props?: Record<string, unknown> };
  } catch {
    throw httpError(502, "AnimeUnity page data is not valid JSON.");
  }

  const props = data?.props;
  const anime = props?.anime as AnimeUnityPageData["anime"] | undefined;
  const episode = props?.episode as AnimeUnityEpisode | undefined;
  const video = props?.video as AnimeUnityVideo | undefined;
  const embedUrl = props?.embedUrl;
  if (!anime || !episode || !video || typeof embedUrl !== "string") {
    throw httpError(502, "AnimeUnity page has no player.");
  }
  return { anime, episode, video, embedUrl };
}

/** Absolute signed MP4 from the VixCloud embed HTML, or null. */
export function extractDownloadUrl(html: string): string | null {
  const match = /window\.downloadUrl\s*=\s*['"]([^'"]+)['"]/.exec(html);
  if (!match?.[1]) return null;

  let url: URL;
  try {
    url = new URL(match[1], `${VIXCLOUD}/`);
  } catch {
    return null;
  }
  if (
    url.protocol !== "https:" ||
    !/(^|\.)vix-content\.net$/i.test(url.hostname) ||
    !/\.mp4$/i.test(url.pathname)
  ) {
    return null;
  }
  return url.toString();
}

/**
 * VixCloud HLS master playlist from the embed HTML, or null.
 *
 * The embed builds this URL at runtime from `window.streams` (the active
 * server) plus `window.masterPlaylist.params` and `h=1` for FHD. Handing the
 * m3u8 to the WebView makes AVFoundation stream the segments directly from the
 * CDN, with no server relay and no 235 MB progressive download.
 */
export function extractPlaylistUrl(html: string): string | null {
  const streams = /window\.streams\s*=\s*(\[[\s\S]*?\]);/.exec(html)?.[1];
  if (!streams) return null;

  let list: Array<{ active?: boolean; url?: string }>;
  try {
    list = JSON.parse(streams) as Array<{ active?: boolean; url?: string }>;
  } catch {
    return null;
  }

  const stream =
    list.find((item) => item.active && typeof item.url === "string") ??
    list.find((item) => typeof item.url === "string");
  if (!stream?.url) return null;

  let url: URL;
  try {
    url = new URL(stream.url);
  } catch {
    return null;
  }
  if (
    url.protocol !== "https:" ||
    url.hostname !== "vixcloud.cc" ||
    !/^\/playlist\/\d+$/.test(url.pathname)
  ) {
    return null;
  }

  const token = /['"]token['"]\s*:\s*['"]([^'"]*)['"]/.exec(html)?.[1] ?? "";
  const expires = /['"]expires['"]\s*:\s*['"]([^'"]*)['"]/.exec(html)?.[1] ?? "";
  const asn = /['"]asn['"]\s*:\s*['"]([^'"]*)['"]/.exec(html)?.[1] ?? "";
  if (token) url.searchParams.set("token", token);
  if (expires) url.searchParams.set("expires", expires);
  if (asn) url.searchParams.set("asn", asn);
  if (/window\.canPlayFHD\s*=\s*(?:true|1)\b/.test(html)) {
    url.searchParams.set("h", "1");
  }
  return url.toString();
}

export interface AnimeUnityEmbed {
  embedUrl: string;
  /** HLS master playlist, when the embed exposes one. */
  hlsUrl: string | null;
}

export interface AnimeUnityResolverOptions {
  fetchImpl?: FetchLike;
  language?: string;
  spacingMs?: number;
  cacheTtlMs?: number;
}

export interface AnimeUnityResolver {
  search(query: string): Promise<AnimeUnityResult[]>;
  episodes(animeId: number): Promise<AnimeUnityEpisode[]>;
  episodeLink(title: string, progress: number, year?: number | null): Promise<string[]>;
  resolve(pageUrl: string): Promise<AnimeUnityPageData>;
  resolveEmbed(pageUrl: string): Promise<AnimeUnityEmbed>;
  resolveMedia(pageUrl: string): Promise<AnimeUnityMedia>;
}

interface CacheEntry<T> {
  at: number;
  value: T;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function createAnimeUnityResolver({
  fetchImpl = (input, init) => globalThis.fetch(input, init),
  language = "jpn",
  spacingMs = REQUEST_SPACING_MS,
  cacheTtlMs = CACHE_TTL_MS,
}: AnimeUnityResolverOptions = {}): AnimeUnityResolver {
  const searches = new Map<string, CacheEntry<AnimeUnityResult[]>>();
  const episodeLists = new Map<number, CacheEntry<AnimeUnityEpisode[]>>();
  let lastRequestAt = 0;
  let queue: Promise<void> = Promise.resolve();

  function schedule<T>(run: () => Promise<T>): Promise<T> {
    const result = queue.then(run, run);
    queue = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  async function request(url: string, accept: string): Promise<string> {
    const wait = spacingMs - (Date.now() - lastRequestAt);
    if (wait > 0) await sleep(wait);
    lastRequestAt = Date.now();

    const response = await fetchImpl(url, {
      headers: {
        Accept: accept,
        "User-Agent": USER_AGENT,
        "X-Requested-With": "XMLHttpRequest",
        Referer: `${BASE}/`,
      },
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) {
      throw httpError(502, `AnimeUnity answered ${response.status}.`);
    }
    return response.text();
  }

  async function search(query: string): Promise<AnimeUnityResult[]> {
    const key = query.trim();
    const cached = searches.get(key);
    if (cached && Date.now() - cached.at < cacheTtlMs) return cached.value;

    return schedule(async () => {
      const text = await request(
        `${BASE}/api/search?q=${encodeURIComponent(query)}`,
        "application/json",
      );
      let data: { data?: unknown } | null;
      try {
        data = JSON.parse(text) as { data?: unknown };
      } catch {
        throw httpError(502, "AnimeUnity search returned invalid JSON.");
      }

      const results: AnimeUnityResult[] = [];
      for (const item of Array.isArray(data?.data) ? data.data : []) {
        if (!item || typeof item !== "object") continue;
        const row = item as Record<string, unknown>;
        if (
          typeof row.id !== "number" ||
          typeof row.slug !== "string" ||
          typeof row.title !== "string"
        ) {
          continue;
        }
        results.push({
          id: row.id,
          slug: row.slug,
          title: row.title,
          year: typeof row.year === "number" ? row.year : null,
          url: `/anime/${row.id}-${row.slug}`,
        });
      }

      searches.set(key, { at: Date.now(), value: results });
      return results;
    });
  }

  async function episodes(animeId: number): Promise<AnimeUnityEpisode[]> {
    const cached = episodeLists.get(animeId);
    if (cached && Date.now() - cached.at < cacheTtlMs) return cached.value;

    return schedule(async () => {
      const text = await request(`${BASE}/api/anime/${animeId}/episodes`, "application/json");
      let data: { episodes?: unknown } | null;
      try {
        data = JSON.parse(text) as { episodes?: unknown };
      } catch {
        throw httpError(502, "AnimeUnity episodes returned invalid JSON.");
      }
      const episodes = Array.isArray(data?.episodes)
        ? (data.episodes as AnimeUnityEpisode[])
        : [];
      episodeLists.set(animeId, { at: Date.now(), value: episodes });
      return episodes;
    });
  }

  async function episodeLink(
    title: string,
    progress: number,
    year?: number | null,
  ): Promise<string[]> {
    const target = Number(progress ?? 0) + 1;
    for (const query of searchQueries(title)) {
      const picked = pickAnime(await search(query), query, year) as AnimeUnityResult | null;
      if (!picked) continue;

      const list = await episodes(picked.id);
      const episode =
        list.find((item) => Number(item.number) === target) ??
        list.find(
          (item) =>
            Number(item.seq_number_start) <= target &&
            target <= Number(item.seq_number_end ?? item.seq_number_start),
        );
      if (!episode) continue;

      const video =
        episode.videos.find((item) => item.language === language) ?? episode.videos[0];
      if (!video) continue;

      return [`${BASE}/anime/${picked.id}-${picked.slug}/${video.id}`];
    }
    return [];
  }

  async function resolve(pageUrl: string): Promise<AnimeUnityPageData> {
    const page = assertAnimeUnityPage(pageUrl);
    const html = await request(page.toString(), "text/html");
    return parseAnimeUnityPage(html);
  }

  async function resolveEmbed(pageUrl: string): Promise<AnimeUnityEmbed> {
    const data = await resolve(pageUrl);
    const html = await request(data.embedUrl, "text/html");
    return { embedUrl: data.embedUrl, hlsUrl: extractPlaylistUrl(html) };
  }

  async function resolveMedia(pageUrl: string): Promise<AnimeUnityMedia> {
    const data = await resolve(pageUrl);
    const html = await request(data.embedUrl, "text/html");
    const url = extractDownloadUrl(html);
    if (!url) {
      throw httpError(404, "AnimeUnity episode has no MP4 download.");
    }
    return {
      url,
      headers: {
        Accept: "video/mp4,*/*",
        "User-Agent": USER_AGENT,
        Referer: `${VIXCLOUD}/`,
      },
    };
  }

  return { search, episodes, episodeLink, resolve, resolveEmbed, resolveMedia };
}

let defaultResolver: AnimeUnityResolver | null = null;

/** Shared resolver, with the language from `ANIMEUNITY_LANGUAGE` (jpn default). */
export function getAnimeUnityResolver(): AnimeUnityResolver {
  defaultResolver ??= createAnimeUnityResolver({
    language: (process.env.ANIMEUNITY_LANGUAGE ?? "").trim().toLowerCase() === "ita" ? "ita" : "jpn",
  });
  return defaultResolver;
}
