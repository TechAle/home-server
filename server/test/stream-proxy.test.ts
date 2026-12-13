import assert from "node:assert/strict";
import test from "node:test";
import {
  getStream,
  registerStream,
} from "../src/services/anime/stream-proxy.js";

const source = {
  url: "https://au-d1-01.vix-content.net/download/1/ae/1080p.mp4?token=a",
  headers: { Referer: "https://vixcloud.cc/" },
};

test("registerStream returns a fresh id for the media", () => {
  const first = registerStream(source, 0);
  const second = registerStream(source, 0);
  assert.notEqual(first, second);
  assert.deepEqual(getStream(first, 1), source);
});

test("streams expire after the TTL", () => {
  const id = registerStream(source, 0);
  const ttl = 6 * 60 * 60 * 1000;
  assert.ok(getStream(id, ttl - 1));
  assert.equal(getStream(id, ttl + 1), null);
});

test("unknown ids return null", () => {
  assert.equal(getStream("missing", 0), null);
});
