import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hitboxRecordLabel, readHitboxDraft } from '../src/lib/model-viewer/studio-hitbox-draft.mjs';

const bones = [{ name: ' head ' }, { name: '' }];
const box = { bone: 0, group: 0, min: [-1, -2, -3], max: [1, 2, 3] };

test('record labels identify the bone, group zero and original record index', () => {
  assert.equal(hitboxRecordLabel(bones, box, 7), 'head (bone 0) · group 0 · #7');
  assert.equal(hitboxRecordLabel(bones, { ...box, bone: 1 }, 7), 'Bone 1 · group 0 · #7');
});

test('preview returns an independent snapshot rounded to stored float precision', () => {
  const draft = { ...box, max: ['1.1', 2, 3] };
  const actual = readHitboxDraft(draft, 7, bones);
  assert.deepEqual(actual, { ...box, index: 7, max: [Math.fround(1.1), 2, 3] });
  actual.min[0] = 0;
  assert.equal(box.min[0], -1);
});

test('draft rejects blank axes, unrepresentable floats, crossed bounds and invalid IDs', () => {
  assert.throws(() => readHitboxDraft({ ...box, min: [-1, '', -3] }, 0, bones), /Minimum Y/);
  assert.throws(() => readHitboxDraft({ ...box, max: [3.5e38, 2, 3] }, 0, bones), /Maximum X/);
  assert.throws(() => readHitboxDraft({ ...box, max: [1, -3, 3] }, 0, bones), /Minimum Y cannot exceed/);
  assert.throws(() => readHitboxDraft({ ...box, bone: 2 }, 0, bones), /valid bone/);
  assert.throws(() => readHitboxDraft({ ...box, group: -1 }, 0, bones), /Hit group/);
});
