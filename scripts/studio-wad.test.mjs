import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createDemoStudioWad, parseStudioWad, parseWadPalette, readWadImage, wadImageRgba, WAD_LIMITS,
} from '../src/lib/goldsrc-assets/studio-wad.mjs';

const put = (dst, offset, string) => dst.set(new TextEncoder().encode(string), offset);
const viewOf = (bytes) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
const rgbaAt = (result, x, y) => Array.from(result.rgba.slice((y * result.width + x) * 4, (y * result.width + x) * 4 + 4));

function pack(format, entries) {
  const directoryOffset = 12 + entries.reduce((sum, entry) => sum + entry.bytes.length, 0);
  const bytes = new Uint8Array(directoryOffset + entries.length * 32);
  const view = viewOf(bytes);
  put(bytes, 0, format);
  view.setInt32(4, entries.length, true);
  view.setInt32(8, directoryOffset, true);
  let position = 12;
  entries.forEach((entry, index) => {
    const record = directoryOffset + index * 32;
    bytes.set(entry.bytes, position);
    view.setInt32(record, position, true);
    view.setInt32(record + 4, entry.bytes.length, true);
    view.setInt32(record + 8, entry.bytes.length, true);
    bytes[record + 12] = entry.type;
    bytes[record + 13] = entry.compression || 0;
    put(bytes, record + 16, entry.name);
    position += entry.bytes.length;
  });
  return bytes;
}
function makeWad2Textures({ embeddedPalette = false } = {}) {
  const pixels = new Uint8Array(40 + 64 + 16 + 4 + 1);
  const view = viewOf(pixels);
  put(pixels, 0, 'STONE');
  view.setUint32(16, 8, true);
  view.setUint32(20, 8, true);
  [40, 104, 120, 124].forEach((offset, index) => view.setUint32(24 + index * 4, offset, true));
  pixels.fill(7, 40);
  const qpic = new Uint8Array(12);
  viewOf(qpic).setUint32(0, 2, true);
  viewOf(qpic).setUint32(4, 2, true);
  qpic.set([0, 7, 128, 255], 8);
  const colors = new Uint8Array(768);
  colors.set([22, 111, 201], 7 * 3);
  const entries = [
    { type: 68, name: 'STONE', bytes: pixels },
    { type: 66, name: 'LABEL', bytes: qpic },
    { type: 67, name: 'BEEP', bytes: new Uint8Array(40) },
  ];
  if (embeddedPalette) entries.push({ type: 64, name: 'PALETTE', bytes: colors });
  return { bytes: pack('WAD2', entries), colors };
}

test('reads all authored WAD3 textures and native mip dimensions', () => {
  const wad = parseStudioWad(createDemoStudioWad());
  assert.equal(wad.format, 'WAD3');
  assert.equal(wad.invalidCount, 0);
  assert.deepEqual(wad.entries.map(item => [item.name, item.kind]), [
    ['signal_tiles', 'miptex'], ['{filter_grate', 'miptex'], ['signal_halo', 'decal'],
  ]);
  assert(wad.entries.every(item => item.previewable));
  const image = readWadImage(wad, 0);
  assert.equal(image.paletteSource, 'Embedded');
  assert.deepEqual(image.mipLevels.map(mip => [mip.level, mip.width, mip.height]), [
    [0, 64, 64], [1, 32, 32], [2, 16, 16], [3, 8, 8],
  ]);
  const mip = wadImageRgba(image, 3);
  assert.deepEqual([mip.width, mip.height, mip.rgba.length], [8, 8, 8 * 8 * 4]);
  assert.deepEqual(rgbaAt(mip, 0, 0), [34, 43, 62, 255]);
});

test('masks index 255 only for named masked textures and preserves gradient decals', () => {
  const wad = parseStudioWad(createDemoStudioWad());
  const grate = readWadImage(wad, 1);
  const masked = wadImageRgba(grate);
  assert.equal(masked.alphaMode, 'mask');
  assert.deepEqual(rgbaAt(masked, 7, 7), [0, 0, 255, 0]);
  assert.equal(rgbaAt(masked, 3, 3)[3], 255);
  assert.deepEqual(rgbaAt(wadImageRgba(grate, 0, { alphaMode: 'opaque' }), 7, 7), [0, 0, 255, 255]);
  const halo = readWadImage(wad, 2);
  const ring = wadImageRgba(halo);
  assert.equal(ring.alphaMode, 'gradient');
  assert.deepEqual(rgbaAt(ring, 31, 31), [255, 164, 73, 0]);
  assert(rgbaAt(ring, 31, 17)[3] > 200);
});

