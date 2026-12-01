import AsyncStorage from '@react-native-async-storage/async-storage';
import {PermissionsAndroid, Platform} from 'react-native';
import {Dirs, FileSystem} from 'react-native-file-access';
import {create} from 'zustand';
import {createJSONStorage, persist} from 'zustand/middleware';
import {resolveAnimeMedia} from '../api/anilist';
import {errorMessage} from '../lib/errors';
import {usePlaybackStore} from '../store/playback';
import type {AnimeDownloadRequest} from '../types/api';

export type LocalDownloadStatus = 'queued' | 'downloading' | 'done' | 'error';

export interface LocalDownload {
  id: string;
  title: string;
  episode: number;
  mediaId: number;
  episodeBase: string;
  animeStatus: string;
  animeProgress: number;
  filePath: string;
  playUrl?: string;
  status: LocalDownloadStatus;
  bytes: number;
  total: number;
  error?: string;
  createdAt: number;
}

interface LocalDownloadsState {
  jobs: LocalDownload[];
  addJob: (job: LocalDownload) => void;
  patchJob: (id: string, patch: Partial<LocalDownload>) => void;
  removeJob: (id: string) => void;
}

export const DOWNLOADS_DIR = `${Dirs.DocumentDir}/downloads`;

/** Desktop transfers run in parallel, like a browser's download manager. */
const MAX_CONCURRENT_DOWNLOADS = 3;

export const useLocalDownloads = create<LocalDownloadsState>()(
  persist(
    set => ({
      jobs: [],
      addJob: job =>
        set(state => {
          const index = state.jobs.findIndex(item => item.id === job.id);
          if (index < 0) {
            return {jobs: [...state.jobs, job]};
          }
          const jobs = [...state.jobs];
          jobs[index] = job;
          return {jobs};
        }),
      patchJob: (id, patch) =>
        set(state => ({
          jobs: state.jobs.map(job =>
            job.id === id ? {...job, ...patch} : job,
          ),
        })),
      removeJob: id =>
        set(state => ({jobs: state.jobs.filter(job => job.id !== id)})),
    }),
    {
      name: 'home-server:downloads',
      version: 1,
      storage: createJSONStorage(() => AsyncStorage),
      partialize: state => ({jobs: state.jobs}),
    },
  ),
);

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

const activeTasks = new Map<string, () => Promise<void> | void>();
const lastProgress = new Map<string, number>();
let pumping = false;
let initPromise: Promise<void> | null = null;

