import { test } from 'node:test';
import assert from 'node:assert/strict';
import { exportModelAnimationGif, modelPreviewBackground } from '../src/lib/model-viewer/preview-export.mjs';

test('background presets have exact alpha and resolve custom colors', () => {
  assert.deepEqual(modelPreviewBackground('transparent'), [0, 0, 0, 0]);
  assert.deepEqual(modelPreviewBackground('green'), [0, 1, 0, 1]);
  assert.deepEqual(modelPreviewBackground('custom', '#ff0080'), [1, 0, 128 / 255, 1]);
  assert.equal(modelPreviewBackground('viewport'), undefined);
});

test('GIF is bounded, samples actual fractional frames and honors abort', async () => {
  const calls = [];
  const poses = [];
  const renderer = { captureCleanFrame(options) {
    calls.push(options);
    return { width: 1, height: 1, data: Uint8ClampedArray.of(0, 255, 0, 255) };
  } };
  const options = { endFrame: 900, sourceFps: 30, speed: 2, yieldFrame: async () => {},
    samplePose(frame) { poses.push(frame); return new Float32Array(16); },
    background: modelPreviewBackground('green') };
  const blob = await exportModelAnimationGif(renderer, options);
  assert.equal(blob.type, 'image/gif');
  const bytes = new Uint8Array(await blob.arrayBuffer());
  assert.equal(new TextDecoder().decode(bytes.subarray(0, 6)), 'GIF89a');
  assert.equal(bytes.at(-1), 0x3b);
  assert.equal(calls.length, 96);
  assert.equal(calls[0].maxSide, 480);
  assert.deepEqual(calls[0].background, [0, 1, 0, 1]);
  assert.equal(poses.at(-1), 475);
  const controller = new AbortController();
  await assert.rejects(() => exportModelAnimationGif(renderer, { ...options, signal: controller.signal,
    onProgress: () => controller.abort() }), { name: 'AbortError' });
});

test('refuses resolution changes mid-export and malformed poses', async () => {
  const options = { endFrame: 4, sourceFps: 12, yieldFrame: async () => {}, samplePose: () => new Float32Array(16) };
  let width = 0;
  const renderer = { captureCleanFrame() { return { width: ++width, height: 1, data: new Uint8ClampedArray(width * 4) }; } };
  await assert.rejects(() => exportModelAnimationGif(renderer, options), /resized/);
  await assert.rejects(() => exportModelAnimationGif(renderer, { ...options, samplePose: () => null }), /sample/);
});
