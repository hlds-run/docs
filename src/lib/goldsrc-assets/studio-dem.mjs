// Read-only GoldSrc protocol-5 demo container inspection.
// Layout cross-checked against:
// https://github.com/cgdangelo/talent/blob/8cda464d97ac712ce25449f6ec2372943ebfe8a7/libraries/parser-goldsrc/docs/demo-structure.md
// https://github.com/YaLTeR/hldemo-rs/tree/cbc1efa212a4fc49c776304058efd07e0369caa7/test-demos
// Network packets are not decoded or executed. The recording is never uploaded.

export const DEM_LIMITS = Object.freeze({
  bytes: 0x7fffffff,
  sections: 1024,
  indexedRecords: 600_000,
  window: 1024 * 1024,
});
export const DEM_TYPES = Object.freeze([
  'Startup network packet', 'Network packet', 'Demo start', 'Console command', 'Client data',
  'Section end', 'Engine event', 'Weapon animation', 'Sound event', 'Demo buffer',
]);

const HEADER = 544;
const DIRECTORY_ENTRY = 92;
const RECORD_HEADER = 9;
const MAX_RECORD_PREFIX = 480;
const NETWORK_STATE = 464;
const NETWORK_MAX_PACKET = 65536;
const WINDOWS_DECODER = new TextDecoder('windows-1252');
const sourceFor = new WeakMap();

function error(message) { return new Error('GoldSrc demo: ' + message); }
function u32(view, at) { return view.getUint32(at, true); }
function i32(view, at) { return view.getInt32(at, true); }
function f32(view, at) { return view.getFloat32(at, true); }
function finite(n) { return Number.isFinite(n) ? n : null; }
function point(view, at) { return [finite(f32(view, at)), finite(f32(view, at + 4)), finite(f32(view, at + 8))]; }
function text(view, at, length) {
  const block = new Uint8Array(view.buffer, view.byteOffset + at, length);
  const end = block.indexOf(0);
  return WINDOWS_DECODER.decode(end < 0 ? block : block.subarray(0, end))
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ');
}
function inRange(start, length, end) {
  return Number.isSafeInteger(start) && Number.isSafeInteger(length) && start >= 0
    && length >= 0 && start <= end && length <= end - start;
}
function aborted(signal) {
  if (signal?.aborted) throw signal.reason ?? new DOMException('Demo inspection stopped.', 'AbortError');
}

function inputReader(input) {
  const bytes = input instanceof ArrayBuffer ? new Uint8Array(input)
    : ArrayBuffer.isView(input) ? new Uint8Array(input.buffer, input.byteOffset, input.byteLength) : null;
  if (bytes) {
    return {
      size: bytes.byteLength, name: null,
      async view(start, length) { return new DataView(bytes.buffer, bytes.byteOffset + start, length); },
    };
  }
  if (Number.isSafeInteger(input?.size) && input.size >= 0 && typeof input.slice === 'function') {
    return {
      size: input.size, name: typeof input.name === 'string' ? input.name : null,
      async view(start, length) {
        const buffer = await input.slice(start, start + length).arrayBuffer();
        if (buffer.byteLength !== length) throw error('the file changed or could not be read completely.');
        return new DataView(buffer);
      },
    };
  }
  throw error('expected a local file or byte buffer.');
}

function readHeader(view, reader) {
  const magic = text(view, 0, 8);
  if (magic !== 'HLDEMO') throw error('not a GoldSrc HLDEMO file (Source and Source 2 use different formats).');
  const demoProtocol = u32(view, 8);
  if (demoProtocol !== 5) throw error('unsupported demo protocol ' + demoProtocol + '; expected GoldSrc demo protocol 5.');
  return {
    magic, demoProtocol, networkProtocol: u32(view, 12),
    mapName: text(view, 16, 260), gameDirectory: text(view, 276, 260),
    mapChecksum: u32(view, 536), directoryOffset: u32(view, 540),
    byteLength: reader.size,
  };
}

