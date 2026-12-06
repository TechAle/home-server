import {
  createEpisodeNavigator,
  type EpisodeNavigatorContext,
} from '@/components/anilist/episodeNavigator';
import {useLocalDownloads} from '@/store/downloads';
import {whenHydrated} from '@/store/hydrate';
import type {AnimeDownload, AnimeToWatch} from '@/types/api';
import type {LocalDownload} from '@/types/downloads';

const BASE = 'https://www.animesaturn.net/anime/mushoku-tensei';

const context: EpisodeNavigatorContext = {
  title: 'Mushoku Tensei',
  mediaId: 178789,
  progress: 0,
  episode: 1,
  status: 'CURRENT',
  episodes: 12,
  episodeBase: BASE,
  url: `${BASE}/ep-1`,
  offline: false,
};

function makeEntry(overrides: Partial<AnimeToWatch> = {}): AnimeToWatch {
  return {
    mediaId: 178789,
    idMal: 39535,
    status: 'CURRENT',
    progress: 0,
    episodes: 12,
    episodeBase: BASE,
    link: [`${BASE}/ep-1`],
    nextEpisode: null,
    ...overrides,
  };
}

function makeJob(overrides: Partial<LocalDownload> = {}): LocalDownload {
  return {
    id: `ep-test-${overrides.episode ?? 1}`,
    title: 'Mushoku Tensei',
    episode: 1,
    mediaId: 178789,
    episodeBase: BASE,
    animeStatus: 'CURRENT',
    animeProgress: 0,
    filePath: '/tmp/downloads/ep.mp4',
    playUrl: 'file:///tmp/downloads/ep.mp4',
    status: 'done',
    bytes: 1024,
    total: 1024,
    createdAt: 1,
    ...overrides,
  };
}

function makeServerDownload(
  episode: number,
  playUrl: string,
): AnimeDownload {
  return {
    id: `server-${episode}`,
    title: 'Mushoku Tensei',
    episode,
    status: 'done',
    progress: 100,
    bytes: 1024,
    total: 1024,
    playUrl,
    mediaId: 178789,
    episodeBase: BASE,
    animeStatus: 'CURRENT',
    animeProgress: 0,
  };
}

function setup({
  overrides = {},
  entry,
  downloads = [],
  cached,
}: {
  overrides?: Partial<EpisodeNavigatorContext>;
  entry?: AnimeToWatch;
  downloads?: AnimeDownload[];
  cached?: AnimeToWatch;
} = {}) {
  const effects = {
    markWatched: jest.fn(async () => {}),
    refetchEntry: jest.fn(async () => entry),
    getEntry: jest.fn(() => cached),
    getServerDownloads: jest.fn(async () => downloads),
    removeWatched: jest.fn(),
  };
  const navigator = createEpisodeNavigator({
    context: {...context, ...overrides},
    effects,
  });
  return {navigator, effects};
}

beforeAll(async () => {
  await whenHydrated(useLocalDownloads);
});

beforeEach(() => {
  for (const job of useLocalDownloads.getState().jobs) {
    useLocalDownloads.getState().removeJob(job.id);
  }
});

