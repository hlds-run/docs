/**
 * Bounded GoldSrc WAD texture reader. Format references:
 * Valve qlumpy (WAD3 RGB palettes), id Software's Quake wad.h (WAD2 lump types),
 * and Xash3D FWGS img_wad.c (the type-64 player decal convention).
 * Implementation and the demonstration images below are original.
 */
const KiB = 1024;
export const WAD_LIMITS = Object.freeze({ fileBytes: 128 * KiB * KiB, entries: 32768, dimension: 4096, pixels: 4 * KiB * KiB });
const HEADER = 12;
const RECORD = 32;
const MIP_HEADER = 40;
const PALETTE_BYTES = 768;
const PICTURE = 66;
const PALETTE = 64;
const archiveBytes = new WeakMap();

function bytesOf(input) {
  if (input instanceof ArrayBuffer) return new Uint8Array(input);
  if (input instanceof Uint8Array) return input;
  throw new TypeError('Expected an ArrayBuffer or Uint8Array.');
}
function viewOf(bytes) {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}
function range(length, offset, size) {
  return Number.isSafeInteger(offset) && Number.isSafeInteger(size) &&
    offset >= 0 && size >= 0 && offset <= length && size <= length - offset;
}
function textAt(bytes, offset, size) {
  let name = '';
  for (let i = offset; i < offset + size && bytes[i] !== 0; i++) {
    // WAD names are short byte strings. Do not treat high/control bytes as markup.
    const byte = bytes[i];
    name += byte >= 32 && byte < 127 ? String.fromCharCode(byte) : '�';
  }
  return name;
}
function classify(format, type, size) {
  if (type === PICTURE) return 'picture';
  if ((format === 'WAD3' && type === 67) || (format === 'WAD2' && type === 68)) return 'miptex';
  if (type === PALETTE) {
    if (size === PALETTE_BYTES || size === PALETTE_BYTES + 2) return 'palette';
    if (format === 'WAD3' && size >= MIP_HEADER + 1 + PALETTE_BYTES + 2) return 'decal';
  }
  if (type === 70 && format === 'WAD3') return 'font';
  if (type === 67 && format === 'WAD2') return 'sound';
  if (type === 1) return 'label';
  return 'other';
}

// Valve's qlumpy can emit WAD2 with type 67 for mip textures. The same
// type is sound in Quake, so only opt into it for a self-consistent header.
function isWad2ValveTexture(bytes, view, offset, length, name) {
  if (length < MIP_HEADER || !name || textAt(bytes, offset, 16).toLowerCase() !== name.toLowerCase()) return false;
  const width = view.getUint32(offset + 16, true), height = view.getUint32(offset + 20, true);
  if (width < 8 || height < 8 || width > WAD_LIMITS.dimension || height > WAD_LIMITS.dimension ||
      width * height > WAD_LIMITS.pixels) return false;
  let previous = MIP_HEADER;
  for (let level = 0; level < 4; level++) {
    const start = view.getUint32(offset + 24 + level * 4, true);
    const size = Math.floor(width / 2 ** level) * Math.floor(height / 2 ** level);
    if (start < previous || !range(length, start, size)) return false;
    previous = start + size;
  }
  return true;
}

