/**
 * Original reader of the public Studio sprite layout. Format references:
 * https://github.com/ValveSoftware/halflife/blob/b1b5cf5892918535619b2937bb927e46cb097ba1/utils/sprgen/spritegn.h
 * https://github.com/rehlds/ReHLDS/blob/8305936010ccd038af7665a17527df5c53965f58/rehlds/engine/model.cpp#L1683-L1856
 * For cumulative interval selection, indexed alpha and the optional angled v2
 * extension, see Xash3D at 8bf7e770d8ca5d78392c5f7543dfbbd4a390ad3c:
 * engine/client/cl_sprite.c, engine/common/imagelib/img_utils.c, engine/sprite.h.
 */

export const SPRITE_LIMITS = Object.freeze({
  fileBytes: 64 * 1024 * 1024,
  dimensions: 4096,
  imagePixels: 8 * 1024 * 1024,
  decodedPixels: 48 * 1024 * 1024,
  slots: 2048,
  images: 4096,
});

const MODES = ['Normal', 'Additive', 'Index alpha', 'Alpha test'];
const ORIENTATIONS = [
  'View-parallel upright', 'Facing upright', 'View-parallel',
  'Oriented', 'View-parallel oriented',
];

function spriteError(reason, offset) {
  return new Error('GoldSrc SPR: ' + reason + (offset === undefined ? '.' : ' (byte ' + offset + ').'));
}

class SpriteReader {
  constructor(input) {
    if (!(input instanceof ArrayBuffer) && !(input instanceof Uint8Array)) {
      throw new TypeError('Expected an ArrayBuffer or Uint8Array.');
    }
    this.bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
    if (this.bytes.length > SPRITE_LIMITS.fileBytes) throw spriteError('file exceeds the 64 MiB limit');
    this.view = new DataView(this.bytes.buffer, this.bytes.byteOffset, this.bytes.byteLength);
    this.offset = 0;
  }
  take(size) {
    const start = this.offset;
    if (size > this.bytes.length - start) throw spriteError('unexpected end of file', start);
    this.offset += size;
    return start;
  }
  chunk(size) {
    const start = this.take(size);
    return this.bytes.subarray(start, start + size);
  }
  i32() {
    return this.view.getInt32(this.take(4), true);
  }
  u16() {
    return this.view.getUint16(this.take(2), true);
  }
  f32(label) {
    const at = this.take(4);
    const value = this.view.getFloat32(at, true);
    if (!Number.isFinite(value)) throw spriteError(label + ' must be finite', at);
    return value;
  }
}

