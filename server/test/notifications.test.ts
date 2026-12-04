import { test } from "node:test";
import assert from "node:assert/strict";
import { computeAiredEpisode } from "../src/services/notifications/airing.js";
import {
  broadcast,
  notificationStatus,
  resetNotificationsForTests,
} from "../src/services/notifications/hub.js";
import { encodeNtfyHeader } from "../src/services/notifications/ntfy.js";

const now = Date.UTC(2026, 11, 1, 12, 0, 0);

test("computeAiredEpisode keeps the last notified episode while the next is in the future", () => {
  assert.equal(computeAiredEpisode(5, 6, (now + 60_000) / 1000, now), 5);
  assert.equal(computeAiredEpisode(5, 6, null, now), 5);
});

test("computeAiredEpisode marks the next episode once its airing time passed", () => {
  assert.equal(computeAiredEpisode(5, 6, (now - 1) / 1000, now), 6);
});

test("computeAiredEpisode catches up on episodes AniList already moved past", () => {
  assert.equal(computeAiredEpisode(5, 8, null, now), 7);
  assert.equal(computeAiredEpisode(0, 2, null, now), 1);
  assert.equal(computeAiredEpisode(0, 1, null, now), 0);
});

test("encodeNtfyHeader keeps ASCII titles and RFC 2047-encodes the rest", () => {
  assert.equal(encodeNtfyHeader("Haikyuu!!"), "Haikyuu!!");

  const encoded = encodeNtfyHeader("Kōkyō Shihen ★");
  assert.match(encoded, /^=\?UTF-8\?B\?/);

  const decoded = encoded
    .split(" ")
    .map(word =>
      Buffer.from(
        word.replace(/^=\?UTF-8\?B\?/, "").replace(/\?=$/, ""),
        "base64",
      ).toString("utf8"),
    )
    .join("");
  assert.equal(decoded, "Kōkyō Shihen ★");
});

test("broadcast keeps the notification for the debug screen even without ntfy", async () => {
  delete process.env.NTFY_TOPIC;
  resetNotificationsForTests();

  const notification = await broadcast({
    type: "episode-aired",
    title: "Haikyuu!!",
    body: "Episodio 17 disponibile",
    mediaId: 20464,
    episode: 17,
    createdAt: "2026-12-01T10:00:00.000Z",
  });

  const status = notificationStatus();
  assert.equal(status.configured, false);
  assert.equal(status.recent[0]?.id, notification.id);
  assert.equal(status.lastError, "ntfy non configurato");
});
