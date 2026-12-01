/**
 * AnilistManager — the service adapter the loader discovers: it owns the
 * configuration and the `/get_anime` route. The moving parts live outside
 * `executables/` so the loader never instantiates them.
 *
 * Output shape:
 *   { [animeTitle]: { mediaId, status, progress, episodes, episodeBase, link, nextEpisode } }
 */
import { route, scheduledTask } from "../../rules.js";
import { createAniListClient, type AniListClient, type AniListEntry } from "../anilist/client.js";
import { nextEpisodeLink } from "../anilist/links.js";
import { nextEpisodeState, type NextEpisode } from "../anilist/next-episode.js";
import {
  anilistTokenAuthorizeUrl,
  exchangeAniListCode,
  parseAniListCredential,
} from "../anilist/oauth.js";
import {
  clearAniListToken,
  previewAniListToken,
  runtimeAniListToken,
  saveAniListToken,
} from "../anilist/token.js";
import { broadcast } from "../notifications/hub.js";
import { computeAiredEpisode } from "../notifications/airing.js";
import { loadNotifiedState, saveNotifiedState } from "../notifications/state.js";
import type { AniListConfig } from "../../config.js";
import type { Logger } from "../../registry.js";

export interface AnimeToWatch {
  mediaId: number;
  status: string;
  progress: number;
  /** Episodes available to download (aired or total for completed shows). */
  episodes: number;
  /** AniSaturn anime URL without the trailing `/ep-N`. */
  episodeBase: string;
  link: string[];
  nextEpisode: NextEpisode | null;
}

export type ToWatch = Record<string, AnimeToWatch>;

export interface AniListAuthStatus {
  configured: boolean;
  tokenSource: "runtime" | "env" | "none";
  tokenPreview: string;
  clientId: string;
  clientSecretConfigured: boolean;
  redirectUri: string;
  authorizeUrl: string;
}

interface Candidate {
  entry: AniListEntry;
  title: string;
  waiting: boolean;
  nextEpisode: NextEpisode | null;
}

export default class AnilistManager {
  #client: AniListClient | null = null;
  #clientToken = "";
  #log: Logger = console;

  api = "https://graphql.anilist.co";
  clientId = "";
  clientSecret = "";
  redirectUri = "";
  accessToken = "";

  /** Called by the loader once the configuration is available. */
  configure(anilist: Partial<AniListConfig>, log: Logger = console): this {
    Object.assign(this, anilist);
    this.#log = log;
    // Rebuild lazily with the new token/API on the next request.
    this.#client = null;
    this.#clientToken = "";
    return this;
  }

  get client(): AniListClient {
    const token = runtimeAniListToken() || this.accessToken;
    if (!this.#client || this.#clientToken !== token) {
      this.#clientToken = token;
      this.#client = createAniListClient({ api: this.api, accessToken: token });
    }
    return this.#client;
  }

  /** Token state for the Debug screen; never returns the token itself. */
  private authStatus(): AniListAuthStatus {
    const runtime = runtimeAniListToken();
    const token = runtime || this.accessToken;
    return {
      configured: Boolean(token),
      tokenSource: runtime ? "runtime" : this.accessToken ? "env" : "none",
      tokenPreview: previewAniListToken(token),
      clientId: this.clientId,
      clientSecretConfigured: Boolean(this.clientSecret),
      redirectUri: this.redirectUri,
      authorizeUrl: anilistTokenAuthorizeUrl(this.clientId, this.redirectUri),
    };
  }

  status = route("/anilist/status", ["GET"])(async () => this.authStatus());

  /** Save a pasted token, or exchange an OAuth code / redirect URL. */
  updateConfig = route("/anilist/config", ["PUT"])(async req => {
    const body: unknown = req.body;
    const payload =
      body && typeof body === "object" ? (body as Record<string, unknown>) : {};
    const tokenValue = typeof payload.token === "string" ? payload.token : "";
    const codeValue = typeof payload.code === "string" ? payload.code : "";
    if (!tokenValue.trim() && !codeValue.trim()) {
      throw Object.assign(new Error("Inserisci un token o un codice AniList."), {
        status: 400,
      });
    }

    const oauth = {
      clientId: this.clientId,
      clientSecret: this.clientSecret,
      redirectUri: this.redirectUri,
    };

    let token = "";
    if (codeValue.trim()) {
      token = await exchangeAniListCode(codeValue, oauth);
    } else {
      const parsed = parseAniListCredential(tokenValue);
      token = parsed.token ?? "";
      if (!token && parsed.code) {
        token = await exchangeAniListCode(parsed.code, oauth);
      }
    }
    if (!token) {
      throw Object.assign(new Error("Token AniList non valido."), { status: 400 });
    }

    saveAniListToken(token);
    this.#client = null;
    this.#clientToken = "";

    // Do not make the Debug screen wait on AniList for the status response, but
    // tell the user whether the new token is actually accepted.
    let verified = true;
    let verifyError = "";
    try {
      await createAniListClient({ api: this.api, accessToken: token }).validate();
    } catch (error) {
      verified = false;
      verifyError = error instanceof Error ? error.message : String(error);
    }

    return { ...this.authStatus(), verified, verifyError };
  });

  /** Go back to the token in server/.env. */
  clearConfig = route("/anilist/config", ["DELETE"])(async () => {
    clearAniListToken();
    this.#client = null;
    this.#clientToken = "";
    return this.authStatus();
  });