export function parseStudioSprite(input) {
  const reader = new SpriteReader(input);
  const magic = reader.chunk(4);
  if (magic[0] !== 73 || magic[1] !== 68 || magic[2] !== 83 || magic[3] !== 80) {
    throw spriteError('expected the IDSP signature', 0);
  }
  const version = reader.i32();
  if (version !== 2) throw spriteError('expected Studio sprite version 2, got version ' + version, 4);
  const orientation = reader.i32();
  const textureFormat = reader.i32();
  const boundingRadius = reader.f32('bounding radius');
  const width = reader.i32();
  const height = reader.i32();
  const slotCount = reader.i32();
  const beamLength = reader.f32('beam length');
  const syncType = reader.i32();
  if (!ORIENTATIONS[orientation]) throw spriteError('unknown orientation', 8);
  if (!MODES[textureFormat]) throw spriteError('unknown color mode', 12);
  if (width < 1 || height < 1 || Math.max(width, height) > SPRITE_LIMITS.dimensions) {
    throw spriteError('unsupported header dimensions', 20);
  }
  if (slotCount < 1 || slotCount > SPRITE_LIMITS.slots) throw spriteError('invalid frame slot count', 28);
  if (syncType !== 0 && syncType !== 1) throw spriteError('unknown animation sync type', 36);

  const paletteCount = reader.u16();
  if (paletteCount < 1 || paletteCount > 256) throw spriteError('palette must contain 1 to 256 colors', 40);
  if (textureFormat === 2 && paletteCount !== 256) {
    throw spriteError('index-alpha sprites need palette entry 255 for their color', 40);
  }
  const palette = reader.chunk(paletteCount * 3);
  const slots = [];
  let imageCount = 0;
  let pixelCount = 0;
  // Include model origin so the anchor is visible and stays still across poses.
  const bounds = { left: 0, right: 0, top: 0, bottom: 0 };

  function readImage() {
    const at = reader.offset;
    const originX = reader.i32();
    const originY = reader.i32();
    const frameWidth = reader.i32();
    const frameHeight = reader.i32();
    const pixels = frameWidth * frameHeight;
    if (Math.min(frameWidth, frameHeight) < 1
        || Math.max(frameWidth, frameHeight) > SPRITE_LIMITS.dimensions
        || pixels > SPRITE_LIMITS.imagePixels) {
      throw spriteError('unsupported frame dimensions', at + 8);
    }
    if (++imageCount > SPRITE_LIMITS.images || (pixelCount += pixels) > SPRITE_LIMITS.decodedPixels) {
      throw spriteError('sprite exceeds the image or pixel budget', at);
    }
    const indices = reader.chunk(pixels);
    if (paletteCount < 256) {
      const start = reader.offset - pixels;
      for (let i = 0; i < indices.length; i++) {
        const color = indices[i];
        if (color >= paletteCount && !(textureFormat === 3 && color === 255)) {
          throw spriteError('pixel index does not exist in the palette', start + i);
        }
      }
    }
    // SPR origins are X-right and Y-up. A 2D canvas uses a downwards Y axis.
    const left = originX;
    const top = -originY;
    bounds.left = Math.min(bounds.left, left);
    bounds.top = Math.min(bounds.top, top);
    bounds.right = Math.max(bounds.right, left + frameWidth);
    bounds.bottom = Math.max(bounds.bottom, top + frameHeight);
    return { originX, originY, left, top, width: frameWidth, height: frameHeight, indices };
  }

  for (let index = 0; index < slotCount; index++) {
    const at = reader.offset;
    const kind = reader.i32();
    if (kind === 0) {
      slots.push({ kind: 'single', frames: [readImage()], intervals: null });
      continue;
    }
    if (kind !== 1 && kind !== 2) throw spriteError('unknown frame slot type', at);
    const count = reader.i32();
    if (count < (kind === 2 ? 8 : 1) || count > SPRITE_LIMITS.images - imageCount) {
      throw spriteError('invalid frame count in a sprite group', at + 4);
    }
    // Every subframe needs at least four interval bytes, sixteen header bytes
    // and one palette index. Reject impossible counts before allocating.
    if (count > Math.floor((reader.bytes.length - reader.offset) / 21)) {
      throw spriteError('truncated sprite group', reader.offset);
    }
    const intervals = [];
    let last = 0;
    for (let i = 0; i < count; i++) {
      const interval = reader.f32('group interval');
      if (interval <= 0 || (kind === 1 && interval < last)) {
        throw spriteError('group intervals must be positive, cumulative end times', reader.offset - 4);
      }
      last = interval;
      intervals.push(interval);
    }
    const frames = Array.from({ length: count }, readImage);
    slots.push({ kind: kind === 1 ? 'group' : 'angled', frames, intervals });
  }

  return {
    version, width, height, boundingRadius, beamLength, syncType, textureFormat,
    orientation, orientationLabel: ORIENTATIONS[orientation], mode: MODES[textureFormat],
    palette, paletteCount, slotCount, imageCount, slots, bounds,
    trailingBytes: reader.bytes.length - reader.offset,
  };
}

export function spriteFrameRgba(sprite, frame) {
  const out = new Uint8ClampedArray(frame.indices.length * 4);
  const palette = sprite.palette;
  const mode = sprite.textureFormat;
  for (let i = 0, o = 0; i < frame.indices.length; i++, o += 4) {
    const index = frame.indices[i];
    if (mode === 3 && index === 255) continue;
    const p = mode === 2 ? 255 * 3 : index * 3;
    out[o] = palette[p];
    out[o + 1] = palette[p + 1];
    out[o + 2] = palette[p + 2];
    out[o + 3] = mode === 2 ? index : 255;
  }
  return out;
}

