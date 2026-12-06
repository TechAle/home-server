import {usePlaybackStore} from '../store/playback';

/** Saved playback position in seconds; 0 when the video was never opened. */
export function readPosition(id: string): number {
  return usePlaybackStore.getState().positions[id] ?? 0;
}

/** Persist a position; non-finite and negative values are ignored/clamped. */
export function savePosition(id: string, seconds: number): void {
  if (!Number.isFinite(seconds)) {
    return;
  }
  usePlaybackStore.getState().save(id, Math.max(0, seconds));
}

export function clearPosition(id: string): void {
  usePlaybackStore.getState().clear(id);
}
