/**
 * Episode source dispatch: AniSaturn or AnimeUnity, for both the embed (stream)
 * and the signed MP4 (download).
 */
import {
  assertAnimeUnityPage,
  getAnimeUnityResolver,
} from "./animeunity.js";
import { assertEpisodePage, extractEmbedUrl, resolveEpisodeMp4 } from "./stream.js";

const USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/157.0.0.0 Safari/537.36";

const ANISATURN_MEDIA_HEADERS = {
  Accept: "video/mp4,*/*",
  "User-Agent": USER_AGENT,
  Referer: "https://play.saturncdn.net/",
};

const ANIMEUNITY_PAGE = /^https:\/\/(?:www\.)?animeunity\.(?:to|cv|co)\//i;

function httpError(status: number, message: string): Error & { status: number } {
  return Object.assign(new Error(message), { status });
}

/** Accept either source and return the validated URL. */
export function assertMediaPage(value: string): URL {
  try {
    return assertEpisodePage(value);
  } catch {
    // Try the other source; the error below covers both.
  }
  try {
    return assertAnimeUnityPage(value);
  } catch {
    throw httpError(400, "Unsupported episode URL.");
  }
}

export function isAnimeUnityPage(value: string): boolean {
  return ANIMEUNITY_PAGE.test(value);
}

export interface ResolvedMedia {
  url: string;
  headers: Record<string, string>;
}

/** Resolve the signed MP4 and the headers the CDN expects. */
export async function resolveMedia(pageUrl: string): Promise<ResolvedMedia> {
  const page = assertMediaPage(pageUrl);
  if (isAnimeUnityPage(page.toString())) {
    return getAnimeUnityResolver().resolveMedia(page.toString());
  }
  return {
    url: await resolveEpisodeMp4(page.toString()),
    headers: ANISATURN_MEDIA_HEADERS,
  };
}

export interface ResolvedEmbed {
  url: string;
  headers: Record<string, string>;
  /** HLS master playlist for sources that expose one (AnimeUnity/VixCloud). */
  hlsUrl?: string | null;
}

/** Resolve the player document and the headers its host requires. */
export async function resolveEmbed(pageUrl: string): Promise<ResolvedEmbed> {
  const page = assertMediaPage(pageUrl);
  if (isAnimeUnityPage(page.toString())) {
    const embed = await getAnimeUnityResolver().resolveEmbed(page.toString());
    return {
      url: embed.embedUrl,
      // VixCloud answers 403 without the AnimeUnity referer.
      headers: { Referer: "https://www.animeunity.to/" },
      hlsUrl: embed.hlsUrl,
    };
  }

  const response = await fetch(page.toString(), {
    headers: { Accept: "text/html", "User-Agent": USER_AGENT },
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    throw httpError(502, `AniSaturn answered ${response.status}.`);
  }
  const embed = extractEmbedUrl(await response.text());
  if (!embed) {
    throw httpError(502, "Player not found on the AniSaturn page.");
  }
  return { url: embed, headers: {}, hlsUrl: null };
}
