import {FileSystem} from 'react-native-file-access';

const BASE64 =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** Small base64 decoder: Hermes does not guarantee atob. */
function decodeBase64(value: string): Uint8Array {
  const clean = value.replace(/[^A-Za-z0-9+/=]/g, '');
  const padding = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
  const length = Math.floor((clean.length * 3) / 4) - padding;
  const bytes = new Uint8Array(Math.max(0, length));
  let out = 0;

  for (let index = 0; index < clean.length; index += 4) {
    const a = BASE64.indexOf(clean[index] ?? 'A');
    const b = BASE64.indexOf(clean[index + 1] ?? 'A');
    const c = BASE64.indexOf(clean[index + 2] ?? 'A');
    const d = BASE64.indexOf(clean[index + 3] ?? 'A');
    if (out < length) bytes[out++] = (a << 2) | (b >> 4);
    if (out < length) bytes[out++] = ((b & 15) << 4) | (c >> 2);
    if (out < length) bytes[out++] = ((c & 3) << 6) | d;
  }

  return bytes;
}

interface Box {
  start: number;
  end: number;
  header: number;
  type: string;
}

function readBox(view: DataView, offset: number, limit: number): Box | null {
  if (offset + 8 > limit) return null;
  let size = view.getUint32(offset);
  const type = String.fromCharCode(
    view.getUint8(offset + 4),
    view.getUint8(offset + 5),
    view.getUint8(offset + 6),
    view.getUint8(offset + 7),
  );
  let header = 8;

  if (size === 1) {
    if (offset + 16 > limit) return null;
    const high = view.getUint32(offset + 8);
    const low = view.getUint32(offset + 12);
    size = high * 2 ** 32 + low;
    header = 16;
  } else if (size === 0) {
    size = limit - offset;
  }

  if (size < header || offset + size > limit) return null;
  return {start: offset, end: offset + size, header, type};
}

/** Find `moov` at a box boundary or by scanning a chunk read from mid-file. */
function findMoov(view: DataView, length: number): Box | null {
  let offset = 0;
  while (offset + 8 <= length) {
    const box = readBox(view, offset, length);
    if (!box) break;
    if (box.type === 'moov') return box;
    offset = box.end;
  }

  for (let index = 4; index + 4 <= length; index += 1) {
    if (
      view.getUint8(index) !== 0x6d ||
      view.getUint8(index + 1) !== 0x6f ||
      view.getUint8(index + 2) !== 0x6f ||
      view.getUint8(index + 3) !== 0x76
    ) {
      continue;
    }
    const box = readBox(view, index - 4, length);
    if (box?.type === 'moov') return box;
  }

  return null;
}

function parseMvhd(view: DataView, box: Box): number | null {
  const content = box.start + box.header;
  if (content + 4 > box.end) return null;
  const version = view.getUint8(content);
  let timescale: number;
  let duration: number;

  if (version === 1) {
    if (content + 32 > box.end) return null;
    timescale = view.getUint32(content + 20);
    const high = view.getUint32(content + 24);
    const low = view.getUint32(content + 28);
    duration = high * 2 ** 32 + low;
  } else {
    if (content + 20 > box.end) return null;
    timescale = view.getUint32(content + 12);
    duration = view.getUint32(content + 16);
  }

  if (!Number.isFinite(timescale) || timescale <= 0) return null;
  if (!Number.isFinite(duration) || duration <= 0) return null;
  const seconds = duration / timescale;
  return Number.isFinite(seconds) && seconds > 0 ? seconds : null;
}

/**
 * Read the duration from a standard MP4 (`moov`/`mvhd`). Fragmented MP4 files
 * whose `mvhd` duration is zero return null and fall back to the player.
 */
export function parseMp4Duration(bytes: Uint8Array): number | null {
  if (bytes.byteLength < 16) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const moov = findMoov(view, bytes.byteLength);
  if (!moov) return null;

  let offset = moov.start + moov.header;
  while (offset + 8 <= moov.end) {
    const box = readBox(view, offset, moov.end);
    if (!box) break;
    if (box.type === 'mvhd') return parseMvhd(view, box);
    offset = box.end;
  }
  return null;
}

/** Duration in seconds, or null when the file is not a readable MP4. */
export async function readVideoDuration(path: string): Promise<number | null> {
  try {
    const info = await FileSystem.stat(path);
    if (!info.size) return null;

    const headLength = Math.min(info.size, 256 * 1024);
    const head = decodeBase64(
      await FileSystem.readFileChunk(path, 0, headLength, 'base64'),
    );
    const fromHead = parseMp4Duration(head);
    if (fromHead) return fromHead;

    if (info.size <= headLength) return null;
    const tailLength = Math.min(info.size, 2 * 1024 * 1024);
    const tail = decodeBase64(
      await FileSystem.readFileChunk(
        path,
        info.size - tailLength,
        tailLength,
        'base64',
      ),
    );
    return parseMp4Duration(tail);
  } catch {
    return null;
  }
}
