import {FileSystem} from 'react-native-file-access';
import {resolveAnimeMedia, resolveEpisodeSource} from '@/api/anilist';
import {downloadEpisode, downloadId, removeWatchedDownloads} from '@/downloads';
import {useLocalDownloads} from '@/store/downloads';
import {whenHydrated} from '@/store/hydrate';
import type {AnimeDownloadRequest} from '@/types/api';
import type {LocalDownload} from '@/types/downloads';

jest.mock('@/api/anilist', () => ({
  resolveAnimeMedia: jest.fn(),
  resolveEpisodeSource: jest.fn(),
}));

const fileSystem = FileSystem as jest.Mocked<typeof FileSystem>;
const resolveMedia = resolveAnimeMedia as jest.MockedFunction<
  typeof resolveAnimeMedia
>;
const resolveSource = resolveEpisodeSource as jest.MockedFunction<
  typeof resolveEpisodeSource
>;

const request: AnimeDownloadRequest = {
  title: 'Mushoku Tensei',
  progress: 0,
  episodes: 12,
  episodeBase: 'https://www.animesaturn.net/anime/mushoku-tensei',
  mediaId: 178789,
  status: 'CURRENT',
};

async function waitFor(predicate: () => boolean, timeoutMs = 2000) {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > timeoutMs) {
      throw new Error('Timed out waiting for the download queue');
    }
    await new Promise(resolve => setTimeout(resolve, 5));
  }
}

beforeAll(async () => {
  await whenHydrated(useLocalDownloads);
});

beforeEach(() => {
  for (const job of useLocalDownloads.getState().jobs) {
    useLocalDownloads.getState().removeJob(job.id);
  }
  jest.clearAllMocks();
  resolveSource.mockImplementation(
    async (_title, episode) => `${request.episodeBase}/ep-${episode}`,
  );
});

test('downloadEpisode saves the resolved MP4 locally and marks it done', async () => {
  resolveMedia.mockResolvedValue({
    url: 'https://cdn.example/ep-1.mp4',
    headers: {Referer: 'https://play.saturncdn.net/'},
  });
  // The first stat checks for an existing file; the second reads the result.
  fileSystem.stat.mockRejectedValueOnce(new Error('missing'));
  fileSystem.stat.mockResolvedValue({
    filename: 'ep-1.mp4',
    lastModified: 0,
    path: '/tmp/home-server-tests/documents/downloads/ep-1.mp4',
    size: 4096,
    type: 'file',
  });
  fileSystem.fetchManaged.mockReturnValue({
    cancel: jest.fn(async () => {}),
    result: Promise.resolve({
      getHeader: () => undefined,
      headers: {},
      ok: true,
      redirected: false,
      status: 200,
      statusText: 'OK',
      url: 'https://cdn.example/ep-1.mp4',
    }),
  });

  await downloadEpisode(request, 1);
  await waitFor(
    () => useLocalDownloads.getState().jobs[0]?.status === 'done',
  );

  const job = useLocalDownloads.getState().jobs[0];
  expect(job.status).toBe('done');
  expect(job.bytes).toBe(4096);
  expect(job.filePath).toContain('/downloads/');
  expect(job.playUrl).toBe(`file://${job.filePath}`);
  expect(resolveMedia).toHaveBeenCalledWith(`${request.episodeBase}/ep-1`);
  expect(fileSystem.fetchManaged).toHaveBeenCalledWith(
    'https://cdn.example/ep-1.mp4',
    expect.objectContaining({path: job.filePath}),
    expect.any(Function),
  );
});