async function readDirectory(reader, offset, signal) {
  if (offset < HEADER || !inRange(offset, 4, reader.size)) throw error('invalid section directory offset.');
  aborted(signal);
  const entryCount = u32(await reader.view(offset, 4), 0);
  if (entryCount < 1 || entryCount > DEM_LIMITS.sections
    || !inRange(offset + 4, entryCount * DIRECTORY_ENTRY, reader.size)) {
    throw error('invalid or truncated section directory.');
  }
  aborted(signal);
  const view = await reader.view(offset + 4, entryCount * DIRECTORY_ENTRY);
  const sections = [];
  for (let i = 0; i < entryCount; i++) {
    const at = i * DIRECTORY_ENTRY;
    const start = u32(view, at + 84), byteLength = u32(view, at + 88);
    if ((byteLength !== 0 && (start < HEADER || start >= offset))
      || (byteLength === 0 && start > reader.size)) {
      throw error('section ' + (i + 1) + ' starts outside the recording data.');
    }
    const duration = finite(f32(view, at + 76));
    sections.push({
      type: u32(view, at), description: text(view, at + 4, 64),
      flags: u32(view, at + 68), cdTrack: i32(view, at + 72),
      duration: duration != null && duration >= 0 ? duration : null,
      recordedFrames: u32(view, at + 80), offset: start, byteLength,
      declaredByteLength: byteLength, recovered: false, directoryIssues: [],
    });
  }
  const nonempty = sections.filter((section) => section.byteLength > 0).sort((a, b) => a.offset - b.offset);
  for (let i = 0; i < nonempty.length; i++) {
    const section = nonempty[i];
    const boundary = nonempty[i + 1]?.offset ?? offset;
    if (boundary <= section.offset) throw error('multiple nonempty sections start at the same offset.');
    const available = boundary - section.offset;
    // Some generated, edited or interrupted demos leave a stale declared length.
    // Never scan the next section or the directory to satisfy it.
    if (section.byteLength > available) {
      section.byteLength = available;
      section.directoryIssues.push('The declared size exceeds this section’s data window; inspection stops at the next section or directory.');
    }
  }
  return sections;
}

function recordInfo(view, at, absolute, end) {
  if (!inRange(at, RECORD_HEADER, view.byteLength)) return { issue: 'Truncated record header.' };
  const kind = view.getUint8(at), time = finite(f32(view, at + 1)), number = u32(view, at + 5);
  const payload = at + RECORD_HEADER;
  if (time == null) return { issue: 'Record timestamp is not finite.' };
  let bodySize, packetBytes = 0;
  if (kind === 0 || kind === 1) {
    if (!inRange(payload, NETWORK_STATE + 4, view.byteLength)) return { issue: 'Truncated network record header.' };
    packetBytes = u32(view, payload + NETWORK_STATE);
    if (packetBytes > NETWORK_MAX_PACKET) return { issue: 'Network record exceeds the 64 KiB packet limit.' };
    bodySize = NETWORK_STATE + 4 + packetBytes;
  } else if (kind === 2 || kind === 5) {
    bodySize = 0;
  } else if (kind === 3) {
    bodySize = 64;
  } else if (kind === 4) {
    bodySize = 32;
  } else if (kind === 6) {
    bodySize = 84;
  } else if (kind === 7) {
    bodySize = 8;
  } else if (kind === 8) {
    if (!inRange(payload, 8, view.byteLength)) return { issue: 'Truncated sound record header.' };
    bodySize = 24 + u32(view, payload + 4);
  } else if (kind === 9) {
    if (!inRange(payload, 4, view.byteLength)) return { issue: 'Truncated demo buffer header.' };
    bodySize = 4 + u32(view, payload);
  } else {
    return { issue: 'Unknown record type ' + kind + '; the rest of the section was not indexed.' };
  }
  const byteLength = RECORD_HEADER + bodySize;
  if (!inRange(absolute, byteLength, end)) return { issue: 'Record body extends beyond the section.' };
  return { kind, time, number, byteLength, packetBytes };
}

