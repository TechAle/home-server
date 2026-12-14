/**
 * AnilistManager — the service adapter the loader discovers: it owns the
 * configuration and the `/get_anime` route. The moving parts live outside
 * `executables/` so the loader never instantiates them.
 *
 * Output shape:
 *   { [animeTitle]: { mediaId, status, progress, episodes, episodeBase, link, nextEpisode } }
 */
import { route, scheduledTask } from "../../rules.js";
import type { Request } from "express";
import { createAniListClient, type AniListClient, type AniListEntry } from "../anilist/client.js";
import { episodeBaseFrom, nextEpisodeLink } from "../anilist/resolvers.js";
import { nextEpisodeState, type NextEpisode } from "../anilist/next-episode.js";
import {
  anilistAuthorizeUrl,
  anilistTokenAuthorizeUrl,
  consumeOAuthState,
  createOAuthState,
  exchangeAniListCode,
  parseAniListCredential,
} from "../anilist/oauth.js";
import {
  clearAniListToken,
  previewAniListToken,
  runtimeAniListToken,
  runtimeAniListTokenUpdatedAt,
  saveAniListToken,
} from "../anilist/token.js";
import { broadcast } from "../notifications/hub.js";
import { computeAiredEpisode } from "../notifications/airing.js";
import { loadNotifiedState, saveNotifiedState } from "../notifications/state.js";
import type { AniListConfig } from "../../config.js";
import type { Logger } from "../../registry.js";

export interface AnimeToWatch {
  mediaId: number;
  idMal: number | null;
  status: string;
  progress: number;
  /** AniList release year, used to tell seasons apart. */
  year: number | null;
  /** Episodes available to download (aired or total for completed shows). */
  episodes: number;
  /** Episode source anime URL without the episode part. */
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
  tokenUpdatedAt: string | null;
}

interface Candidate {
  entry: AniListEntry;
  title: string;
  waiting: boolean;
  nextEpisode: NextEpisode | null;
}

