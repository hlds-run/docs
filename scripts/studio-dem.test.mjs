import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEM_LIMITS, findStudioDemoRecord, inspectStudioDemo, readStudioDemoRecord, studioDemoRecord,
} from '../src/lib/goldsrc-assets/studio-dem.mjs';

const HEADER = 544, ENTRY = 92;
const encoder = new TextEncoder();
const word = (array) => new DataView(array.buffer, array.byteOffset, array.byteLength);
const name = (bytes, at, label) => bytes.set(encoder.encode(label), at);
const body = (n, fields = () => {}) => { const out = new Uint8Array(n); fields(word(out), out); return out; };

function frame(kind, time, number, payload = new Uint8Array(0)) {
  return body(9 + payload.length, (v, out) => {
    v.setUint8(0, kind);
    v.setFloat32(1, time, true);
    v.setUint32(5, number, true);
    out.set(payload, 9);
  });
}

function recording(sections, { hasDirectory = true } = {}) {
  const sums = sections.map((entry) => entry.reduce((total, chunk) => total + chunk.length, 0));
  const fileAt = HEADER + sums.reduce((total, n) => total + n, 0);
  return body(fileAt + (hasDirectory ? 4 + sections.length * ENTRY : 0), (v, out) => {
    name(out, 0, 'HLDEMO');
    v.setUint32(8, 5, true);
    v.setUint32(12, 48, true);
    name(out, 16, 'de_original_test');
    name(out, 276, 'cstrike');
    v.setUint32(536, 0xabcdef98, true);
    v.setUint32(540, hasDirectory ? fileAt : 0, true);
    if (hasDirectory) v.setUint32(fileAt, sections.length, true);
    let at = HEADER;
    for (const [i, chunks] of sections.entries()) {
      if (hasDirectory) {
        const d = fileAt + 4 + i * ENTRY;
        v.setUint32(d, i, true);
        name(out, d + 4, i === 0 ? 'LOADING' : 'Playback');
        v.setInt32(d + 72, -1, true);
        v.setFloat32(d + 76, 8.5, true);
        v.setUint32(d + 80, 29, true);
        v.setUint32(d + 84, at, true);
        v.setUint32(d + 88, sums[i], true);
      }
      for (const chunk of chunks) { out.set(chunk, at); at += chunk.length; }
    }
  });
}

test('reads the v5 section directory, all actual frame kinds, and selected frame metadata', async () => {
  const packet = body(471, (v, b) => {
    v.setFloat32(0, 7.5, true);
    v.setFloat32(4, 321.25, true);
    v.setInt32(452, 79, true);
    v.setUint32(464, 3, true);
    b.set([0, 9, 255], 468);
  });
  const demo = await inspectStudioDemo(recording([
    [frame(0, 0, 1, packet), frame(5, 0, 2)],
    [
      frame(1, 0, 1, packet), frame(2, 0, 2),
      frame(3, 0.125, 3, body(64, (_v, b) => name(b, 0, 'echo <demo-data>'))),
      frame(4, 0.25, 4, body(32, (v) => v.setFloat32(28, 90, true))),
      frame(6, 0.5, 4, body(84, (v) => v.setInt32(4, 6, true))),
      frame(7, 0.75, 4, body(8, (v) => v.setInt32(4, 2, true))),
      frame(8, 1, 5, body(30, (v, b) => {
        v.setUint32(4, 6, true); name(b, 8, 'a.wav'); v.setInt32(26, 100, true);
      })),
      frame(9, 1.25, 6, body(6, (v) => v.setUint32(0, 2, true))),
      frame(5, 1.5, 7),
    ],
  ]), { name: 'test.dem' });
  assert.equal(demo.name, 'test.dem');
  assert.equal(demo.header.mapName, 'de_original_test');
  assert.equal(demo.header.gameDirectory, 'cstrike');
  assert.equal(demo.header.networkProtocol, 48);
  assert.equal(demo.header.mapChecksum, 0xabcdef98);
  assert.equal(demo.sections.length, 2);
  assert.equal(demo.sections[1].recordedFrames, 29);
  assert.equal(demo.sections[1].timeline.count, 9);
  assert.deepEqual(demo.sections[1].issues, []);
  assert.equal(studioDemoRecord(demo.sections[1], 0).packetBytes, 3);
  assert.equal(findStudioDemoRecord(demo.sections[1], 0.74), 5);
  assert.equal(findStudioDemoRecord(demo.sections[1], 20), 8);
  assert.equal(findStudioDemoRecord(demo.sections[1], Infinity), -1);
  assert.deepEqual((await readStudioDemoRecord(demo, 0, 0)).fields.cameraOrigin, [321.25, 0, 0]);
  assert.equal((await readStudioDemoRecord(demo, 1, 0)).fields.outgoingSequence, 79);
  assert.equal((await readStudioDemoRecord(demo, 1, 2)).fields.commandText, 'echo <demo-data>');
  assert.equal((await readStudioDemoRecord(demo, 1, 3)).fields.fieldOfView, 90);
  assert.equal((await readStudioDemoRecord(demo, 1, 4)).fields.eventIndex, 6);
  assert.equal((await readStudioDemoRecord(demo, 1, 5)).fields.body, 2);
  assert.equal((await readStudioDemoRecord(demo, 1, 6)).fields.sample, 'a.wav');
  assert.equal((await readStudioDemoRecord(demo, 1, 6)).fields.pitch, 100);
  assert.equal((await readStudioDemoRecord(demo, 1, 7)).fields.bufferBytes, 2);
  assert.equal(await readStudioDemoRecord(demo, 99, 0), null);
});

