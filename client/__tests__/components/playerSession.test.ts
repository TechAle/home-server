import {createPlayerSession} from '@/components/anilist/playerSession';
import {useLocalDownloads} from '@/store/downloads';
import {whenHydrated} from '@/store/hydrate';
import {useSettingsStore} from '@/store/settings';
import type {LocalDownload} from '@/types/downloads';

const KEY = 'ep-test-1';

const skip = {
  status: 'ok' as const,
  intro: {start: 5, end: 30},
  outro: {start: 1300, end: 1400},
  recap: {start: 0, end: 4},
  duration: 1440,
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

function useClock(start = 1_000_000) {
  let now = start;
  jest.spyOn(Date, 'now').mockImplementation(() => now);
  return {
    advance(ms: number) {
      now += ms;
    },
  };
}

function setup({
  startAt = 0,
  job = {},
  settings = {},
}: {
  startAt?: number;
  job?: Partial<LocalDownload>;
  settings?: Partial<
    Pick<
      ReturnType<typeof useSettingsStore.getState>,
      'autoSkipIntro' | 'autoSkipOutro' | 'autoNextEpisode'
    >
  >;
} = {}) {
  useLocalDownloads.getState().addJob(makeJob(job));
  useSettingsStore.setState({
    autoSkipIntro: false,
    autoSkipOutro: false,
    autoNextEpisode: false,
    ...settings,
  });

  const effects = {
    seek: jest.fn(),
    savePlayback: jest.fn(),
    refreshSkip: jest.fn(),
    next: jest.fn(),
  };
  const onState = jest.fn();
  const session = createPlayerSession({
    playbackKey: KEY,
    startAt,
    effects,
    onState,
  });

  return {session, effects, onState};
}

beforeAll(async () => {
  await Promise.all([
    whenHydrated(useLocalDownloads),
    whenHydrated(useSettingsStore),
  ]);
});

beforeEach(() => {
  for (const job of useLocalDownloads.getState().jobs) {
    useLocalDownloads.getState().removeJob(job.id);
  }
  useSettingsStore.setState({
    autoSkipIntro: false,
    autoSkipOutro: false,
    autoNextEpisode: false,
  });
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('save cadence', () => {
  test('saves the first progress of a local file', () => {
    const {session, effects} = setup();

    session.onProgress(12);

    expect(effects.savePlayback).toHaveBeenCalledWith(KEY, 12);
  });

  test('throttles saves to one every 30 seconds', () => {
    const clock = useClock();
    const {session, effects} = setup();

    session.onProgress(12);
    clock.advance(1_000);
    session.onProgress(20);
    expect(effects.savePlayback).toHaveBeenCalledTimes(1);

    clock.advance(30_000);
    session.onProgress(30);
    expect(effects.savePlayback).toHaveBeenLastCalledWith(KEY, 30);
  });

  test('a final progress event always saves', () => {
    const clock = useClock();
    const {session, effects} = setup();

    session.onProgress(12);
    clock.advance(1_000);
    session.onProgress(20, true);

    expect(effects.savePlayback).toHaveBeenLastCalledWith(KEY, 20);
    expect(effects.savePlayback).toHaveBeenCalledTimes(2);
  });

  test('dispose flushes the latest position', () => {
    const clock = useClock();
    const {session, effects} = setup();

    session.onProgress(12);
    clock.advance(1_000);
    session.onProgress(55);
    session.dispose();

    expect(effects.savePlayback).toHaveBeenLastCalledWith(KEY, 55);
  });

  test('never resurrects the position of a deleted download', () => {
    const clock = useClock();
    const {session, effects} = setup();

    session.onProgress(12);
    useLocalDownloads.getState().removeJob(KEY);
    clock.advance(40_000);
    session.onProgress(40);
    session.dispose();

    expect(effects.savePlayback).toHaveBeenCalledTimes(1);
  });

  test('keeps the resume position until the player reports progress', () => {
    const {session, effects} = setup({startAt: 42});

    session.dispose();

    expect(effects.savePlayback).toHaveBeenCalledWith(KEY, 42);
  });

  test('ignores non-finite progress', () => {
    const {session, effects, onState} = setup();

    session.onProgress(Number.NaN);

    expect(effects.savePlayback).not.toHaveBeenCalled();
    expect(onState).not.toHaveBeenCalled();
  });
});

describe('skip segments', () => {
  test('auto-skips the intro once', () => {
    const {session, effects, onState} = setup({
      job: {skip},
      settings: {autoSkipIntro: true},
    });

    session.onProgress(10);
    expect(effects.seek).toHaveBeenCalledWith(30);
    // The segment was never shown, so there is nothing to clear.
    expect(onState).not.toHaveBeenCalled();

    session.onProgress(10);
    expect(effects.seek).toHaveBeenCalledTimes(1);
  });

  test('shows the skip button when auto-skip is off', () => {
    const {session, effects, onState} = setup({job: {skip}});

    session.onProgress(10);

    expect(effects.seek).not.toHaveBeenCalled();
    expect(onState).toHaveBeenLastCalledWith({
      activeSegment: {kind: 'intro', end: 30},
    });
  });

  test('reads the auto-skip setting live', () => {
    const {session, effects} = setup({job: {skip}});

    session.onProgress(10);
    expect(effects.seek).not.toHaveBeenCalled();

    useSettingsStore.setState({autoSkipIntro: true});
    session.onProgress(11);
    expect(effects.seek).toHaveBeenCalledWith(30);
  });

  test('outro auto-skip triggers auto-next only once', () => {
    const {session, effects} = setup({
      job: {skip},
      settings: {autoSkipOutro: true, autoNextEpisode: true},
    });

    session.onProgress(1350);
    expect(effects.seek).toHaveBeenCalledWith(1400);
    expect(effects.next).toHaveBeenCalledTimes(1);

    session.onProgress(1350);
    expect(effects.next).toHaveBeenCalledTimes(1);
  });

  test('onEnded triggers auto-next only once', () => {
    const {session, effects} = setup({settings: {autoNextEpisode: true}});

    session.onEnded();
    session.onEnded();

    expect(effects.next).toHaveBeenCalledTimes(1);
  });

  test('manual outro skip triggers auto-next', () => {
    const {session, effects} = setup({
      job: {skip},
      settings: {autoNextEpisode: true},
    });

    session.onProgress(1350);
    session.skip();

    expect(effects.seek).toHaveBeenCalledWith(1400);
    expect(effects.next).toHaveBeenCalledTimes(1);
  });

  test('manual intro skip does not trigger auto-next', () => {
    const {session, effects} = setup({
      job: {skip},
      settings: {autoNextEpisode: true},
    });

    session.onProgress(10);
    session.skip();

    expect(effects.seek).toHaveBeenCalledWith(30);
    expect(effects.next).not.toHaveBeenCalled();
  });

  test('never auto-skips a recap', () => {
    const {session, effects, onState} = setup({
      job: {skip},
      settings: {autoSkipIntro: true, autoSkipOutro: true, autoNextEpisode: true},
    });

    session.onProgress(2);

    expect(effects.seek).not.toHaveBeenCalled();
    expect(onState).toHaveBeenLastCalledWith({
      activeSegment: {kind: 'recap', end: 4},
    });
  });

  test('refresh re-evaluates when skip data arrives late', () => {
    const {session, onState} = setup();

    session.onProgress(10);
    useLocalDownloads.getState().patchJob(KEY, {skip});
    session.refresh();

    expect(onState).toHaveBeenLastCalledWith({
      activeSegment: {kind: 'intro', end: 30},
    });
  });

  test('refresh can auto-skip when skip data arrives late', () => {
    const {session, effects} = setup({settings: {autoSkipIntro: true}});

    session.onProgress(10);
    expect(effects.seek).not.toHaveBeenCalled();

    useLocalDownloads.getState().patchJob(KEY, {skip});
    session.refresh();

    expect(effects.seek).toHaveBeenCalledWith(30);
  });

  test('emits state only when the active segment changes', () => {
    const {session, onState} = setup({job: {skip}});

    session.onProgress(10);
    session.onProgress(11);
    expect(onState).toHaveBeenCalledTimes(1);

    session.onProgress(50);
    expect(onState).toHaveBeenCalledTimes(2);
    expect(onState).toHaveBeenLastCalledWith({activeSegment: null});
  });
});

describe('duration', () => {
  test('asks for a refresh when the skip data is missing', () => {
    const {session, effects} = setup();

    session.onDuration(1440);

    expect(effects.refreshSkip).toHaveBeenCalledWith(KEY, 1440);
  });

  test('asks for a refresh when the previous lookup failed', () => {
    const {session, effects} = setup({
      job: {skip: {...skip, status: 'error', error: 'boom'}},
    });

    session.onDuration(1440);

    expect(effects.refreshSkip).toHaveBeenCalledWith(KEY, 1440);
  });

  test('does not refresh when the skip data is already ok', () => {
    const {session, effects} = setup({job: {skip}});

    session.onDuration(1440);

    expect(effects.refreshSkip).not.toHaveBeenCalled();
  });

  test('ignores an invalid duration', () => {
    const {session, effects} = setup();

    session.onDuration(Number.NaN);
    session.onDuration(0);

    expect(effects.refreshSkip).not.toHaveBeenCalled();
  });
});
