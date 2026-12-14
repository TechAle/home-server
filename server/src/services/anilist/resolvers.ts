/**
 * Source-aware episode link resolution: AniSaturn (default) or AnimeUnity.
 *
 * `ANIME_SOURCE=animeunity` switches `/get_anime` to AnimeUnity. The media and
 * embed routes detect the source from the URL, so they do not need the flag.
 */
import { getAnimeUnityResolver } from "../anime/animeunity.js";
import { createAnisaturnResolver, type AnisaturnResolver } from "./links.js";

let anisaturn: AnisaturnResolver | null = null;

export function nextEpisodeLink(
  title: string,
  progress: number,
  year?: number | null,
): Promise<string[]> {
  const source = (process.env.ANIME_SOURCE ?? "animeunity").trim().toLowerCase();
  if (source === "animesaturn") {
    anisaturn ??= createAnisaturnResolver();
    return anisaturn.episodeLink(title, progress, year);
  }
  return getAnimeUnityResolver().episodeLink(title, progress, year);
}

/** Base URL for the episode picker: strip AniSaturn `/ep-N` or AnimeUnity `/{videoId}`. */
export function episodeBaseFrom(link: string | undefined): string {
  if (!link) return "";
  if (/animeunity\.(?:to|cv|co)/i.test(link)) {
    return link.replace(/\/\d+\/?$/, "");
  }
  return link.replace(/\/ep-\d+\/?$/, "");
}
