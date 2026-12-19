/**
 * Independent writer for the GoldSrc sprite v2 container.
 * Header/record layout: https://github.com/ValveSoftware/halflife/blob/b1b5cf5892918535619b2937bb927e46cb097ba1/utils/sprgen/spritegn.h
 * Header bounds are interpreted around 0 by the engine:
 * https://github.com/rehlds/ReHLDS/blob/8305936010ccd038af7665a17527df5c53965f58/rehlds/engine/model.cpp#L1780-L1856
 */
import { SPRITE_LIMITS } from './studio-sprite.mjs';

export const SPRITE_AUTHOR_LIMITS = Object.freeze({
  pngBytes: 24 * 1024 * 1024,
  inputFrames: 128,
  sourcePixels: 12 * 1024 * 1024,
  durationMs: 600_000,
});

const PNG_SIGNATURE = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
const TEXTURE_FORMATS = [0, 1, 2, 3];
const BIN_COUNT = 32 ** 3;

const pixelCountIsSafe = (w, h) => Number.isInteger(w) && Number.isInteger(h)
  && Math.min(w, h) >= 1 && Math.max(w, h) <= SPRITE_LIMITS.dimensions
  && w * h <= SPRITE_LIMITS.imagePixels;

function authorError(reason) {
  return new Error('SPR author: ' + reason + '.');
}

/** Bound the input before a browser image decoder can allocate its RGBA surface. */
export function inspectSpritePng(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes.length > SPRITE_AUTHOR_LIMITS.pngBytes) throw authorError('PNG file exceeds 24 MiB');
  if (bytes.length < 45 || PNG_SIGNATURE.some((value, i) => bytes[i] !== value)) {
    throw authorError('expected an intact PNG file');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(8) !== 13 || view.getUint32(12) !== 0x49484452) {
    throw authorError('PNG must start with a valid IHDR chunk');
  }
  const width = view.getUint32(16);
  const height = view.getUint32(20);
  if (!pixelCountIsSafe(width, height)) throw authorError('PNG dimensions exceed the sprite frame budget');
  if (bytes[26] !== 0 || bytes[27] !== 0 || bytes[28] > 1) throw authorError('PNG uses unsupported image options');
  let offset = 33;
  let imageData = false;
  let chunks = 0;
  while (offset + 12 <= bytes.length && ++chunks <= 100_000) {
    const length = view.getUint32(offset);
    const type = view.getUint32(offset + 4);
    if (length > bytes.length - offset - 12) throw authorError('PNG contains a truncated chunk');
    offset += length + 12;
    if (type === 0x6163544c || type === 0x6663544c || type === 0x66644154) {
      throw authorError('animated PNG is not accepted; add each image separately');
    }
    if (type === 0x49444154) imageData = true;
    if (type === 0x49454e44) {
      if (length || !imageData || offset !== bytes.length) throw authorError('PNG has an invalid end or missing image data');
      return { width, height, pixels: width * height };
    }
  }
  throw authorError('PNG is missing a complete end chunk');
}

export function authoredSpriteOrigin(width, height, preset = 'center') {
  if (!pixelCountIsSafe(width, height)) throw authorError('invalid dimensions for an origin');
  if (preset === 'center') return { originX: -Math.floor(width / 2) || 0, originY: Math.floor(height / 2) };
  if (preset === 'bottom-center') return { originX: -Math.floor(width / 2) || 0, originY: height };
  if (preset === 'top-left') return { originX: 0, originY: 0 };
  throw authorError('unknown origin preset');
}

function checkRgb(color, label) {
  if (!Array.isArray(color) || color.length !== 3 || color.some(v => !Number.isInteger(v) || v < 0 || v > 255)) {
    throw authorError(label + ' must contain three 8-bit RGB values');
  }
}

function f32Ceil(value) {
  const rounded = Math.fround(value);
  if (rounded >= value) return rounded;
  const view = new DataView(new ArrayBuffer(4));
  view.setFloat32(0, rounded, true);
  view.setUint32(0, view.getUint32(0, true) + 1, true);
  return view.getFloat32(0, true);
}

