import {
  selectAniList,
  type AnimeFilter,
} from '@/lib/anilistSummary';
import type {AnimeListStatus, AnimeToWatch, ToWatch} from '@/types/api';

function item(
  status: AnimeListStatus,
  {
    link = ['https://example/ep-1'],
    nextEpisode = null,
  }: {
    link?: string[];
    nextEpisode?: AnimeToWatch['nextEpisode'];
  } = {},
): AnimeToWatch {
  return {
    mediaId: 1,
    status,
    progress: 0,
    episodes: 12,
    episodeBase: 'https://example/anime',
    link,
    nextEpisode,
  };
}

const waitingNext = {
  episode: 6,
  airingAt: 1,
  airingAtIso: '2026-12-06T00:00:00.000Z',
};

function data(): ToWatch {
  return {
    A: item('CURRENT'),
    B: item('REPEATING', {link: [], nextEpisode: waitingNext}),
    C: item('PLANNING'),
    D: item('CURRENT', {link: [], nextEpisode: waitingNext}),
  };
}

test('returns empty counts and list for no data', () => {
  expect(selectAniList(undefined, 'all')).toEqual({
    summary: {watching: 0, planning: 0, waiting: 0},
    visible: [],
  });
});

test('counts watching as CURRENT or REPEATING', () => {
  const {summary} = selectAniList(data(), 'all');

  expect(summary).toEqual({watching: 3, planning: 1, waiting: 2});
});

test('waiting needs a next episode and no link', () => {
  const withLink = item('CURRENT', {
    link: ['https://example/ep-6'],
    nextEpisode: waitingNext,
  });
  const {summary} = selectAniList({A: withLink}, 'all');

  expect(summary.waiting).toBe(0);
});

test.each<[AnimeFilter, string[]]>([
  ['all', ['A', 'B', 'C', 'D']],
  ['watching', ['A', 'B', 'D']],
  ['planning', ['C']],
  ['rewatch', ['B']],
])('filters %s entries', (filter, titles) => {
  const {visible} = selectAniList(data(), filter);

  expect(visible.map(([title]) => title)).toEqual(titles);
});

test('preserves the Object.entries order', () => {
  const {visible} = selectAniList(data(), 'all');

  expect(visible.map(([title]) => title)).toEqual(['A', 'B', 'C', 'D']);
});

test('does not mutate the input', () => {
  const input = data();
  const before = JSON.stringify(input);

  selectAniList(input, 'rewatch');

  expect(JSON.stringify(input)).toBe(before);
});
