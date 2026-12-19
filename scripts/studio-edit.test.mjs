import assert from 'node:assert/strict';
import test from 'node:test';

import {
  applyStudioEdits, decodeIndexedBmp, encodeIndexedBmp, inspectStudioEditFields,
  readStudioTextureImage, STUDIO_TEXTURE_FLAGS,
} from '../src/lib/model-viewer/studio-edit.mjs';

const declared = 3088;
const offsets = {
  bones: 256, controller: 480, hitbox: 512, sequence: 544, group: 896,
  texture: 1000, skins: 1160, body: 1172, attachment: 1248,
  event: 1336, pivot: 1488, transition: 1508, image: 1536, image2: 2312,
};
const view = (bytes) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
const sameBytes = (a, b) => assert.deepEqual(new Uint8Array(a), new Uint8Array(b));

function fixture() {
  const bytes = new Uint8Array(declared + 12);
  const dv = view(bytes);
  const i = (p, value) => dv.setInt32(p, value, true);
  const u = (p, value) => dv.setUint32(p, value, true);
  const v = (p, values) => values.forEach((value, j) => dv.setFloat32(p + 4 * j, value, true));
  const s = (p, value) => bytes.set(new TextEncoder().encode(value), p);
  s(0, 'IDST');
  i(4, 10);
  s(8, 'editor fixture');
  i(72, declared);
  v(76, [0, 0, 24]);
  v(88, [-16, -16, 0]);
  v(100, [16, 16, 72]);
  v(112, [-12, -12, -1]);
  v(124, [12, 12, 73]);
  u(136, 0x80000000);
  for (const [header, count, address] of [
    [140, 2, offsets.bones], [148, 1, offsets.controller], [156, 1, offsets.hitbox],
    [164, 2, offsets.sequence], [172, 1, offsets.group], [180, 2, offsets.texture],
    [204, 1, offsets.body], [212, 1, offsets.attachment], [236, 2, offsets.transition],
  ]) {
    i(header, count);
    i(header + 4, address);
  }
  i(188, offsets.image);
  i(192, 2);
  i(196, 1);
  i(200, offsets.skins);
  s(offsets.bones, 'root');
  i(offsets.bones + 32, -1);
  s(offsets.bones + 112, 'joint');
  i(offsets.controller, 1);
  u(offsets.controller + 4, 0x8008);
  v(offsets.controller + 8, [-90, 90]);
  i(offsets.controller + 16, 128);
  i(offsets.controller + 20, 1);
  i(offsets.hitbox, 1);
  i(offsets.hitbox + 4, 2);
  v(offsets.hitbox + 8, [-3, -4, 0]);
  v(offsets.hitbox + 20, [3, 4, 8]);
  s(offsets.sequence, 'walk');
  v(offsets.sequence + 32, [24]);
  u(offsets.sequence + 36, 0x80000010);
  i(offsets.sequence + 40, 3);
  i(offsets.sequence + 44, 5);
  i(offsets.sequence + 48, 2);
  i(offsets.sequence + 52, offsets.event);
  i(offsets.sequence + 56, 10);
  i(offsets.sequence + 60, 1);
  i(offsets.sequence + 64, offsets.pivot);
  v(offsets.sequence + 76, [12, 0, 0]);
  v(offsets.sequence + 96, [-2, -2, 0]);
  v(offsets.sequence + 108, [2, 2, 8]);
  s(offsets.sequence + 176, 'idle');
  v(offsets.sequence + 176 + 32, [30]);
  i(offsets.sequence + 176 + 56, 1);
  i(offsets.event, 3);
  i(offsets.event + 4, 5004);
  s(offsets.event + 12, 'fixture/step.wav');
  i(offsets.event + 76, 8);
  i(offsets.event + 80, 5004);
  s(offsets.event + 88, 'fixture/other.wav');
  s(offsets.attachment, 'tip');
  i(offsets.attachment + 32, 99);
  i(offsets.attachment + 36, 1);
  v(offsets.attachment + 40, [1.25, 2, 3]);
  v(offsets.attachment + 52, [1, 0, 0, 0, 1, 0, 0, 0, 1]);
  for (const [r, name, w, h, start] of [
    [offsets.texture, 'first.bmp', 3, 2, offsets.image],
    [offsets.texture + 80, 'second.bmp', 4, 1, offsets.image2],
  ]) {
    s(r, name);
    u(r + 64, STUDIO_TEXTURE_FLAGS.chrome);
    i(r + 68, w);
    i(r + 72, h);
    i(r + 76, start);
    bytes.set([12, 1, 44, 255], start);
    for (let j = 0; j < 256; j++) {
      bytes.set([j, 255 - j, (j * 33) & 255], start + w * h + j * 3);
    }
  }
  bytes.fill(0xa6, declared); // Trailer is not part of the editor's address space.
  return bytes;
}