export function parseStudioWad(input) {
  const bytes = bytesOf(input);
  if (bytes.length > WAD_LIMITS.fileBytes) throw new RangeError('This WAD exceeds the 128 MiB file limit.');
  if (bytes.length < HEADER) throw new Error('Truncated WAD header.');
  const format = textAt(bytes, 0, 4);
  if (format !== 'WAD2' && format !== 'WAD3') throw new Error('Expected WAD3 (GoldSrc) or WAD2 (Quake).');
  const view = viewOf(bytes);
  const count = view.getInt32(4, true);
  const directoryOffset = view.getInt32(8, true);
  if (count < 0 || count > WAD_LIMITS.entries) throw new RangeError('The WAD directory entry count is out of range.');
  const directorySize = count * RECORD;
  if (directoryOffset < HEADER || !range(bytes.length, directoryOffset, directorySize)) {
    throw new Error('The WAD directory is outside the file.');
  }

  let sharedPalette = null;
  let invalidCount = 0;
  let compressionCount = 0;
  const entries = Array.from({ length: count }, (_, index) => {
    const position = directoryOffset + index * RECORD;
    const offset = view.getInt32(position, true);
    const diskSize = view.getInt32(position + 4, true);
    const size = view.getInt32(position + 8, true);
    const type = view.getUint8(position + 12);
    const compression = view.getUint8(position + 13);
    const name = textAt(bytes, position + 16, 16);
    const label = name || ('Entry ' + (index + 1));
    const directoryOverlap = diskSize > 0 && offset < directoryOffset + directorySize && offset + diskSize > directoryOffset;
    const invalid = !range(bytes.length, offset, diskSize) || size < 0 ||
      (diskSize > 0 && offset < HEADER) || directoryOverlap;
    const kind = format === 'WAD2' && type === 67 && !invalid && compression === 0 &&
      isWad2ValveTexture(bytes, view, offset, diskSize, name) ? 'miptex' : classify(format, type, diskSize);
    const image = kind === 'miptex' || kind === 'picture' || kind === 'decal';
    if (invalid) invalidCount++;
    if (compression !== 0) compressionCount++;
    if (!invalid && compression === 0 && kind === 'palette' && !sharedPalette) {
      if (diskSize === PALETTE_BYTES) sharedPalette = bytes.subarray(offset, offset + diskSize);
      else if (view.getUint16(offset, true) === 256) sharedPalette = bytes.subarray(offset + 2, offset + diskSize);
    }
    return Object.freeze({ index, offset, diskSize, size, type, compression, name, label, kind, invalid, previewable: image && !invalid && compression === 0 });
  });
  const result = Object.freeze({
    format, byteLength: bytes.length, directoryOffset,
    entries: Object.freeze(entries), sharedPalette, invalidCount, compressionCount,
  });
  archiveBytes.set(result, bytes);
  return result;
}

