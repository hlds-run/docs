import test from 'node:test';
import assert from 'node:assert/strict';
import { createDemoStudioWad, parseStudioWad, readWadImage, wadImageRgba } from '../src/lib/goldsrc-assets/studio-wad.mjs';
import {
  copyWadTexture, createWadTexture, defaultWadTextureName, inspectWadPng, previewWadTexture,
  renameWadTexture, WAD_AUTHOR_LIMITS, writeStudioWad,
} from '../src/lib/goldsrc-assets/studio-wad-write.mjs';

const rgbaAt = (image, x, y) => Array.from(image.rgba.slice((y * image.width + x) * 4, (y * image.width + x) * 4 + 4));
const viewOf = bytes => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
const textAt = (bytes, at, length) => String.fromCharCode(...bytes.slice(at, at + length));
function image(name, width, height, paint, extra = {}) {
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) rgba.set(paint(x, y), (y * width + x) * 4);
  return createWadTexture({ name, width, height, rgba, ...extra });
}

test('writes aligned WAD3 directory records and round trips all four non-square mips', () => {
  const first = image('tile', 32, 16, (x, y) => [7 * x, 12 * y, 65, 255]);
  const second = image('indicator', 16, 16, (x, y) => [12, 222, 90, x === y ? 0 : 255]);
  const bytes = writeStudioWad([first, second]);
  const view = viewOf(bytes);
  const dir = view.getInt32(8, true);
  assert.equal(textAt(bytes, 0, 4), 'WAD3');
  assert.equal(view.getInt32(4, true), 2);
  assert.equal(dir % 4, 0);
  assert.equal(dir + 64, bytes.length);
  for (let i = 0; i < 2; i++) {
    const record = dir + i * 32;
    const at = view.getInt32(record, true);
    assert.equal(at % 4, 0);
    assert.equal(view.getInt32(record + 4, true), view.getInt32(record + 8, true));
    assert.deepEqual(Array.from(bytes.slice(record + 12, record + 16)), [67, 0, 0, 0]);
    assert.equal(view.getUint32(at + 24, true), 40);
    assert.equal(textAt(bytes, at, 16).split('\0')[0], textAt(bytes, record + 16, 16).split('\0')[0]);
  }
  const parsed = parseStudioWad(bytes);
  assert.equal(parsed.invalidCount, 0);
  assert.deepEqual(parsed.entries.map(entry => entry.name), ['tile', '{indicator']);
  assert.deepEqual(readWadImage(parsed, 0).mipLevels.map(({ width, height }) => [width, height]), [[32, 16], [16, 8], [8, 4], [4, 2]]);
  for (const [index, original] of [first, second].entries()) {
    const restored = readWadImage(parsed, index);
    assert.deepEqual(restored.palette, original.palette);
    assert.deepEqual(restored.mipLevels.map(mip => mip.indices), original.indexedMips);
  }
  assert.deepEqual(writeStudioWad([first, second]), bytes);
});

test('keeps 256 exact RGB colours when opaque, including the last palette index', () => {
  const source = (x, y) => {
    const value = y * 16 + x;
    return [value, value * 7 % 256, value * 13 % 256, 255];
  };
  const texture = image('exact', 16, 16, source);
  assert.equal(texture.colorCount, 256);
  assert.equal(texture.alphaMode, 'opaque');
  assert(texture.indexedMips[0].includes(255));
  const rendered = previewWadTexture(texture);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) assert.deepEqual(rgbaAt(rendered, x, y), source(x, y));
});

test('thresholds alpha predictably and does not mask an opaque blue RGB pixel', () => {
  const texture = image('control', 16, 16, (x) => [0, 0, 255, x === 0 ? 127 : x === 1 ? 128 : 255]);
  assert.equal(texture.name, '{control');
  assert.equal(texture.indexedMips[0][0], 255);
  assert.notEqual(texture.indexedMips[0][1], 255);
  const png = previewWadTexture(texture);
  assert.deepEqual(rgbaAt(png, 0, 0), [0, 0, 255, 0]);
  assert.deepEqual(rgbaAt(png, 1, 0), [0, 0, 255, 255]);
  assert.deepEqual(Array.from(texture.palette.slice(765)), [0, 0, 255]);
  const allMasked = image('empty', 16, 16, () => [12, 14, 16, 0]);
  assert(allMasked.indexedMips.every(mip => mip.every(index => index === 255)));
  const opaque = image('matte', 16, 16, () => [100, 200, 80, 128], { alphaMode: 'opaque' });
  assert.deepEqual(rgbaAt(previewWadTexture(opaque), 0, 0), [50, 100, 40, 255]);
});

test('filtered mips preserve coverage and do not blend transparent RGB into visible colour', () => {
  const texture = image('{area', 16, 16, (x, y) => {
    if ((x === 0 && y === 0) || ((x === 2 || x === 3) && y === 0)) return [33, 218, 91, 255];
    return [255, 0, 0, 0];
  });
  const result = previewWadTexture(texture, 1);
  assert.equal(rgbaAt(result, 0, 0)[3], 0);
  assert.deepEqual(rgbaAt(result, 1, 0), [33, 218, 91, 255]);
  const blackWhite = image('checker', 16, 16, (x, y) => [0, 0, 0, 255].map((v, i) => i === 3 ? v : ((x + y) % 2) * 255));
  const mipColor = rgbaAt(previewWadTexture(blackWhite, 1), 0, 0);
  assert.deepEqual(mipColor, [188, 188, 188, 255]);
});