test('reads indexed metadata and support fields from a sliced input', () => {
  const source = fixture();
  const padded = new Uint8Array(source.length + 14);
  padded.set(source, 7);
  const sliced = new DataView(padded.buffer, 7, source.length);
  const state = inspectStudioEditFields(sliced);
  assert.equal(state.modelFlags, 0x80000000);
  assert.deepEqual(state.eyePosition, [0, 0, 24]);
  assert.deepEqual(state.hullMin, [-16, -16, 0]);
  assert.equal(state.sequences[1].name, 'idle');
  assert.equal(state.sequences[0].events[1].options, 'fixture/other.wav');
  assert.equal(state.sequences[0].offset, offsets.sequence);
  assert.deepEqual(state.hitboxes[0].max, [3, 4, 8]);
  assert.equal(state.textures[1].name, 'second.bmp');
  assert.deepEqual(state.attachments[0].origin, [1.25, 2, 3]);
  assert.equal(state.boneControllers[0].slot, 1);
  const copy = applyStudioEdits(sliced);
  sameBytes(copy, source);
  assert.notEqual(copy.buffer, padded.buffer);
});

test('applies a transaction with exact float32 values and preserves other fields', () => {
  const source = fixture();
  const snapshot = source.slice();
  const output = applyStudioEdits(source, {
    modelFlags: 0x83a00008, eyePosition: [0, 0, 23.125],
    hullMin: [-17, -16, 0], clipMax: [12, 12, 74],
    sequences: [{ index: 0, name: 'stride', fps: 24.925, loop: true, activity: -1,
      activityWeight: 55, linearMovement: [8, 2.5, 0], min: [-3, -2, 0],
      events: [{ index: 1, frame: 9, event: 5005, type: -2, options: 'new.wav' }] }],
    hitboxes: [{ index: 0, bone: 0, group: 4, max: [5, 6, 9] }],
    textures: [{ index: 1, name: 'body.bmp', flags: 0x80000040 }],
    attachments: [{ index: 0, name: 'mount', bone: 0, origin: [0.125, -2.5, 5],
      vectors: [[0, 1, 0], [1, 0, 0], [0, 0, -1]] }],
    boneControllers: [{ index: 0, start: 130, end: -130, rest: 255 }],
  });
  const result = inspectStudioEditFields(output);
  assert.equal(result.modelFlags, 0x83a00008);
  assert.deepEqual(result.eyePosition, [0, 0, 23.125]);
  assert.deepEqual(result.hullMin, [-17, -16, 0]);
  assert.deepEqual(result.clipMax, [12, 12, 74]);
  assert.equal(result.sequences[0].flags, 0x80000011);
  assert.equal(result.sequences[0].name, 'stride');
  assert.equal(result.sequences[0].fps, Math.fround(24.925));
  assert.equal(result.sequences[0].activity, -1);
  assert.equal(result.sequences[0].activityWeight, 55);
  assert.deepEqual(result.sequences[0].linearMovement, [8, 2.5, 0]);
  assert.deepEqual(result.sequences[0].min, [-3, -2, 0]);
  assert.equal(result.sequences[0].events[0].options, 'fixture/step.wav');
  assert.deepEqual(result.sequences[0].events[1], {
    index: 1, offset: offsets.event + 76, frame: 9, event: 5005, type: -2, options: 'new.wav',
  });
  assert.equal(result.sequences[1].fps, 30);
  assert.deepEqual(result.hitboxes[0], {
    index: 0, offset: offsets.hitbox, bone: 0, group: 4, min: [-3, -4, 0], max: [5, 6, 9],
  });
  assert.equal(result.textures[1].name, 'body.bmp');
  assert.equal(result.textures[1].flags, 0x80000040);
  assert.deepEqual(result.attachments[0], {
    index: 0, offset: offsets.attachment, type: 99, bone: 0, name: 'mount',
    origin: [0.125, -2.5, 5], vectors: [[0, 1, 0], [1, 0, 0], [0, 0, -1]],
  });
  assert.deepEqual(result.boneControllers[0], {
    index: 0, offset: offsets.controller, bone: 1, type: 0x8008, start: 130, end: -130, rest: 255, slot: 1,
  });
  const mutable = [
    [76, 88], [88, 100], [124, 136], [136, 140],
    [offsets.sequence, offsets.sequence + 48],
    [offsets.sequence + 76, offsets.sequence + 88],
    [offsets.sequence + 96, offsets.sequence + 108],
    [offsets.event + 76, offsets.event + 152],
    [offsets.hitbox, offsets.hitbox + 8], [offsets.hitbox + 20, offsets.hitbox + 32],
    [offsets.texture + 80, offsets.texture + 148],
    [offsets.attachment, offsets.attachment + 32],
    [offsets.attachment + 36, offsets.attachment + 88],
    [offsets.controller + 8, offsets.controller + 20],
  ];
  for (let at = 0; at < source.length; at++) {
    if (!mutable.some(([lo, hi]) => lo <= at && at < hi)) {
      assert.equal(output[at], source[at], 'Unexpected change at ' + at);
    }
  }
  sameBytes(source, snapshot);
  sameBytes(output.subarray(declared), snapshot.subarray(declared));
});