function hashTitle(value: string): string {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

export function downloadId(title: string, episode: number): string {
  return `ep-${hashTitle(title.trim().toLowerCase())}-${episode}`;
}

function fileUri(path: string): string {
  return encodeURI(`file://${path}`);
}

async function ensureDownloadsDir(): Promise<void> {
  try {
    await FileSystem.mkdir(DOWNLOADS_DIR);
  } catch {
    // The directory already exists (or a race created it).
  }
}

/** Remove the helper pages written by an earlier local-player implementation. */
async function cleanupPlayerPages(): Promise<void> {
  try {
    const entries = await FileSystem.statDir(DOWNLOADS_DIR);
    await Promise.all(
      entries
        .filter(
          entry => entry.type === 'file' && entry.filename.endsWith('.mp4.html'),
        )
        .map(entry => FileSystem.unlink(entry.path).catch(() => {})),
    );
  } catch {
    // Directory missing or unreadable: nothing to clean.
  }
}

function patchJob(id: string, patch: Partial<LocalDownload>): void {
  useLocalDownloads.getState().patchJob(id, patch);
}

function reportProgress(id: string, bytes: number, total: number): void {
  const now = Date.now();
  if (now - (lastProgress.get(id) ?? 0) < 1000) {
    return;
  }
  lastProgress.set(id, now);
  patchJob(id, {
    bytes,
    ...(total > 0 ? {total} : null),
  });
}

async function removeFile(path: string | undefined): Promise<void> {
  if (!path) {
    return;
  }
  await FileSystem.unlink(path).catch(() => {});
}

function finishJob(
  id: string,
  bytes: number,
  total: number,
  location?: string,
): void {
  const job = useLocalDownloads.getState().jobs.find(item => item.id === id);
  if (!job) {
    return;
  }
  const filePath = location
    ? location.replace(/^file:\/\//, '')
    : job.filePath;
  lastProgress.delete(id);
  activeTasks.delete(id);
  patchJob(id, {
    status: 'done',
    bytes,
    total: total || bytes,
    filePath,
    playUrl: fileUri(filePath),
    error: undefined,
  });
  void pump();
}

function failJob(id: string, error: unknown): void {
  const job = useLocalDownloads.getState().jobs.find(item => item.id === id);
  if (!job) {
    return;
  }
  lastProgress.delete(id);
  activeTasks.delete(id);
  patchJob(id, {
    status: 'error',
    error: errorMessage(error),
  });
  void removeFile(job.filePath);
  void pump();
}

function startMacDownload(job: LocalDownload, media: {url: string; headers: Record<string, string>}): void {
  const managed = FileSystem.fetchManaged(
    media.url,
    {path: job.filePath, headers: media.headers},
    (bytes, total) => reportProgress(job.id, bytes, total),
  );
  activeTasks.set(job.id, managed.cancel);

  managed.result
    .then(async result => {
      if (!result.ok) {
        throw new Error(`Media server answered ${result.status}.`);
      }
      const info = await FileSystem.stat(job.filePath);
      finishJob(job.id, info.size, info.size);
    })
    .catch(error => failJob(job.id, error));
}

function startAndroidDownload(
  job: LocalDownload,
  media: {url: string; headers: Record<string, string>},
): void {
  const downloader = getBackgroundDownloader();
  if (!downloader) {
    failJob(job.id, new Error('Background downloader unavailable.'));
    return;
  }

  const task = downloader
    .createDownloadTask({
      id: job.id,
      url: media.url,
      destination: job.filePath,
      headers: media.headers,
      metadata: {...job},
    })
    .begin(({expectedBytes}) => {
      // The system scheduler decides when a queued task actually starts.
      patchJob(job.id, {
        status: 'downloading',
        ...(expectedBytes > 0 ? {total: expectedBytes} : null),
      });
    })
    .progress(({bytesDownloaded, bytesTotal}) =>
      reportProgress(job.id, bytesDownloaded, bytesTotal),
    )
    .done(({location, bytesDownloaded, bytesTotal}) => {
      void downloader.completeHandler(job.id);
      finishJob(job.id, bytesDownloaded, bytesTotal, location);
    })
    .error(({error}) => {
      void downloader.completeHandler(job.id);
      failJob(job.id, new Error(error));
    });

  activeTasks.set(job.id, () => task.stop());
  task.start();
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
 * Android: hand the job to the system downloader right away. The native queue
 * keeps going when the app is backgrounded or killed, like a browser download.
 */
async function enqueueAndroid(job: LocalDownload): Promise<void> {
  if (activeTasks.has(job.id)) {
    return;
  }

  try {
    await ensureAndroidNotificationPermission();
    const media = await resolveAnimeMedia(
      `${job.episodeBase}/ep-${job.episode}`,
    );
    await ensureDownloadsDir();
    if (activeTasks.has(job.id)) {
      return;
    }
    startAndroidDownload(job, media);
  } catch (error) {
    failJob(job.id, error);
  }
}

/** Android hands every job to the native queue; desktop pumps one at a time. */
function schedule(job: LocalDownload | undefined): void {
  if (!job) {
    return;
  }
  if (Platform.OS === 'android') {
    void enqueueAndroid(job);
  } else {
    void pump();
  }
}

async function startJob(job: LocalDownload): Promise<void> {
  patchJob(job.id, {
    status: 'downloading',
    bytes: 0,
    total: 0,
    error: undefined,
  });

  try {
    const media = await resolveAnimeMedia(
      `${job.episodeBase}/ep-${job.episode}`,
    );
    await ensureDownloadsDir();
    if (Platform.OS === 'android') {
      startAndroidDownload(job, media);
    } else {
      startMacDownload(job, media);
    }
  } catch (error) {
    failJob(job.id, error);
  }
}

async function pump(): Promise<void> {
  // Android tasks are already queued natively, so the queue keeps moving
  // even while the JS runtime is suspended.
  if (Platform.OS === 'android') {
    return;
  }
  if (pumping) {
    return;
  }
  pumping = true;
  try {
    // Start a few transfers in parallel, like a browser's download manager.
    // Failures still let the next queued job start.
    for (;;) {
      const jobs = useLocalDownloads.getState().jobs;
      const active = jobs.filter(job => job.status === 'downloading').length;
      if (active >= MAX_CONCURRENT_DOWNLOADS) {
        break;
      }
      const next = jobs
        .filter(job => job.status === 'queued')
        .sort((a, b) => a.createdAt - b.createdAt)[0];
      if (!next) {
        break;
      }
      await startJob(next);
    }
  } finally {
    pumping = false;
  }
  const jobs = useLocalDownloads.getState().jobs;
  if (
    jobs.some(job => job.status === 'queued') &&
    jobs.filter(job => job.status === 'downloading').length <
      MAX_CONCURRENT_DOWNLOADS
  ) {
    void pump();
  }
}

export async function downloadEpisode(
  request: AnimeDownloadRequest,
  episode: number,
): Promise<void> {
  await ensureDownloadsDir();
  const id = downloadId(request.title, episode);
  const existing = useLocalDownloads
    .getState()
    .jobs.find(job => job.id === id);

  if (existing) {
    if (existing.status === 'done') {
      if (await FileSystem.exists(existing.filePath)) {
        return;
      }
      patchJob(id, {status: 'queued', playUrl: undefined});
    } else if (existing.status === 'downloading') {
      return;
    } else if (existing.status === 'queued') {
      // Already in the native queue (Android) or waiting for the pump.
      schedule(existing);
      return;
    } else {
      patchJob(id, {status: 'queued', bytes: 0, total: 0, error: undefined});
    }
    schedule(
      useLocalDownloads.getState().jobs.find(job => job.id === id),
    );
    return;
  }

  const filePath = `${DOWNLOADS_DIR}/${id}.mp4`;
  const job: LocalDownload = {
    id,
    title: request.title,
    episode,
    mediaId: request.mediaId,
    episodeBase: request.episodeBase,
    animeStatus: request.status,
    animeProgress: request.progress,
    filePath,
    status: 'queued',
    bytes: 0,
    total: 0,
    createdAt: Date.now(),
  };

  try {
    const info = await FileSystem.stat(filePath);
    if (info.size > 0) {
      useLocalDownloads.getState().addJob({
        ...job,
        status: 'done',
        bytes: info.size,
        total: info.size,
        playUrl: fileUri(filePath),
      });
      return;
    }
  } catch {
    // Not downloaded yet.
  }

  useLocalDownloads.getState().addJob(job);
  schedule(job);
}

export async function cancelLocalDownload(id: string): Promise<void> {
  const job = useLocalDownloads.getState().jobs.find(item => item.id === id);
  if (!job) {
    return;
  }

  const cancel = activeTasks.get(id);
  activeTasks.delete(id);
  if (cancel) {
    await Promise.resolve(cancel()).catch(() => {});
  }
  await removeFile(job.filePath);
  useLocalDownloads.getState().removeJob(id);
  usePlaybackStore.getState().clear(job.id);
  void pump();
}

export async function removeLocalDownload(id: string): Promise<void> {
  await cancelLocalDownload(id);
}

/** Delete completed local downloads for episodes up to `upToEpisode`. */
export async function removeWatchedDownloads(
  title: string,
  upToEpisode: number,
): Promise<void> {
  const jobs = useLocalDownloads
    .getState()
    .jobs.filter(
      job =>
        job.title === title &&
        job.status === 'done' &&
        job.episode <= upToEpisode,
    );

  for (const job of jobs) {
    await removeLocalDownload(job.id);
  }
}

async function restoreAndroidDownloads(): Promise<void> {
  const downloader = getBackgroundDownloader();
  if (!downloader) {
    return;
  }

  let tasks: Awaited<ReturnType<typeof downloader.getExistingDownloadTasks>> = [];
  try {
    tasks = await downloader.getExistingDownloadTasks();
  } catch {
    // No native state available; reconcile the persisted jobs below.
  }

  const known = new Set<string>();
  for (const task of tasks) {
    known.add(task.id);
    const metadata = task.metadata as Partial<LocalDownload> | undefined;
    const job = useLocalDownloads.getState().jobs.find(item => item.id === task.id);

    if (task.state === 'DONE') {
      if (!job && metadata?.title && metadata.episode) {
        useLocalDownloads.getState().addJob({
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
      finishJob(
        task.id,
        task.bytesDownloaded,
        task.bytesTotal,
        task.destination ?? undefined,
      );
      continue;
    }
    if (task.state === 'FAILED' || task.state === 'STOPPED') {
      failJob(task.id, new Error('Download interrotto.'));
      continue;
    }

    const state =
      task.state === 'DOWNLOADING' ? ('downloading' as const) : ('queued' as const);

    if (job) {
      patchJob(task.id, {
        status: state,
        bytes: task.bytesDownloaded,
        total: task.bytesTotal,
      });
    } else if (metadata?.title && metadata.episode) {
      useLocalDownloads.getState().addJob({
        ...(metadata as LocalDownload),
        status: state,
        bytes: task.bytesDownloaded,
        total: task.bytesTotal,
      });
    }

    task
      .begin(({expectedBytes}) => {
        patchJob(task.id, {
          status: 'downloading',
          ...(expectedBytes > 0 ? {total: expectedBytes} : null),
        });
      })
      .progress(({bytesDownloaded, bytesTotal}) =>
        reportProgress(task.id, bytesDownloaded, bytesTotal),
      )
      .done(({location, bytesDownloaded, bytesTotal}) => {
        void downloader.completeHandler(task.id);
        finishJob(task.id, bytesDownloaded, bytesTotal, location);
      })
      .error(({error}) => {
        void downloader.completeHandler(task.id);
        failJob(task.id, new Error(error));
      });

    activeTasks.set(task.id, () => task.stop());
  }

  for (const job of useLocalDownloads.getState().jobs) {
    if (known.has(job.id)) {
      continue;
    }
    // Native queue lost this job (app updated/killed): start it again.
    if (job.status === 'downloading') {
      patchJob(job.id, {status: 'queued', bytes: 0, total: 0, error: undefined});
    }
    if (
      job.status === 'queued' ||
      job.status === 'downloading'
    ) {
      schedule(useLocalDownloads.getState().jobs.find(item => item.id === job.id));
    }
  }
}

async function restoreMacDownloads(): Promise<void> {
  for (const job of useLocalDownloads.getState().jobs) {
    if (job.status === 'downloading') {
      // A desktop download cannot survive a restart: queue it again.
      patchJob(job.id, {status: 'queued', bytes: 0, total: 0, error: undefined});
    }
  }
}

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
    if (Platform.OS === 'android') {
      await restoreAndroidDownloads();
    } else {
      await restoreMacDownloads();
    }
    void pump();
  })();

  return initPromise;
}
