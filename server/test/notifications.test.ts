import { test } from "node:test";
import assert from "node:assert/strict";
import { computeAiredEpisode } from "../src/services/notifications/airing.js";
import {
  broadcast,
  recentNotifications,
  subscribe,
  subscriberCount,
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

test("broadcast sends the notification to subscribers and keeps it for late joiners", () => {
  const received: unknown[] = [];
  const unsubscribe = subscribe(payload => received.push(payload));

  assert.equal(subscriberCount(), 1);
  const notification = broadcast({
    type: "episode-aired",
    title: "Haikyuu!!",
    body: "Episodio 17 disponibile",
    mediaId: 20464,
    episode: 17,
  });

  assert.equal(received.length, 1);
  assert.deepEqual(
    (received[0] as { type: string; notification: { id: string } }).type,
    "notification",
  );
  assert.equal(
    (received[0] as { notification: { id: string } }).notification.id,
    notification.id,
  );
  assert.equal(recentNotifications()[0]?.id, notification.id);

  unsubscribe();
  assert.equal(subscriberCount(), 0);
});