test('quantizes a high-colour PNG deterministically without palette overflow', () => {
  const source = (x, y) => [x * 4, y * 4, (x * 13 + y * 7) % 256, 255];
  const a = image('rich', 64, 64, source);
  const b = image('rich', 64, 64, source);
  assert(a.colorCount > 128 && a.colorCount <= 256);
  assert.deepEqual(writeStudioWad([a]), writeStudioWad([b]));
  const indexed = previewWadTexture(a);
  let error = 0;
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
    const p = rgbaAt(indexed, x, y), expected = source(x, y);
    error += Math.abs(p[0] - expected[0]) + Math.abs(p[1] - expected[1]) + Math.abs(p[2] - expected[2]);
    assert.equal(p[3], 255);
  }
  assert(error / (64 * 64 * 3) < 14);
});

test('copies native WAD3 indices and palettes, including a gradient decal, without requantizing', () => {
  const source = parseStudioWad(createDemoStudioWad());
  const pack = source.entries.map((entry) => copyWadTexture(source, entry.index));
  const output = parseStudioWad(writeStudioWad(pack));
  assert.deepEqual(output.entries.map(entry => entry.kind), ['miptex', 'miptex', 'decal']);
  for (const entry of source.entries) {
    for (let level = 0; level < 4; level++) {
      const expected = wadImageRgba(readWadImage(source, entry.index), level);
      const actual = wadImageRgba(readWadImage(output, entry.index), level);
      assert.deepEqual(actual.rgba, expected.rgba);
    }
  }
});

test('copies a WAD2 mip texture only with a real matching palette', () => {
  const width = 16, height = 16, mipSizes = [256, 64, 16, 4];
  const directory = 12 + 40 + mipSizes.reduce((a, b) => a + b);
  const bytes = new Uint8Array(directory + 32);
  const view = viewOf(bytes);
  bytes.set(new TextEncoder().encode('WAD2'));
  view.setUint32(4, 1, true);
  view.setUint32(8, directory, true);
  bytes.set(new TextEncoder().encode('WAD2-TILE'), 12);
  view.setUint32(12 + 16, width, true);
  view.setUint32(12 + 20, height, true);
  let offset = 40;
  for (let i = 0; i < 4; i++) {
    view.setUint32(12 + 24 + i * 4, offset, true);
    bytes.fill(7 + i, 12 + offset, 12 + offset + mipSizes[i]);
    offset += mipSizes[i];
  }
  view.setUint32(directory, 12, true);
  view.setUint32(directory + 4, directory - 12, true);
  view.setUint32(directory + 8, directory - 12, true);
  bytes[directory + 12] = 68;
  bytes.set(new TextEncoder().encode('WAD2-TILE'), directory + 16);
  const wad = parseStudioWad(bytes);
  assert.throws(() => copyWadTexture(wad, 0), /original 768-byte palette/);
  const colors = new Uint8Array(768);
  colors.set([10, 222, 42], 30);
  const converted = copyWadTexture(wad, 0, { externalPalette: colors });
  colors[30] = 80;
  const saved = readWadImage(parseStudioWad(writeStudioWad([converted])), 0);
  assert.deepEqual(rgbaAt(wadImageRgba(saved, 3), 0, 0), [10, 222, 42, 255]);
});

test('rejects invalid PNG dimensions before decoding image content', () => {
  const header = new Uint8Array(33);
  header.set([137, 80, 78, 71, 13, 10, 26, 10]);
  const view = viewOf(header);
  view.setUint32(8, 13);
  view.setUint32(12, 0x49484452);
  view.setUint32(16, 32);
  view.setUint32(20, 16);
  assert.deepEqual(inspectWadPng(header), {width:32, height:16});
  assert.throws(() => inspectWadPng(header.subarray(0, 31)), /header/);
  view.setUint32(16, 17);
  assert.throws(() => inspectWadPng(header), /multiple of 16/);
  view.setUint32(16, 0xfffffff0);
  assert.throws(() => inspectWadPng(header), /at most 2048/);
  view.setUint32(12, 1);
  assert.throws(() => inspectWadPng(header), /IHDR/);
});

test('bounds pack allocation and rejects duplicate/nonportable names or wrong mips', () => {
  const named = image('ramp', 16, 16, () => [8, 16, 64, 255]);
  const masked = image('{ramp', 16, 16, () => [8, 16, 64, 255]);
  assert.equal(defaultWadTextureName('clean-panel#2.png'), 'clean-panel#2');
  assert.throws(() => renameWadTexture(named, '../bad'), /texture names/i);
  assert.throws(() => renameWadTexture(masked, 'ramp'), /must keep/);
  assert.throws(() => writeStudioWad([named, renameWadTexture(named, 'RAMP')]), /case-insensitive/);
  assert.throws(() => writeStudioWad([{ ...named, palette: new Uint8Array(767) }]), /256-entry/);
  assert.throws(() => writeStudioWad([{ ...named, indexedMips: named.indexedMips.slice(1) }]), /four mip/);
  assert.throws(() => writeStudioWad([{ ...named, indexedMips:[new Uint8Array(3), ...named.indexedMips.slice(1)] }]), /mip 0/);
  assert.throws(() => writeStudioWad([]), /1–128/);
  assert.throws(() => writeStudioWad(Array(WAD_AUTHOR_LIMITS.textures + 1).fill(named)), /1–128/);
  const big = { ...named, width: 1024, height:1024, indexedMips: [0,1,2,3].map(n => new Uint8Array((1024 >> n) ** 2)) };
  assert.throws(() => writeStudioWad(Array.from({length:17}, (_,i) => ({...big, name:'big'+i}))), /pack exceeds/);
});