test('supports Quake WAD2’s distinct mip texture type, QPIC, and chosen RGB palette', () => {
  const { bytes, colors } = makeWad2Textures();
  const wad = parseStudioWad(bytes.buffer);
  assert.deepEqual(wad.entries.map(entry => entry.kind), ['miptex', 'picture', 'sound']);
  assert.equal(wad.entries[2].previewable, false);
  const texture = readWadImage(wad, 0);
  assert.equal(texture.palette, null);
  assert.throws(() => wadImageRgba(texture), /No palette/);
  const low = wadImageRgba(texture, 3, { externalPalette: parseWadPalette(colors) });
  assert.deepEqual([low.width, low.height], [1, 1]);
  assert.deepEqual(rgbaAt(low, 0, 0), [22, 111, 201, 255]);
  const pic = readWadImage(wad, 1);
  assert.equal(pic.mipLevels.length, 1);
  assert.deepEqual(rgbaAt(wadImageRgba(pic, 0, { previewIndices: true }), 0, 1), [128, 128, 128, 255]);
  assert.equal(rgbaAt(wadImageRgba(pic, 0, { externalPalette: colors, alphaMode: 'mask' }), 1, 1)[3], 0);
  const shared = parseStudioWad(makeWad2Textures({ embeddedPalette: true }).bytes);
  assert.equal(readWadImage(shared, 0).paletteSource, 'Archive palette');
  assert.deepEqual(rgbaAt(wadImageRgba(readWadImage(shared, 0)), 0, 0), [22, 111, 201, 255]);
  assert.throws(() => parseWadPalette(new Uint8Array(767)), /768 bytes/);
});

test('reads WAD3 QPIC with the exact source palette after the texels', () => {
  const pic = new Uint8Array(8 + 4 + 2 + 768);
  const view = viewOf(pic);
  view.setUint32(0, 2, true);
  view.setUint32(4, 2, true);
  pic.set([7, 255, 0, 1], 8);
  view.setUint16(12, 256, true);
  pic.set([239, 42, 18], 14 + 7 * 3);
  const wad = parseStudioWad(pack('WAD3', [{ type: 66, name: 'TEST', bytes: pic }]));
  const result = wadImageRgba(readWadImage(wad, 0));
  assert.deepEqual(rgbaAt(result, 0, 0), [239, 42, 18, 255]);
  assert.equal(rgbaAt(result, 1, 0)[3], 0);
});

test('rejects invalid directory locations/counts and preserves non-zero input view offsets', () => {
  const raw = createDemoStudioWad();
  const wrapped = new Uint8Array(raw.length + 37);
  wrapped.set(raw, 19);
  assert.equal(parseStudioWad(wrapped.subarray(19, 19 + raw.length)).entries.length, 3);
  assert.throws(() => parseStudioWad(raw.subarray(0, 11)), /Truncated WAD header/);
  assert.throws(() => parseStudioWad(raw.subarray(0, raw.length - 1)), /directory is outside/);
  const badCount = raw.slice();
  viewOf(badCount).setInt32(4, WAD_LIMITS.entries + 1, true);
  assert.throws(() => parseStudioWad(badCount), /count is out of range/);
  const badOffset = raw.slice();
  viewOf(badOffset).setInt32(8, 4, true);
  assert.throws(() => parseStudioWad(badOffset), /directory is outside/);
});

test('isolates bad entries and refuses reading compressed entries', () => {
  const raw = createDemoStudioWad();
  const view = viewOf(raw);
  const at = view.getInt32(8, true);
  view.setInt32(at, at, true); // points into the directory instead of to a lump
  raw[at + 32 + 13] = 1;
  const wad = parseStudioWad(raw);
  assert.equal(wad.invalidCount, 1);
  assert.equal(wad.compressionCount, 1);
  assert.throws(() => readWadImage(wad, 0), /outside/);
  assert.throws(() => readWadImage(wad, 1), /Compressed/);
  assert.equal(readWadImage(wad, 2).internalName, 'signal_halo');
});

test('bounds suspicious dimensions, overlapping offsets and malformed palettes without allocating an image', () => {
  const raw = createDemoStudioWad();
  const w = parseStudioWad(raw);
  const badSize = raw.slice();
  viewOf(badSize).setUint32(w.entries[0].offset + 16, 0xffffffff, true);
  assert.throws(() => readWadImage(parseStudioWad(badSize), 0), /dimensions/);
  const badMip = raw.slice();
  viewOf(badMip).setUint32(w.entries[0].offset + 28, 40, true);
  assert.throws(() => readWadImage(parseStudioWad(badMip), 0), /Mip level 1/);
  const badPalette = raw.slice();
  const colorAt = w.entries[0].offset + w.entries[0].diskSize - 770;
  viewOf(badPalette).setUint16(colorAt, 1024, true);
  assert.throws(() => readWadImage(parseStudioWad(badPalette), 0), /palette is incomplete or invalid/);
});

test('recognizes Valve-style type-67 WAD2 mips without misclassifying Quake sound lumps', () => {
  const { bytes } = makeWad2Textures();
  const view = viewOf(bytes);
  const at = view.getInt32(8, true);
  bytes[at + 12] = 67;
  const wad = parseStudioWad(bytes);
  assert.equal(wad.entries[0].kind, 'miptex');
  assert.equal(wad.entries[2].kind, 'sound');
  assert.equal(wadImageRgba(readWadImage(wad, 0), 1, { previewIndices: true }).width, 4);
});
