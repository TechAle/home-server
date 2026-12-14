/**
 * Player resolution, client side.
 *
 * AniSaturn embeds its stream in `<iframe id="watch-iframe" …>`; the app fetches
 * the page and extracts that URL. AnimeUnity pages are resolved by the server,
 * because the Inertia data and Cloudflare are easier to handle there.
 *
 * AnimeUnity streams use the VixCloud HLS playlist: the segments come straight
 * from the CDN and AVFoundation handles seeking/quality. The progressive MP4
 * (used by downloads) is not loaded by the WebView: it answered 503 there.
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
  /** Direct HLS/MP4 stream: the WebView shows a media document, not a page. */
  media?: boolean;
}

export async function resolveEpisodeEmbed(pageUrl: string): Promise<ResolvedEmbed> {
  // AnimeUnity pages are parsed by the server: the site is behind Cloudflare
  // and the Inertia data is easier to read server-side. The VixCloud HLS
  // playlist streams the segments directly from the CDN, so no server relay
  // and no progressive MP4 (the WebView got a 503 loading it directly).
  if (ANIMEUNITY_PAGE.test(pageUrl)) {
    const data = await request<{
      embedUrl: string;
      headers?: Record<string, string>;
      hlsUrl?: string | null;
    }>('/anime/embed', {
      method: 'POST',
      body: {url: pageUrl},
    });
    return data.hlsUrl
      ? {url: data.hlsUrl, media: true}
      : {url: data.embedUrl, headers: data.headers ?? {}};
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
