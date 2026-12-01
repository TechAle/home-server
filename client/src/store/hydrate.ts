interface HydratableStore {
  persist: {
    hasHydrated: () => boolean;
    onFinishHydration: (listener: () => void) => () => void;
  };
}

interface HydrationOptions {
  /** Give up after this delay when the native storage is unavailable. */
  timeoutMs?: number;
  /** Label used in the timeout warning. */
  label?: string;
}

/**
 * Resolve once a persisted store has read its data from storage. The optional
 * timeout keeps the app usable when AsyncStorage is not linked.
 */
export function whenHydrated(
  store: HydratableStore,
  {timeoutMs, label = 'store'}: HydrationOptions = {},
): Promise<void> {
  if (store.persist.hasHydrated()) {
    return Promise.resolve();
  }

  return new Promise<void>(resolve => {
    let done = false;
    let timeoutId: ReturnType<typeof setTimeout> | undefined;

    const finish = () => {
      if (done) {
        return;
      }
      done = true;
      if (timeoutId) {
        clearTimeout(timeoutId);
      }
      unsubscribe();
      resolve();
    };

    const unsubscribe = store.persist.onFinishHydration(finish);

    // Hydration may have completed between the check and the subscription.
    if (store.persist.hasHydrated()) {
      finish();
      return;
    }

    if (timeoutMs !== undefined) {
      timeoutId = setTimeout(() => {
        console.warn(
          `[${label}] storage did not hydrate in time; continuing without it`,
        );
        finish();
      }, timeoutMs);
    }
  });
}
