import assert from 'node:assert/strict';
import test from 'node:test';
import { dot, length, makeCamera, normalize, sub } from '../src/lib/model-viewer/render-math.mjs';
import { resolveStudioFirstPerson } from '../src/lib/model-viewer/studio-camera.mjs';

const seed = { aim: [0, 0, 0], radius: 20, distance: 45, yaw: .65, pitch: -.33 };
const camera = (pose, options = seed) => makeCamera({
  ...options, ...pose, aspect: 1, eyeOverride: pose.eye,
});
test('unset eye, generic eye at center, implausible and invalid positions frame from outside', () => {
  for (const [aim, modelEye] of [
    [[0, 0, 0], [0, 0, 0]],
    [[25, 4, 8], [25, 4, 8]],
    [[0, 0, 0], [10000, 0, 0]],
    [[0, 0, 0], [NaN, 0, 0]],
    [[0, 0, 0], undefined],
  ]) {
    const input = { ...seed, aim, modelEye, filename: 'scientist.mdl' };
    const pose = resolveStudioFirstPerson(input);
    assert.equal(pose.source, 'outside');
    assert(length(sub(pose.eye, aim)) > seed.radius);
    assert(dot(camera(pose, input).forward, normalize(sub(aim, pose.eye))) > .99999);
  }
});
test('valid authored eye is preserved, faces outward, and does not inherit orbit pitch', () => {
  const pose = resolveStudioFirstPerson({ ...seed, modelEye: new Float32Array([5, 0, 18]) });
  assert.equal(pose.source, 'modelEye');
  assert.deepEqual(pose.eye, [5, 0, 18]);
  assert(dot(camera(pose).forward, [1, 0, 0]) > .99999);
  assert.equal(pose.pitch, 0);
  assert.equal(resolveStudioFirstPerson({ ...seed, modelEye: [0, 0, 18] }).yaw, seed.yaw);
});
test('an actual v_ filename suggests a viewmodel, but only with displaced geometry', () => {
  for (const aim of [[20, 2, -9], [-20, 3, 5], [0, 0, -20]]) {
    const options = { ...seed, aim, filename: 'models\\V_knife.MDL' };
    const pose = resolveStudioFirstPerson(options);
    assert.equal(pose.source, 'viewmodelOrigin');
    assert.deepEqual(pose.eye, [0, 0, 0]);
    assert(dot(camera(pose, options).forward, normalize(aim)) > .99999);
  }
  assert.equal(resolveStudioFirstPerson({ ...seed, filename: 'models/v_centered.mdl' }).source, 'outside');
  assert.equal(resolveStudioFirstPerson({ ...seed, aim: [20, 2, -9], filename: 'models/a_v_knife.mdl' }).source, 'outside');
});
test('manual selection overrides heuristics and still fails safely on unusable metadata', () => {
  const input = { ...seed, aim: [20, 2, -9], modelEye: [22, 3, 2], filename: 'v_knife.mdl' };
  const pose = resolveStudioFirstPerson(input);
  assert.equal(pose.source, 'modelEye');
  assert.equal(resolveStudioFirstPerson({ ...input, source: 'outside' }).source, 'outside');
  assert.equal(resolveStudioFirstPerson({ ...input, source: 'modelEye', modelEye: [0, 0, 0] }).source, 'outside');
  assert.equal(resolveStudioFirstPerson({ ...input, source: 'viewmodelOrigin', filename: 'renamed.mdl' }).source, 'viewmodelOrigin');
  const short = resolveStudioFirstPerson({ ...seed, source: 'outside', distance: 1 });
  assert(length(sub(short.eye, seed.aim)) > seed.radius);
  assert(camera(pose, input).forward.every(Number.isFinite));
});
test('auto does not spawn inside the torso at an otherwise nonzero authored eye', () => {
  const input = {
    ...seed, aim: [1, 3.5, 19.5], radius: 30,
    bounds: { min: [-12, -15, 0], max: [14, 22, 39] },
    modelEye: [0, 0, 25],
  };
  assert.equal(resolveStudioFirstPerson(input).source, 'outside');
  assert.equal(resolveStudioFirstPerson({ ...input, source: 'modelEye' }).source, 'modelEye');
  assert.equal(resolveStudioFirstPerson({ ...input, modelEye: [0, 0, 36] }).source, 'modelEye');
});
