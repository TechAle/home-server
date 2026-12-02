import {useEffect, useState} from 'react';
import {whenHydrated} from '../store/hydrate';
import {usePlaybackStore} from '../store/playback';

const HYDRATION_TIMEOUT_MS = 2_000;

/**
 * Persisted playback positions are read from AsyncStorage asynchronously. The
 * player waits for this before loading a local file: otherwise a cold start can
 * open the episode at 0 and overwrite the saved position.
 */
export function usePlaybackHydrated(): boolean {
  const [hydrated, setHydrated] = useState(() =>
    usePlaybackStore.persist.hasHydrated(),
  );

  useEffect(() => {
    if (hydrated) {
      return;
    }

    let active = true;
    void whenHydrated(usePlaybackStore, {
      timeoutMs: HYDRATION_TIMEOUT_MS,
      label: 'playback',
    }).then(() => {
      if (active) {
        setHydrated(true);
      }
    });

    return () => {
      active = false;
    };
  }, [hydrated]);

  return hydrated;
}
