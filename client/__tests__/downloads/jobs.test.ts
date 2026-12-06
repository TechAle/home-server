import * as jobs from '@/downloads/jobs';
import {readPosition, savePosition} from '@/downloads/positions';
import {useLocalDownloads} from '@/store/downloads';
import {whenHydrated} from '@/store/hydrate';
import type {LocalDownload} from '@/types/downloads';

const KEY = 'ep-test-1';

const skip = {
  status: 'ok' as const,
  intro: {start: 5, end: 30},
  duration: 1440,
};

const deps = {
  removeFile: jest.fn(async () => {}),
  refreshSkip: jest.fn(),
};

function makeJob(overrides: Partial<LocalDownload> = {}): LocalDownload {
  return {
    id: KEY,
    title: 'Mushoku Tensei',
    episode: 1,
    mediaId: 178789,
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

function stored(): LocalDownload | undefined {
  return useLocalDownloads.getState().jobs.find(job => job.id === KEY);
}

beforeAll(async () => {
  await whenHydrated(useLocalDownloads);
});

beforeEach(() => {
  for (const job of useLocalDownloads.getState().jobs) {
    useLocalDownloads.getState().removeJob(job.id);
  }
  jest.clearAllMocks();
});

test('enqueueDownload adds a queued job and clears the old file data', () => {
  jobs.enqueueDownload(
    makeJob({
      status: 'error',
      bytes: 10,
      total: 20,
      error: 'old',
      playUrl: 'file:///old.mp4',
      skip,
    }),
  );

  expect(stored()).toEqual(
    expect.objectContaining({
      status: 'queued',
      bytes: 0,
      total: 0,
      error: undefined,
      playUrl: undefined,
      skip: undefined,
    }),
  );
});

test('retryDownload resets a done job to a clean queue', () => {
  useLocalDownloads.getState().addJob(makeJob({skip, error: 'old'}));

  jobs.retryDownload(KEY);

  expect(stored()).toEqual(
    expect.objectContaining({
      status: 'queued',
      bytes: 0,
      total: 0,
      error: undefined,
      playUrl: undefined,
      skip: undefined,
      filePath: '/tmp/downloads/ep-test-1.mp4',
      createdAt: 1,
    }),
  );
});

test('retryDownload ignores an unknown job', () => {
  expect(() => jobs.retryDownload('missing')).not.toThrow();
});

test('startDownload marks the job running and keeps a native byte count', () => {
  useLocalDownloads.getState().addJob(
    makeJob({
      status: 'queued',
      bytes: 200,
      total: 1000,
      playUrl: 'file:///old.mp4',
      skip,
      error: 'old',
    }),
  );

  jobs.startDownload(KEY, 1000);

  expect(stored()).toEqual(
    expect.objectContaining({
      status: 'downloading',
      bytes: 200,
      total: 1000,
      error: undefined,
      playUrl: undefined,
      skip: undefined,
    }),
  );
});

test('startDownload can reset the byte counter for a fresh desktop run', () => {
  useLocalDownloads.getState().addJob(
    makeJob({status: 'queued', bytes: 200, total: 1000}),
  );

  jobs.startDownload(KEY, undefined, true);

  expect(stored()).toEqual(
    expect.objectContaining({
      status: 'downloading',
      bytes: 0,
      total: 0,
    }),
  );
});

test('reportProgress updates bytes and keeps the last total', () => {
  useLocalDownloads.getState().addJob(
    makeJob({status: 'downloading', bytes: 0, total: 0}),
  );

  jobs.reportProgress(KEY, 100, 1000);
  expect(stored()).toEqual(
    expect.objectContaining({bytes: 100, total: 1000}),
  );

  jobs.reportProgress(KEY, 200, 0);
  expect(stored()).toEqual(
    expect.objectContaining({bytes: 200, total: 1000}),
  );
});

test('completeDownload marks done, derives the play URL and refreshes skip', () => {
  useLocalDownloads.getState().addJob(
    makeJob({status: 'downloading', filePath: '/tmp/downloads/ep-test-1.mp4'}),
  );

  jobs.completeDownload(
    KEY,
    {bytes: 100, total: 100, location: 'file:///tmp/other.mp4'},
    deps,
  );

  expect(stored()).toEqual(
    expect.objectContaining({
      status: 'done',
      bytes: 100,
      total: 100,
      filePath: '/tmp/other.mp4',
      playUrl: 'file:///tmp/other.mp4',
      error: undefined,
    }),
  );
  expect(deps.refreshSkip).toHaveBeenCalledWith(KEY);
});

test('completeDownload ignores an unknown job', () => {
  jobs.completeDownload('missing', {bytes: 1, total: 1}, deps);

  expect(deps.refreshSkip).not.toHaveBeenCalled();
});

test('failDownload clears the file data and removes the partial file', () => {
  useLocalDownloads.getState().addJob(
    makeJob({
      status: 'downloading',
      filePath: '/tmp/downloads/ep-test-1.mp4',
      playUrl: 'file:///tmp/downloads/ep-test-1.mp4',
      skip,
    }),
  );

  jobs.failDownload(KEY, new Error('boom'), deps);

  expect(stored()).toEqual(
    expect.objectContaining({
      status: 'error',
      error: 'boom',
      playUrl: undefined,
      skip: undefined,
    }),
  );
  expect(deps.removeFile).toHaveBeenCalledWith(
    '/tmp/downloads/ep-test-1.mp4',
  );
});

test('setDownloadSkip only applies to a completed job', () => {
  useLocalDownloads.getState().addJob(makeJob({status: 'queued', skip: undefined}));

  jobs.setDownloadSkip(KEY, skip);
  expect(stored()?.skip).toBeUndefined();

  useLocalDownloads.getState().addJob(makeJob({status: 'done', skip: undefined}));
  jobs.setDownloadSkip(KEY, skip);
  expect(stored()?.skip).toEqual(skip);
});

test('removeDownload deletes the file, the position and the job', async () => {
  useLocalDownloads.getState().addJob(
    makeJob({filePath: '/tmp/downloads/ep-test-1.mp4'}),
  );
  savePosition(KEY, 42);

  await jobs.removeDownload(KEY, deps);

  expect(stored()).toBeUndefined();
  expect(deps.removeFile).toHaveBeenCalledWith(
    '/tmp/downloads/ep-test-1.mp4',
  );
  expect(readPosition(KEY)).toBe(0);
});

test('adoptDownload rebuilds a missing done job from metadata', () => {
  jobs.adoptDownload(
    {
      id: KEY,
      status: 'done',
      bytes: 512,
      total: 512,
      metadata: makeJob({playUrl: undefined}),
    },
    deps,
  );

  expect(stored()).toEqual(
    expect.objectContaining({
      status: 'done',
      bytes: 512,
      total: 512,
      playUrl: 'file:///tmp/downloads/ep-test-1.mp4',
    }),
  );
  expect(deps.refreshSkip).toHaveBeenCalledWith(KEY);
});

test('adoptDownload updates an existing job with native progress', () => {
  useLocalDownloads.getState().addJob(
    makeJob({
      status: 'done',
      playUrl: 'file:///old.mp4',
      skip,
    }),
  );

  jobs.adoptDownload(
    {id: KEY, status: 'downloading', bytes: 300, total: 1000},
    deps,
  );

  expect(stored()).toEqual(
    expect.objectContaining({
      status: 'downloading',
      bytes: 300,
      total: 1000,
      playUrl: undefined,
      skip: undefined,
    }),
  );
});

test('adoptDownload clears a failed native transfer', () => {
  useLocalDownloads.getState().addJob(
    makeJob({status: 'done', playUrl: 'file:///old.mp4', skip}),
  );

  jobs.adoptDownload(
    {id: KEY, status: 'error', bytes: 30, total: 100, error: 'interrotto'},
    deps,
  );

  expect(stored()).toEqual(
    expect.objectContaining({
      status: 'error',
      error: 'interrotto',
      playUrl: undefined,
      skip: undefined,
    }),
  );
  expect(deps.removeFile).toHaveBeenCalledWith(
    '/tmp/downloads/ep-test-1.mp4',
  );
});

test('adoptDownload ignores metadata without a title and episode', () => {
  jobs.adoptDownload(
    {id: KEY, status: 'done', bytes: 1, total: 1, metadata: {}},
    deps,
  );

  expect(stored()).toBeUndefined();
});
