import test from 'node:test';
import assert from 'node:assert/strict';
import { forwardReadout, plot, unit, yawReadout } from '../src/lib/goldsrc-angle-lab.mjs';

test('shortest yaw crosses zero in either direction', () => {
  const east = yawReadout(350, 10);
  const west = yawReadout(10, 350);
  assert.deepEqual([east.raw, east.wrapped, east.shortest], [-340, 10, 20]);
  assert.deepEqual([west.raw, west.wrapped, west.shortest], [340, 350, -20]);
  assert.match(east.arc, /A 49 49 0 0 0 /);
  assert.match(west.arc, /A 49 49 0 0 1 /);
});

test('half-turn ties match the Pawn example and full turns keep heading', () => {
  for (const target of [180, -180, 540, -540]) {
    const value = yawReadout(0, target);
    assert.deepEqual([value.wrapped, value.shortest], [180, -180]);
  }
  for (const target of [0, 360, -360, 720]) {
    const value = yawReadout(0, target);
    assert.equal(value.wrapped, 0);
    assert.equal(value.shortest, 0);
    assert.equal(value.arc, '');
  }
  assert.equal(yawReadout(350, -10).wrapped, 350);
  assert.equal(yawReadout(350, -10).shortest, 0);
  assert.equal(yawReadout(0, -361).wrapped, 359);
  assert.equal(yawReadout(0, 361).wrapped, 1);
});

test('GoldSrc yaw rotates +X toward +Y; positive pitch lowers the view', () => {
  assert.deepEqual(unit(0), [1, 0]);
  assert.deepEqual(unit(90), [0, 1]);
  assert.deepEqual(plot(unit(90)), [120, 33]);
  assert.equal(forwardReadout(90, 30).vector, '0.000, 0.866, -0.500');
  assert.equal(forwardReadout(90, -30).vector, '0.000, 0.866, 0.500');
  assert.deepEqual(forwardReadout(45, -90).top, [0, 0]);
  assert.deepEqual(forwardReadout(45, -90).side, [0, 1]);
  assert.doesNotMatch(forwardReadout(91, 89).vector, /-0\.000/);
});
