/**
 * Player resolution, client side.
 *
 * AniSaturn embeds its stream in `<iframe id="watch-iframe" …>`; the app fetches
 * the page and extracts that URL. AnimeUnity pages are resolved by the server,
 * because the Inertia data and Cloudflare are easier to handle there.
 *
 * AnimeUnity streams use the signed 1080p MP4 (`POST /anime/media`), the same
 * file the download queue saves: its VixCloud embed page often never starts
 * inside the WebView, while the MP4 plays as a plain media document.
 */
import {request} from './client';

/** Browser UA used by the WebView for both sources. */
export const ANISATURN_USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/157.0.0.0 Safari/537.36';

const EMBED_HOST = /(^|\.)saturncdn\.net$/i;
const ANISATURN_PAGE = /^https:\/\/(?:www\.)?animesaturn\.net\//i;
const ANIMEUNITY_PAGE = /^https:\/\/(?:www\.)?animeunity\.(?:to|cv|co)\//i;

function decodeEmbedValue(value: string): string {
  return value
    .replace(/&amp;/g, '&')
    .replace(/\\u0026/g, '&')
    .replace(/\\\//g, '/');
}

/** Extract and validate the player URL from the episode HTML. */
export function extractEmbedUrl(html: string): string | null {
  const patterns = [
    /<iframe[^>]*\bid=["']watch-iframe["'][^>]*\bsrc=["']([^"']+)["']/i,
    /<iframe[^>]*\bsrc=["']([^"']*play\.saturncdn\.net\/embed\/[^"']+)["']/i,
    /"initialVideoUrl"\s*:\s*"([^"]+)"/i,
    /&quot;initialVideoUrl&quot;\s*:\s*&quot;(.+?)&quot;/i,
  ];

  for (const pattern of patterns) {
    const match = pattern.exec(html);
    if (!match?.[1]) {continue;}

    const decoded = decodeEmbedValue(match[1]);
    const normalized = decoded.startsWith('//') ? `https:${decoded}` : decoded;
    const host = /^https:\/\/([^/]+)\/embed\//i.exec(normalized);

    if (host && EMBED_HOST.test(host[1])) {
      return normalized;
    }
  }

  return null;
}

export interface ResolvedEmbed {
  url: string;
  headers?: Record<string, string>;
  /** Direct media file: the WebView shows a media document, not a player page. */
  media?: boolean;
}

export async function resolveEpisodeEmbed(pageUrl: string): Promise<ResolvedEmbed> {
  // AnimeUnity pages are parsed by the server: the site is behind Cloudflare
  // and the Inertia data is easier to read server-side. Prefer the signed MP4
  // over the VixCloud embed, which stalls in the WebView on the first load.
  if (ANIMEUNITY_PAGE.test(pageUrl)) {
    const data = await request<{
      url: string;
      headers?: Record<string, string>;
      streamUrl?: string;
    }>('/anime/media', {
      method: 'POST',
      body: {url: pageUrl},
    });
    // Prefer the server proxy: the WebView gets a 503 from the CDN directly.
    return data.streamUrl
      ? {url: data.streamUrl, media: true}
      : {url: data.url, headers: data.headers ?? {}, media: true};
  }

  if (!ANISATURN_PAGE.test(pageUrl)) {
    throw new Error('Link episodio non valido.');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);

  try {
    const response = await fetch(pageUrl, {
      headers: {Accept: 'text/html', 'User-Agent': ANISATURN_USER_AGENT},
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(`AniSaturn ha risposto ${response.status}.`);
    }

    const embedUrl = extractEmbedUrl(await response.text());
    if (!embedUrl) {
      throw new Error("Player non trovato nella pagina dell'episodio.");
    }

    return {url: embedUrl, headers: {}};
  } catch (error) {
    if ((error as Error | null)?.name === 'AbortError') {
      throw new Error('AniSaturn non ha risposto in tempo.');
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