function dimensions(width, height) {
  if (width < 1 || height < 1 || width > WAD_LIMITS.dimension || height > WAD_LIMITS.dimension ||
      width * height > WAD_LIMITS.pixels) {
    throw new RangeError('Image dimensions exceed the supported 4096-per-side / 4-megapixel limits, or are zero.');
  }
}
function paletteAt(bytes, view, offset, required) {
  // At most a few zero padding bytes may remain in an older palette-less QPIC.
  const remaining = bytes.length - offset;
  if (!required && remaining <= 3 && bytes.subarray(offset).every(value => value === 0)) return null;
  if (!range(bytes.length, offset, 2)) throw new Error('The texture palette count is missing.');
  const colors = view.getUint16(offset, true);
  if (colors < 1 || colors > 256 || !range(bytes.length, offset + 2, colors * 3)) {
    throw new Error('The indexed texture palette is incomplete or invalid.');
  }
  return bytes.subarray(offset + 2, offset + 2 + colors * 3);
}
export function readWadImage(archive, index) {
  const container = archiveBytes.get(archive);
  if (!container) throw new TypeError('Expected a parsed Studio WAD archive.');
  const entry = Number.isInteger(index) ? archive.entries[index] : undefined;
  if (!entry || entry.invalid) throw new Error('This directory entry points outside the WAD data.');
  if (entry.compression !== 0) throw new Error('Compressed WAD entries are listed but not decoded.');
  if (!entry.previewable) throw new Error('This entry is not a supported mip texture or QPIC image.');

  const bytes = container.subarray(entry.offset, entry.offset + entry.diskSize);
  const view = viewOf(bytes);
  const mipLevels = [];
  let embedded = null;
  let internalName = entry.name;
  let width, height;
  if (entry.kind === 'picture') {
    if (bytes.length < 8) throw new Error('Truncated QPIC header.');
    width = view.getUint32(0, true);
    height = view.getUint32(4, true);
    dimensions(width, height);
    const length = width * height;
    if (!range(bytes.length, 8, length)) throw new Error('Truncated QPIC pixels.');
    mipLevels.push({ level: 0, width, height, offset: 8, indices: bytes.subarray(8, 8 + length) });
    if (archive.format === 'WAD3') embedded = paletteAt(bytes, view, 8 + length, false);
  } else {
    if (bytes.length < MIP_HEADER) throw new Error('Truncated mip texture header.');
    internalName = textAt(bytes, 0, 16) || entry.name;
    width = view.getUint32(16, true);
    height = view.getUint32(20, true);
    dimensions(width, height);
    if (width < 8 || height < 8) throw new Error('A texture with four mip levels must be at least 8 × 8 pixels.');
    let next = MIP_HEADER;
    for (let level = 0; level < 4; level++) {
      const w = Math.floor(width / 2 ** level);
      const h = Math.floor(height / 2 ** level);
      const offset = view.getUint32(24 + level * 4, true);
      const length = w * h;
      if (offset < next || !range(bytes.length, offset, length)) {
        throw new Error('Mip level ' + level + ' overlaps the header/previous mip or extends beyond the texture.');
      }
      next = offset + length;
      mipLevels.push({ level, width: w, height: h, offset, indices: bytes.subarray(offset, next) });
    }
    if (archive.format === 'WAD3') embedded = paletteAt(bytes, view, next, true);
  }
  const usesIndex255 = archive.format === 'WAD3' &&
    (internalName.startsWith('{') || entry.name.startsWith('{') || entry.kind === 'picture');
  const autoAlpha = entry.kind === 'decal' ? 'gradient' : usesIndex255 ? 'mask' : 'opaque';
  return {
    entry, format: archive.format, internalName, width, height, mipLevels,
    palette: embedded ?? archive.sharedPalette,
    paletteSource: embedded ? 'Embedded' : archive.sharedPalette ? 'Archive palette' : null,
    autoAlpha,
  };
}

export function parseWadPalette(input) {
  const bytes = bytesOf(input);
  if (bytes.length !== PALETTE_BYTES) throw new Error('A raw RGB palette must be exactly 768 bytes (256 colours).');
  return bytes;
}

const GREYSCALE = new Uint8Array(PALETTE_BYTES);
for (let color = 0; color < 256; color++) GREYSCALE.fill(color, color * 3, color * 3 + 3);

export function wadImageRgba(image, level = 0, { externalPalette, previewIndices = false, alphaMode = 'auto' } = {}) {
  const mip = Number.isInteger(level) ? image?.mipLevels?.[level] : undefined;
  if (!mip) throw new Error('This mip level is unavailable.');
  dimensions(mip.width, mip.height);
  if (!(mip.indices instanceof Uint8Array) || mip.indices.length !== mip.width * mip.height) {
    throw new Error('Invalid indexed image data.');
  }
  const supplied = externalPalette == null ? null : parseWadPalette(externalPalette);
  const colors = image.palette ?? supplied ?? (previewIndices ? GREYSCALE : null);
  if (!colors) {
    throw new Error('No palette is available. Load a matching 768-byte palette.lmp or enable grayscale index preview.');
  }
  if (alphaMode === 'auto') alphaMode = image.autoAlpha;
  if (alphaMode !== 'opaque' && alphaMode !== 'mask' && alphaMode !== 'gradient') throw new Error('Unknown transparency mode.');
  if (alphaMode === 'gradient' && colors.length < PALETTE_BYTES) throw new Error('A gradient decal requires 256 palette entries.');
  const rgba = new Uint8ClampedArray(mip.indices.length * 4);
  for (let i = 0; i < mip.indices.length; i++) {
    const index = mip.indices[i];
    const pos = i * 4;
    const color = (alphaMode === 'gradient' ? 255 : index) * 3;
    if (color + 2 >= colors.length) throw new Error('An image pixel references a missing palette colour.');
    rgba[pos] = colors[color];
    rgba[pos + 1] = colors[color + 1];
    rgba[pos + 2] = colors[color + 2];
    rgba[pos + 3] = alphaMode === 'gradient' ? index : (alphaMode === 'mask' && index === 255) ? 0 : 255;
  }
  return {
    width: mip.width, height: mip.height, rgba, alphaMode,
    paletteSource: image.paletteSource ?? (supplied ? 'Local palette file' : 'Grayscale index preview'),
  };
}

