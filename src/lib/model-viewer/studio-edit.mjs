/**
 * Lossless, fixed-size edits for GoldSrc Studio MDL v10. Layout references:
 * https://github.com/ValveSoftware/halflife/blob/b1b5cf5892918535619b2937bb927e46cb097ba1/engine/studio.h
 * https://github.com/ValveSoftware/halflife/blob/b1b5cf5892918535619b2937bb927e46cb097ba1/utils/studiomdl/write.c
 *
 * The editor writes only requested fields, in a copy. External IDST v10
 * texture files are valid inputs; IDSQ sequence data files are not. No
 * table or payload is resized/moved, so untouched and unrecognized bytes
 * (including any trailer) are preserved.
 */

const HEADER_BYTES = 244;
const IDST = 0x54534449;
const STUDIO_VERSION = 10;
const MAX_FILE_BYTES = 128 * 1024 * 1024;
const MAX_RECORDS = 8192;
const MAX_EVENTS = 65536;
const INT_MAX = 0x7fffffff;
const UINT_MAX = 0xffffffff;
const MAX_TEXTURE_EDGE = 8192;
const MAX_TEXTURE_PIXELS = 16 * 1024 * 1024;
const PALETTE_BYTES = 256 * 3;
const LOOP_BIT = 0x01;
const BMP_PALETTE_OFFSET = 54;

export const STUDIO_TEXTURE_FLAGS = Object.freeze({
  flatShade: 0x01,
  chrome: 0x02,
  fullBright: 0x04,
  noMips: 0x08,
  alpha: 0x10,
  additive: 0x20,
  masked: 0x40,
});

function bytesOf(value, label) {
  let bytes;
  if (ArrayBuffer.isView(value)) {
    if (!(value.buffer instanceof ArrayBuffer)) {
      throw new TypeError(label + ' must not use a shared buffer.');
    }
    bytes = new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  } else if (value instanceof ArrayBuffer) {
    bytes = new Uint8Array(value);
  } else {
    throw new TypeError(label + ' must be an ArrayBuffer or a byte view.');
  }
  if (bytes.length > MAX_FILE_BYTES) {
    throw new RangeError(label + ' exceeds the 128 MiB editor limit.');
  }
  return bytes;
}

function viewOf(bytes) {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

const getInt = (view, offset) => view.getInt32(offset, true);
const getFlags = (view, offset) => view.getUint32(offset, true);
const getFloat = (view, offset) => view.getFloat32(offset, true);
const getVector = (view, offset) => [
  getFloat(view, offset),
  getFloat(view, offset + 4),
  getFloat(view, offset + 8),
];

function readText(bytes, offset, length) {
  let value = '';
  for (let i = 0; i < length && bytes[offset + i] !== 0; i++) {
    // Preserve each legacy byte as a character rather than losing it to
    // Unicode replacement characters. Changed names use printable ASCII.
    value += String.fromCharCode(bytes[offset + i]);
  }
  return value;
}

function checkedRange(offset, length, end, label, min = 0) {
  if (
    !Number.isSafeInteger(offset) || offset < min || offset > end ||
    !Number.isSafeInteger(length) || length < 0 || length > end - offset
  ) {
    throw new RangeError(label + ' points outside the declared file.');
  }
  return { offset, end: offset + length, label };
}

function checkDisjoint(ranges) {
  const sorted = ranges.filter((range) => range.offset < range.end)
    .sort((a, b) => a.offset - b.offset);
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i].offset < sorted[i - 1].end) {
      throw new RangeError(sorted[i].label + ' overlaps ' + sorted[i - 1].label + '.');
    }
  }
}

function countAt(view, offset, label, max = MAX_RECORDS) {
  const count = getInt(view, offset);
  if (count < 0 || count > max) {
    throw new RangeError(label + ' count is out of range.');
  }
  return count;
}

