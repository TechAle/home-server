import {cleanupPlayerPages, ensureDownloadsDir} from './paths';
import {downloadQueue} from './queue';
import {useLocalDownloads} from '../store/downloads';

let initPromise: Promise<void> | null = null;

/** Hydrate the store, reconcile interrupted jobs, then resume the queue. */
export function initLocalDownloads(): Promise<void> {
  if (initPromise) {
    return initPromise;
  }

  initPromise = (async () => {
    if (!useLocalDownloads.persist.hasHydrated()) {
      await new Promise<void>(resolve => {
        const unsubscribe = useLocalDownloads.persist.onFinishHydration(() => {
          unsubscribe();
          resolve();
        });
      });
    }

    await ensureDownloadsDir();
    void cleanupPlayerPages();
    await downloadQueue.restore();
    void downloadQueue.pump();
  })();

  return initPromise;
}
