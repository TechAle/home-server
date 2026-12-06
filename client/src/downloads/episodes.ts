import {FileSystem} from 'react-native-file-access';
import type {AnimeDownloadRequest} from '../types/api';
import type {LocalDownload} from '../types/downloads';
import {usePlaybackStore} from '../store/playback';
import {downloadId, DOWNLOADS_DIR, ensureDownloadsDir, removeFile} from './paths';
import {downloadQueue} from './queue';
import {useLocalDownloads} from '../store/downloads';
import {refreshSkipTimes, skipDeps} from './skipTimes';
import {
  adoptDownload,
  enqueueDownload,
  removeDownload,
  retryDownload,
  type DownloadJobDeps,
} from './jobs';

const deps: DownloadJobDeps = {
  removeFile,
  clearPlayback: id => usePlaybackStore.getState().clear(id),
  refreshSkip: id => {
    void refreshSkipTimes(id, skipDeps);
  },
};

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
      // The file disappeared outside the app: retry clears the old skip data.
      retryDownload(id);
    } else if (existing.status === 'downloading') {
      return;
    } else if (existing.status === 'queued') {
      // Already in the native queue (Android) or waiting for the pump.
      downloadQueue.schedule(existing);
      return;
    } else {
      retryDownload(id);
    }
    downloadQueue.schedule(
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
    malId: request.malId ?? null,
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
      adoptDownload(
        {
          id,
          status: 'done',
          bytes: info.size,
          total: info.size,
          metadata: job,
          filePath,
        },
        deps,
      );
      return;
    }
  } catch {
    // Not downloaded yet.
  }

  enqueueDownload(job);
  downloadQueue.schedule(job);
}

export async function cancelLocalDownload(id: string): Promise<void> {
  if (!useLocalDownloads.getState().jobs.some(item => item.id === id)) {
    return;
  }

  await downloadQueue.cancel(id);
  await removeDownload(id, deps);
  void downloadQueue.pump();
}

export async function removeLocalDownload(id: string): Promise<void> {
  await cancelLocalDownload(id);
}

/** Delete completed local downloads for episodes up to `upToEpisode`. */
export async function removeWatchedDownloads(
  title: string,
  upToEpisode: number,
  mediaId?: number,
): Promise<void> {
  const jobs = useLocalDownloads
    .getState()
    .jobs.filter(
      job =>
        (mediaId !== undefined ? job.mediaId === mediaId : job.title === title) &&
        job.status === 'done' &&
        job.episode <= upToEpisode,
    );

  for (const job of jobs) {
    await removeLocalDownload(job.id);
  }
}