function layout(bytes) {
  const view = viewOf(bytes);
  if (bytes.length < HEADER_BYTES || getFlags(view, 0) !== IDST ||
      getInt(view, 4) !== STUDIO_VERSION) {
    throw new TypeError('Expected a GoldSrc Studio model or texture file (IDST v10).');
  }
  const end = getInt(view, 72);
  if (end < HEADER_BYTES || end > bytes.length) {
    throw new RangeError('Invalid Studio file length.');
  }
  const ranges = [{ offset: 0, end: HEADER_BYTES, label: 'Studio header' }];
  const addRange = (offset, length, label) => {
    if (length > 0) {
      ranges.push(checkedRange(offset, length, end, label, HEADER_BYTES));
    }
  };
  const makeTable = (count, offset, stride, label) => {
    addRange(offset, count * stride, label);
    return { count, offset, stride, label };
  };
  const tableAt = (countOffset, offsetOffset, stride, label) =>
    makeTable(countAt(view, countOffset, label), getInt(view, offsetOffset), stride, label);
  const bones = tableAt(140, 144, 112, 'Bones');
  const controllers = tableAt(148, 152, 24, 'Bone controllers');
  const hitboxes = tableAt(156, 160, 32, 'Hitboxes');
  const sequences = tableAt(164, 168, 176, 'Sequences');
  tableAt(172, 176, 104, 'Sequence groups');
  const textures = tableAt(180, 184, 80, 'Textures');
  const skinReferences = countAt(view, 192, 'Skin references');
  const skinFamilies = countAt(view, 196, 'Skin families');
  const skinOffset = getInt(view, 200);
  if (textures.count > 0 || skinOffset !== 0) {
    addRange(skinOffset, skinReferences * skinFamilies * 2, 'Skin mapping');
  }
  tableAt(204, 208, 76, 'Body parts');
  const attachments = tableAt(212, 216, 88, 'Attachments');
  const transitions = countAt(view, 236, 'Transition nodes', 256);
  addRange(getInt(view, 240), transitions * transitions, 'Transition graph');

  let eventCount = 0;
  const sequenceEvents = mapTable(sequences, (index, offset) => {
    const count = countAt(view, offset + 48, 'Events');
    eventCount += count;
    if (eventCount > MAX_EVENTS) throw new RangeError('Too many animation events.');
    const events = makeTable(count, getInt(view, offset + 52), 76, 'Sequence ' + index + ' events');
    const pivots = countAt(view, offset + 60, 'Sequence pivots');
    addRange(getInt(view, offset + 64), pivots * 20, 'Sequence ' + index + ' pivots');
    return events;
  });
  checkDisjoint(ranges);
  return { view, end, ranges, bones, controllers, hitboxes, sequences, textures, attachments, sequenceEvents };
}

function mapTable(table, map) {
  return Array.from({ length: table.count }, (_, index) =>
    map(index, table.offset + index * table.stride));
}

export function inspectStudioEditFields(input) {
  const bytes = bytesOf(input, 'Studio data');
  const source = layout(bytes);
  const { view } = source;
  return {
    modelFlags: getFlags(view, 136),
    eyePosition: getVector(view, 76),
    hullMin: getVector(view, 88),
    hullMax: getVector(view, 100),
    clipMin: getVector(view, 112),
    clipMax: getVector(view, 124),
    sequences: mapTable(source.sequences, (index, offset) => ({
      index, offset,
      name: readText(bytes, offset, 32),
      fps: getFloat(view, offset + 32),
      flags: getFlags(view, offset + 36),
      loop: (getFlags(view, offset + 36) & LOOP_BIT) !== 0,
      activity: getInt(view, offset + 40),
      activityWeight: getInt(view, offset + 44),
      frameCount: getInt(view, offset + 56),
      linearMovement: getVector(view, offset + 76),
      min: getVector(view, offset + 96),
      max: getVector(view, offset + 108),
      events: mapTable(source.sequenceEvents[index], (eventIndex, eventOffset) => ({
        index: eventIndex,
        offset: eventOffset,
        frame: getInt(view, eventOffset),
        event: getInt(view, eventOffset + 4),
        type: getInt(view, eventOffset + 8),
        options: readText(bytes, eventOffset + 12, 64),
      })),
    })),
    hitboxes: mapTable(source.hitboxes, (index, offset) => ({
      index, offset,
      bone: getInt(view, offset),
      group: getInt(view, offset + 4),
      min: getVector(view, offset + 8),
      max: getVector(view, offset + 20),
    })),
    textures: mapTable(source.textures, (index, offset) => ({
      index, offset,
      name: readText(bytes, offset, 64),
      flags: getFlags(view, offset + 64),
      width: getInt(view, offset + 68),
      height: getInt(view, offset + 72),
    })),
    attachments: mapTable(source.attachments, (index, offset) => ({
      index, offset,
      name: readText(bytes, offset, 32),
      type: getInt(view, offset + 32),
      bone: getInt(view, offset + 36),
      origin: getVector(view, offset + 40),
      vectors: [52, 64, 76].map((delta) => getVector(view, offset + delta)),
    })),
    boneControllers: mapTable(source.controllers, (index, offset) => ({
      index, offset,
      bone: getInt(view, offset),
      type: getFlags(view, offset + 4),
      start: getFloat(view, offset + 8),
      end: getFloat(view, offset + 12),
      rest: getInt(view, offset + 16),
      slot: getInt(view, offset + 20),
    })),
  };
}