  getAnime = route("/get_anime", ["GET"])(async (): Promise<ToWatch> => {
    const tracked = await this.client.trackedAnime();

    const candidates: Candidate[] = tracked
      .filter((entry) => Boolean(entry.media.title.english || entry.media.title.romaji))
      .map((entry) => {
        const title = (entry.media.title.english || entry.media.title.romaji) as string;
        return { entry, title, ...nextEpisodeState(entry.media, entry.progress) };
      });

    const links = await Promise.all(
      candidates.map(async ({ entry, title, waiting }) => {
        if (waiting) return [];
        try {
          return (await nextEpisodeLink(title, entry.progress, entry.media.startDate?.year)) as string[];
        } catch (error) {
          const err = error as { message?: string };
          this.#log.warn?.(`[anilist] ${title}: ${err?.message ?? error}`);
          return [];
        }
      }),
    );

    const toWatch: ToWatch = {};
    candidates.forEach(({ entry, title, nextEpisode }, index) => {
      const link = links[index] ?? [];
      const episodeBase = link[0]?.replace(/\/ep-\d+\/?$/, "") ?? "";
      const total = Number(entry.media.episodes ?? 0);
      const next = Number(entry.media.nextAiringEpisode?.episode ?? 0);
      const lastAired = next > 1 ? next - 1 : 0;
      const episodes =
        lastAired > 0
          ? Math.min(total > 0 ? total : lastAired, lastAired)
          : total > 0
            ? total
            : Math.max(1, entry.progress + 1);

      toWatch[title] = {
        mediaId: entry.media.id,
        status: entry.status,
        progress: entry.progress,
        episodes,
        episodeBase,
        link,
        nextEpisode,
      };
    });

    return toWatch;
  });

  markWatched = route("/anime/watched", ["POST"])(async req => {
    const body: unknown = req.body;
    const payload =
      body && typeof body === "object" ? (body as Record<string, unknown>) : {};
    const mediaId = Number(payload.mediaId);
    const progress = Number(payload.progress);
    const status =
      payload.status === undefined || payload.status === "CURRENT"
        ? "CURRENT"
        : payload.status === "REPEATING"
          ? "REPEATING"
          : null;

    if (
      !Number.isInteger(mediaId) ||
      mediaId <= 0 ||
      !Number.isInteger(progress) ||
      progress < 0 ||
      status === null
    ) {
      throw Object.assign(
        new Error(
          "mediaId must be a positive integer, progress a non-negative integer and status CURRENT or REPEATING.",
        ),
        { status: 400 },
      );
    }

    await this.client.saveProgress(mediaId, progress, status);
    return { mediaId, progress, status };
  });

  /** Put an anime in AniList's rewatching status, starting from `progress`. */
  rewatch = route("/anime/rewatch", ["POST"])(async req => {
    const body: unknown = req.body;
    const payload =
      body && typeof body === "object" ? (body as Record<string, unknown>) : {};
    const mediaId = Number(payload.mediaId);
    const progress = Number(payload.progress);

    if (!Number.isInteger(mediaId) || mediaId <= 0 || !Number.isInteger(progress) || progress < 0) {
      throw Object.assign(
        new Error("mediaId must be a positive integer and progress a non-negative integer."),
        { status: 400 },
      );
    }

    await this.client.saveProgress(mediaId, progress, "REPEATING");
    return { mediaId, progress, status: "REPEATING" };
  });

  /**
   * Hourly check: when AniList moves past an episode, broadcast it to every
   * subscribed client. The first sighting of a media is recorded silently so a
   * fresh install does not replay the whole backlog.
   */
  checkAiring = scheduledTask(60 * 60 * 1000)(async () => this.runAiringCheck());

  /** Debug panel button: run the same check immediately. */
  checkNow = route("/notifications/check", ["POST"])(async () => this.runAiringCheck());

  async runAiringCheck(): Promise<{ notified: number }> {
    const tracked = await this.client.trackedAnime();
    const state = await loadNotifiedState();
    const now = Date.now();
    let changed = false;
    let notified = 0;

    for (const entry of tracked) {
      const next = entry.media.nextAiringEpisode;
      const nextEpisode = Number(next?.episode);
      if (!next || !Number.isFinite(nextEpisode) || nextEpisode <= 0) continue;

      const mediaId = entry.media.id;
      const known = Object.prototype.hasOwnProperty.call(state, mediaId);
      const last = state[mediaId] ?? 0;
      const aired = computeAiredEpisode(last, nextEpisode, next.airingAt, now);
      if (aired <= last) continue;

      if (!known) {
        state[mediaId] = aired;
        changed = true;
        continue;
      }

      const title =
        entry.media.title.english ||
        entry.media.title.romaji ||
        `Anime ${mediaId}`;

      for (let episode = last + 1; episode <= aired; episode += 1) {
        await broadcast({
          type: "episode-aired",
          title,
          body: `Episodio ${episode} disponibile`,
          mediaId,
          episode,
        });
        notified += 1;
      }

      state[mediaId] = aired;
      changed = true;
    }

    if (changed) await saveNotifiedState(state);
    if (notified > 0) {
      this.#log.info?.(`[notifications] ${notified} new episode(s) broadcast`);
    }
    return { notified };
  }
}
