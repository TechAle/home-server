import {PermissionsAndroid, Platform} from 'react-native';
import {MAX_CONCURRENT_DOWNLOADS} from '../constants';
import {removeFile} from '../paths';
import {useLocalDownloads} from '../../store/downloads';
import {usePlaybackStore} from '../../store/playback';
import {refreshSkipTimes, skipDeps} from '../skipTimes';
import {adoptDownload, type DownloadJobDeps} from '../jobs';
import type {LocalDownload, TransferAdapter, TransferEvents} from '../../types/downloads';

const jobDeps: DownloadJobDeps = {
  removeFile,
  clearPlayback: id => usePlaybackStore.getState().clear(id),
  refreshSkip: id => {
    void refreshSkipTimes(id, skipDeps);
  },
};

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

    const known = new Set<string>();

    for (const task of tasks) {
      known.add(task.id);
      const metadata = task.metadata as Partial<LocalDownload> | undefined;

      if (task.state === 'DONE') {
        adoptDownload(
          {
            id: task.id,
            status: 'done',
            bytes: task.bytesDownloaded,
            total: task.bytesTotal,
            metadata,
            filePath: task.destination
              ? task.destination.replace(/^file:\/\//, '')
              : undefined,
            playUrl: task.destination ? undefined : metadata?.playUrl,
          },
          jobDeps,
        );
        continue;
      }
      if (task.state === 'FAILED' || task.state === 'STOPPED') {
        adoptDownload(
          {
            id: task.id,
            status: 'error',
            bytes: task.bytesDownloaded,
            total: task.bytesTotal,
            metadata,
            error: 'Download interrotto.',
          },
          jobDeps,
        );
        continue;
      }

      const state =
        task.state === 'DOWNLOADING' ? ('downloading' as const) : ('queued' as const);
      adoptDownload(
        {
          id: task.id,
          status: state,
          bytes: task.bytesDownloaded,
          total: task.bytesTotal,
          metadata,
        },
        jobDeps,
      );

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