function integer(value, label, min = -0x80000000, max = INT_MAX) {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new RangeError(label + ' must be an integer from ' + min + ' to ' + max + '.');
  }
  return value;
}

function float32(value, label) {
  if (typeof value !== 'number' || !Number.isFinite(value) ||
      !Number.isFinite(Math.fround(value))) {
    throw new RangeError(label + ' must be a finite 32-bit floating-point value.');
  }
  return Math.fround(value);
}

function vector3(value, label) {
  if (!(Array.isArray(value) || ArrayBuffer.isView(value)) || value.length !== 3) {
    throw new RangeError(label + ' must have exactly three coordinates.');
  }
  return Array.from(value, (v, i) => float32(v, label + '[' + i + ']'));
}

const own = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

function validateObject(value, fields, label) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError(label + ' must be an object.');
  }
  for (const key of Object.keys(value)) {
    if (!fields.includes(key)) throw new TypeError('Unknown ' + label + ' field: ' + key + '.');
  }
}

function forEdits(table, values, fields, handler) {
  if (!Array.isArray(values)) throw new TypeError(table.label + ' edits must be a list.');
  if (values.length > table.count) throw new RangeError('Too many ' + table.label + ' edits.');
  const seen = new Set();
  for (const entry of values) {
    validateObject(entry, ['index', ...fields], table.label + ' edit');
    if (!own(entry, 'index')) throw new TypeError(table.label + ' edit is missing its index.');
    const index = integer(entry.index, table.label + ' index', 0, table.count - 1);
    if (seen.has(index)) throw new RangeError(table.label + ' index ' + index + ' appears twice.');
    seen.add(index);
    handler(entry, table.offset + index * table.stride, index);
  }
}

function setText(bytes, offset, capacity, value, label) {
  if (typeof value !== 'string') throw new TypeError(label + ' must be text.');
  if (value === readText(bytes, offset, capacity)) return;
  if (value.length >= capacity || /[^\x20-\x7e]/.test(value)) {
    throw new RangeError(label + ' must be at most ' + (capacity - 1) + ' printable ASCII characters.');
  }
  bytes.fill(0, offset, offset + capacity);
  for (let i = 0; i < value.length; i++) bytes[offset + i] = value.charCodeAt(i);
}

function setVector(view, offset, value, label) {
  vector3(value, label).forEach((v, i) => view.setFloat32(offset + i * 4, v, true));
}

function editBounds(view, edit, minKey, maxKey, minOffset, maxOffset, label) {
  const hasMin = own(edit, minKey);
  const hasMax = own(edit, maxKey);
  if (!hasMin && !hasMax) return;
  const min = vector3(hasMin ? edit[minKey] : getVector(view, minOffset), label + ' minimum');
  const max = vector3(hasMax ? edit[maxKey] : getVector(view, maxOffset), label + ' maximum');
  if (min.some((v, i) => v > max[i])) {
    throw new RangeError(label + ' minimum cannot exceed its maximum.');
  }
  if (hasMin) setVector(view, minOffset, min, label + ' minimum');
  if (hasMax) setVector(view, maxOffset, max, label + ' maximum');
}

