import test from 'node:test';
import assert from 'node:assert/strict';
import { clampPaneSize, playgroundLayoutDefaults, readPlaygroundLayout } from '../src/lib/playground-layout.mjs';

test('layout preferences recover from missing or malformed storage', () => {
  for (const raw of [null, '{', '[]', '"other"']) assert.deepEqual(readPlaygroundLayout(raw), playgroundLayoutDefaults);
});
test('layout preferences validate bounds and boolean visibility independently', () => {
  assert.deepEqual(readPlaygroundLayout('{"explorerWidth":999,"explorerHeight":-1,"outputHeight":"190","explorerVisible":false,"outputVisible":0}'), {
    explorerWidth: 520, explorerHeight: 72, outputHeight: 264, explorerVisible: false, outputVisible: true,
  });
  assert.equal(clampPaneSize(230.55, 180, 400), 231);
});