test('downloadEpisode starts up to three transfers at once', async () => {
  resolveMedia.mockResolvedValue({
    url: 'https://cdn.example/ep.mp4',
    headers: {},
  });
  fileSystem.stat.mockRejectedValue(new Error('missing'));
  fileSystem.fetchManaged.mockReturnValue({
    cancel: jest.fn(async () => {}),
    // Never resolves: all started transfers stay in progress.
    result: new Promise(() => {}),
  });

  for (const episode of [10, 11, 12, 13]) {
    await downloadEpisode(request, episode);
  }

  await waitFor(() => {
    const jobs = useLocalDownloads.getState().jobs;
    return (
      jobs.length === 4 &&
      jobs.filter(job => job.status === 'downloading').length === 3 &&
      fileSystem.fetchManaged.mock.calls.length === 3
    );
  });

  const jobs = useLocalDownloads.getState().jobs;
  expect(jobs.filter(job => job.status === 'downloading')).toHaveLength(3);
  expect(jobs.filter(job => job.status === 'queued')).toHaveLength(1);
  expect(fileSystem.fetchManaged).toHaveBeenCalledTimes(3);
});

function makeJob(
  episode: number,
  overrides: Partial<LocalDownload> = {},
): LocalDownload {
  const title = overrides.title ?? request.title;
  return {
    id: `ep-test-${title.replace(/\s+/g, '-').toLowerCase()}-${episode}`,
    title,
    episode,
    mediaId: request.mediaId,
    episodeBase: request.episodeBase,
    animeStatus: request.status,
    animeProgress: request.progress,
    filePath: `/tmp/home-server-tests/documents/downloads/ep-${episode}.mp4`,
    status: 'done',
    bytes: 1024,
    total: 1024,
    playUrl: `file:///tmp/home-server-tests/documents/downloads/ep-${episode}.mp4`,
    createdAt: episode,
    ...overrides,
  };
}

test('removeWatchedDownloads deletes only completed episodes up to the given one', async () => {
  for (const job of [
    makeJob(1),
    makeJob(2),
    makeJob(4),
    makeJob(3, {status: 'error'}),
    makeJob(2, {title: 'Other anime'}),
  ]) {
    useLocalDownloads.getState().addJob(job);
  }

  await removeWatchedDownloads(request.title, 2);

  const remaining = useLocalDownloads.getState().jobs;
  expect(remaining.map(job => `${job.title}:${job.episode}`).sort()).toEqual([
    'Mushoku Tensei:3',
    'Mushoku Tensei:4',
    'Other anime:2',
  ]);
  expect(fileSystem.unlink).toHaveBeenCalledTimes(2);
});

test('re-downloading a lost file drops stale skip timestamps', async () => {
  const id = downloadId(request.title, 1);
  useLocalDownloads.getState().addJob(
    makeJob(1, {
      id,
      skip: {
        status: 'ok',
        intro: {start: 5, end: 90},
        duration: 24 * 60,
      },
    }),
  );

  // The file disappeared, so downloadEpisode has to fetch it again.
  fileSystem.exists.mockResolvedValueOnce(false);
  resolveMedia.mockResolvedValue({
    url: 'https://cdn.example/ep-1.mp4',
    headers: {},
  });
  fileSystem.fetchManaged.mockReturnValue({
    cancel: jest.fn(async () => {}),
    result: new Promise(() => {}),
  });

  await downloadEpisode(request, 1);
  await waitFor(
    () => useLocalDownloads.getState().jobs[0]?.status === 'downloading',
  );

  const job = useLocalDownloads.getState().jobs[0];
  // Old timestamps belong to the deleted file and the preview URL is stale.
  expect(job.skip).toBeUndefined();
  expect(job.playUrl).toBeUndefined();
  expect(job.bytes).toBe(0);
});

test('downloadEpisode does not enqueue the same episode twice', async () => {
  resolveMedia.mockResolvedValue({
    url: 'https://cdn.example/ep-1.mp4',
    headers: {},
  });
  fileSystem.stat.mockRejectedValue(new Error('missing'));
  fileSystem.fetchManaged.mockReturnValue({
    cancel: jest.fn(async () => {}),
    // Never resolves: the first job stays in progress.
    result: new Promise(() => {}),
  });

  await downloadEpisode(request, 1);
  await downloadEpisode(request, 1);
  await waitFor(
    () => useLocalDownloads.getState().jobs[0]?.status === 'downloading',
  );

  expect(useLocalDownloads.getState().jobs).toHaveLength(1);
  await waitFor(() => fileSystem.fetchManaged.mock.calls.length === 1);
  expect(fileSystem.fetchManaged).toHaveBeenCalledTimes(1);
});
