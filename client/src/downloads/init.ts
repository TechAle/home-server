import {cleanupPlayerPages, ensureDownloadsDir} from './paths';
import {downloadQueue} from './queue';
import {useLocalDownloads} from '../store/downloads';
import {whenHydrated} from '../store/hydrate';

let initPromise: Promise<void> | null = null;

/** Hydrate the store, reconcile interrupted jobs, then resume the queue. */
export function initLocalDownloads(): Promise<void> {
  if (initPromise) {
    return initPromise;
  }

  initPromise = (async () => {
    await whenHydrated(useLocalDownloads);

    await ensureDownloadsDir();
    void cleanupPlayerPages();
    await downloadQueue.restore();
    void downloadQueue.pump();
  })();

  return initPromise;
}