function demoText(bytes, offset, name) {
  for (let i = 0; i < name.length; i++) bytes[offset + i] = name.charCodeAt(i);
}
export function createDemoStudioWad() {
  const rgbaPalette = new Uint8Array(768);
  for (let i = 0; i < 256; i++) rgbaPalette.set([i, i, i], i * 3);
  const colors = [[34, 43, 62], [44, 66, 104], [78, 123, 177], [108, 204, 190], [224, 242, 231], [238, 164, 94], [139, 76, 80]];
  for (let i = 0; i < colors.length; i++) rgbaPalette.set(colors[i], i * 3);
  rgbaPalette.set([0, 0, 255], 765);
  function texture(name, paint, palette = rgbaPalette) {
    const width = 64, height = 64;
    const bytes = new Uint8Array(MIP_HEADER + (64 * 64 + 32 * 32 + 16 * 16 + 8 * 8) + 2 + PALETTE_BYTES);
    const view = viewOf(bytes);
    demoText(bytes, 0, name);
    view.setUint32(16, width, true);
    view.setUint32(20, height, true);
    let at = MIP_HEADER;
    for (let level = 0; level < 4; level++) {
      const size = width >> level;
      view.setUint32(24 + level * 4, at, true);
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) bytes[at++] = paint(x << level, y << level);
    }
    view.setUint16(at, 256, true);
    bytes.set(palette, at + 2);
    return bytes;
  }
  const rivet = (x, y) => (x === 3 || x === 60) && (y === 3 || y === 60);
  const decalPalette = rgbaPalette.slice();
  decalPalette.set([255, 164, 73], 765);
  const definitions = [
    { name: 'signal_tiles', type: 67, bytes: texture('signal_tiles', (x, y) => {
      if (rivet(x, y)) return 4;
      if (x % 16 === 0 || y % 16 === 0) return 0;
      if (x + y >= 54 && x + y < 64) return 3;
      if (x + y >= 96 && x + y < 106) return 5;
      return ((x >> 4) + (y >> 4)) % 2 + 1;
    }) },
    { name: '{filter_grate', type: 67, bytes: texture('{filter_grate', (x, y) => {
      if (rivet(x, y)) return 4;
      if (x < 5 || x > 58 || y < 5 || y > 58) return 2;
      if (x % 9 < 2 || y % 9 < 2) return 3;
      return 255;
    }) },
    { name: 'signal_halo', type: 64, bytes: texture('signal_halo', (x, y) => {
      const radius = Math.hypot(x - 31.5, y - 31.5);
      return Math.max(0, Math.round(255 - Math.abs(radius - 15) * 28));
    }, decalPalette) },
  ];
  const directory = HEADER + definitions.reduce((sum, entry) => sum + entry.bytes.length, 0);
  const output = new Uint8Array(directory + definitions.length * RECORD);
  const view = viewOf(output);
  demoText(output, 0, 'WAD3');
  view.setInt32(4, definitions.length, true);
  view.setInt32(8, directory, true);
  let offset = HEADER;
  definitions.forEach(({ name, type, bytes }, index) => {
    const record = directory + index * RECORD;
    output.set(bytes, offset);
    view.setInt32(record, offset, true);
    view.setInt32(record + 4, bytes.length, true);
    view.setInt32(record + 8, bytes.length, true);
    output[record + 12] = type;
    demoText(output, record + 16, name);
    offset += bytes.length;
  });
  return output;
}