function dimensions(width, height, label) {
  integer(width, label + ' width', 1, MAX_TEXTURE_EDGE);
  integer(height, label + ' height', 1, MAX_TEXTURE_EDGE);
  const size = width * height;
  if (size > MAX_TEXTURE_PIXELS) throw new RangeError(label + ' exceeds the pixel limit.');
  return size;
}

function imageData(image, label) {
  if (!image || typeof image !== 'object') throw new TypeError(label + ' must be an image.');
  const { width, height } = image;
  const size = dimensions(width, height, label);
  const pixels = bytesOf(image.pixels, label + ' indices');
  const palette = bytesOf(image.palette, label + ' palette');
  if (pixels.length !== size || palette.length !== PALETTE_BYTES) {
    throw new RangeError(label + ' needs one index per pixel and exactly 256 RGB palette entries.');
  }
  return { width, height, pixels, palette };
}

function textureRange(source, index) {
  const { textures, view, end } = source;
  integer(index, 'Texture index', 0, textures.count - 1);
  const record = textures.offset + index * textures.stride;
  const width = getInt(view, record + 68);
  const height = getInt(view, record + 72);
  const size = dimensions(width, height, 'Studio texture');
  const offset = getInt(view, record + 76);
  const firstTextureData = getInt(view, 188);
  const range = checkedRange(offset, size + PALETTE_BYTES, end, 'Texture ' + index + ' pixels',
    Math.max(HEADER_BYTES, firstTextureData));
  return { ...range, width, height, size };
}

/** Return a copy of the exact 8-bit indices and RGB palette in a texture. */
export function readStudioTextureImage(input, index) {
  const bytes = bytesOf(input, 'Studio data');
  const source = layout(bytes);
  const tex = textureRange(source, index);
  checkDisjoint([...source.ranges, tex]);
  const paletteOffset = tex.offset + tex.size;
  return {
    width: tex.width, height: tex.height,
    pixels: bytes.slice(tex.offset, paletteOffset),
    palette: bytes.slice(paletteOffset, tex.end),
  };
}

const rootFields = [
  'modelFlags', 'eyePosition', 'hullMin', 'hullMax', 'clipMin', 'clipMax',
  'sequences', 'hitboxes', 'textures', 'attachments', 'boneControllers',
];

/**
 * Apply one transaction. Each changed record is identified by its zero-based
 * index. An invalid edit throws and none of the original input bytes change.
 */
