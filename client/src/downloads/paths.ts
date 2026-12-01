import {Dirs, FileSystem} from 'react-native-file-access';

export const DOWNLOADS_DIR = `${Dirs.DocumentDir}/downloads`;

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

export function fileUri(path: string): string {
  return encodeURI(`file://${path}`);
}

export async function ensureDownloadsDir(): Promise<void> {
  try {
    await FileSystem.mkdir(DOWNLOADS_DIR);
  } catch {
    // The directory already exists (or a race created it).
  }
}

/** Remove the helper pages written by an earlier local-player implementation. */
export async function cleanupPlayerPages(): Promise<void> {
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

export async function removeFile(path: string | undefined): Promise<void> {
  if (!path) {
    return;
  }
  await FileSystem.unlink(path).catch(() => {});
}
