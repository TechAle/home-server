import { test } from "node:test";
import assert from "node:assert/strict";
import {
  anilistAuthorizeUrl,
  anilistTokenAuthorizeUrl,
  consumeOAuthState,
  createOAuthState,
  exchangeAniListCode,
  parseAniListCredential,
  resetOAuthStateForTests,
} from "../src/services/anilist/oauth.js";

test("parseAniListCredential accepts a JWT token, a Bearer header and redirect URLs", () => {
  assert.deepEqual(parseAniListCredential("a.b.c"), { token: "a.b.c" });
  assert.deepEqual(parseAniListCredential("Bearer a.b.c"), { token: "a.b.c" });
  assert.deepEqual(
    parseAniListCredential("http://localhost:8000/#access_token=a.b.c&token_type=Bearer"),
    { token: "a.b.c" },
  );
  assert.deepEqual(
    parseAniListCredential("http://localhost:8000/?code=abc123&state=xyz"),
    { code: "abc123" },
  );
  assert.deepEqual(parseAniListCredential("  abc123  "), { code: "abc123" });
});

test("parseAniListCredential rejects empty input", () => {
  assert.throws(
    () => parseAniListCredential("   "),
    (error: { status?: number }) => error.status === 400,
  );
});

test("anilistAuthorizeUrl includes client id and redirect URI", () => {
  const url = new URL(anilistAuthorizeUrl("57427", "http://localhost:8000"));
  assert.equal(url.origin + url.pathname, "https://anilist.co/api/v2/oauth/authorize");
  assert.equal(url.searchParams.get("client_id"), "57427");
  assert.equal(url.searchParams.get("redirect_uri"), "http://localhost:8000");
  assert.equal(url.searchParams.get("response_type"), "code");
  assert.equal(anilistAuthorizeUrl("", "http://localhost:8000"), "");
});

test("OAuth states are one-time and expire", () => {
  resetOAuthStateForTests();
  const state = createOAuthState(1_000);
  assert.equal(consumeOAuthState(state, 2_000), true);
  assert.equal(consumeOAuthState(state, 2_000), false, "already used");
  const expired = createOAuthState(1_000);
  assert.equal(consumeOAuthState(expired, 1_000 + 11 * 60 * 1000), false);
});

test("anilistAuthorizeUrl includes the state", () => {
  const url = new URL(anilistAuthorizeUrl("57427", "https://example.com/cb", "state-1"));
  assert.equal(url.searchParams.get("response_type"), "code");
  assert.equal(url.searchParams.get("state"), "state-1");
});

test("anilistTokenAuthorizeUrl uses the implicit grant without redirect_uri", () => {
  const url = new URL(anilistTokenAuthorizeUrl("57427"));
  assert.equal(url.searchParams.get("response_type"), "token");
  assert.equal(url.searchParams.get("client_id"), "57427");
  assert.equal(url.searchParams.get("redirect_uri"), null);
});

test("exchangeAniListCode posts the code and returns the token", async () => {
  let body: Record<string, unknown> | null = null;
  const fetchImpl = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    return {
      ok: true,
      status: 200,
      json: async () => ({ access_token: "a.b.c", token_type: "Bearer" }),
    };
  }) as unknown as typeof fetch;

  const token = await exchangeAniListCode("the-code", {
    clientId: "57427",
    clientSecret: "secret",
    redirectUri: "http://localhost:8000",
    fetchImpl,
  });

  assert.equal(token, "a.b.c");
  assert.deepEqual(body, {
    grant_type: "authorization_code",
    client_id: "57427",
    client_secret: "secret",
    redirect_uri: "http://localhost:8000",
    code: "the-code",
  });
});

test("exchangeAniListCode surfaces OAuth errors", async () => {
  const fetchImpl = (async () => ({
    ok: false,
    status: 400,
    json: async () => ({ error: "invalid_grant", error_description: "Invalid code" }),
  })) as unknown as typeof fetch;

  await assert.rejects(
    exchangeAniListCode("bad-code", {
      clientId: "57427",
      clientSecret: "secret",
      redirectUri: "http://localhost:8000",
      fetchImpl,
    }),
    (error: { status?: number; message?: string }) =>
      error.status === 400 && /Invalid code/.test(error.message ?? ""),
  );
});
