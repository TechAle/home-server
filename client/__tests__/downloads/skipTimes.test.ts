import {
  refreshAllSkipTimes,
  refreshSkipTimes,
  resetSkipRefreshForTests,
  type SkipDeps,
} from '@/downloads/skipTimes';
import {useLocalDownloads} from '@/store/downloads';
import {whenHydrated} from '@/store/hydrate';
import type {AniSkipTimes} from '@/types/api';
import type {LocalDownload, LocalSkipData} from '@/types/downloads';

const KEY = 'ep-test-1';

const times: AniSkipTimes = {
  found: true,
  intro: {start: 5, end: 30},
  outro: {start: 1300, end: 1400},
  episodeLength: 1440,
  fetchedAt: '2026-12-06T00:00:00.000Z',
  source: 'aniskip',
};

const skip: LocalSkipData = {
  status: 'ok',
  intro: {start: 5, end: 30},
  outro: {start: 1300, end: 1400},
  duration: 1440,
};

const deps: jest.Mocked<SkipDeps> = {
  readDuration: jest.fn(),
  fetchTimes: jest.fn(),
  writeSkip: jest.fn(),
};

function makeJob(overrides: Partial<LocalDownload> = {}): LocalDownload {
  return {
    id: KEY,
    title: 'Mushoku Tensei',
    episode: 1,
    mediaId: 178789,
    malId: 39535,
    episodeBase: 'https://www.animesaturn.net/anime/mushoku-tensei',
    animeStatus: 'CURRENT',
    animeProgress: 0,
    filePath: '/tmp/downloads/ep-test-1.mp4',
    playUrl: 'file:///tmp/downloads/ep-test-1.mp4',
    status: 'done',
    bytes: 1024,
    total: 1024,
    createdAt: 1,
    ...overrides,
  };
}

function stored(id = KEY): LocalDownload | undefined {
  return useLocalDownloads.getState().jobs.find(job => job.id === id);
}

beforeAll(async () => {
  await whenHydrated(useLocalDownloads);
});

beforeEach(() => {
  for (const job of useLocalDownloads.getState().jobs) {
    useLocalDownloads.getState().removeJob(job.id);
  }
  jest.clearAllMocks();
  resetSkipRefreshForTests();
  deps.readDuration.mockResolvedValue(1440);
  deps.fetchTimes.mockResolvedValue(times);
  deps.writeSkip.mockImplementation((id, value) => {
    useLocalDownloads.getState().patchJob(id, {skip: value});
  });
});

test('reads the duration, fetches AniSkip and stores the result', async () => {
  useLocalDownloads.getState().addJob(makeJob());

  await refreshSkipTimes(KEY, deps);

  expect(deps.readDuration).toHaveBeenCalledWith(
    '/tmp/downloads/ep-test-1.mp4',
  );
  expect(deps.fetchTimes).toHaveBeenCalledWith({
    malId: 39535,
    episode: 1,
    duration: 1440,
    refresh: false,
  });
  expect(stored()?.skip).toEqual(
    expect.objectContaining({
      status: 'ok',
      intro: {start: 5, end: 30},
      duration: 1440,
    }),
  );
});

test('does not refetch when the skip data is already ok', async () => {
  useLocalDownloads.getState().addJob(makeJob({skip}));

  await refreshSkipTimes(KEY, deps);

  expect(deps.fetchTimes).not.toHaveBeenCalled();
});

test('force bypasses an already ok lookup', async () => {
  useLocalDownloads.getState().addJob(makeJob({skip}));

  await refreshSkipTimes(KEY, deps, {force: true});

  expect(deps.fetchTimes).toHaveBeenCalledWith(
    expect.objectContaining({refresh: true}),
  );
});

test('skips a job without a MAL id', async () => {
  useLocalDownloads.getState().addJob(makeJob({malId: null}));

  await refreshSkipTimes(KEY, deps);

  expect(deps.readDuration).not.toHaveBeenCalled();
  expect(deps.fetchTimes).not.toHaveBeenCalled();
});

test('skips a job that is not done', async () => {
  useLocalDownloads.getState().addJob(makeJob({status: 'queued'}));

  await refreshSkipTimes(KEY, deps);

  expect(deps.fetchTimes).not.toHaveBeenCalled();
});

test('stores an error when the local duration is unknown', async () => {
  deps.readDuration.mockResolvedValue(null);
  useLocalDownloads.getState().addJob(makeJob());

  await refreshSkipTimes(KEY, deps);

  expect(stored()?.skip).toEqual(
    expect.objectContaining({
      status: 'error',
      error: 'Durata del video non disponibile.',
    }),
  );
  expect(deps.fetchTimes).not.toHaveBeenCalled();
});

test('keeps the previous intervals when the lookup fails', async () => {
  deps.fetchTimes.mockRejectedValue(new Error('boom'));
  useLocalDownloads.getState().addJob(makeJob({skip}));

  await refreshSkipTimes(KEY, deps, {force: true});

  expect(stored()?.skip).toEqual(
    expect.objectContaining({
      status: 'error',
      error: 'boom',
      intro: {start: 5, end: 30},
    }),
  );
});

test('uses a player-reported duration without reading the file', async () => {
  useLocalDownloads.getState().addJob(makeJob());

  await refreshSkipTimes(KEY, deps, {duration: 720});

  expect(deps.readDuration).not.toHaveBeenCalled();
  expect(deps.fetchTimes).toHaveBeenCalledWith(
    expect.objectContaining({duration: 720}),
  );
});

test('a forced refresh waits for an in-flight lookup', async () => {
  let resolveFirst!: (value: AniSkipTimes) => void;
  const first = new Promise<AniSkipTimes>(resolve => {
    resolveFirst = resolve;
  });
  deps.fetchTimes
    .mockImplementationOnce(() => first)
    .mockResolvedValue(times);
  useLocalDownloads.getState().addJob(makeJob());

  const normal = refreshSkipTimes(KEY, deps);
  const forced = refreshSkipTimes(KEY, deps, {force: true});
  resolveFirst(times);
  await Promise.all([normal, forced]);

  expect(deps.fetchTimes).toHaveBeenCalledTimes(2);
  expect(deps.fetchTimes.mock.calls[0][0].refresh).toBe(false);
  expect(deps.fetchTimes.mock.calls[1][0].refresh).toBe(true);
});

test('refreshAllSkipTimes counts updated and skipped jobs', async () => {
  useLocalDownloads.getState().addJob(makeJob({id: 'a'}));
  useLocalDownloads.getState().addJob(makeJob({id: 'b', malId: null}));

  const result = await refreshAllSkipTimes(deps);

  expect(result).toEqual({
    done: 2,
    updated: 1,
    errors: 0,
    skipped: 1,
  });
  expect(stored('a')?.skip?.status).toBe('ok');
});
