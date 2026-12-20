import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crc32 } from 'node:zlib';
import { createWorkspaceZip } from '../src/lib/playground-zip.mjs';

test('workspace ZIP stores relative filenames, UTF-8 bytes and empty directories', () => {
  const sources = [{ name: 'plugin.sma', source: '\u041f\u0440\u0438\u0432\u0435\u0442 🐱\r\n' }, { name: 'include/deep/helper.inc', source: '' }];
  const a = createWorkspaceZip(sources, ['assets/empty']);
  const b = createWorkspaceZip(sources.toReversed(), ['assets/empty', 'assets']);
  assert.deepEqual(a, b);

  const zip = Buffer.from(a);
  const end = zip.length - 22;
  const start = zip.readUInt32LE(end + 16);
  assert.equal(zip.readUInt32LE(end), 0x06054b50);
  assert.equal(zip.readUInt16LE(end + 8), 6);
  assert.equal(zip.readUInt32LE(end + 12), end - start);
  let index = start;
  const entries = {};
  while (index < end) {
    assert.equal(zip.readUInt32LE(index), 0x02014b50);
    const length = zip.readUInt16LE(index + 28);
    const local = zip.readUInt32LE(index + 42);
    const size = zip.readUInt32LE(index + 24);
    const name = zip.toString('utf8', index + 46, index + 46 + length);
    const data = zip.subarray(local + 30 + length, local + 30 + length + size);
    assert.equal(zip.readUInt32LE(local), 0x04034b50);
    assert.equal(zip.readUInt16LE(local + 8), 0); // Store method
    assert.equal(zip.readUInt32LE(index + 16), crc32(data));
    assert.equal(zip.readUInt32LE(local + 14), crc32(data));
    assert.equal(zip.toString('utf8', local + 30, local + 30 + length), name);
    assert.equal(zip.readUInt32LE(index + 38) & 16, name.endsWith('/') ? 16 : 0);
    entries[name] = data.toString('utf8');
    index += 46 + length;
  }
  assert.equal(index, end);
  assert.deepEqual(entries, {
    'assets/': '',
    'assets/empty/': '',
    'include/': '',
    'include/deep/': '',
    'include/deep/helper.inc': '',
    'plugin.sma': '\u041f\u0440\u0438\u0432\u0435\u0442 🐱\r\n',
  });
});

test('workspace ZIP rejects traversal, aliases and oversized text', () => {
  const file = (name, source = '') => ({ name, source });
  for (const name of ['../plugin.sma', '/plugin.sma', 'C:/plugin.sma', 'lib\\plugin.sma', 'lib/../plugin.sma']) {
    assert.throws(() => createWorkspaceZip([file(name)]), /Invalid workspace file/);
  }
  assert.throws(() => createWorkspaceZip([file('Lib/a.inc'), file('lib/b.inc')]), /Invalid workspace file/);
  assert.throws(() => createWorkspaceZip([file('plugin.sma')], ['plugin.sma']), /Invalid workspace folder/);
  assert.throws(() => createWorkspaceZip([file('plugin.sma')], ['../empty']), /Invalid workspace folder/);
  assert.throws(() => createWorkspaceZip([file('plugin.sma', '\u044f'.repeat(600_000))]), /1 MiB/);
  assert.throws(() => createWorkspaceZip(Array.from({ length: 9 }, (_, i) =>
    file(`part${i}.inc`, 'x'.repeat(1024 * 1024)))), /8 MiB/);
});