describe('next', () => {
  test('marks the watched episode and resolves the stream', async () => {
    const entry = makeEntry({link: [`${BASE}/ep-6`]});
    const {navigator, effects} = setup({
      overrides: {progress: 4, episode: 5},
      entry,
    });

    const result = await navigator.next();

    expect(result).toEqual({
      plan: expect.objectContaining({
        title: 'Mushoku Tensei',
        episode: 6,
        progress: 5,
        mode: 'stream',
        url: `${BASE}/ep-6`,
      }),
    });
    expect(effects.markWatched).toHaveBeenCalledWith({
      mediaId: 178789,
      progress: 5,
      status: 'CURRENT',
    });
    expect(effects.removeWatched).toHaveBeenCalledWith(5);
  });

  test('rewatch advances from the current episode without lowering progress', async () => {
    const entry = makeEntry({progress: 10, link: [`${BASE}/ep-6`]});
    const {navigator, effects} = setup({
      overrides: {progress: 10, episode: 5},
      entry,
    });

    const result = await navigator.next();

    expect(result).toEqual({
      plan: expect.objectContaining({episode: 6, progress: 10}),
    });
    expect(effects.markWatched).toHaveBeenCalledWith({
      mediaId: 178789,
      progress: 10,
      status: 'CURRENT',
    });
  });

  test('marks the last episode but does not open N+1', async () => {
    const {navigator, effects} = setup({
      overrides: {progress: 11, episode: 12, episodes: 12},
      entry: makeEntry({progress: 11, episodes: 12}),
    });

    const result = await navigator.next();

    expect(result).toEqual({error: 'Nessun episodio successivo.'});
    expect(effects.markWatched).toHaveBeenCalledWith({
      mediaId: 178789,
      progress: 12,
      status: 'CURRENT',
    });
    expect(effects.removeWatched).not.toHaveBeenCalled();
  });

  test('offline next uses a downloaded episode', async () => {
    useLocalDownloads.getState().addJob(
      makeJob({episode: 6, playUrl: 'file:///tmp/downloads/ep-6.mp4'}),
    );
    const {navigator, effects} = setup({
      overrides: {progress: 4, episode: 5, offline: true},
    });

    const result = await navigator.next();

    expect(result).toEqual({
      plan: expect.objectContaining({
        episode: 6,
        mode: 'file',
        playUrl: 'file:///tmp/downloads/ep-6.mp4',
      }),
    });
    expect(effects.markWatched).not.toHaveBeenCalled();
    expect(effects.refetchEntry).not.toHaveBeenCalled();
    expect(effects.removeWatched).toHaveBeenCalledWith(5);
  });

  test('offline next without a download returns an error', async () => {
    const {navigator, effects} = setup({
      overrides: {progress: 4, episode: 5, offline: true},
    });

    const result = await navigator.next();

    expect(result).toEqual({error: 'Episodio successivo non scaricato.'});
    expect(effects.removeWatched).not.toHaveBeenCalled();
  });

  test('a local download wins over a server download', async () => {
    useLocalDownloads.getState().addJob(
      makeJob({episode: 6, playUrl: 'file:///tmp/downloads/local-6.mp4'}),
    );
    const {navigator} = setup({
      overrides: {progress: 4, episode: 5},
      entry: makeEntry({link: [`${BASE}/ep-6`]}),
      downloads: [makeServerDownload(6, 'https://server/ep-6.mp4')],
    });

    const result = await navigator.next();

    expect(result).toEqual({
      plan: expect.objectContaining({
        mode: 'file',
        playUrl: 'file:///tmp/downloads/local-6.mp4',
      }),
    });
  });

  test('a server download is preferred over a stream', async () => {
    const {navigator} = setup({
      overrides: {progress: 4, episode: 5},
      entry: makeEntry({link: [`${BASE}/ep-6`]}),
      downloads: [makeServerDownload(6, 'https://server/ep-6.mp4')],
    });

    const result = await navigator.next();

    expect(result).toEqual({
      plan: expect.objectContaining({
        mode: 'file',
        playUrl: 'https://server/ep-6.mp4',
      }),
    });
  });

  test('a failed mark still opens the episode with a warning', async () => {
    const {navigator, effects} = setup({
      overrides: {progress: 4, episode: 5},
      entry: makeEntry({link: [`${BASE}/ep-6`]}),
    });
    effects.markWatched.mockRejectedValue(new Error('boom'));

    const result = await navigator.next();

    expect(result).toEqual({
      plan: expect.objectContaining({episode: 6}),
      warning:
        'Episodio successivo aperto, ma il progresso non è stato salvato su AniList: boom',
    });
    expect(effects.removeWatched).toHaveBeenCalledWith(5);
  });

  test('refetch and server-list failures fall back to the context base', async () => {
    const {navigator, effects} = setup({
      overrides: {progress: 4, episode: 5},
    });
    effects.refetchEntry.mockRejectedValue(new Error('network'));
    effects.getServerDownloads.mockRejectedValue(new Error('network'));

    const result = await navigator.next();

    expect(result).toEqual({
      plan: expect.objectContaining({
        episode: 6,
        mode: 'stream',
        url: `${BASE}/ep-6`,
      }),
    });
  });
});