export function createSpriteTimeline(sprite, { frameRate = 10, angle = 0, selectedSlot = null } = {}) {
  const boundedFps = Number.isFinite(frameRate) ? Math.min(120, Math.max(1, frameRate)) : 10;
  const angleIndex = Number.isInteger(angle) ? Math.min(7, Math.max(0, angle)) : 0;
  const entries = [];
  let duration = 0;
  function append(slot, index, seconds) {
    const begin = duration;
    duration += seconds;
    entries.push({ slot, index, begin, end: duration });
  }
  for (let s = 0; s < sprite.slots.length; s++) {
    if (selectedSlot !== null && s !== selectedSlot) continue;
    const current = sprite.slots[s];
    if (current.kind === 'group') {
      let last = 0;
      for (let i = 0; i < current.intervals.length; i++) {
        const end = current.intervals[i];
        append(s, i, end - last);
        last = end;
      }
    } else {
      append(s, current.kind === 'angled' ? angleIndex : 0, 1 / boundedFps);
    }
  }
  return { entries, duration };
}

export function sampleSpriteTimeline(timeline, seconds, { loop = true } = {}) {
  const { entries, duration } = timeline;
  if (!entries.length || duration <= 0) return null;
  let time = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
  if (time >= duration) {
    if (!loop) return entries.at(-1);
    time %= duration;
  }
  let lo = 0;
  let hi = entries.length - 1;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (entries[mid].end <= time) lo = mid + 1;
    else hi = mid;
  }
  return entries[lo];
}

/** Generate an original pixel-art beacon; no game assets or network requests. */
export function createStudioSpriteDemo() {
  const frames = [
    { w: 30, h: 30, x: -15, y: 17, radius: 5, shift: -2 },
    { w: 34, h: 33, x: -17, y: 17, radius: 8, shift: 0 },
    { w: 38, h: 36, x: -19, y: 17, radius: 11, shift: 3 },
    { w: 36, h: 35, x: -18, y: 18, radius: 9, shift: 0 },
    { w: 30, h: 29, x: -15, y: 16, radius: 5, shift: 0 },
  ];
  const size = 40 + 2 + 256 * 3 + 4 + 4 * (1 + 4) + 4
    + frames.reduce((sum, f) => sum + 16 + f.w * f.h, 0);
  const bytes = new Uint8Array(size);
  const view = new DataView(bytes.buffer);
  bytes.set([73, 68, 83, 80]);
  let offset = 4;
  function i32(value) { view.setInt32(offset, value, true); offset += 4; }
  function f32(value) { view.setFloat32(offset, value, true); offset += 4; }
  i32(2); // Studio v2
  i32(2); // view-parallel
  i32(3); // alpha test
  f32(30);
  i32(38); i32(36); i32(2);
  f32(0); i32(0);
  view.setUint16(offset, 256, true);
  offset += 2;
  const colors = [
    [18, 30, 56], [29, 66, 104], [36, 118, 147], [63, 180, 193],
    [151, 246, 224], [235, 255, 242], [226, 146, 59], [255, 221, 130],
  ];
  colors.forEach((value, i) => bytes.set(value, offset + i * 3));
  offset += 256 * 3;

  function writeBeacon(f, pose) {
    i32(f.x); i32(f.y); i32(f.w); i32(f.h);
    for (let y = 0; y < f.h; y++) {
      for (let x = 0; x < f.w; x++) {
        const u = x + f.x;
        const v = f.y - y;
        const center = 6 + f.shift;
        const d = Math.hypot(u, v - center);
        const shell = Math.abs(u) + Math.abs(v - center);
        let color = 255;
        const pulse = d < 3 || Math.abs(d - f.radius) < 0.65;
        if (pulse && v > -5) color = d < 2 ? 5 : d < 3 ? 4 : 3;
        if (pose < 4 && Math.abs(u) < 13 && (v + u + pose) % 8 === 0
            && d >= f.radius && d < f.radius + 3) color = 2;
        if (shell < 5) color = pulse ? color : 2;
        if (v >= -8 && v <= -4 && Math.abs(u) < 9 + (v === -8 ? 2 : 0)) {
          color = v === -4 ? 3 : v === -5 ? 2 : Math.abs(u) < 7 ? 1 : 0;
          if (v === -6 && (u === -4 || u === 4)) color = 7;
        }
        if (v >= -11 && v < -8 && Math.abs(u) >= 5 && Math.abs(u) <= 8) color = v === -11 ? 0 : 1;
        bytes[offset++] = color;
      }
    }
  }

  i32(1); i32(4);
  for (const t of [0.09, 0.24, 0.46, 0.6]) f32(t);
  frames.slice(0, 4).forEach(writeBeacon);
  i32(0);
  writeBeacon(frames[4], 4);
  return bytes;
}
