import { test } from "node:test";
import assert from "node:assert/strict";
import {
  assertAnimeUnityPage,
  createAnimeUnityResolver,
  extractDownloadUrl,
  extractPlaylistUrl,
  parseAnimeUnityPage,
} from "../src/services/anime/animeunity.js";
import { episodeBaseFrom } from "../src/services/anilist/resolvers.js";

const props = {
  anime: { id: 7772, slug: "blue-box-2", title: "Blue Box 2" },
  episode: {
    id: 90080,
    number: "10",
    videos: [{ id: 112679, language: "jpn", scws_id: 803903 }],
  },
  video: { id: 112679, language: "jpn", scws_id: 803903 },
  embedUrl:
    "https://vixcloud.cc/embed/803903?token=abc&expires=1802379600&canPlayFHD=1&skin=animeunity2",
};

const pageHtml = `<div data-page="${JSON.stringify({ props }).replace(/"/g, "&quot;")}"></div>`;

test("parses the Inertia page props", () => {
  const parsed = parseAnimeUnityPage(pageHtml);
  assert.equal(parsed.anime.id, 7772);
  assert.equal(parsed.episode.number, "10");
  assert.equal(parsed.video.scws_id, 803903);
  assert.match(parsed.embedUrl, /^https:\/\/vixcloud\.cc\/embed\/803903/);
});

test("rejects a page without player data", () => {
  assert.throws(() => parseAnimeUnityPage("<html></html>"), /page data not found/);
  assert.throws(
    () => parseAnimeUnityPage(`<div data-page="${JSON.stringify({ props: {} }).replace(/"/g, "&quot;")}"></div>`),
    /no player/,
  );
});

test("extracts the signed MP4 from the VixCloud embed", () => {
  const url =
    "https://au-d1-01.vix-content.net/download/1/e/66/x/1080p.mp4?token=t&expires=1&filename=x.mp4";
  assert.equal(
    extractDownloadUrl(`<script>window.downloadUrl = '${url}';</script>`),
    url,
  );
  assert.equal(extractDownloadUrl("<html>no download</html>"), null);
});

test("builds the HLS playlist from the active VixCloud stream", () => {
  const html = `
    <script>
      window.streams = [
        {"name":"Server1","active":false,"url":"https:\\/\\/vixcloud.cc\\/playlist\\/328381?ab=1"},
        {"name":"Server2","active":true,"url":"https:\\/\\/vixcloud.cc\\/playlist\\/328381?ub=1"}
      ];
      window.masterPlaylist = {
        params: { 'token': 'tok123', 'expires': '1802385907', 'asn': '' },
        url: 'https://vixcloud.cc/playlist/328381',
      }
      window.canPlayFHD = true
    </script>`;
  const playlist = extractPlaylistUrl(html);
  assert.ok(playlist);
  const url = new URL(playlist);
  assert.equal(url.hostname, "vixcloud.cc");
  assert.equal(url.pathname, "/playlist/328381");
  assert.equal(url.searchParams.get("ub"), "1");
  assert.equal(url.searchParams.get("ab"), null);
  assert.equal(url.searchParams.get("token"), "tok123");
  assert.equal(url.searchParams.get("expires"), "1802385907");
  assert.equal(url.searchParams.get("h"), "1");
  assert.equal(url.searchParams.get("asn"), null);
});

test("rejects a playlist that is missing or on another host", () => {
  assert.equal(extractPlaylistUrl("<html>no player</html>"), null);
  assert.equal(
    extractPlaylistUrl(
      `<script>window.streams = [{"active":true,"url":"https://evil.example/playlist/1"}];</script>`,
    ),
    null,
  );
});

test("accepts AnimeUnity episode URLs and derives the anime base", () => {
  assert.equal(
    assertAnimeUnityPage("https://www.animeunity.to/anime/7772-blue-box-2/112679").pathname,
    "/anime/7772-blue-box-2/112679",
  );
  assert.throws(
    () => assertAnimeUnityPage("https://example.com/anime/7772"),
    /Only AnimeUnity/,
  );
  assert.equal(
    episodeBaseFrom("https://www.animeunity.to/anime/7772-blue-box-2/112679"),
    "https://www.animeunity.to/anime/7772-blue-box-2",
  );
  assert.equal(
    episodeBaseFrom("https://www.animesaturn.net/anime/frieren/ep-3"),
    "https://www.animesaturn.net/anime/frieren",
  );
});

test("finds the next episode and picks the jpn video", async () => {
  const fetchImpl = async (input: string | URL) => {
    const url = String(input);
    if (url.includes("/api/search")) {
      return {
        ok: true,
        status: 200,
        text: async () =>
          JSON.stringify({
            data: [{ id: 7772, slug: "blue-box-2", title: "Blue Box 2", year: 2026 }],
          }),
      };
    }
    if (url.includes("/api/anime/7772/episodes")) {
      return {
        ok: true,
        status: 200,
        text: async () =>
          JSON.stringify({
            episodes: [
              {
                id: 90080,
                number: "10",
                videos: [
                  { id: 112680, language: "ita", scws_id: 803904 },
                  { id: 112679, language: "jpn", scws_id: 803903 },
                ],
              },
            ],
          }),
      };
    }
    return { ok: false, status: 404, text: async () => "" };
  };

  const resolver = createAnimeUnityResolver({ fetchImpl, spacingMs: 0 });
  assert.deepEqual(await resolver.episodeLink("Blue Box 2", 9, 2026), [
    "https://www.animeunity.to/anime/7772-blue-box-2/112679",
  ]);
  assert.deepEqual(await resolver.episodeLink("Blue Box 2", 10, 2026), []);
});
