import {errorMessage} from '../lib/errors';
import {useLocalDownloads} from '../store/downloads';
import type {
  LocalDownload,
  LocalDownloadStatus,
  LocalSkipData,
} from '../types/downloads';
import {fileUri} from './paths';
import {clearPosition} from './positions';

export interface DownloadJobDeps {
  removeFile: (path: string) => Promise<void> | void;
  refreshSkip: (id: string) => void;
}

export interface AdoptDownloadInput {
  id: string;
  status: LocalDownloadStatus;
  bytes: number;
  total: number;
  metadata?: Partial<LocalDownload> | null;
  filePath?: string;
  playUrl?: string;
  error?: string;
}

const find = (id: string) =>
  useLocalDownloads.getState().jobs.find(job => job.id === id);

const patch = (id: string, changes: Partial<LocalDownload>) =>
  useLocalDownloads.getState().patchJob(id, changes);

/** Add a brand-new job in the queued state. */
export function enqueueDownload(job: LocalDownload): void {
  useLocalDownloads.getState().addJob({
    ...job,
    status: 'queued',
    bytes: 0,
    total: 0,
    error: undefined,
    playUrl: undefined,
    skip: undefined,
  });
}

/** Reset a failed or lost file to queued, dropping data from the old file. */
export function retryDownload(id: string): void {
  if (!find(id)) {
    return;
  }
  patch(id, {
    status: 'queued',
    bytes: 0,
    total: 0,
    error: undefined,
    playUrl: undefined,
    skip: undefined,
  });
}

/**
 * Mark a job as running. `resetBytes` is used when a desktop queue starts a
 * job again; a native restore keeps the bytes it already downloaded.
 */
export function startDownload(
  id: string,
  total?: number,
  resetBytes = false,
): void {
  if (!find(id)) {
    return;
  }
  patch(id, {
    status: 'downloading',
    ...(resetBytes ? {bytes: 0, total: 0} : null),
    ...(typeof total === 'number' && Number.isFinite(total) && total > 0
      ? {total}
      : null),
    error: undefined,
    playUrl: undefined,
    skip: undefined,
  });
}

export function reportProgress(
  id: string,
  bytes: number,
  total: number,
): void {
  if (!Number.isFinite(bytes) || !find(id)) {
    return;
  }
  patch(id, {
    bytes: Math.max(0, bytes),
    ...(Number.isFinite(total) && total > 0 ? {total} : null),
  });
}

export function completeDownload(
  id: string,
  result: {bytes: number; total: number; location?: string},
  deps: DownloadJobDeps,
): void {
  const job = find(id);
  if (!job) {
    return;
  }
  const filePath = result.location
    ? result.location.replace(/^file:\/\//, '')
    : job.filePath;
  const bytes =
    Number.isFinite(result.bytes) && result.bytes > 0 ? result.bytes : job.bytes;
  const total =
    Number.isFinite(result.total) && result.total > 0 ? result.total : bytes;
  patch(id, {
    status: 'done',
    bytes,
    total,
    filePath,
    playUrl: fileUri(filePath),
    error: undefined,
  });
  deps.refreshSkip(id);
}

export function failDownload(
  id: string,
  error: unknown,
  deps: DownloadJobDeps,
): void {
  const job = find(id);
  if (!job) {
    return;
  }
  patch(id, {
    status: 'error',
    error: errorMessage(error),
    playUrl: undefined,
    skip: undefined,
  });
  void deps.removeFile(job.filePath);
}

/** Skip data is only meaningful once the local file exists. */
export function setDownloadSkip(id: string, skip: LocalSkipData): void {
  const job = find(id);
  if (!job || job.status !== 'done') {
    return;
  }
  patch(id, {skip});
}

export async function removeDownload(
  id: string,
  deps: DownloadJobDeps,
): Promise<void> {
  const job = find(id);
  if (!job) {
    return;
  }
  await deps.removeFile(job.filePath);
  clearPosition(id);
  useLocalDownloads.getState().removeJob(id);
}

/**
 * Rebuild a job from the native transfer state (Android restore): adopt a
 * missing job from its metadata, then apply the target state's invariants.
 */
export function adoptDownload(
  input: AdoptDownloadInput,
  deps: DownloadJobDeps,
): void {
  const existing = find(input.id);
  const metadata = input.metadata ?? {};
  if (
    !existing &&
    (typeof metadata.title !== 'string' || !Number.isInteger(metadata.episode))
  ) {
    return;
  }

  // The native adapter restores a full job from its metadata; this cast is
  // safe because the guard above only rejects metadata without a title/episode.
  const base = (existing ?? metadata) as LocalDownload;
  const bytes =
    Number.isFinite(input.bytes) && input.bytes > 0 ? input.bytes : base.bytes;
  const total =
    Number.isFinite(input.total) && input.total > 0
      ? input.total
      : bytes || base.total;
  const filePath = input.filePath ?? base.filePath;

  if (input.status === 'done') {
    useLocalDownloads.getState().addJob({
      ...base,
      id: input.id,
      status: 'done',
      bytes,
      total,
      filePath,
      playUrl: input.playUrl ?? (filePath ? fileUri(filePath) : base.playUrl),
      error: undefined,
    });
    deps.refreshSkip(input.id);
    return;
  }

  if (input.status === 'error') {
    useLocalDownloads.getState().addJob({
      ...base,
      id: input.id,
      status: 'error',
      bytes,
      total,
      filePath,
      error: input.error ?? base.error ?? 'Download interrotto.',
      playUrl: undefined,
      skip: undefined,
    });
    void deps.removeFile(filePath);
    return;
  }

  useLocalDownloads.getState().addJob({
    ...base,
    id: input.id,
    status: input.status,
    bytes,
    total,
    filePath,
    error: undefined,
    playUrl: undefined,
    skip: undefined,
  });
}
