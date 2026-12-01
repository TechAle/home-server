import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { computeAiredEpisode } from "../src/services/notifications/airing.js";
import { configureHistoryPath } from "../src/services/notifications/history.js";
import {
  broadcast,
  getRecentNotifications,
  pollNotifications,
  resetNotificationsForTests,
} from "../src/services/notifications/hub.js";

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

test("broadcast persists notifications and poll returns the ones since a timestamp", async () => {
  const directory = await mkdtemp(join(tmpdir(), "home-server-notifications-"));
  configureHistoryPath(join(directory, "history.json"));
  resetNotificationsForTests();

  const first = await broadcast({
    type: "episode-aired",
    title: "Haikyuu!!",
    body: "Episodio 17 disponibile",
    mediaId: 20464,
    episode: 17,
    createdAt: "2026-12-01T10:00:00.000Z",
  });
  const second = await broadcast({
    type: "test",
    title: "Notifica di test",
    body: "ciao",
    createdAt: "2026-12-01T10:01:00.000Z",
  });

  const recent = await getRecentNotifications();
  assert.deepEqual(recent.map(item => item.id), [second.id, first.id]);

  const sinceFirst = await pollNotifications(first.createdAt);
  assert.deepEqual(sinceFirst.map(item => item.id), [second.id, first.id]);

  const sinceSecond = await pollNotifications(second.createdAt);
  assert.deepEqual(sinceSecond.map(item => item.id), [second.id]);

  // A restart reloads the file.
  resetNotificationsForTests();
  const reloaded = await getRecentNotifications();
  assert.deepEqual(reloaded.map(item => item.id), [second.id, first.id]);

  await rm(directory, { recursive: true, force: true });
});