class Timeline {
  constructor() {
    this.count = 0;
    this.capacity = 0;
    this.times = new Float32Array();
    this.numbers = new Uint32Array();
    this.offsets = new Uint32Array();
    this.lengths = new Uint32Array();
    this.packetSizes = new Uint32Array();
    this.kinds = new Uint8Array();
    this.histogram = new Uint32Array(DEM_TYPES.length);
    this.minTime = Infinity;
    this.maxTime = -Infinity;
    this.monotonic = true;
  }
  push(offset, record) {
    const i = this.count;
    if (i === this.capacity) {
      this.capacity = this.capacity ? this.capacity * 2 : 32;
      for (const key of ['times', 'numbers', 'offsets', 'lengths', 'packetSizes', 'kinds']) {
        const previous = this[key];
        this[key] = new previous.constructor(this.capacity);
        this[key].set(previous);
      }
    }
    if (i > 0 && this.times[i - 1] > record.time) this.monotonic = false;
    this.times[i] = record.time;
    this.numbers[i] = record.number;
    this.offsets[i] = offset;
    this.lengths[i] = record.byteLength;
    this.packetSizes[i] = record.packetBytes;
    this.kinds[i] = record.kind;
    this.histogram[record.kind]++;
    this.minTime = Math.min(this.minTime, record.time);
    this.maxTime = Math.max(this.maxTime, record.time);
    this.count++;
  }
  summary() {
    const n = this.count;
    return {
      count: n,
      times: this.times.subarray(0, n), numbers: this.numbers.subarray(0, n),
      offsets: this.offsets.subarray(0, n), lengths: this.lengths.subarray(0, n),
      packetSizes: this.packetSizes.subarray(0, n), kinds: this.kinds.subarray(0, n),
      minTime: finite(this.minTime), maxTime: finite(this.maxTime),
      monotonic: this.monotonic, histogram: Array.from(this.histogram),
    };
  }
}

async function indexSection(reader, start, end, quota, { signal, onProgress }, initialCount = 0) {
  const timeline = new Timeline();
  let issues = [];
  let at = start, prefix = null, prefixStart = 0, terminated = false, budget = false;
  while (at < end) {
    if (timeline.count >= quota) {
      budget = true;
      issues.push('The timeline reached its indexing limit; section metadata is still available.');
      break;
    }
    const needed = Math.min(MAX_RECORD_PREFIX, end - at);
    if (!prefix || !inRange(at - prefixStart, needed, prefix.byteLength)) {
      aborted(signal);
      prefixStart = at;
      prefix = await reader.view(at, Math.min(DEM_LIMITS.window, end - at));
    }
    const record = recordInfo(prefix, at - prefixStart, at, end);
    if (record.issue) {
      issues.push(record.issue + ' Offset: ' + at + '.');
      break;
    }
    timeline.push(at, record);
    at += record.byteLength;
    if (record.kind === 5) { terminated = true; break; }
    if (timeline.count % 8192 === 0) {
      aborted(signal);
      onProgress?.({ indexedRecords: initialCount + timeline.count, offset: at, byteLength: reader.size });
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }
  if (!terminated && !issues.length && start < end) issues.push('No section-end record was found.');
  return { timeline: timeline.summary(), issues, nextOffset: at, terminated, budget };
}

/**
 * Inspect a local Blob/File or byte buffer. Reads at most one 1 MiB window at a
 * time when indexing files, skips network payloads, and stores compact records.
 */
export async function inspectStudioDemo(input, { name, signal, onProgress, maxRecords } = {}) {
  const reader = inputReader(input);
  if (reader.size < HEADER) throw error('the recording is missing its complete 544-byte header.');
  if (reader.size > DEM_LIMITS.bytes) throw error('the file is too large for a protocol-5 demo inspection.');
  aborted(signal);
  const header = readHeader(await reader.view(0, HEADER), reader);
  const quota = Number.isSafeInteger(maxRecords) ? Math.min(DEM_LIMITS.indexedRecords, Math.max(0, maxRecords)) : DEM_LIMITS.indexedRecords;
  const sections = [], issues = [];
  let indexedRecords = 0, limited = false;
  if (header.directoryOffset === 0) {
    issues.push('No section directory was written. Sections below were recovered from complete records until the first unreadable record.');
    let start = HEADER;
    for (let id = 0; start < reader.size && id < DEM_LIMITS.sections; id++) {
      const result = await indexSection(reader, start, reader.size, quota - indexedRecords, { signal, onProgress }, indexedRecords);
      indexedRecords += result.timeline.count;
      limited ||= result.budget;
      sections.push({
        type: null, description: 'Recovered section ' + (id + 1), flags: null, cdTrack: null,
        duration: null, recordedFrames: null, offset: start,
        byteLength: result.nextOffset - start, declaredByteLength: null, recovered: true,
        timeline: result.timeline, issues: result.issues,
      });
      if (!result.terminated || result.nextOffset <= start) break;
      start = result.nextOffset;
      if (id + 1 === DEM_LIMITS.sections && start < reader.size) {
        limited = true;
        issues.push('Recovery reached the maximum number of sections.');
      }
    }
  } else {
    const directory = await readDirectory(reader, header.directoryOffset, signal);
    for (const section of directory) {
      const end = section.offset + section.byteLength;
      const result = await indexSection(reader, section.offset, end, quota - indexedRecords, { signal, onProgress }, indexedRecords);
      indexedRecords += result.timeline.count;
      limited ||= result.budget;
      if (result.terminated && result.nextOffset < end) {
        result.issues.push((end - result.nextOffset) + ' bytes follow the section-end record.');
      }
      const { directoryIssues, ...entry } = section;
      sections.push({ ...entry, timeline: result.timeline, issues: [...directoryIssues, ...result.issues] });
    }
  }
  aborted(signal);
  onProgress?.({ indexedRecords, offset: reader.size, byteLength: reader.size });
  const result = { name: name ?? reader.name ?? 'recording.dem', header, sections, issues, indexedRecords, limited };
  sourceFor.set(result, reader);
  return result;
}

export function studioDemoRecord(section, recordIndex) {
  const timeline = section?.timeline;
  if (!timeline || !Number.isInteger(recordIndex) || recordIndex < 0 || recordIndex >= timeline.count) return null;
  return {
    index: recordIndex, kind: timeline.kinds[recordIndex], time: timeline.times[recordIndex],
    frame: timeline.numbers[recordIndex], offset: timeline.offsets[recordIndex],
    byteLength: timeline.lengths[recordIndex], packetBytes: timeline.packetSizes[recordIndex],
  };
}

/** Closest recorded timestamp in file order; never assumes the header's frame count matches. */
export function findStudioDemoRecord(section, time) {
  const t = section?.timeline;
  if (!t?.count || !Number.isFinite(time)) return -1;
  if (!t.monotonic) {
    let best = 0;
    for (let i = 1; i < t.count; i++) {
      if (Math.abs(t.times[i] - time) < Math.abs(t.times[best] - time)) best = i;
    }
    return best;
  }
  let lo = 0, hi = t.count;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (t.times[mid] < time) lo = mid + 1;
    else hi = mid;
  }
  if (lo === 0) return 0;
  if (lo === t.count) return t.count - 1;
  return time - t.times[lo - 1] <= t.times[lo] - time ? lo - 1 : lo;
}