export function applyStudioEdits(input, edits = {}) {
  const bytes = new Uint8Array(bytesOf(input, 'Studio data'));
  const source = layout(bytes);
  const { view } = source;
  validateObject(edits, rootFields, 'Studio edit');

  if (own(edits, 'modelFlags')) {
    view.setUint32(136, integer(edits.modelFlags, 'Model flags', 0, UINT_MAX), true);
  }
  if (own(edits, 'eyePosition')) setVector(view, 76, edits.eyePosition, 'Eye position');
  editBounds(view, edits, 'hullMin', 'hullMax', 88, 100, 'Movement hull');
  editBounds(view, edits, 'clipMin', 'clipMax', 112, 124, 'Clipping bounds');

  if (own(edits, 'sequences')) {
    forEdits(source.sequences, edits.sequences,
      ['name', 'fps', 'loop', 'activity', 'activityWeight', 'linearMovement', 'min', 'max', 'events'],
      (entry, offset, index) => {
        if (own(entry, 'name')) setText(bytes, offset, 32, entry.name, 'Sequence name');
        if (own(entry, 'fps')) {
          const fps = float32(entry.fps, 'Sequence FPS');
          if (fps < 0) throw new RangeError('Sequence FPS cannot be negative.');
          view.setFloat32(offset + 32, fps, true);
        }
        if (own(entry, 'loop')) {
          if (typeof entry.loop !== 'boolean') throw new TypeError('Sequence loop must be true or false.');
          const flags = getFlags(view, offset + 36);
          view.setUint32(offset + 36, ((flags & ~LOOP_BIT) | Number(entry.loop)) >>> 0, true);
        }
        if (own(entry, 'activity')) {
          view.setInt32(offset + 40, integer(entry.activity, 'Activity'), true);
        }
        if (own(entry, 'activityWeight')) {
          view.setInt32(offset + 44, integer(entry.activityWeight, 'Activity weight', 0), true);
        }
        if (own(entry, 'linearMovement')) {
          setVector(view, offset + 76, entry.linearMovement, 'Linear movement');
        }
        editBounds(view, entry, 'min', 'max', offset + 96, offset + 108, 'Sequence bounds');
        if (own(entry, 'events')) {
          forEdits(source.sequenceEvents[index], entry.events, ['frame', 'event', 'type', 'options'],
            (event, eventOffset) => {
              if (own(event, 'frame')) {
                const last = getInt(view, offset + 56) - 1;
                view.setInt32(eventOffset, integer(event.frame, 'Event frame', 0, last), true);
              }
              if (own(event, 'event')) {
                view.setInt32(eventOffset + 4, integer(event.event, 'Event number', 0), true);
              }
              if (own(event, 'type')) {
                view.setInt32(eventOffset + 8, integer(event.type, 'Event type'), true);
              }
              if (own(event, 'options')) {
                setText(bytes, eventOffset + 12, 64, event.options, 'Event options');
              }
            });
        }
      });
  }
  if (own(edits, 'hitboxes')) {
    forEdits(source.hitboxes, edits.hitboxes, ['bone', 'group', 'min', 'max'], (entry, offset) => {
      if (own(entry, 'bone')) {
        view.setInt32(offset, integer(entry.bone, 'Hitbox bone', 0, source.bones.count - 1), true);
      }
      if (own(entry, 'group')) {
        view.setInt32(offset + 4, integer(entry.group, 'Hitgroup', 0), true);
      }
      editBounds(view, entry, 'min', 'max', offset + 8, offset + 20, 'Hitbox bounds');
    });
  }
  if (own(edits, 'textures')) {
    let payloads;
    forEdits(source.textures, edits.textures, ['name', 'flags', 'image'], (entry, offset, index) => {
      if (own(entry, 'name')) setText(bytes, offset, 64, entry.name, 'Texture name');
      if (own(entry, 'flags')) {
        view.setUint32(offset + 64, integer(entry.flags, 'Texture flags', 0, UINT_MAX), true);
      }
      if (own(entry, 'image')) {
        if (!payloads) {
          payloads = mapTable(source.textures, (i) => textureRange(source, i));
          checkDisjoint([...source.ranges, ...payloads]);
        }
        const { width, height, size, offset: data } = payloads[index];
        const image = imageData(entry.image, 'Replacement texture');
        if (image.width !== width || image.height !== height) {
          throw new RangeError('Replacement texture must match the original ' + width + '×' + height + ' dimensions.');
        }
        bytes.set(image.pixels, data);
        bytes.set(image.palette, data + size);
      }
    });
  }
  if (own(edits, 'attachments')) {
    forEdits(source.attachments, edits.attachments, ['name', 'bone', 'origin', 'vectors'], (entry, offset) => {
      if (own(entry, 'name')) setText(bytes, offset, 32, entry.name, 'Attachment name');
      if (own(entry, 'bone')) {
        view.setInt32(offset + 36, integer(entry.bone, 'Attachment bone', 0, source.bones.count - 1), true);
      }
      if (own(entry, 'origin')) setVector(view, offset + 40, entry.origin, 'Attachment origin');
      if (own(entry, 'vectors')) {
        if (!Array.isArray(entry.vectors) || entry.vectors.length !== 3) {
          throw new RangeError('Attachment axes must contain three vectors.');
        }
        for (let i = 0; i < 3; i++) {
          setVector(view, offset + 52 + i * 12, entry.vectors[i], 'Attachment axis ' + i);
        }
      }
    });
  }
  if (own(edits, 'boneControllers')) {
    forEdits(source.controllers, edits.boneControllers, ['start', 'end', 'rest'], (entry, offset) => {
      if (own(entry, 'start')) {
        view.setFloat32(offset + 8, float32(entry.start, 'Controller start'), true);
      }
      if (own(entry, 'end')) {
        view.setFloat32(offset + 12, float32(entry.end, 'Controller end'), true);
      }
      if (own(entry, 'rest')) {
        view.setInt32(offset + 16, integer(entry.rest, 'Controller rest', 0, 255), true);
      }
    });
  }
  return bytes;
}

