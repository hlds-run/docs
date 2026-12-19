/**
 * Deterministic GoldSrc WAD3 texture pack authoring.
 * Format reference: Valve's Half-Life SDK qlumpy, GrabMip/GrabPalette16 and
 * the WAD directory writer. Quantization, mip filtering and code are original.
 *
 * https://github.com/ValveSoftware/halflife/blob/b1b5cf5892918535619b2937bb927e46cb097ba1/utils/qlumpy/quakegrb.c#L497-L669
 * https://github.com/ValveSoftware/halflife/blob/b1b5cf5892918535619b2937bb927e46cb097ba1/utils/common/wadlib.c#L282-L337
 */
import { readWadImage, parseWadPalette, wadImageRgba } from './studio-wad.mjs';

export const WAD_AUTHOR_LIMITS = Object.freeze({
  pngBytes: 16 * 1024 * 1024,
  dimension: 2048,
  pixels: 1024 * 1024,
  textures: 128,
  packPixels: 16 * 1024 * 1024,
  archiveBytes: 24 * 1024 * 1024,
});
const MIP_HEADER = 40;
const PALETTE_BYTES = 768;
const MIP = 67;
const GRADIENT = 64;
const PNG_MAGIC = [137, 80, 78, 71, 13, 10, 26, 10];

const align4 = value => Math.ceil(value / 4) * 4;
const dims = (width, height, level) => [width >> level, height >> level];
const numberFor = (red, green, blue) => red * 65536 + green * 256 + blue;
const rgbFor = number => [number >> 16, (number >> 8) & 255, number & 255];
const binFor = (red, green, blue) => (red >> 3) * 1024 + (green >> 3) * 32 + (blue >> 3);
const paletteBytes = input => input instanceof Uint8Array || input instanceof Uint8ClampedArray;
const writeText = (target, offset, text) => {
  for (let index = 0; index < text.length; index++) target[offset + index] = text.charCodeAt(index);
};

function dimensions(width, height) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 16 || height < 16 ||
      width % 16 || height % 16) {
    throw new RangeError('Texture width and height must each be a positive multiple of 16.');
  }
  if (width > WAD_AUTHOR_LIMITS.dimension || height > WAD_AUTHOR_LIMITS.dimension ||
      width * height > WAD_AUTHOR_LIMITS.pixels) {
    throw new RangeError('A texture can use at most 2048 pixels per side and 1,048,576 pixels in total.');
  }
}
function isTextureName(name) {
  return typeof name === 'string' && name.trim() === name &&
    /^[\x20-\x7e]{1,15}$/.test(name) && !/[\\/]/.test(name);
}
function textureName(name) {
  if (!isTextureName(name)) {
    throw new Error('Texture names must be 1–15 printable ASCII characters without path separators or surrounding spaces.');
  }
  return name;
}

