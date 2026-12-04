import test from 'node:test';
import assert from 'node:assert/strict';
import { newMessage, normalizeMessage } from '../src/lib/hud-generator.mjs';
import { hudMotionPosition } from '../src/lib/hud-motion.mjs';
import { buildHudPreviewTrail, hudPreviewTrail } from '../src/lib/hud-preview-trail.mjs';

const layer = normalizeMessage({
  ...newMessage('hud', 5), x: .6, y: .4, centerX: false,
  delay: 1.15, motionFadeIn: .2, motionTime: 2, motion: 'spiral', motionEasing: 'ease-out',
}, 5);
const start = layer.delay + layer.motionFadeIn;
const end = start + layer.motionTime;
const plan = buildHudPreviewTrail(layer);

test('static, stationary, and pre-travel positions have no trail', () => {
  for (const t of [null, 0, start, start + .05]) assert.deepEqual(hudPreviewTrail(plan, t), []);
  for (const config of [{motion:'none'}, {type:'dhud'}, {motionStrength:0}, {text:'   '}]) {
    assert.equal(buildHudPreviewTrail({...layer,...config}), null);
  }
  assert.equal(buildHudPreviewTrail({...layer, motion:'slide'}, {x:1,y:0}), null);
});

test('the trail shows only positions reached by the existing eased preview motion', () => {
  const time = start + .34;
  const segments = hudPreviewTrail(plan, time);
  assert.equal(segments.length, 3);
  assert.deepEqual(segments[0].from, hudMotionPosition(layer, start));
  assert.deepEqual(segments.at(-1).to, hudMotionPosition(layer, time));
  assert.equal(hudPreviewTrail(plan, end - .05).length, 8);
  assert.ok(segments[0].opacity < segments.at(-1).opacity);
});

test('the traveled geometry freezes at arrival, fades on the timeline, and disappears', () => {
  const arrived = hudPreviewTrail(plan, end);
  const lingering = hudPreviewTrail(plan, end + .5);
  assert.equal(arrived.length, 8);
  assert.deepEqual(lingering.map(({from,to}) => [from,to]), arrived.map(({from,to}) => [from,to]));
  assert.equal(lingering.at(-1).opacity, arrived.at(-1).opacity / 2);
  assert.deepEqual(hudPreviewTrail(plan, end + 1), []);
  assert.deepEqual(hudPreviewTrail(buildHudPreviewTrail(layer), start + .34), hudPreviewTrail(plan, start + .34));
  assert.deepEqual(hudPreviewTrail(plan, start), []);
});

test('the marker’s edge-clamped plateau fades before nominal arrival, without dropping geometry', () => {
  const clamped = buildHudPreviewTrail({...layer, motion:'slide', motionTime: 4, motionEasing:'linear'}, { x: .85, y: .25 });
  const last = clamped.segments.at(-1);
  assert.ok(clamped.fadeEnd < start + 4);
  assert.ok(Math.abs(last.to.x - .15) < 1e-8);
  const plateau = hudPreviewTrail(clamped, last.time + .6);
  assert.ok(plateau.at(-1).opacity > 0);
  assert.ok(plateau.at(-1).opacity < hudPreviewTrail(clamped, last.time).at(-1).opacity);
  assert.deepEqual(hudPreviewTrail(clamped, clamped.fadeEnd), []);
});

test('an off-grid terminal position is included exactly once', () => {
  const odd = buildHudPreviewTrail({...layer, motionTime: 1.27});
  const arrival = start + 1.27;
  assert.ok(hudPreviewTrail(odd, arrival - .01).at(-1).time < arrival);
  const tail = hudPreviewTrail(odd, arrival);
  assert.equal(tail.at(-1).time, arrival);
  assert.deepEqual(tail.at(-1).to, {x:layer.x,y:layer.y});
});

test('trail spans the same timeline interval at 10, 20, and 100 Hz with bounded geometry', () => {
  const time = start + 1.4;
  for (const [motionRate, expectedLines] of [[10, 8], [20, 16], [100, 24]]) {
    const moving = { ...layer, motion: 'slide', motionEasing: 'linear', motionRate };
    const plan = buildHudPreviewTrail(moving);
    const trail = hudPreviewTrail(plan, time);
    assert.equal(trail.length, expectedLines);
    assert.deepEqual(trail[0].from, hudMotionPosition(moving, time - .8));
    assert.deepEqual(trail.at(-1).to, hudMotionPosition(moving, time));
    for (let index = 1; index < trail.length; index++) {
      assert.deepEqual(trail[index].from, trail[index - 1].to);
      assert.ok(trail[index].opacity > trail[index - 1].opacity);
    }
    const arrived = hudPreviewTrail(plan, end);
    const lingering = hudPreviewTrail(plan, end + .5);
    assert.deepEqual(lingering.map(({from,to}) => [from,to]), arrived.map(({from,to}) => [from,to]));
    assert.equal(lingering.at(-1).opacity, arrived.at(-1).opacity / 2);
    assert.deepEqual(hudPreviewTrail(plan, end + 1), []);
  }
});