describe('open', () => {
  test('uses a local download without marking or cleaning up', async () => {
    useLocalDownloads.getState().addJob(
      makeJob({episode: 3, playUrl: 'file:///tmp/downloads/ep-3.mp4'}),
    );
    const {navigator, effects} = setup({
      overrides: {progress: 4, episode: 5},
    });

    const result = await navigator.open(3);

    expect(result).toEqual({
      plan: expect.objectContaining({
        episode: 3,
        progress: 4,
        mode: 'file',
        playUrl: 'file:///tmp/downloads/ep-3.mp4',
      }),
    });
    expect(effects.markWatched).not.toHaveBeenCalled();
    expect(effects.removeWatched).not.toHaveBeenCalled();
  });

  test('falls back to a stream', async () => {
    const {navigator} = setup({overrides: {progress: 4, episode: 5}});

    const result = await navigator.open(3);

    expect(result).toEqual({
      plan: expect.objectContaining({
        episode: 3,
        progress: 4,
        mode: 'stream',
        url: `${BASE}/ep-3`,
      }),
    });
  });

  test('prefers a server download over a stream', async () => {
    const {navigator} = setup({
      overrides: {progress: 4, episode: 5},
      downloads: [makeServerDownload(3, 'https://server/ep-3.mp4')],
    });

    const result = await navigator.open(3);

    expect(result).toEqual({
      plan: expect.objectContaining({
        mode: 'file',
        playUrl: 'https://server/ep-3.mp4',
      }),
    });
  });

  test('refuses an offline episode that is not downloaded', async () => {
    const {navigator} = setup({
      overrides: {progress: 4, episode: 5, offline: true},
    });

    const result = await navigator.open(3);

    expect(result).toEqual({error: 'Episodio non scaricato.'});
  });

  test('needs a base to build a stream', async () => {
    const {navigator} = setup({
      overrides: {episodeBase: '', url: ''},
    });

    const result = await navigator.open(3);

    expect(result).toEqual({error: 'Link episodio non disponibile.'});
  });

  test('rejects an out-of-range episode', async () => {
    const {navigator} = setup({overrides: {episodes: 12}});

    const result = await navigator.open(13);

    expect(result).toEqual({error: 'Episodio non valido.'});
  });
});

describe('openSaved', () => {
  test('uses the cached AniList entry', () => {
    const {navigator} = setup({
      cached: makeEntry({
        mediaId: 99,
        progress: 6,
        status: 'REPEATING',
        episodes: 12,
        episodeBase: 'https://cache/base',
      }),
    });

    const result = navigator.openSaved(
      makeJob({
        episode: 7,
        playUrl: 'file:///tmp/downloads/ep-7.mp4',
      }),
    );

    expect(result).toEqual({
      plan: expect.objectContaining({
        title: 'Mushoku Tensei',
        mediaId: 99,
        progress: 6,
        status: 'REPEATING',
        episodes: 12,
        episode: 7,
        episodeBase: 'https://cache/base',
        url: 'https://cache/base/ep-7',
        mode: 'file',
        playUrl: 'file:///tmp/downloads/ep-7.mp4',
      }),
    });
  });

  test('falls back to the job fields without a cached entry', () => {
    const {navigator} = setup();

    const result = navigator.openSaved(
      makeJob({
        episode: 7,
        mediaId: 123,
        animeProgress: 3,
        animeStatus: 'REPEATING',
        episodeBase: 'https://job/base',
        playUrl: 'file:///tmp/downloads/ep-7.mp4',
      }),
    );

    expect(result).toEqual({
      plan: expect.objectContaining({
        mediaId: 123,
        progress: 3,
        status: 'REPEATING',
        episodes: 7,
        episodeBase: 'https://job/base',
        url: 'https://job/base/ep-7',
      }),
    });
  });

  test('refuses a job without a play URL', () => {
    const {navigator} = setup();

    const result = navigator.openSaved(makeJob({playUrl: undefined}));

    expect(result).toEqual({error: 'Download non disponibile.'});
  });
});
