import test from 'node:test';
import assert from 'node:assert/strict';
import { clampPaneSize, includeLibraryBounds, playgroundLayoutDefaults, readPlaygroundLayout } from '../src/lib/playground-layout.mjs';

test('layout preferences recover from missing or malformed storage', () => {
  for (const raw of [null, '{', '[]', '"other"']) assert.deepEqual(readPlaygroundLayout(raw), playgroundLayoutDefaults);
});
test('layout preferences validate bounds and boolean visibility independently', () => {
  assert.deepEqual(readPlaygroundLayout('{"explorerWidth":999,"explorerHeight":-1,"outputHeight":"190","explorerVisible":false,"outputVisible":0}'), {
    explorerWidth: 520, explorerHeight: 72, includeLibraryHeight: 144, outputHeight: 264, splitPercent: 50, explorerVisible: false, outputVisible: true,
  });
  assert.equal(clampPaneSize(230.55, 180, 400), 231);
});

test('split width persists but malformed and out-of-bounds preferences are normalized', () => {
  for (const [value, expected] of [[17, 25], [100, 75], [61.6, 62], ['60', 50], [null, 50]]) {
    assert.equal(readPlaygroundLayout(JSON.stringify({ splitPercent: value })).splitPercent, expected);
  }
  assert.equal(readPlaygroundLayout('{"splitPercent":63}').splitPercent, 63);
});

test('include library remains bounded inside a narrow or expanded Explorer', () => {
  for (const [height, min, max] of [[72, 46, 46], [160, 94, 108], [700, 94, 460]]) {
    assert.deepEqual(includeLibraryBounds(height), { min, max });
  }
  assert.equal(readPlaygroundLayout('{"includeLibraryHeight":250}').includeLibraryHeight, 250);
  assert.equal(readPlaygroundLayout('{"includeLibraryHeight":900}').includeLibraryHeight, 460);
  assert.equal(readPlaygroundLayout('{"includeLibraryHeight":"220"}').includeLibraryHeight, 144);
});