test('toggle loop and restore original bytes without clearing other flags', () => {
  const source = fixture();
  const looped = applyStudioEdits(source, { sequences: [{ index: 0, loop: true }] });
  const changed = [...looped.keys()].filter((i) => looped[i] !== source[i]);
  assert.deepEqual(changed, [offsets.sequence + 36]);
  sameBytes(applyStudioEdits(looped, { sequences: [{ index: 0, loop: false }] }), source);
});

test('edits texture-only companions and preserves pixel data on flag changes', () => {
  const source = fixture().slice();
  const dv = view(source);
  for (const p of [140,148,156,164,172,204,212,236]) dv.setInt32(p, 0, true);
  const state = inspectStudioEditFields(source);
  assert.equal(state.sequences.length, 0);
  assert.equal(state.textures.length, 2);
  const result = applyStudioEdits(source, { textures: [{ index: 0, flags: 1 }] });
  assert.equal(inspectStudioEditFields(result).textures[0].flags, 1);
  assert.deepEqual(readStudioTextureImage(result, 0), readStudioTextureImage(source, 0));
});

test('BMP roundtrip honors 3-pixel rows, padding, palette channels and both row orders', () => {
  const tex = readStudioTextureImage(fixture(), 0);
  const bmp = encodeIndexedBmp(tex);
  assert.deepEqual(decodeIndexedBmp(bmp), tex);
  const dv = view(bmp);
  const pixelStart = dv.getUint32(10, true);
  assert.deepEqual([...bmp.subarray(54, 58)], [0, 255, 0, 0]);
  assert.deepEqual([...bmp.subarray(pixelStart, pixelStart + 4)], [255, 0, 0, 0]);
  const top = bmp.slice();
  view(top).setInt32(22, -2, true);
  top.set(bmp.subarray(pixelStart + 4, pixelStart + 8), pixelStart);
  top.set(bmp.subarray(pixelStart, pixelStart + 4), pixelStart + 4);
  top[pixelStart + 3] = 123;
  assert.deepEqual(decodeIndexedBmp(top), tex);
  const small = bmp.slice();
  view(small).setUint32(46, 2, true);
  assert.throws(() => decodeIndexedBmp(small), /missing palette/);
  small.fill(1, pixelStart);
  assert.equal(decodeIndexedBmp(small).palette.length, 768);
});