test('rejects Source or malformed v5 structures without touching out-of-file data', async () => {
  await assert.rejects(inspectStudioDemo(new Uint8Array(30)), /missing its complete/);
  const bytes = recording([[frame(5, 0, 0)]]);
  const source = bytes.slice();
  name(source, 0, 'HL2DEMO');
  await assert.rejects(inspectStudioDemo(source), /not a GoldSrc/);
  const protocol = bytes.slice();
  word(protocol).setUint32(8, 4, true);
  await assert.rejects(inspectStudioDemo(protocol), /expected GoldSrc demo protocol 5/);
  const badOffset = bytes.slice();
  word(badOffset).setUint32(540, badOffset.length - 1, true);
  await assert.rejects(inspectStudioDemo(badOffset), /invalid section directory offset/);
  const badCount = bytes.slice();
  word(badCount).setUint32(word(badCount).getUint32(540, true), 1e5, true);
  await assert.rejects(inspectStudioDemo(badCount), /invalid or truncated section directory/);
  const outside = bytes.slice();
  word(outside).setUint32(word(outside).getUint32(540, true) + 4 + 84, 12345, true);
  await assert.rejects(inspectStudioDemo(outside), /starts outside the recording data/);
  const overlap = recording([[frame(5, 0, 0)], [frame(5, 0, 0)]]);
  word(overlap).setUint32(word(overlap).getUint32(540, true) + 4 + ENTRY + 84, HEADER, true);
  await assert.rejects(inspectStudioDemo(overlap), /multiple nonempty sections/);
});

test('stops locally on unknown, truncated and oversized variable records', async () => {
  const unknown = await inspectStudioDemo(recording([[frame(2, 0, 0), frame(255, 0.2, 1), frame(5, 0.2, 2)]]));
  assert.equal(unknown.sections[0].timeline.count, 1);
  assert.match(unknown.sections[0].issues[0], /Unknown record type 255/);
  const invalid = await inspectStudioDemo(recording([[frame(1, 0, 0, body(468, (v) => v.setUint32(464, 65537, true)))]]));
  assert.equal(invalid.sections[0].timeline.count, 0);
  assert.match(invalid.sections[0].issues[0], /64 KiB/);
  const truncated = await inspectStudioDemo(recording([[frame(8, 0, 0, body(8, (v) => v.setUint32(4, 1234, true)))]]));
  assert.equal(truncated.sections[0].timeline.count, 0);
  assert.match(truncated.sections[0].issues[0], /extends beyond the section/);
});

test('recovers complete records if the recorder never wrote a directory', async () => {
  const demo = await inspectStudioDemo(recording([
    [frame(2, 0.25, 0), frame(5, 0.25, 1)],
    [frame(2, 0.1, 0), frame(2, 0.05, 0), frame(2, 1, 0), new Uint8Array(4)],
  ], { hasDirectory: false }));
  assert.equal(demo.sections.length, 2);
  assert.equal(demo.sections[0].recovered, true);
  assert.equal(demo.sections[0].recordedFrames, null);
  assert.equal(demo.sections[1].timeline.count, 3);
  assert.equal(demo.sections[1].timeline.monotonic, false);
  assert.equal(findStudioDemoRecord(demo.sections[1], 0.04), 1);
  assert.match(demo.sections[1].issues[0], /Truncated record header/);
});

test('the record budget preserves section metadata and large binary payloads are skipped in bounded windows', async () => {
  const payload = body(2 * DEM_LIMITS.window + 4, (v) => v.setUint32(0, 2 * DEM_LIMITS.window, true));
  const blob = new Blob([recording([[frame(9, 0, 0, payload), frame(5, 0, 0)], [frame(5, 0, 0)]])]);
  const reads = [];
  const tracked = { size: blob.size, slice(start, end) { reads.push(end - start); return blob.slice(start, end); } };
  const full = await inspectStudioDemo(tracked);
  assert.equal(full.indexedRecords, 3);
  assert.equal((await readStudioDemoRecord(full, 0, 0)).fields.bufferBytes, 2 * DEM_LIMITS.window);
  assert(Math.max(...reads) <= DEM_LIMITS.window);
  assert(reads.reduce((sum, chunk) => sum + chunk, 0) < blob.size);
  const limited = await inspectStudioDemo(blob, { maxRecords: 1 });
  assert.equal(limited.sections.length, 2);
  assert.equal(limited.indexedRecords, 1);
  assert.equal(limited.limited, true);
  assert.equal(limited.sections[1].timeline.count, 0);
  const stop = new AbortController();
  stop.abort();
  await assert.rejects(inspectStudioDemo(blob, { signal: stop.signal }), { name: 'AbortError' });
});

test('warns on a stale declared section length and never scans the next section or directory', async () => {
  const data = recording([[frame(5, 0, 0)], [frame(2, 0, 0),frame(5, 0, 1)]]);
  const view = word(data), directory = view.getUint32(540, true);
  view.setUint32(directory + 4 + 88, 25268, true);
  view.setUint32(directory + 4 + ENTRY + 88, 25268, true);
  const demo = await inspectStudioDemo(data);
  assert.deepEqual(demo.sections.map(entry => entry.timeline.count), [1,2]);
  assert.deepEqual(demo.sections.map(entry => entry.byteLength), [9,18]);
  assert.equal(demo.sections[1].declaredByteLength, 25268);
  assert.match(demo.sections[1].issues[0], /declared size exceeds/);
});