/** Decode the small header body of a selected record, never the network payload. */
export async function readStudioDemoRecord(demo, sectionIndex, recordIndex, { signal } = {}) {
  const reader = sourceFor.get(demo);
  const record = studioDemoRecord(demo?.sections?.[sectionIndex], recordIndex);
  if (!reader || !record) return null;
  aborted(signal);
  const payload = record.offset + RECORD_HEADER;
  const view = await reader.view(payload, Math.min(record.byteLength - RECORD_HEADER, MAX_RECORD_PREFIX));
  aborted(signal);
  let fields;
  switch (record.kind) {
    case 0:
    case 1:
      fields = {
        timestamp: finite(f32(view, 0)), cameraOrigin: point(view, 4), cameraAngles: point(view, 16),
        simulatedOrigin: point(view, 104), recordedView: point(view, 420), viewModel: i32(view, 432),
        incomingSequence: i32(view, 436), outgoingSequence: i32(view, 452),
        messageBytes: record.packetBytes,
      };
      break;
    case 3: fields = { commandText: text(view, 0, 64) }; break;
    case 4:
      fields = { clientOrigin: point(view, 0), cameraAngles: point(view, 12),
        weaponBits: u32(view, 24), fieldOfView: finite(f32(view, 28)) };
      break;
    case 6:
      fields = { flags: i32(view, 0), eventIndex: i32(view, 4), delay: finite(f32(view, 8)),
        entityIndex: i32(view, 16), eventOrigin: point(view, 20) };
      break;
    case 7: fields = { animation: i32(view, 0), body: i32(view, 4) }; break;
    case 8: {
      const bytes = u32(view, 4);
      const tail = await reader.view(payload + 8 + bytes, 16);
      aborted(signal);
      fields = { channel: i32(view, 0), sample: text(view, 8, Math.min(bytes, 160)), sampleBytes: bytes,
        attenuation: finite(f32(tail, 0)), volume: finite(f32(tail, 4)),
        flags: i32(tail, 8), pitch: i32(tail, 12) };
      break;
    }
    case 9: fields = { bufferBytes: u32(view, 0) }; break;
    default: fields = {};
  }
  return { ...record, fields };
}

