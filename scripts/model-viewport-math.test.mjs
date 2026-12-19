import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyBone, hitAabb, hitTriangle, makeCamera, niceStep, pixelRay, validBounds,
} from '../src/lib/model-viewer/render-math.mjs';

const camera = {
  aim: [0, 0, 0], yaw: 0, pitch: 0, distance: 10, aspect: 2, radius: 4, orthoHalfHeight: 2,
};

test('a front-perspective centre ray hits the posed triangle in native units', () => {
  const view = makeCamera(camera);
  const ray = pixelRay(view, 0, 0);
  assert.deepEqual(ray.origin, [10, 0, 0]);
  const tri = Float32Array.of(0, -2, -2, 0, 2, -2, 0, 0, 2);
  const hit = hitTriangle(ray, tri, 0);
  assert.equal(hit.distance, 10);
  assert.deepEqual(hit.barycentric, [0.25, 0.25, 0.5]);
  assert.equal(hitAabb(ray, { min: [0, -2, -2], max: [0, 2, 2] }), true);
  assert.equal(hitAabb(ray, { min: [0, -2, -2], max: [0, 2, 2] }, 9.99), false);
  assert.equal(hitAabb(ray, { min: [0, 1, -2], max: [0, 2, 2] }), false);
  assert.equal(hitTriangle(ray, new Float32Array(9), 0), null);
  const backWinding = Float32Array.of(0, 0, 2, 0, 2, -2, 0, -2, -2);
  assert.equal(hitTriangle(ray, backWinding, 0).distance, 10);
});

test('orthographic picks are parallel and retain screen offsets', () => {
  const view = makeCamera({ ...camera, projection: 'orthographic' });
  const a = pixelRay(view, 0.5, 0.5), b = pixelRay(view, -0.5, -0.5);
  assert.deepEqual(a.origin, [10, 2, 1]);
  assert.deepEqual(b.origin, [10, -2, -1]);
  assert.deepEqual(a.direction, b.direction);
  const q = makeCamera({ ...camera, pitch: Math.PI / 2 });
  assert(q.matrix.every(Number.isFinite));
  assert(Math.abs(q.forward[2] + 1) < 1e-10);
});

test('column-major rigid transform translates positions but not directions', () => {
  const pose = Float32Array.of(0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1, 0, 7, 8, 9, 1);
  assert.deepEqual(applyBone(pose, 0, 1, 2, 3), [5, 9, 12]);
  assert.deepEqual(applyBone(pose, 0, 1, 2, 3, true), [-2, 1, 3]);
  assert.deepEqual(applyBone(pose, 1, 1, 2, 3), [1, 2, 3]);
});

test('bounds and grid reject invalid geometry and use order-of-magnitude ticks', () => {
  assert.equal(validBounds({ min: [0, 1, 2], max: [1, 2, 3] }), true);
  assert.equal(validBounds({ min: [2, 1, 0], max: [1, 2, 3] }), false);
  assert.equal(validBounds({ min: [Infinity, 1, 2], max: [1, 2, 3] }), false);
  assert.equal(niceStep(17), 10);
  assert.equal(niceStep(29), 20);
  assert.equal(niceStep(0.081), 0.05);
});

