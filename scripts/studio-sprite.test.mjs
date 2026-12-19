import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createSpriteTimeline, createStudioSpriteDemo, parseStudioSprite,
  sampleSpriteTimeline, spriteFrameRgba,
} from '../src/lib/goldsrc-assets/studio-sprite.mjs';

const int = value => { const b = Buffer.alloc(4); b.writeInt32LE(value); return b; };
const float = value => { const b = Buffer.alloc(4); b.writeFloatLE(value); return b; };
const image = ({x = -2, y = 1, w = 3, h = 2, pixels = [0, 1, 255, 0, 1, 255]} = {}) =>
  Buffer.concat([int(x), int(y), int(w), int(h), Buffer.from(pixels)]);
const one = bytes => Buffer.concat([int(0), bytes]);
const grouped = (type, intervals, ...images) =>
  Buffer.concat([int(type), int(images.length), ...intervals.map(float), ...images]);

function makeSprite({ mode = 0, palCount = 256, slots = [one(image())], trailing = [] } = {}) {
  const count = Buffer.alloc(2);
  count.writeUInt16LE(palCount);
  const palette = Buffer.alloc(palCount * 3);
  palette.set([11, 37, 83, 113, 141, 197].slice(0, palette.length));
  if (palCount === 256) palette.set([211, 223, 229], 255 * 3);
  return Buffer.concat([
    Buffer.from('IDSP'), int(2), int(2), int(mode), float(5.5), int(7), int(5), int(slots.length),
    float(1), int(1), count, palette, ...slots, Buffer.from(trailing),
  ]);
}

test('reads native header metadata, pixels and signed origins; honors a byte view', () => {
  const content = makeSprite({ trailing: [200] });
  const shifted = Buffer.concat([Buffer.alloc(10, 87), content, Buffer.alloc(4, 88)]).subarray(10, 10 + content.length);
  const sprite = parseStudioSprite(shifted);
  assert.deepEqual([
    sprite.version, sprite.orientation, sprite.orientationLabel, sprite.textureFormat, sprite.mode,
    sprite.width, sprite.height, sprite.boundingRadius, sprite.beamLength, sprite.syncType,
    sprite.slotCount, sprite.imageCount, sprite.trailingBytes,
  ], [2, 2, 'View-parallel', 0, 'Normal', 7, 5, 5.5, 1, 1, 1, 1, 1]);
  const frame = sprite.slots[0].frames[0];
  assert.deepEqual([frame.originX, frame.originY, frame.left, frame.top, frame.width, frame.height], [-2, 1, -2, -1, 3, 2]);
  assert.deepEqual(sprite.bounds, { left: -2, right: 1, top: -1, bottom: 1 });
  assert.deepEqual(Array.from(frame.indices), [0, 1, 255, 0, 1, 255]);
});

test('decode normal and additive as RGB and preserve both GoldSrc alpha modes', () => {
  for (const mode of [0, 1, 2, 3]) {
    const sprite = parseStudioSprite(makeSprite({ mode }));
    const pixels = Array.from(spriteFrameRgba(sprite, sprite.slots[0].frames[0]).slice(0, 12));
    if (mode === 0 || mode === 1) {
      assert.deepEqual(pixels, [11, 37, 83, 255, 113, 141, 197, 255, 211, 223, 229, 255]);
    } else if (mode === 2) {
      assert.deepEqual(pixels, [211, 223, 229, 0, 211, 223, 229, 1, 211, 223, 229, 255]);
    } else {
      assert.deepEqual(pixels, [11, 37, 83, 255, 113, 141, 197, 255, 0, 0, 0, 0]);
    }
  }
});

test('keeps canvas anchor stable across images and uses cumulative, unequal group intervals', () => {
  const a = image();
  const b = image({ x: -7, y: -3, w: 2, h: 2, pixels: [1, 1, 0, 0] });
  const c = image({ x: 4, y: 3, w: 1, h: 2, pixels: [1, 0] });
  const sprite = parseStudioSprite(makeSprite({ slots: [grouped(1, [0.125, 0.5, 0.75], a, b, c), one(b)] }));
  assert.deepEqual(sprite.bounds, { left: -7, right: 5, top: -3, bottom: 5 });
  const timeline = createSpriteTimeline(sprite, { frameRate: 4 });
  assert.equal(timeline.duration, 1);
  assert.deepEqual(timeline.entries.map(({slot, index, begin, end}) => [slot, index, begin, end]),
    [[0, 0, 0, 0.125], [0, 1, 0.125, 0.5], [0, 2, 0.5, 0.75], [1, 0, 0.75, 1]]);
  assert.equal(sampleSpriteTimeline(timeline, 0.124).index, 0);
  assert.equal(sampleSpriteTimeline(timeline, 0.125).index, 1);
  assert.equal(sampleSpriteTimeline(timeline, 0.5).index, 2);
  assert.equal(sampleSpriteTimeline(timeline, 0.75).slot, 1);
  assert.equal(sampleSpriteTimeline(timeline, 1.125).index, 1);
  assert.equal(sampleSpriteTimeline(timeline, 7, { loop: false }).slot, 1);
  const group = createSpriteTimeline(sprite, { selectedSlot: 0, frameRate: 60 });
  assert.equal(group.duration, 0.75);
  assert.equal(group.entries.length, 3);
});

