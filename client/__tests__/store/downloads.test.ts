import {downloadId, useLocalDownloads} from '@/downloads';
import type {LocalDownload} from '@/types/downloads';

function makeJob(overrides: Partial<LocalDownload> = {}): LocalDownload {
  return {
    id: 'ep-test-1',
    title: 'Mushoku Tensei',
    episode: 1,
    mediaId: 178789,
    episodeBase: 'https://www.animesaturn.net/anime/mushoku-tensei',
    animeStatus: 'CURRENT',
    animeProgress: 0,
    filePath: '/tmp/downloads/ep-test-1.mp4',
    status: 'queued',
    bytes: 0,
    total: 0,
    createdAt: 1,
    ...overrides,
  };
}

beforeAll(async () => {
  if (!useLocalDownloads.persist.hasHydrated()) {
    await new Promise<void>(resolve => {
      const unsubscribe = useLocalDownloads.persist.onFinishHydration(() => {
        unsubscribe();
        resolve();
      });
    });
  }
});

afterEach(() => {
  const state = useLocalDownloads.getState();
  for (const job of state.jobs) {
    state.removeJob(job.id);
  }
});

test('downloadId is stable for the same title and episode', () => {
  expect(downloadId('Mushoku Tensei', 1)).toBe(
    downloadId('  mushoku tensei  ', 1),
  );
  expect(downloadId('Mushoku Tensei', 1)).toMatch(/^ep-[a-z0-9]+-1$/);
});

test('downloadId changes with the episode', () => {
  expect(downloadId('Mushoku Tensei', 1)).not.toBe(
    downloadId('Mushoku Tensei', 2),
  );
});

test('addJob replaces a job with the same id instead of duplicating it', () => {
  useLocalDownloads.getState().addJob(makeJob());
  useLocalDownloads.getState().addJob(
    makeJob({status: 'downloading', bytes: 512, total: 1024}),
  );

  const jobs = useLocalDownloads.getState().jobs;
  expect(jobs).toHaveLength(1);
  expect(jobs[0].status).toBe('downloading');
  expect(jobs[0].bytes).toBe(512);
});

test('patchJob only touches the matching job', () => {
  useLocalDownloads.getState().addJob(makeJob());
  useLocalDownloads.getState().addJob(
    makeJob({id: 'ep-test-2', episode: 2}),
  );

  useLocalDownloads.getState().patchJob('ep-test-2', {
    status: 'done',
    playUrl: 'file:///tmp/downloads/ep-test-2.mp4',
  });

  const [first, second] = useLocalDownloads.getState().jobs;
  expect(first.status).toBe('queued');
  expect(second.status).toBe('done');
  expect(second.playUrl).toBe('file:///tmp/downloads/ep-test-2.mp4');
});

test('removeJob deletes only the requested job', () => {
  useLocalDownloads.getState().addJob(makeJob());
  useLocalDownloads.getState().addJob(
    makeJob({id: 'ep-test-2', episode: 2}),
  );

  useLocalDownloads.getState().removeJob('ep-test-1');

  const jobs = useLocalDownloads.getState().jobs;
  expect(jobs).toHaveLength(1);
  expect(jobs[0].id).toBe('ep-test-2');
});
