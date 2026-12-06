import {
  clearPosition,
  readPosition,
  savePosition,
} from '@/downloads/positions';
import {whenHydrated} from '@/store/hydrate';
import {usePlaybackStore} from '@/store/playback';

beforeAll(async () => {
  await whenHydrated(usePlaybackStore);
});

beforeEach(() => {
  const {positions, clear} = usePlaybackStore.getState();
  for (const id of Object.keys(positions)) {
    clear(id);
  }
});

test('reads 0 for a video that was never opened', () => {
  expect(readPosition('missing')).toBe(0);
});

test('saves and reads a position', () => {
  savePosition('ep-1', 95);

  expect(readPosition('ep-1')).toBe(95);
});

test('overwrites the previous position', () => {
  savePosition('ep-1', 95);
  savePosition('ep-1', 140);

  expect(readPosition('ep-1')).toBe(140);
});

test('clamps negative positions to zero', () => {
  savePosition('ep-1', -10);

  expect(readPosition('ep-1')).toBe(0);
});

test('ignores a non-finite position', () => {
  savePosition('ep-1', Number.NaN);

  expect(readPosition('ep-1')).toBe(0);
});

test('clear removes only the requested video', () => {
  savePosition('ep-1', 95);
  savePosition('ep-2', 12);

  clearPosition('ep-1');

  expect(readPosition('ep-1')).toBe(0);
  expect(readPosition('ep-2')).toBe(12);
});
