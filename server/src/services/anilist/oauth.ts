/**
 * AniList OAuth — the authorization-code flow used by the Debug screen.
 *
 * The browser authorizes the app and comes back to the registered redirect URI
 * with `?code=…`; the server exchanges that code for an access token using the
 * client secret, so the secret never reaches the client app.
 */

import { randomBytes } from "node:crypto";

const AUTHORIZE_URL = "https://anilist.co/api/v2/oauth/authorize";
const TOKEN_URL = "https://anilist.co/api/v2/oauth/token";
const STATE_TTL_MS = 10 * 60 * 1000;

/** One-time OAuth states created by the authenticated Debug start route. */
const pendingStates = new Map<string, number>();

export function createOAuthState(now = Date.now()): string {
  for (const [state, expires] of pendingStates) {
    if (expires <= now) pendingStates.delete(state);
  }
  const state = randomBytes(24).toString("base64url");
  pendingStates.set(state, now + STATE_TTL_MS);
  return state;
}

/** Consume a state: it must exist, not be expired, and can be used only once. */
export function consumeOAuthState(state: string, now = Date.now()): boolean {
  const expires = pendingStates.get(state);
  if (!expires) return false;
  pendingStates.delete(state);
  return expires > now;
}

/** Test helper. */
export function resetOAuthStateForTests(): void {
  pendingStates.clear();
}

const TOKEN_PATTERN = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;

export interface AniListOAuthConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}

export interface ExchangeOptions extends AniListOAuthConfig {
  fetchImpl?: typeof fetch;
  tokenUrl?: string;
}

function httpError(message: string, status: number): Error & { status: number } {
  return Object.assign(new Error(message), { status });
}

/** Authorization-code URL; empty when the client id is missing. */
export function anilistAuthorizeUrl(
  clientId: string,
  redirectUri: string,
  state = "",
): string {
  return authorizeUrl(clientId, redirectUri, "code", state);
}

/**
 * Implicit-grant URL: AniList redirects with `#access_token=…`, which is much
 * friendlier when the user has to copy the URL by hand (codes expire quickly).
 * No `redirect_uri` here: AniList uses the one registered on the app and the
 * extra parameter makes it reject the implicit grant.
 */
export function anilistTokenAuthorizeUrl(clientId: string): string {
  if (!clientId.trim()) return "";
  const params = new URLSearchParams({
    client_id: clientId.trim(),
    response_type: "token",
  });
  return `${AUTHORIZE_URL}?${params.toString()}`;
}

function authorizeUrl(
  clientId: string,
  redirectUri: string,
  responseType: "code" | "token",
  state = "",
): string {
  if (!clientId.trim()) return "";
  const params = new URLSearchParams({
    client_id: clientId.trim(),
    response_type: responseType,
  });
  if (redirectUri.trim()) params.set("redirect_uri", redirectUri.trim());
  if (state) params.set("state", state);
  return `${AUTHORIZE_URL}?${params.toString()}`;
}

function queryParam(text: string, name: string): string {
  const match = new RegExp(`[?#&]${name}=([^&#\\s]+)`).exec(text);
  return match ? decodeURIComponent(match[1]) : "";
}

/**
 * Accepts a raw access token, a `Bearer …` header value, a full redirect URL
 * (`?code=` or `#access_token=`), or a bare authorization code.
 */
export function parseAniListCredential(raw: string): { token?: string; code?: string } {
  let value = raw.trim().replace(/^['"`]+|['"`]+$/g, "").trim();
  if (!value) {
    throw httpError("Inserisci un token o un codice AniList.", 400);
  }

  const tokenFromUrl = queryParam(value, "access_token");
  if (tokenFromUrl) return { token: tokenFromUrl };

  const codeFromUrl = queryParam(value, "code");
  if (codeFromUrl) return { code: codeFromUrl };

  if (/^bearer\s+/i.test(value)) {
    value = value.replace(/^bearer\s+/i, "").trim();
  }
  if (TOKEN_PATTERN.test(value)) return { token: value };
  return { code: value };
}

/** Exchange the browser's one-time code for a long-lived access token. */
export async function exchangeAniListCode(
  code: string,
  {
    clientId,
    clientSecret,
    redirectUri,
    fetchImpl = globalThis.fetch,
    tokenUrl = TOKEN_URL,
  }: ExchangeOptions,
): Promise<string> {
  const value = code.trim();
  if (!value) throw httpError("Codice AniList mancante.", 400);
  if (!clientId.trim() || !clientSecret.trim() || !redirectUri.trim()) {
    throw httpError(
      "OAuth AniList non configurato: servono clientId, clientSecret e redirectUri.",
      400,
    );
  }

  let response: Response;
  try {
    response = await fetchImpl(tokenUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        grant_type: "authorization_code",
        client_id: clientId.trim(),
        client_secret: clientSecret.trim(),
        redirect_uri: redirectUri.trim(),
        code: value,
      }),
      signal: AbortSignal.timeout(15_000),
    });
  } catch (error) {
    throw httpError(
      `AniList OAuth: ${(error as Error | null)?.message ?? "fetch failed"}`,
      502,
    );
  }

  const body = (await response.json().catch(() => null)) as
    | {
        access_token?: string;
        error?: string;
        message?: string;
        error_description?: string;
      }
    | null;

  if (!response.ok || !body?.access_token) {
    const message =
      body?.error_description ?? body?.message ?? body?.error ?? `HTTP ${response.status}`;
    throw httpError(
      `AniList OAuth: ${message}`,
      response.status === 400 || response.status === 401 ? 400 : 502,
    );
  }

  if (!TOKEN_PATTERN.test(body.access_token)) {
    throw httpError("AniList ha restituito un token non valido.", 502);
  }
  return body.access_token;
}