function collectLayout(frames, layout) {
  if (!Array.isArray(frames) || !frames.length || frames.length > SPRITE_AUTHOR_LIMITS.inputFrames) {
    throw authorError('add between 1 and ' + SPRITE_AUTHOR_LIMITS.inputFrames + ' frames');
  }
  let pixelBudget = 0;
  let width = 0;
  let height = 0;
  let radius = 0;
  let seconds = 0;
  const intervals = [];
  const normalized = frames.map((frame, i) => {
    const { width: w, height: h, rgba } = frame;
    const label = 'frame ' + (i + 1);
    if (!pixelCountIsSafe(w, h)) throw authorError(label + ' has unsupported dimensions');
    const pixels = w * h;
    pixelBudget += pixels;
    if (pixelBudget > SPRITE_AUTHOR_LIMITS.sourcePixels) throw authorError('the combined frame pixel budget was exceeded');
    if ((!(rgba instanceof Uint8Array) && !(rgba instanceof Uint8ClampedArray)) || rgba.length !== pixels * 4) {
      throw authorError(label + ' needs exactly four RGBA bytes per pixel');
    }
    const defaults = authoredSpriteOrigin(w, h);
    const { originX = defaults.originX, originY = defaults.originY } = frame;
    if (!Number.isInteger(originX) || !Number.isInteger(originY)
        || Math.max(Math.abs(originX), Math.abs(originY)) > SPRITE_LIMITS.dimensions) {
      throw authorError(label + ' needs integer origins within the sprite limits');
    }
    // Header boxes in the GoldSrc loader are symmetric around zero, even when
    // individual images have an offset. Keep each corner inside those boxes.
    const extentX = Math.max(Math.abs(originX), Math.abs(originX + w));
    const extentY = Math.max(Math.abs(originY), Math.abs(originY - h));
    width = Math.max(width, 2 * extentX);
    height = Math.max(height, 2 * extentY);
    radius = Math.max(radius, Math.hypot(extentX, extentY));
    if (Math.max(width, height) > SPRITE_LIMITS.dimensions) {
      throw authorError(label + ' is too far from the origin to fit the 4096-unit header bounds');
    }
    if (layout === 'group') {
      const ms = frame.durationMs === undefined ? 100 : frame.durationMs;
      if (!Number.isFinite(ms) || ms < 1 || ms > SPRITE_AUTHOR_LIMITS.durationMs) {
        throw authorError(label + ' duration must be between 1 and 600000 ms');
      }
      seconds += ms / 1_000;
      const end = Math.fround(seconds);
      if (intervals.length && end <= intervals.at(-1)) {
        throw authorError(label + ' duration is too short to represent after the preceding frames');
      }
      intervals.push(end);
    }
    return { width: w, height: h, originX, originY, rgba, pixels };
  });
  return { frames: normalized, width, height, radius: f32Ceil(radius), intervals, pixelBudget };
}

const binId = (r, g, b) => ((r >>> 3) << 10) | ((g >>> 3) << 5) | (b >>> 3);
const codeOf = (r, g, b) => (r << 16) | (g << 8) | b;
const channelsOf = code => [code >>> 16, (code >>> 8) & 255, code & 255];

function pixelColor(data, offset, mode, threshold, matte) {
  const alpha = data[offset + 3];
  if (mode === 3) {
    if (alpha < threshold) return -1;
    return codeOf(data[offset], data[offset + 1], data[offset + 2]);
  }
  if (alpha === 255) return codeOf(data[offset], data[offset + 1], data[offset + 2]);
  const background = 255 - alpha;
  const r = Math.floor((data[offset] * alpha + matte[0] * background + 127) / 255);
  const g = Math.floor((data[offset + 1] * alpha + matte[1] * background + 127) / 255);
  const b = Math.floor((data[offset + 2] * alpha + matte[2] * background + 127) / 255);
  return codeOf(r, g, b);
}

const CHANNEL_WEIGHTS = [0.299, 0.587, 0.114];

function describeBox(bins) {
  const lo = [256, 256, 256];
  const hi = [-1, -1, -1];
  let total = 0;
  for (const bin of bins) {
    total += bin.count;
    for (let c = 0; c < 3; c++) {
      lo[c] = Math.min(lo[c], bin.rgb[c]);
      hi[c] = Math.max(hi[c], bin.rgb[c]);
    }
  }
  const spans = hi.map((v, c) => (v - lo[c]) * CHANNEL_WEIGHTS[c]);
  const channel = spans.indexOf(Math.max(...spans));
  return { bins, total, channel, score: bins.length < 2 ? -1 : spans[channel] * Math.sqrt(total) };
}