/**
 * Read an uncompressed 8-bit indexed Windows BMP. The output is top-down
 * (Studio row order), with RGB triples and exactly 256 palette entries.
 */
export function decodeIndexedBmp(input) {
  const bytes = bytesOf(input, 'BMP');
  const dv = viewOf(bytes);
  if (bytes.length < BMP_PALETTE_OFFSET || dv.getUint16(0, true) !== 0x4d42) {
    throw new TypeError('Expected a Windows BMP file.');
  }
  const declared = dv.getUint32(2, true) || bytes.length;
  checkedRange(0, declared, bytes.length, 'BMP file');
  const pixelStart = dv.getUint32(10, true);
  const dibBytes = dv.getUint32(14, true);
  if (dibBytes < 40) throw new TypeError('Expected a Windows BMP info header.');
  checkedRange(14, dibBytes, declared, 'BMP info header');
  if (dv.getUint16(26, true) !== 1 || dv.getUint16(28, true) !== 8 ||
      dv.getUint32(30, true) !== 0) {
    throw new TypeError('Texture import requires an uncompressed 8-bit indexed BMP.');
  }
  const width = dv.getInt32(18, true);
  const signedHeight = dv.getInt32(22, true);
  const height = Math.abs(signedHeight);
  const size = dimensions(width, height, 'BMP');
  const rowBytes = Math.ceil(width / 4) * 4;
  const colors = integer(dv.getUint32(46, true) || 256, 'BMP palette size', 1, 256);
  const paletteRange = checkedRange(14 + dibBytes, colors * 4, declared, 'BMP palette');
  const pixelRange = checkedRange(pixelStart, rowBytes * height, declared, 'BMP pixels', paletteRange.end);
  const pixels = new Uint8Array(size);
  const palette = new Uint8Array(PALETTE_BYTES);
  for (let i = 0; i < colors; i++) {
    const offset = paletteRange.offset + i * 4;
    palette.set([bytes[offset + 2], bytes[offset + 1], bytes[offset]], i * 3);
  }
  for (let y = 0; y < height; y++) {
    const fileRow = signedHeight < 0 ? y : height - 1 - y;
    const start = pixelRange.offset + fileRow * rowBytes;
    const row = bytes.subarray(start, start + width);
    if (colors !== 256 && row.some((index) => index >= colors)) {
      throw new RangeError('BMP pixel references a missing palette entry.');
    }
    pixels.set(row, y * width);
  }
  return { width, height, pixels, palette };
}

/** Save a Studio texture as an uncompressed 8-bit indexed Windows BMP. */
export function encodeIndexedBmp(input) {
  const { width, height, pixels, palette } = imageData(input, 'Texture');
  const rowBytes = Math.ceil(width / 4) * 4;
  const pixelStart = BMP_PALETTE_OFFSET + 256 * 4;
  const bytes = new Uint8Array(pixelStart + rowBytes * height);
  const dv = viewOf(bytes);
  dv.setUint16(0, 0x4d42, true);
  dv.setUint32(2, bytes.length, true);
  dv.setUint32(10, pixelStart, true);
  dv.setUint32(14, 40, true);
  dv.setInt32(18, width, true);
  dv.setInt32(22, height, true);
  dv.setUint16(26, 1, true);
  dv.setUint16(28, 8, true);
  dv.setUint32(34, rowBytes * height, true);
  dv.setUint32(46, 256, true);
  for (let i = 0; i < 256; i++) {
    const offset = BMP_PALETTE_OFFSET + i * 4;
    bytes.set([palette[i * 3 + 2], palette[i * 3 + 1], palette[i * 3], 0], offset);
  }
  for (let y = 0; y < height; y++) {
    const start = pixelStart + (height - 1 - y) * rowBytes;
    bytes.set(pixels.subarray(y * width, (y + 1) * width), start);
  }
  return bytes;
}
