import {activeSkip, toSkipData} from '@/downloads/skip';
import type {AniSkipTimes} from '@/types/api';
import type {LocalSkipData} from '@/types/downloads';

const skip: LocalSkipData = {
  status: 'ok',
  intro: {start: 5, end: 30},
  outro: {start: 1300, end: 1400},
  recap: {start: 0, end: 4},
  duration: 1440,
};

const times: AniSkipTimes = {
  found: true,
  intro: {start: 5, end: 30},
  outro: {start: 1300, end: 1400},
  episodeLength: 1440,
  fetchedAt: '2026-12-06T00:00:00.000Z',
  source: 'aniskip',
};

test('detects the intro', () => {
  expect(activeSkip(skip, 10)).toEqual({kind: 'intro', end: 30});
});

test('detects the outro', () => {
  expect(activeSkip(skip, 1350)).toEqual({kind: 'outro', end: 1400});
});

test('detects the recap', () => {
  expect(activeSkip(skip, 2)).toEqual({kind: 'recap', end: 4});
});

test('outro wins over an overlapping intro', () => {
  const overlapping: LocalSkipData = {
    status: 'ok',
    intro: {start: 100, end: 200},
    outro: {start: 100, end: 200},
  };

  expect(activeSkip(overlapping, 150)).toEqual({
    kind: 'outro',
    end: 200,
  });
});

test('hides the segment in the last half second', () => {
  expect(activeSkip(skip, 29.4)).toEqual({kind: 'intro', end: 30});
  expect(activeSkip(skip, 29.5)).toBeNull();
});

test('returns null outside every interval', () => {
  expect(activeSkip(skip, 50)).toBeNull();
  expect(activeSkip(undefined, 10)).toBeNull();
  expect(activeSkip(skip, Number.NaN)).toBeNull();
});

test('maps a not-found lookup', () => {
  expect(
    toSkipData(
      {
        found: false,
        fetchedAt: '2026-12-06T00:00:00.000Z',
        source: 'aniskip',
      },
      720,
    ),
  ).toEqual({
    status: 'not-found',
    duration: 720,
    fetchedAt: '2026-12-06T00:00:00.000Z',
  });
});

test('maps a found lookup', () => {
  expect(toSkipData(times, 1440)).toEqual({
    status: 'ok',
    intro: {start: 5, end: 30},
    outro: {start: 1300, end: 1400},
    recap: undefined,
    episodeLength: 1440,
    duration: 1440,
    fetchedAt: '2026-12-06T00:00:00.000Z',
  });
});