/** Give imports a legal default name while leaving room for the masked prefix. */
export function defaultWadTextureName(fileName) {
  return String(fileName).replace(/\.[^.]*$/, '').replace(/[^a-zA-Z0-9_{}!+~.*#%-]/g, '_')
    .slice(0, String(fileName).startsWith('{') ? 15 : 14) || 'texture';
}

export function inspectWadPng(input) {
  const bytes = input instanceof ArrayBuffer ? new Uint8Array(input) : input;
  if (!paletteBytes(bytes) || bytes.length < 33 || !PNG_MAGIC.every((byte, i) => bytes[i] === byte)) {
    throw new Error('The image is not a PNG or its header is incomplete.');
  }
  const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (header.getUint32(8) !== 13 || header.getUint32(12) !== 0x49484452) {
    throw new Error('The PNG does not start with a valid IHDR chunk.');
  }
  const width = header.getUint32(16), height = header.getUint32(20);
  dimensions(width, height);
  return { width, height };
}

const linearValue = new Uint16Array(256);
for (let color = 0; color < 256; color++) {
  const value = color / 255;
  linearValue[color] = Math.round(65535 * (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
}
function fromLinear(color) {
  const value = color / 65535;
  return Math.round(255 * (value <= 0.0031308 ? value * 12.92 : 1.055 * value ** (1 / 2.4) - 0.055));
}
function downsample(source, width, height) {
  const target = new Uint8Array(width * height);
  let at = 0;
  for (let y = 0; y < height; y += 2) for (let x = 0; x < width; x += 2) {
    const p0 = (y * width + x) * 4;
    const p1 = p0 + 4, p2 = p0 + width * 4, p3 = p2 + 4;
    const a = source[p0 + 3], b = source[p1 + 3], c = source[p2 + 3], d = source[p3 + 3];
    const weight = a + b + c + d;
    if (weight) {
      for (let channel = 0; channel < 3; channel++) {
        const sum = linearValue[source[p0 + channel]] * a + linearValue[source[p1 + channel]] * b +
          linearValue[source[p2 + channel]] * c + linearValue[source[p3 + channel]] * d;
        target[at + channel] = fromLinear(sum / weight);
      }
      target[at + 3] = Math.round(weight / 4);
    }
    at += 4;
  }
  return target;
}
function makeColorBox(bins) {
  let total = 0, r = 0, g = 0, b = 0;
  const min = [255, 255, 255], max = [0, 0, 0];
  for (const { rgb, weight } of bins) {
    for (let axis = 0; axis < 3; axis++) {
      if (rgb[axis] < min[axis]) min[axis] = rgb[axis];
      if (rgb[axis] > max[axis]) max[axis] = rgb[axis];
    }
    total += weight;
    r += rgb[0] * weight; g += rgb[1] * weight; b += rgb[2] * weight;
  }
  const ranges = max.map((value, axis) => value - min[axis]);
  const axis = ranges.indexOf(Math.max(...ranges));
  return {
    bins, total, axis, value: [Math.round(r / total), Math.round(g / total), Math.round(b / total)],
    score: bins.length < 2 ? -1 : ranges[axis] * Math.sqrt(total),
  };
}
function splitHistogram(counts, red, green, blue, limit) {
  const bins = [];
  for (let index = 0; index < counts.length; index++) {
    const weight = counts[index];
    if (!weight) continue;
    bins.push({ index, weight, rgb: [red[index] / weight, green[index] / weight, blue[index] / weight] });
  }
  const boxes = [makeColorBox(bins)];
  while (boxes.length < limit) {
    let pick = -1;
    for (let i = 0; i < boxes.length; i++) {
      if (boxes[i].score > 0 && (pick === -1 || boxes[i].score > boxes[pick].score)) pick = i;
    }
    if (pick < 0) break;
    const box = boxes[pick];
    const sorted = box.bins.sort((a, b) => a.rgb[box.axis] - b.rgb[box.axis] || a.index - b.index);
    let at = 0, weight = 0;
    while (at < sorted.length - 1 && weight < box.total / 2) weight += sorted[at++].weight;
    boxes.splice(pick, 1, makeColorBox(sorted.slice(0, at)), makeColorBox(sorted.slice(at)));
  }
  return Array.from(new Map(boxes.map(({ value }) => [numberFor(...value), value])).values());
}
function makePalette(levels, limit) {
  let exact = new Set();
  const buckets = 32 ** 3;
  const counts = new Uint32Array(buckets), red = new Uint32Array(buckets), green = new Uint32Array(buckets), blue = new Uint32Array(buckets);
  for (let i = 0; i < levels[0].length; i += 4) {
    const pixels = levels[0];
    if (!pixels[i + 3]) continue;
    const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2], slot = binFor(r, g, b);
    counts[slot]++; red[slot] += r; green[slot] += g; blue[slot] += b;
    if (exact) {
      exact.add(numberFor(r, g, b));
      if (exact.size > limit) exact = null;
    }
  }
  if (!exact) return splitHistogram(counts, red, green, blue, limit);
  // Keep all base colours exact when they fit. Spare slots can improve the
  // averaged lower mips without changing base colours.
  if (exact.size < limit) {
    outer: for (let level = 1; level < levels.length; level++) {
      const pixels = levels[level];
      for (let i = 0; i < pixels.length; i += 4) if (pixels[i + 3] >= 128) {
        exact.add(numberFor(pixels[i], pixels[i + 1], pixels[i + 2]));
        if (exact.size === limit) break outer;
      }
    }
  }
  return Array.from(exact).sort((a, b) => a - b).map(rgbFor);
}
function quantize(levels, colors, masked) {
  const map = new Map(colors.map((rgb, i) => [numberFor(...rgb), i]));
  const nearest = new Int16Array(32 ** 3).fill(-1);
  function colorAt(r, g, b) {
    const match = map.get(numberFor(r, g, b));
    if (match !== undefined) return match;
    const bucket = binFor(r, g, b);
    let best = nearest[bucket];
    if (best !== -1) return best;
    // Search at a fixed bin centre so results do not depend on pixel order.
    const cr = (r & 248) + 4, cg = (g & 248) + 4, cb = (b & 248) + 4;
    let distance = Number.POSITIVE_INFINITY;
    best = 0;
    for (let i = 0; i < colors.length; i++) {
      const [red, green, blue] = colors[i];
      const delta = (red - cr) ** 2 + (green - cg) ** 2 + (blue - cb) ** 2;
      if (delta < distance) { best = i; distance = delta; }
    }
    nearest[bucket] = best;
    return best;
  }
  return levels.map(pixels => {
    const indexed = new Uint8Array(pixels.length / 4);
    for (let pos = 0, i = 0; i < indexed.length; i++, pos += 4) {
      indexed[i] = masked && pixels[pos + 3] < 128 ? 255 : colorAt(pixels[pos], pixels[pos + 1], pixels[pos + 2]);
    }
    return indexed;
  });
}

/** Convert a decoded plan of RGBA pixels to a WAD3 texture with four indexed mips. */
export function createWadTexture({ name, width, height, rgba, alphaMode = 'auto', alphaThreshold = 128 }) {
  dimensions(width, height);
  textureName(name);
  if (!paletteBytes(rgba) || rgba.length !== width * height * 4) throw new Error('RGBA bytes do not match the texture dimensions.');
  if (!['auto', 'mask', 'opaque'].includes(alphaMode)) throw new Error('Choose auto, masked, or opaque transparency.');
  if (!Number.isInteger(alphaThreshold) || alphaThreshold < 1 || alphaThreshold > 255) {
    throw new RangeError('Alpha threshold must be an integer from 1 to 255.');
  }
  let masked = alphaMode === 'mask' || (alphaMode === 'auto' && name.startsWith('{'));
  if (!masked && alphaMode === 'auto') {
    for (let i = 3; i < rgba.length; i += 4) if (rgba[i] !== 255) { masked = true; break; }
  }
  if (masked && !name.startsWith('{')) name = textureName('{' + name);
  if (!masked && name.startsWith('{')) throw new Error('Remove the { prefix for an opaque texture.');

  const first = new Uint8Array(rgba.length);
  for (let i = 0; i < rgba.length; i += 4) {
    const a = rgba[i + 3];
    if (masked && a < alphaThreshold) continue;
    for (let channel = 0; channel < 3; channel++) {
      first[i + channel] = masked || a === 255 ? rgba[i + channel] : Math.round(rgba[i + channel] * a / 255);
    }
    first[i + 3] = 255;
  }
  const levels = [first];
  for (let level = 1; level < 4; level++) levels.push(downsample(levels[level - 1], ...dims(width, height, level - 1)));
  const colors = makePalette(levels, masked ? 255 : 256);
  const indexedMips = quantize(levels, colors, masked);
  const palette = new Uint8Array(PALETTE_BYTES);
  for (let i = 0; i < colors.length; i++) palette.set(colors[i], i * 3);
  if (masked) palette.set([0, 0, 255], 255 * 3);
  return { name, width, height, palette, indexedMips, alphaMode: masked ? 'mask' : 'opaque', colorCount: colors.length };
}

/** Copy a compatible mip texture into a self-contained WAD3 texture pack. */
export function copyWadTexture(archive, index, { externalPalette } = {}) {
  const source = readWadImage(archive, index);
  if (source.mipLevels.length !== 4) throw new Error('Only four-level mip textures and gradient decals can be copied to a texture pack.');
  dimensions(source.width, source.height);
  const colors = source.palette ?? (externalPalette == null ? null : parseWadPalette(externalPalette));
  if (!colors) throw new Error('Load the original 768-byte palette before copying a WAD2 texture.');
  if (source.autoAlpha === 'gradient' && colors.length !== PALETTE_BYTES) {
    throw new Error('A gradient decal requires the full source palette.');
  }
  let name = textureName(source.entry.name || source.internalName);
  let alphaMode = source.autoAlpha;
  if (alphaMode === 'mask' && !name.startsWith('{')) name = textureName('{' + name);
  if (alphaMode === 'opaque' && name.startsWith('{')) alphaMode = 'mask';
  const palette = new Uint8Array(PALETTE_BYTES);
  palette.set(colors);
  const indexedMips = source.mipLevels.map(({ indices }) => {
    if (colors.length < PALETTE_BYTES && indices.some(value => value >= colors.length / 3)) {
      throw new Error('The source texture references a missing palette colour.');
    }
    return indices.slice();
  });
  return { name, width: source.width, height: source.height, palette, indexedMips, alphaMode, colorCount: colors.length / 3 };
}

export function renameWadTexture(texture, name) {
  textureName(name);
  if (texture.alphaMode === 'mask' && !name.startsWith('{')) throw new Error('A masked texture must keep its { prefix.');
  if (texture.alphaMode === 'opaque' && name.startsWith('{')) throw new Error('An opaque texture cannot start with {.');
  return { ...texture, name };
}

function checkTexture(texture) {
  if (!texture || typeof texture !== 'object') throw new TypeError('Expected an indexed WAD texture.');
  renameWadTexture(texture, texture.name);
  dimensions(texture.width, texture.height);
  if (!['opaque', 'mask', 'gradient'].includes(texture.alphaMode)) throw new Error('Unknown texture transparency.');
  if (!paletteBytes(texture.palette) || texture.palette.length !== PALETTE_BYTES) {
    throw new Error('A WAD3 texture needs a 256-entry RGB palette.');
  }
  if (!Array.isArray(texture.indexedMips) || texture.indexedMips.length !== 4) throw new Error('Expected exactly four mip levels.');
  let count = 0;
  for (let level = 0; level < 4; level++) {
    const [width, height] = dims(texture.width, texture.height, level);
    const indices = texture.indexedMips[level];
    if (!paletteBytes(indices) || indices.length !== width * height) throw new Error('Invalid indexed pixels for mip ' + level + '.');
    count += indices.length;
  }
  return count;
}

export function previewWadTexture(texture, level = 0) {
  checkTexture(texture);
  return wadImageRgba({
    palette: texture.palette, autoAlpha: texture.alphaMode, paletteSource: 'WAD3 pack palette',
    mipLevels: texture.indexedMips.map((indices, index) => {
      const [width, height] = dims(texture.width, texture.height, index);
      return { width, height, indices: indices instanceof Uint8Array ? indices : new Uint8Array(indices) };
    }),
  }, level);
}

/** Write a new WAD3 archive. Existing files are never mutated. */
export function writeStudioWad(textures) {
  if (!Array.isArray(textures) || !textures.length || textures.length > WAD_AUTHOR_LIMITS.textures) {
    throw new RangeError('A texture pack must contain 1–128 textures.');
  }
  const directoryRecord = 32;
  let basePixels = 0, directoryOffset = 12;
  const seen = new Set();
  const records = textures.map(texture => {
    const pixels = checkTexture(texture);
    const key = texture.name.toLowerCase();
    if (seen.has(key)) throw new Error('Duplicate texture name: ' + texture.name + '. Names are case-insensitive.');
    seen.add(key);
    basePixels += texture.width * texture.height;
    const length = align4(MIP_HEADER + pixels + 2 + PALETTE_BYTES);
    const at = directoryOffset;
    directoryOffset += length;
    return { at, length };
  });
  const byteLength = directoryOffset + records.length * directoryRecord;
  if (basePixels > WAD_AUTHOR_LIMITS.packPixels || byteLength > WAD_AUTHOR_LIMITS.archiveBytes) {
    throw new RangeError('The pack exceeds the authoring size limit.');
  }
  const result = new Uint8Array(byteLength);
  const view = new DataView(result.buffer);
  writeText(result, 0, 'WAD3');
  view.setInt32(4, textures.length, true);
  view.setInt32(8, directoryOffset, true);
  for (let i = 0; i < textures.length; i++) {
    const texture = textures[i], { at, length } = records[i];
    const directory = directoryOffset + i * directoryRecord;
    writeText(result, at, texture.name);
    view.setUint32(at + 16, texture.width, true);
    view.setUint32(at + 20, texture.height, true);
    let mip = at + MIP_HEADER;
    for (let level = 0; level < 4; level++) {
      view.setUint32(at + 24 + level * 4, mip - at, true);
      result.set(texture.indexedMips[level], mip);
      mip += texture.indexedMips[level].length;
    }
    view.setUint16(mip, 256, true);
    result.set(texture.palette, mip + 2);
    view.setInt32(directory, at, true);
    view.setInt32(directory + 4, length, true);
    view.setInt32(directory + 8, length, true);
    result[directory + 12] = texture.alphaMode === 'gradient' ? GRADIENT : MIP;
    writeText(result, directory + 16, texture.name);
  }
  return result;
}
