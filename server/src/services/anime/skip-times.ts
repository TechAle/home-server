/**
 * AniSkip lookup: community OP/ED/recap timestamps.
 *
 * The API needs the episode length to pick the submission for the right
 * release; the client passes the duration read from the local file.
 */
export interface SkipInterval {
  start: number;
  end: number;
}

export interface SkipTimes {
  found: boolean;
  intro?: SkipInterval;
  outro?: SkipInterval;
  recap?: SkipInterval;
  /** Length of the episode used by the selected AniSkip submission. */
  episodeLength?: number;
  fetchedAt: string;
  source: "aniskip";
}

interface AniSkipInterval {
  startTime?: number;
  endTime?: number;
}

interface AniSkipResult {
  interval?: AniSkipInterval;
  skipType?: string;
  episodeLength?: number;
}

interface AniSkipResponse {
  found?: boolean;
  results?: AniSkipResult[];
}

const OK_TTL_MS = 24 * 60 * 60 * 1000;
const MISSING_TTL_MS = 60 * 60 * 1000;

const cache = new Map<string, { expires: number; value: SkipTimes }>();
const MAX_CACHE_ENTRIES = 500;

function remember(
  key: string,
  expires: number,
  value: SkipTimes,
  now: number,
): void {
  if (cache.size >= MAX_CACHE_ENTRIES) {
    for (const [storedKey, entry] of cache) {
      if (entry.expires <= now) cache.delete(storedKey);
    }
    while (cache.size >= MAX_CACHE_ENTRIES) {
      const oldest = cache.keys().next().value;
      if (oldest === undefined) break;
      cache.delete(oldest);
    }
  }
  cache.set(key, {expires, value});
}

function intervalOf(result: AniSkipResult | undefined): SkipInterval | undefined {
  const start = Number(result?.interval?.startTime);
  const end = Number(result?.interval?.endTime);
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start) {
    return undefined;
  }
  return { start, end };
}

/** Prefer the submission whose episode length is closest to the local file. */
function bestResult(
  results: AniSkipResult[],
  skipType: string,
  duration: number,
): AniSkipResult | undefined {
  return results
    .filter(result => result.skipType === skipType)
    .sort((a, b) => {
      const aLength = Number.isFinite(a.episodeLength) ? Number(a.episodeLength) : duration;
      const bLength = Number.isFinite(b.episodeLength) ? Number(b.episodeLength) : duration;
      return Math.abs(aLength - duration) - Math.abs(bLength - duration);
    })[0];
}

export async function fetchSkipTimes(
  malId: number,
  episode: number,
  duration: number,
  {
    fetchImpl = globalThis.fetch,
    now = Date.now(),
    cacheEnabled = true,
  }: {
    fetchImpl?: typeof fetch;
    now?: number;
    cacheEnabled?: boolean;
  } = {},
): Promise<SkipTimes> {
  const length = Math.round(duration);
  const key = `${malId}:${episode}:${length}`;

  if (cacheEnabled) {
    const hit = cache.get(key);
    if (hit && hit.expires > now) return hit.value;
  }

  const url = new URL(`https://api.aniskip.com/v2/skip-times/${malId}/${episode}`);
  for (const type of ["op", "ed", "mixed-op", "mixed-ed", "recap"]) {
    url.searchParams.append("types[]", type);
  }
  url.searchParams.set("episodeLength", String(length));

  let response: Response;
  try {
    response = await fetchImpl(url, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(10_000),
    });
  } catch (error) {
    throw Object.assign(
      new Error(`AniSkip: ${(error as Error | null)?.message ?? "fetch failed"}`),
      { status: 502 },
    );
  }

  const fetchedAt = new Date(now).toISOString();

  if (response.status === 404) {
    const missing: SkipTimes = { found: false, fetchedAt, source: "aniskip" };
    remember(key, now + MISSING_TTL_MS, missing, now);
    return missing;
  }

  if (!response.ok) {
    throw Object.assign(new Error(`AniSkip answered ${response.status}.`), {
      status: 502,
    });
  }

  const body = (await response.json().catch(() => null)) as AniSkipResponse | null;
  const results = Array.isArray(body?.results) ? body.results : [];
  const intro = intervalOf(bestResult(results, "op", length));
  const outro = intervalOf(bestResult(results, "ed", length));
  const recap = intervalOf(bestResult(results, "recap", length));

  const value: SkipTimes = {
    found: Boolean(intro || outro || recap),
    fetchedAt,
    source: "aniskip",
  };
  if (intro) value.intro = intro;
  if (outro) value.outro = outro;
  if (recap) value.recap = recap;

  const selected =
    bestResult(results, "op", length) ??
    bestResult(results, "ed", length) ??
    bestResult(results, "recap", length);
  const episodeLength = Number(selected?.episodeLength);
  if (Number.isFinite(episodeLength) && episodeLength > 0) {
    value.episodeLength = episodeLength;
  }

  remember(key, now + (value.found ? OK_TTL_MS : MISSING_TTL_MS), value, now);
  return value;
}

/** Test helper. */
export function resetSkipTimesCacheForTests(): void {
  cache.clear();
}
