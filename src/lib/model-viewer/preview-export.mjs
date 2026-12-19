export const PREVIEW_BACKGROUNDS = Object.freeze({
  transparent: Object.freeze([0, 0, 0, 0]),
  green: Object.freeze([0, 1, 0, 1]),
});

export function modelPreviewBackground(mode, color) {
  if (Object.hasOwn(PREVIEW_BACKGROUNDS, mode)) return PREVIEW_BACKGROUNDS[mode];
  if (mode === 'custom' && /^#[\da-f]{6}$/i.test(color ?? '')) {
    return [1, 3, 5].map((start) => Number.parseInt(color.slice(start, start + 2), 16) / 255).concat(1);
  }
  return undefined; // Use the current viewport background.
}

const MAX_SIDE = 480;
const MAX_SECONDS = 8;
const FPS = 12;
const COLORS = 256;

// A global 6x6x6 RGB cube and a grayscale ramp give every frame the same
// quantization (no palette flicker), including an exact chroma-green entry.
const PALETTE = new Uint8Array(3 * COLORS);
for (let i = 0; i < COLORS; i++) {
  const gray = Math.round((i - 216) * 255 / 39);
  PALETTE.set(i >= 216 ? [gray, gray, gray] :
    [Math.floor(i / 36) * 51, Math.floor(i / 6) % 6 * 51, (i % 6) * 51], i * 3);
}
const u16 = (n) => [n & 255, (n >>> 8) & 255];

function indexedPixels({ width, height, data }) {
  const indexed = new Uint8Array(width * height);
  if (data?.length !== indexed.length * 4) throw new TypeError('Expected an RGBA image.');
  for (let i = 0, p = 0; i < indexed.length; i++, p += 4) {
    const r = data[p], g = data[p + 1], b = data[p + 2];
    const c = Math.round(r / 51) * 36 + Math.round(g / 51) * 6 + Math.round(b / 51);
    const gray = 216 + Math.round((r + g + b) * 39 / (3 * 255));
    const distance = (j) => (r - PALETTE[j * 3]) ** 2 + (g - PALETTE[j * 3 + 1]) ** 2 + (b - PALETTE[j * 3 + 2]) ** 2;
    indexed[i] = distance(gray) < distance(c) ? gray : c;
  }
  return indexed;
}

function gifLzw(indexed) {
  const table = new Map(), clear = 256, end = 257;
  const bytes = new Uint8Array(Math.ceil(indexed.length * 1.6) + 32);
  let length = 0, bits = 0, shift = 0, width = 9, decoderNext = 258;
  let previous = false, encoderNext = 258;
  function code(value) {
    bits |= value << shift;
    shift += width;
    while (shift >= 8) { bytes[length++] = bits & 255; bits >>>= 8; shift -= 8; }
    if (value === clear) {
      width = 9; decoderNext = 258; previous = false;
    } else if (value !== end) {
      if (previous && decoderNext < 4096) {
        decoderNext++;
        if (width < 12 && decoderNext === (1 << width)) width++;
      }
      previous = true;
    }
  }
  code(clear);
  let prefix = indexed[0];
  for (let i = 1; i < indexed.length; i++) {
    const symbol = indexed[i], key = prefix * 256 + symbol, existing = table.get(key);
    if (existing !== undefined) prefix = existing;
    else {
      code(prefix);
      if (encoderNext < 4096) table.set(key, encoderNext++);
      else { code(clear); table.clear(); encoderNext = 258; }
      prefix = symbol;
    }
  }
  code(prefix);
  code(end);
  if (shift) bytes[length++] = bits;
  return bytes.subarray(0, length);
}

function gifFrame(parts, image, delay) {
  parts.push(Uint8Array.from([0x21, 0xf9, 4, 4, ...u16(delay), 0, 0,
    0x2c, 0, 0, 0, 0, ...u16(image.width), ...u16(image.height), 0, 8]));
  const data = gifLzw(indexedPixels(image));
  for (let i = 0; i < data.length; i += 255) {
    const block = data.subarray(i, i + 255);
    parts.push(Uint8Array.of(block.length), block);
  }
  parts.push(Uint8Array.of(0));
}

/**
 * Export up to eight seconds of the selected sequence, starting at frame zero.
 * Frame positions are the source model's fractional frames, not wall-clock times.
 * GIF uses an opaque matte; use PNG for a full-alpha still.
 */
export async function exportModelAnimationGif(renderer, {
  endFrame, sourceFps, speed = 1, samplePose, background,
  signal, onProgress, yieldFrame = () => new Promise((resolve) => setTimeout(resolve, 0)),
} = {}) {
  if (![endFrame, sourceFps, speed].every((v) => Number.isFinite(v) && v > 0) || typeof samplePose !== 'function') {
    throw new TypeError('Select a playable animation to export.');
  }
  const elapsed = Math.min(endFrame / sourceFps / speed, MAX_SECONDS);
  const frames = Math.max(2, Math.round(elapsed * FPS));
  const parts = [];
  let size;
  // Default matte matches the standard viewport; GIF does not offer PNG alpha.
  background = background?.[3] === 1 ? background : [0.038, 0.059, 0.093, 1];
  for (let i = 0; i < frames; i++) {
    signal?.throwIfAborted();
    const pose = samplePose(i / frames * elapsed * sourceFps * speed);
    if (!(pose instanceof Float32Array)) throw new Error('Could not sample the selected animation.');
    const image = renderer.captureCleanFrame({ background, pose, maxSide: MAX_SIDE });
    const { width, height } = image;
    if (![width, height].every((v) => Number.isInteger(v) && v >= 1 && v <= MAX_SIDE)) throw new Error('Invalid GIF frame size.');
    if (i === 0) {
      size = [width, height];
      parts.push(new TextEncoder().encode('GIF89a'), Uint8Array.from([...u16(width), ...u16(height), 0xf7, 0, 0]), PALETTE,
        Uint8Array.of(0x21, 0xff, 11), new TextEncoder().encode('NETSCAPE2.0'), Uint8Array.of(3, 1, 0, 0, 0));
    } else if (width !== size[0] || height !== size[1]) {
      throw new Error('The viewport resized during GIF export. Retry after resizing.');
    }
    const delay = Math.max(2, Math.round((i + 1) * elapsed * 100 / frames) - Math.round(i * elapsed * 100 / frames));
    gifFrame(parts, image, delay);
    onProgress?.(i + 1, frames);
    if (i + 1 < frames) await yieldFrame();
  }
  signal?.throwIfAborted();
  parts.push(Uint8Array.of(0x3b));
  return new Blob(parts, { type: 'image/gif' });
}