function escapeHtml(value: string): string {
  return value.replace(
    /[&<>"']/g,
    character =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[character] ?? character,
  );
}

/** Minimal page shown in the browser after AniList redirects back. */
function oauthPage(title: string, message: string, ok: boolean): string {
  const accent = ok ? "#18a058" : "#e5484d";
  return `<!doctype html>
<html lang="it">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)}</title>
  <style>
    body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #f4f8fd; color: #0d1b2a; font: 16px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
    main { max-width: 520px; margin: 24px; padding: 28px; background: #fff; border: 1px solid #e3eaf2; border-radius: 16px; box-shadow: 0 8px 24px rgba(13,27,42,.08); }
    h1 { margin: 0 0 10px; font-size: 22px; color: ${accent}; }
    p { margin: 0; color: #3d4f63; }
    .hint { margin-top: 16px; font-size: 13px; color: #6b7c90; }
  </style>
</head>
<body>
  <main>
    <h1>${escapeHtml(title)}</h1>
    <p>${escapeHtml(message)}</p>
    <p class="hint">Puoi chiudere questa scheda e tornare all’app Home Server.</p>
  </main>
</body>
</html>`;
}

function isLocalHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return (
    host === "127.0.0.1" ||
    host === "localhost" ||
    host === "::1" ||
    host === "[::1]" ||
    host === "10.0.2.2"
  );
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
  localAnilist: Partial<AniListConfig> | null = null;

  /** Called by the loader once the configuration is available. */
  configure(
    anilist: Partial<AniListConfig>,
    log: Logger = console,
    local: Partial<AniListConfig> | null = null,
  ): this {
    Object.assign(this, anilist);
    this.localAnilist = local;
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

  /** The local app for localhost requests, the public app otherwise. */
  private profileFor(req?: Request): {
    api: string;
    accessToken: string;
    clientId: string;
    clientSecret: string;
    redirectUri: string;
  } {
    const local = this.localAnilist;
    if (!local || !req || !isLocalHost(req.hostname)) {
      return {
        api: this.api,
        accessToken: this.accessToken,
        clientId: this.clientId,
        clientSecret: this.clientSecret,
        redirectUri: this.redirectUri,
      };
    }
    return {
      api: local.api ?? this.api,
      accessToken: local.accessToken ?? this.accessToken,
      clientId: local.clientId ?? this.clientId,
      clientSecret: local.clientSecret ?? this.clientSecret,
      redirectUri: local.redirectUri ?? this.redirectUri,
    };
  }

  /** Token state for the Debug screen; never returns the token itself. */
  private authStatus(req?: Request): AniListAuthStatus {
    const profile = this.profileFor(req);
    const runtime = runtimeAniListToken();
    const token = runtime || this.accessToken;
    return {
      configured: Boolean(token),
      tokenSource: runtime ? "runtime" : this.accessToken ? "env" : "none",
      tokenPreview: previewAniListToken(token),
      clientId: profile.clientId,
      clientSecretConfigured: Boolean(profile.clientSecret),
      redirectUri: profile.redirectUri,
      authorizeUrl: anilistTokenAuthorizeUrl(profile.clientId),
      tokenUpdatedAt: runtimeAniListTokenUpdatedAt(),
    };
  }

  status = route("/anilist/status", ["GET"])(async (req) => this.authStatus(req));

  /** Starts the browser flow; the callback below saves the token automatically. */
  startOAuth = route("/anilist/oauth/start", ["POST"])(async (req) => {
    const profile = this.profileFor(req);
    if (!profile.clientId.trim() || !profile.redirectUri.trim()) {
      throw Object.assign(
        new Error("AniList OAuth non configurato: servono clientId e redirectUri."),
        { status: 400 },
      );
    }
    if (!profile.clientSecret.trim()) {
      throw Object.assign(
        new Error("ANILIST_CLIENT_SECRET mancante: impossibile completare l’OAuth."),
        { status: 400 },
      );
    }
    const state = createOAuthState();
    return {
      authorizeUrl: anilistAuthorizeUrl(profile.clientId, profile.redirectUri, state),
      redirectUri: profile.redirectUri,
    };
  });

  /**
   * Public callback: AniList redirects here with `?code=…`. The state is
   * one-time and the code is exchanged immediately, so it cannot expire.
   */
  oauthCallback = route("/anilist/oauth/callback", ["GET"])(async (req, res) => {
    const query = req.query;
    const code = typeof query.code === "string" ? query.code : "";
    const state = typeof query.state === "string" ? query.state : "";
    const oauthError = typeof query.error === "string" ? query.error : "";
    const description =
      typeof query.error_description === "string" ? query.error_description : "";

    if (oauthError) {
      res
        .status(400)
        .type("html")
        .send(
          oauthPage(
            "Autorizzazione negata",
            description || oauthError,
            false,
          ),
        );
      return;
    }

    if (!code || !consumeOAuthState(state)) {
      res
        .status(400)
        .type("html")
        .send(
          oauthPage(
            "Richiesta non valida",
            "Il link di autorizzazione è scaduto o è già stato usato. Riprova da Debug.",
            false,
          ),
        );
      return;
    }

    const profile = this.profileFor(req);
    try {
      const token = await exchangeAniListCode(code, {
        clientId: profile.clientId,
        clientSecret: profile.clientSecret,
        redirectUri: profile.redirectUri,
      });
      saveAniListToken(token);
      this.#client = null;
      this.#clientToken = "";

      let verified = true;
      let verifyError = "";
      try {
        await createAniListClient({ api: this.api, accessToken: token }).validate();
      } catch (error) {
        verified = false;
        verifyError = error instanceof Error ? error.message : String(error);
      }

      res
        .type("html")
        .send(
          oauthPage(
            verified ? "AniList collegato" : "Token AniList salvato",
            verified
              ? "Autorizzazione completata. Il token è già attivo."
              : `Token salvato ma non verificato: ${verifyError}`,
            verified,
          ),
        );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      res
        .status(400)
        .type("html")
        .send(oauthPage("Autorizzazione non riuscita", message, false));
    }
  });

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
      const episodeBase = episodeBaseFrom(link[0]);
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
        idMal: entry.media.idMal ?? null,
        status: entry.status,
        progress: entry.progress,
        year: entry.media.startDate?.year ?? null,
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
