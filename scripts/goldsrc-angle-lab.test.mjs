import test from 'node:test';
import assert from 'node:assert/strict';
import { forwardReadout, playerViewReadout, plot, unit, yawReadout } from '../src/lib/goldsrc-angle-lab.mjs';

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

test('fixed player cameras preserve the correct world components and zero projections', () => {
  const view = (yaw, pitch) => playerViewReadout(yaw, pitch).map(v => [v.id, v.projection, v.zero]);
  assert.deepEqual(view(0, 0), [['front', [0, 0], true], ['side', [1, 0], false], ['top', [1, 0], false]]);
  assert.deepEqual(view(90, 0), [['front', [1, 0], false], ['side', [0, 0], true], ['top', [0, 1], false]]);
  assert.deepEqual(view(-90, 0), [['front', [-1, 0], false], ['side', [0, 0], true], ['top', [0, -1], false]]);
  assert.deepEqual(view(180, 90), [['front', [0, -1], false], ['side', [0, -1], false], ['top', [0, 0], true]]);
  assert.deepEqual(view(180, -90), [['front', [0, 1], false], ['side', [0, 1], false], ['top', [0, 0], true]]);
});

test('one vector is foreshortened with the same scale in each orthographic plane', () => {
  const down = playerViewReadout(90, 30);
  const up = playerViewReadout(90, -30);
  assert.deepEqual(down.slice(0, 2).map(p => p.tipY), [138, 138]);
  assert.deepEqual(up.map(p => p.tipY), [72, 72, down[2].tipY]);
  assert.equal(down[0].tipX, 120 + 66 * Math.cos(Math.PI / 6));
  assert.equal(down[1].tipX, 120);
  assert.equal(down[2].tipX, 120);
  assert.ok(Math.abs(down[2].tipY - (105 - 66 * Math.cos(Math.PI / 6))) < 1e-8);
  assert.equal(down[0].limb, up[0].limb);
  assert.notEqual(down[0].faceY, up[0].faceY);
  assert.notEqual(down[0].limb, playerViewReadout(0, 30)[0].limb);
});