test('allows scrub access to zero-duration subframes without repeating them in playback', () => {
  const fixture = grouped(1, [0.25, 0.25, 0.5], image(), image(), image());
  const sprite = parseStudioSprite(makeSprite({ slots: [fixture] }));
  assert.equal(sprite.slots[0].frames.length, 3);
  const timeline = createSpriteTimeline(sprite);
  assert.equal(sampleSpriteTimeline(timeline, 0.25).index, 2);
});

test('angled v2 extension chooses one image per slot, not a time series', () => {
  const images = Array.from({ length: 8 }, (_, x) => image({ x }));
  const sprite = parseStudioSprite(makeSprite({ slots: [grouped(2, Array(8).fill(0.125), ...images)] }));
  assert.equal(sprite.slots[0].kind, 'angled');
  assert.equal(sprite.slots[0].frames[6].originX, 6);
  const timeline = createSpriteTimeline(sprite, { angle: 6, frameRate: 10 });
  assert.equal(timeline.entries.length, 1);
  assert.equal(sampleSpriteTimeline(timeline, 0.07).index, 6);
  assert.equal(sampleSpriteTimeline(timeline, 0.18).index, 6);
});

test('rejects invalid numbers, unsupported formats and incomplete reads with clear errors', () => {
  function change(offset, value, kind = 'int') {
    const blob = makeSprite();
    if (kind === 'float') blob.writeFloatLE(value, offset);
    else blob.writeInt32LE(value, offset);
    return blob;
  }
  assert.throws(() => parseStudioSprite(change(0, 123)), /IDSP signature/);
  assert.throws(() => parseStudioSprite(change(4, 1)), /version 2/);
  assert.throws(() => parseStudioSprite(change(8, 8)), /orientation/);
  assert.throws(() => parseStudioSprite(change(12, 4)), /color mode/);
  assert.throws(() => parseStudioSprite(change(16, Infinity, 'float')), /finite/);
  assert.throws(() => parseStudioSprite(change(20, -1)), /header dimensions/);
  assert.throws(() => parseStudioSprite(change(28, 1_000_000)), /slot count/);
  assert.throws(() => parseStudioSprite(change(36, 4)), /sync type/);
  assert.throws(() => parseStudioSprite(change(40 + 2 + 256 * 3, 7)), /slot type/);
  assert.throws(() => parseStudioSprite(change(40 + 2 + 256 * 3 + 4 + 8, 2_147_483_647)), /frame dimensions/);
  const blob = makeSprite();
  for (const cut of [0, 3, 5, 39, 40, 41, 79, 811, 830, blob.length - 1]) {
    assert.throws(() => parseStudioSprite(blob.subarray(0, cut)), /end of file/, 'cut at ' + cut);
  }
  assert.throws(() => parseStudioSprite(makeSprite({
    slots: [grouped(1, [0.5, 0.2], image(), image())],
  })), /cumulative/);
  assert.throws(() => parseStudioSprite(makeSprite({
    slots: [grouped(1, [Number.NaN, 0.5], image(), image())],
  })), /finite/);
});

test('validates short palettes and permits the alpha-test transparent sentinel', () => {
  assert.throws(() => parseStudioSprite(makeSprite({ palCount: 1 })), /does not exist in the palette/);
  assert.throws(() => parseStudioSprite(makeSprite({ palCount: 8, mode: 2 })), /palette entry 255/);
  const sprite = parseStudioSprite(makeSprite({ palCount: 2, mode: 3 }));
  assert.equal(spriteFrameRgba(sprite, sprite.slots[0].frames[0])[11], 0);
});

test('original demo is a complete v2 file with distinct, locally generated poses', () => {
  const demo = createStudioSpriteDemo();
  const sprite = parseStudioSprite(demo);
  assert.equal(sprite.trailingBytes, 0);
  assert.equal(sprite.mode, 'Alpha test');
  assert.deepEqual(sprite.slots.map(slot => [slot.kind, slot.frames.length]), [['group', 4], ['single', 1]]);
  const first = spriteFrameRgba(sprite, sprite.slots[0].frames[0]);
  assert(first.some((value, i) => i % 4 === 3 && value === 0));
  assert(first.some((value, i) => i % 4 === 3 && value === 255));
  assert.notDeepEqual(first, spriteFrameRgba(sprite, sprite.slots[0].frames[1]));
  assert.deepEqual(demo, createStudioSpriteDemo());
});