function medianCut(bins, budget) {
  if (!bins.length) return [];
  const boxes = [describeBox(bins)];
  while (boxes.length < budget) {
    let pick = -1;
    let score = -1;
    for (let i = 0; i < boxes.length; i++) {
      if (boxes[i].score > score) { score = boxes[i].score; pick = i; }
    }
    if (pick < 0) break;
    const { bins: items, total, channel } = boxes[pick];
    items.sort((a, b) => a.rgb[channel] - b.rgb[channel] || a.id - b.id);
    let at = 0;
    let weight = 0;
    do { weight += items[at++].count; } while (at < items.length - 1 && weight < total / 2);
    boxes.splice(pick, 1, describeBox(items.slice(0, at)), describeBox(items.slice(at)));
  }
  return boxes.map(({ bins: items, total }) => {
    const sums = [0, 0, 0];
    for (const item of items) {
      for (let c = 0; c < 3; c++) sums[c] += item.rgb[c] * item.count;
    }
    return sums.map(sum => Math.round(sum / total));
  });
}

function collectPalette(frames, mode, threshold, matte) {
  const capacity = mode === 3 ? 255 : 256;
  let exact = new Set();
  const counts = new Uint32Array(BIN_COUNT);
  const reds = new Float64Array(BIN_COUNT);
  const greens = new Float64Array(BIN_COUNT);
  const blues = new Float64Array(BIN_COUNT);
  for (const frame of frames) {
    const data = frame.rgba;
    for (let p = 0; p < data.length; p += 4) {
      const color = pixelColor(data, p, mode, threshold, matte);
      if (color < 0) continue;
      if (exact) {
        exact.add(color);
        if (exact.size > capacity) exact = null;
      }
      const r = color >>> 16;
      const g = (color >>> 8) & 255;
      const b = color & 255;
      const bin = binId(r, g, b);
      counts[bin]++;
      reds[bin] += r;
      greens[bin] += g;
      blues[bin] += b;
    }
  }
  if (exact) {
    const colors = [...exact].sort((a, b) => a - b);
    const lookup = new Map(colors.map((value, index) => [value, index]));
    return { colors: colors.map(channelsOf), indexOf: color => lookup.get(color), quantized: false };
  }

  const bins = [];
  for (let i = 0; i < BIN_COUNT; i++) {
    const n = counts[i];
    if (n) bins.push({ id: i, count: n, rgb: [reds[i] / n, greens[i] / n, blues[i] / n] });
  }
  const colors = medianCut(bins, capacity);
  const lookup = new Uint8Array(BIN_COUNT);
  for (const { id, rgb } of bins) {
    let bestIndex = 0;
    let bestDistance = Infinity;
    for (let c = 0; c < colors.length; c++) {
      const r = rgb[0] - colors[c][0];
      const g = rgb[1] - colors[c][1];
      const b = rgb[2] - colors[c][2];
      const distance = r * r * CHANNEL_WEIGHTS[0] + g * g * CHANNEL_WEIGHTS[1] + b * b * CHANNEL_WEIGHTS[2];
      if (distance < bestDistance) { bestDistance = distance; bestIndex = c; }
    }
    lookup[id] = bestIndex;
  }
  return {
    colors,
    indexOf: color => lookup[binId(color >>> 16, (color >>> 8) & 255, color & 255)],
    quantized: true,
  };
}

/** Shared indexed color conversion for one decoded surface, without writing an SPR. */
export function quantizeStudioRgba(rgba, { masked = false, alphaThreshold = 128, matte = [0,0,0] } = {}) {
  if (!(rgba instanceof Uint8Array || rgba instanceof Uint8ClampedArray) || rgba.length < 4 || rgba.length % 4
    || rgba.length / 4 > SPRITE_LIMITS.imagePixels) throw authorError('invalid RGBA surface');
  if (!Number.isInteger(alphaThreshold) || alphaThreshold < 1 || alphaThreshold > 255
      || !Array.isArray(matte) || matte.length !== 3 || matte.some(n => !Number.isInteger(n) || n < 0 || n > 255))
    throw authorError('invalid alpha settings');
  const mode = masked ? 3 : 0;
  const indexed = collectPalette([{rgba}], mode, alphaThreshold, matte);
  const palette = new Uint8Array(768);
  for (let i = 0; i < indexed.colors.length; i++) palette.set(indexed.colors[i], i * 3);
  if (masked) palette.set([0,0,255], 255 * 3);
  const pixels = new Uint8Array(rgba.length / 4);
  for (let i = 0; i < pixels.length; i++) {
    const color = pixelColor(rgba,i * 4,mode,alphaThreshold,matte);
    pixels[i] = color < 0 ? 255 : indexed.indexOf(color);
  }
  return { pixels, palette, quantized: indexed.quantized };
}

