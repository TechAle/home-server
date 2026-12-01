import {PermissionsAndroid, Platform} from 'react-native';
import {MAX_CONCURRENT_DOWNLOADS} from '../constants';
import {fileUri} from '../paths';
import {useLocalDownloads} from '../../store/downloads';
import type {LocalDownload, TransferAdapter, TransferEvents} from '../../types/downloads';

type BackgroundDownloader = typeof import('@kesha-antonov/react-native-background-downloader');

let backgroundDownloader: BackgroundDownloader | null = null;
let backgroundConfigured = false;

function getBackgroundDownloader(): BackgroundDownloader | null {
  if (Platform.OS !== 'android') {
    return null;
  }
  if (!backgroundDownloader) {
    // Required lazily: the native TurboModule does not exist on macOS.
    backgroundDownloader = require('@kesha-antonov/react-native-background-downloader') as BackgroundDownloader;
  }
  if (!backgroundConfigured) {
    backgroundDownloader.setConfig({
      maxParallelDownloads: MAX_CONCURRENT_DOWNLOADS,
      showNotificationsEnabled: true,
      showCompletionNotification: true,
    });
    backgroundConfigured = true;
  }
  return backgroundDownloader;
}

let notificationPermissionAsked = false;

/** Android 13+ needs a runtime permission to show download notifications. */
async function ensureAndroidNotificationPermission(): Promise<void> {
  if (
    Platform.OS !== 'android' ||
    Number(Platform.Version) < 33 ||
    notificationPermissionAsked
  ) {
    return;
  }
  notificationPermissionAsked = true;
  try {
    const granted = await PermissionsAndroid.check(
      PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
    );
    if (!granted) {
      await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
      );
    }
  } catch {
    // Notifications are optional: the download still runs.
  }
}

/**
 * Android hands every job to the system downloader, which keeps running when
 * the app is backgrounded or killed, like a browser download.
 */
export const androidTransfer: TransferAdapter = {
  queuesNatively: true,

  async start(job, media, events) {
    const downloader = getBackgroundDownloader();
    if (!downloader) {
      throw new Error('Background downloader unavailable.');
    }

    await ensureAndroidNotificationPermission();

    const task = downloader
      .createDownloadTask({
        id: job.id,
        url: media.url,
        destination: job.filePath,
        headers: media.headers,
        metadata: {...job},
      })
      .begin(({expectedBytes}) => events.started(expectedBytes))
      .progress(({bytesDownloaded, bytesTotal}) =>
        events.progress(bytesDownloaded, bytesTotal),
      )
      .done(({location, bytesDownloaded, bytesTotal}) => {
        void downloader.completeHandler(job.id);
        events.done({
          location,
          bytes: bytesDownloaded,
          total: bytesTotal,
        });
      })
      .error(({error}) => {
        void downloader.completeHandler(job.id);
        events.error(new Error(error));
      });

    task.start();
    return () => task.stop();
  },

  async restore(
    eventsFor: (id: string) => TransferEvents,
    jobs: LocalDownload[],
    onAttached: (id: string, cancel: () => void) => void,
  ): Promise<Set<string>> {
    const downloader = getBackgroundDownloader();
    if (!downloader) {
      return new Set();
    }

    let tasks: Awaited<ReturnType<typeof downloader.getExistingDownloadTasks>> =
      [];
    try {
      tasks = await downloader.getExistingDownloadTasks();
    } catch {
      // No native state available; reconcile the persisted jobs in the queue.
    }

    const store = useLocalDownloads.getState();
    const known = new Set<string>();

    for (const task of tasks) {
      known.add(task.id);
      const metadata = task.metadata as Partial<LocalDownload> | undefined;
      const job = jobs.find(item => item.id === task.id);

      if (task.state === 'DONE') {
        if (!job && metadata?.title && metadata.episode) {
          store.addJob({
            ...(metadata as LocalDownload),
            status: 'done',
            bytes: task.bytesDownloaded,
            total: task.bytesTotal,
            filePath: task.destination ?? (metadata as LocalDownload).filePath,
            playUrl: task.destination
              ? fileUri(task.destination.replace(/^file:\/\//, ''))
              : (metadata as LocalDownload).playUrl,
          });
        }
        eventsFor(task.id).done({
          bytes: task.bytesDownloaded,
          total: task.bytesTotal,
          location: task.destination ?? undefined,
        });
        continue;
      }
      if (task.state === 'FAILED' || task.state === 'STOPPED') {
        eventsFor(task.id).error(new Error('Download interrotto.'));
        continue;
      }

      const state =
        task.state === 'DOWNLOADING' ? ('downloading' as const) : ('queued' as const);

      if (job) {
        useLocalDownloads.getState().patchJob(task.id, {
          status: state,
          bytes: task.bytesDownloaded,
          total: task.bytesTotal,
        });
      } else if (metadata?.title && metadata.episode) {
        store.addJob({
          ...(metadata as LocalDownload),
          status: state,
          bytes: task.bytesDownloaded,
          total: task.bytesTotal,
        });
      }

      const current = useLocalDownloads
        .getState()
        .jobs.find(item => item.id === task.id);
      if (!current) {
        continue;
      }

      const events = eventsFor(current.id);
      task
        .begin(({expectedBytes}) => events.started(expectedBytes))
        .progress(({bytesDownloaded, bytesTotal}) =>
          events.progress(bytesDownloaded, bytesTotal),
        )
        .done(({location, bytesDownloaded, bytesTotal}) => {
          void downloader.completeHandler(task.id);
          events.done({
            location,
            bytes: bytesDownloaded,
            total: bytesTotal,
          });
        })
        .error(({error}) => {
          void downloader.completeHandler(task.id);
          events.error(new Error(error));
        });

      onAttached(task.id, () => task.stop());
    }

    return known;
  },
};