test('replaces only the selected indexed texture using a BMP', () => {
  const source = fixture();
  const image = readStudioTextureImage(source, 0);
  image.pixels[0] = 252;
  image.palette[4] = 87;
  const output = applyStudioEdits(source, { textures: [{
    index: 0, image: decodeIndexedBmp(encodeIndexedBmp(image)),
  }] });
  const changed = [...output.keys()].filter((i) => output[i] !== source[i]);
  assert.deepEqual(changed, [offsets.image, offsets.image + 6 + 4]);
  assert.deepEqual(readStudioTextureImage(output, 0), image);
  assert.deepEqual(readStudioTextureImage(output, 1), readStudioTextureImage(source, 1));
  assert.throws(() => applyStudioEdits(source, { textures: [{ index: 0,
    image: { ...image, width: 2, height: 3 },
  }] }), /must match/);
});

test('invalid edits do not change source bytes and cannot set unknown fields', () => {
  const source = fixture();
  const snapshot = source.slice();
  for (const [patch, message] of [
    [{ modelFlags: -1 }, /Model flags/],
    [{ eyePosition: [0, Infinity, 1] }, /finite/],
    [{ hullMax: [-99, 2, 3] }, /minimum cannot exceed/],
    [{ modelFlags: 1, hitboxes: [{ index: 0, bone: 2 }] }, /Hitbox bone/],
    [{ hitboxes: [{ index: 0, group: 1 }, { index: 0, group: 2 }] }, /Too many|appears twice/],
    [{ sequences: [{ index: 1, fps: 2 }, { index: 1, fps: 3 }] }, /appears twice/],
    [{ sequences: [{ index: 0, name: 'a'.repeat(32) }] }, /at most 31/],
    [{ sequences: [{ index: 0, name: 'bad\n' }] }, /printable ASCII/],
    [{ sequences: [{ index: 0, loop: 'true' }] }, /must be true or false/],
    [{ sequences: [{ index: 0, fps: -0.5 }] }, /cannot be negative/],
    [{ sequences: [{ index: 0, fps: 1e200 }] }, /finite/],
    [{ sequences: [{ index: 0, events: [{ index: 1, frame: 10 }] }] }, /Event frame/],
    [{ attachments: [{ index: 0, vectors: new Array(3) }] }, /exactly three/],
    [{ boneControllers: [{ index: 0, rest: 256 }] }, /Controller rest/],
    [{ textures: [{ index: 0, width: 2 }] }, /Unknown/],
    [{ hitboxes: [{ min: [0, 0, 0] }] }, /missing its index/],
  ]) {
    assert.throws(() => applyStudioEdits(source, patch), message);
    sameBytes(source, snapshot);
  }
});

test('rejects invalid headers, truncated tables, and overlapping payload writes', () => {
  assert.throws(() => inspectStudioEditFields(new Uint8Array(8)), /IDST v10/);
  for (const [offset, value, message] of [
    [4, 11, /IDST v10/],
    [72, 1_320, /outside the declared file/],
    [72, declared + 20, /Invalid Studio file length/],
    [140, -1, /Bones count/],
    [164, 1000000000, /Sequences count/],
    [160, offsets.sequence + 8, /overlaps/],
    [offsets.sequence + 52, offsets.attachment, /overlaps/],
  ]) {
    const source = fixture();
    view(source).setInt32(offset, value, true);
    assert.throws(() => inspectStudioEditFields(source), message);
  }
  const source = fixture();
  const valid = readStudioTextureImage(source, 0);
  view(source).setInt32(offsets.texture + 80 + 76, offsets.image + 1, true);
  assert.throws(() => applyStudioEdits(source, { textures: [{ index: 0, image: valid }] }), /overlaps/);
  view(source).setInt32(188, 0, true);
  view(source).setInt32(offsets.texture + 76, offsets.attachment, true);
  assert.throws(() => readStudioTextureImage(source, 0), /overlaps/);
});

test('rejects unsupported, truncated or overlapping BMP input', () => {
  const source = encodeIndexedBmp(readStudioTextureImage(fixture(), 0));
  for (const [field, value, message] of [
    [10, 54, /outside/], // Pixel offset points into the palette.
    [18, 16384, /width/],
    [30, 1, /uncompressed/],
    [46, 257, /palette size/],
  ]) {
    const bad = source.slice();
    view(bad).setUint32(field, value, true);
    assert.throws(() => decodeIndexedBmp(bad), message);
  }
  assert.throws(() => decodeIndexedBmp(source.subarray(0, source.length - 1)), /outside/);
});