function intensity(data, offset, source) {
  const a = data[offset + 3];
  if (source === 'alpha') return a;
  const y = (54 * data[offset] + 183 * data[offset + 1] + 19 * data[offset + 2] + 128) >>> 8;
  return Math.floor((y * a + 127) / 255);
}

/**
 * Write native IDSP v2 with a shared 256-color palette. Frames are ordered
 * as supplied; no rectangular padding or rescaling is applied to an image.
 */
export function encodeStudioSprite(frames, {
  layout = 'group', orientation = 2, textureFormat = 3, syncType = 0,
  alphaThreshold = 128, matte = [0, 0, 0], tint = [255, 255, 255], indexAlphaSource = 'alpha',
} = {}) {
  if (layout !== 'group' && layout !== 'single') throw authorError('unknown frame layout');
  if (!Number.isInteger(orientation) || orientation < 0 || orientation > 4) throw authorError('unknown orientation');
  if (!TEXTURE_FORMATS.includes(textureFormat)) throw authorError('unknown color mode');
  if (syncType !== 0 && syncType !== 1) throw authorError('unknown animation sync type');
  if (!Number.isInteger(alphaThreshold) || alphaThreshold < 1 || alphaThreshold > 255) {
    throw authorError('alpha cutoff must be an integer from 1 to 255');
  }
  if (indexAlphaSource !== 'alpha' && indexAlphaSource !== 'luminance') throw authorError('unknown index-alpha source');
  checkRgb(matte, 'normal matte');
  checkRgb(tint, 'index-alpha tint');
  // A lone image has no relative timing; write a normal single-frame slot.
  const actualLayout = frames?.length === 1 ? 'single' : layout;
  const spec = collectLayout(frames, actualLayout);
  const isGroup = actualLayout === 'group';
  const slotCount = isGroup ? 1 : spec.frames.length;
  const content = spec.pixelBudget + 16 * spec.frames.length;
  const frameRecords = isGroup ? 8 + 4 * spec.frames.length : 4 * spec.frames.length;
  const bytes = new Uint8Array(40 + 2 + 256 * 3 + frameRecords + content);
  const data = new DataView(bytes.buffer);
  bytes.set([73, 68, 83, 80]);
  let offset = 4;
  function int(value) { data.setInt32(offset, value, true); offset += 4; }
  function float(value) { data.setFloat32(offset, value, true); offset += 4; }
  int(2); int(orientation); int(textureFormat); float(spec.radius);
  int(spec.width); int(spec.height); int(slotCount); float(0); int(syncType);
  data.setUint16(offset, 256, true);
  offset += 2;

  // Additive art uses premultiplied intensity over black, irrespective of the
  // normal-mode matte. Index alpha stores a single tint at entry 255.
  const background = textureFormat === 1 ? [0, 0, 0] : matte;
  const palette = textureFormat === 2 ? null : collectPalette(spec.frames, textureFormat, alphaThreshold, background);
  if (palette) {
    for (let i = 0; i < palette.colors.length; i++) bytes.set(palette.colors[i], offset + i * 3);
    if (textureFormat === 3) bytes.set([0, 0, 255], offset + 255 * 3);
  } else bytes.set(tint, offset + 255 * 3);
  offset += 256 * 3;

  if (isGroup) {
    int(1);
    int(spec.frames.length);
    spec.intervals.forEach(float);
  }
  const used = new Uint8Array(256);
  for (const frame of spec.frames) {
    if (!isGroup) int(0);
    int(frame.originX); int(frame.originY); int(frame.width); int(frame.height);
    for (let p = 0; p < frame.rgba.length; p += 4) {
      let index;
      if (!palette) index = intensity(frame.rgba, p, indexAlphaSource);
      else {
        const color = pixelColor(frame.rgba, p, textureFormat, alphaThreshold, background);
        index = color < 0 ? 255 : palette.indexOf(color);
      }
      bytes[offset++] = index;
      used[index] = 1;
    }
  }

  const visibleColors = palette
    ? used.subarray(0, textureFormat === 3 ? 255 : 256).reduce((sum, flag) => sum + flag)
    : used.subarray(1).some(Boolean) ? 1 : 0;
  return {
    bytes, mode: actualLayout, slotCount, width: spec.width, height: spec.height, radius: spec.radius,
    frameCount: spec.frames.length, durationSeconds: isGroup ? spec.intervals.at(-1) : null,
    quantized: palette?.quantized ?? false, visibleColors,
  };
}
