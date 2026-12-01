import {parseMp4Duration} from '@/downloads/metadata';

function box(type: string, content: Uint8Array): Uint8Array {
  const out = new Uint8Array(8 + content.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, out.length);
  out.set(
    Array.from(type).map(character => character.charCodeAt(0)),
    4,
  );
  out.set(content, 8);
  return out;
}

function mvhd(timescale: number, duration: number): Uint8Array {
  const content = new Uint8Array(100);
  const view = new DataView(content.buffer);
  content[0] = 0; // version 0
  view.setUint32(12, timescale);
  view.setUint32(16, duration);
  return box('mvhd', content);
}

test('reads the duration from a moov/mvhd box', () => {
  const moov = box('moov', mvhd(1000, 1_440_000));
  expect(parseMp4Duration(moov)).toBe(1440);
});

test('finds moov when the chunk starts mid-file', () => {
  const junk = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]);
  const moov = box('moov', mvhd(1000, 1_320_000));
  const chunk = new Uint8Array(junk.length + moov.length);
  chunk.set(junk);
  chunk.set(moov, junk.length);
  expect(parseMp4Duration(chunk)).toBe(1320);
});

test('returns null for a file without a valid mvhd', () => {
  expect(parseMp4Duration(new Uint8Array([0, 0, 0, 0]))).toBeNull();
  expect(parseMp4Duration(box('moov', new Uint8Array(12)))).toBeNull();
});
