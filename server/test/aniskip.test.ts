import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import {
  fetchSkipTimes,
  resetSkipTimesCacheForTests,
} from "../src/services/anime/skip-times.js";

beforeEach(() => resetSkipTimesCacheForTests());

function fakeFetch(body: unknown, status = 200): typeof fetch {
  return (async () => ({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  })) as unknown as typeof fetch;
}

test("fetchSkipTimes picks the submission closest to the local duration", async () => {
  const result = await fetchSkipTimes(40591, 1, 1512, {
    fetchImpl: fakeFetch({
      found: true,
      results: [
        {
          skipType: "op",
          episodeLength: 1400,
          interval: { startTime: 10, endTime: 100 },
        },
        {
          skipType: "op",
          episodeLength: 1512,
          interval: { startTime: 1421.8, endTime: 1512 },
        },
        {
          skipType: "ed",
          episodeLength: 1512,
          interval: { startTime: 1421.8, endTime: 1512 },
        },
        {
          skipType: "recap",
          episodeLength: 1512,
          interval: { startTime: 0, endTime: 42 },
        },
      ],
    }),
  });

  assert.equal(result.found, true);
  assert.deepEqual(result.intro, { start: 1421.8, end: 1512 });
  assert.deepEqual(result.outro, { start: 1421.8, end: 1512 });
  assert.deepEqual(result.recap, { start: 0, end: 42 });
  assert.equal(result.episodeLength, 1512);
});

test("fetchSkipTimes returns not found on 404", async () => {
  const result = await fetchSkipTimes(1, 1, 1440, {
    fetchImpl: fakeFetch({}, 404),
  });
  assert.equal(result.found, false);
  assert.equal(result.intro, undefined);
});

test("fetchSkipTimes ignores mixed and invalid intervals", async () => {
  const result = await fetchSkipTimes(1, 1, 1440, {
    fetchImpl: fakeFetch({
      found: true,
      results: [
        {
          skipType: "mixed-op",
          episodeLength: 1440,
          interval: { startTime: 100, endTime: 200 },
        },
        {
          skipType: "op",
          episodeLength: 1440,
          interval: { startTime: 200, endTime: 100 },
        },
      ],
    }),
  });
  assert.equal(result.found, false);
});
