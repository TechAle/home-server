import {usePlaybackStore} from '@/store/playback';

beforeAll(async () => {
  if (!usePlaybackStore.persist.hasHydrated()) {
    await new Promise<void>(resolve => {
      const unsubscribe = usePlaybackStore.persist.onFinishHydration(() => {
        unsubscribe();
        resolve();
      });
    });
  }
});

afterEach(() => {
  const {positions, clear} = usePlaybackStore.getState();
  for (const id of Object.keys(positions)) {
    clear(id);
  }
});

test('save stores the position per local download id', () => {
  usePlaybackStore.getState().save('ep-abc-1', 95);
  usePlaybackStore.getState().save('ep-abc-2', 12);

  const {positions} = usePlaybackStore.getState();
  expect(positions['ep-abc-1']).toBe(95);
  expect(positions['ep-abc-2']).toBe(12);
});

test('save overwrites the previous position of the same video', () => {
  usePlaybackStore.getState().save('ep-abc-1', 95);
  usePlaybackStore.getState().save('ep-abc-1', 140);

  expect(usePlaybackStore.getState().positions['ep-abc-1']).toBe(140);
});

test('save clamps negative positions to zero', () => {
  usePlaybackStore.getState().save('ep-abc-1', -10);

  expect(usePlaybackStore.getState().positions['ep-abc-1']).toBe(0);
});

test('clear removes only the requested video', () => {
  usePlaybackStore.getState().save('ep-abc-1', 95);
  usePlaybackStore.getState().save('ep-abc-2', 12);

  usePlaybackStore.getState().clear('ep-abc-1');

  const {positions} = usePlaybackStore.getState();
  expect(positions['ep-abc-1']).toBeUndefined();
  expect(positions['ep-abc-2']).toBe(12);
});

test('clear is a no-op for an unknown id', () => {
  const before = usePlaybackStore.getState().positions;

  usePlaybackStore.getState().clear('missing');

  expect(usePlaybackStore.getState().positions).toBe(before);
});
