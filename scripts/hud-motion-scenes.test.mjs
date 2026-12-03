import test from 'node:test';
import assert from 'node:assert/strict';
import { hudMotionScenes } from '../src/lib/hud-motion-scenes.mjs';

test('motion scenes are additive-friendly data with valid timings and a four-channel classic HUD budget', () => {
  assert.deepEqual(hudMotionScenes.map(({ id }) => id), ['corner-cameo', 'reactor-online', 'dispatch-five']);
  for (const { layers } of hudMotionScenes) {
    assert.ok(layers.length >= 2 && layers.length <= 5);
    assert.ok(layers.filter(({ type }) => type === 'hud').length <= 4);
    for (const layer of layers) {
      assert.ok(layer.text.trim());
      assert.match(layer.color, /^#[0-9A-F]{6}$/);
      assert.ok([layer.x, layer.y, layer.delay, layer.hold].every(Number.isFinite));
      assert.ok(layer.x >= 0 && layer.x <= 1 && layer.y >= 0 && layer.y <= 1);
      assert.ok(layer.delay >= 0 && layer.hold > 0);
      if (layer.type === 'dhud') {
        assert.equal(layer.motion, 'none');
        assert.ok(layer.fadeIn > 0 && layer.fadeOut > 0);
      } else {
        assert.notEqual(layer.motion, 'none');
        assert.ok(layer.motionTime >= .1 && layer.motionTime <= 8);
        assert.ok(layer.motionStrength >= 0 && layer.motionStrength <= 150);
      }
    }
  }
});

test('Dispatch staggers five ordinary editable layers without asking the engine for a fifth classic channel', () => {
  const { layers } = hudMotionScenes.find(({ id }) => id === 'dispatch-five');
  assert.equal(layers.length, 5);
  assert.deepEqual(layers.map(({ delay }) => delay), [0, .18, .40, .68, 1.16]);
  assert.equal(new Set(layers.map(({ motion }) => motion)).size, 5);
  assert.deepEqual(layers.map(({ type }) => type), ['hud', 'hud', 'hud', 'hud', 'dhud']);
});
