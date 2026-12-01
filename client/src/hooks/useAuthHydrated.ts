import {useEffect, useState} from 'react';
import {useAuthStore} from '../store/auth';
import {whenHydrated} from '../store/hydrate';

/**
 * The persisted key is read from AsyncStorage asynchronously. Waiting for the
 * rehydration avoids a flash of the login screen for a signed-in user.
 *
 * If storage is unavailable (e.g. the native module is not linked), Zustand
 * never reports the hydration as finished, so a timeout lets the app continue
 * instead of staying on the splash forever.
 */
const HYDRATION_TIMEOUT_MS = 2_000;

export function useAuthHydrated(): boolean {
  const [hydrated, setHydrated] = useState(() =>
    useAuthStore.persist.hasHydrated(),
  );

  useEffect(() => {
    if (useAuthStore.persist.hasHydrated()) {
      setHydrated(true);
      return;
    }

    let active = true;
    void whenHydrated(useAuthStore, {
      timeoutMs: HYDRATION_TIMEOUT_MS,
      label: 'auth',
    }).then(() => {
      if (active) {
        setHydrated(true);
      }
    });

    return () => {
      active = false;
    };
  }, []);

  return hydrated;
}
