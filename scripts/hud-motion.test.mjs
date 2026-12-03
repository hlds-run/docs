import test from 'node:test';
import assert from 'node:assert/strict';
import { createHudShareFragment, defaultHudDraft, generatePawn, hudOverlapKind, hudTimelinePhases, newMessage,
  normalizeHudDraft, normalizeMessage, previewDuration, previewFrame, readHudShareFragment } from '../src/lib/hud-generator.mjs';
import { hudMotionMarker, hudMotionPosition, normalizeMotionTime } from '../src/lib/hud-motion.mjs';
import { parseHudPawn } from '../src/lib/hud-pawn-import.mjs';

const base = { ...newMessage('hud', 5), x: .6, y: .4, centerX: false, hold: .5, delay: 1.15, motionTime: 1 };

for (const motion of ['slide','rise','diagonal','spiral']) {
  test(`${motion} follows the 10 Hz timeline and reaches the configured location`, () => {
    const layer = normalizeMessage({ ...base, motion }, 5);
    const start = hudMotionPosition(layer, layer.delay);
    const almost = hudMotionPosition(layer, layer.delay + .09);
    assert.deepEqual(start, almost);
    assert.notDeepEqual(hudMotionPosition(layer, layer.delay + .11), almost);
    assert.deepEqual(hudMotionPosition(layer, layer.delay + 1), { x:.6, y:.4 });
    assert.deepEqual(hudMotionPosition(layer, null), { x:.6, y:.4 });
    assert.equal(previewDuration(layer), 1.5);
    assert.equal(previewFrame(layer, 1.149).opacity, 0);
    assert.equal(previewFrame(layer, 2.3).opacity, 1);
    assert.equal(previewFrame(layer, 2.65).opacity, 0);
    assert.deepEqual(hudTimelinePhases(layer).map(({key}) => key), ['motionTime','hold']);
    if (motion === 'slide') assert.deepEqual(start, {x: .02, y: .4});
    if (motion === 'rise') assert.deepEqual(start, {x: .6, y: .94});
    if (motion === 'diagonal') assert.deepEqual(start, {x: .02, y: .94});
    if (motion === 'spiral') assert.ok(start.x > .8 && start.y === .4);
  });
}

test('motion share is reversible, fixed-channel, classic-only and bounded', () => {
  const draft = { ...defaultHudDraft(), messages: [
    { ...base, motion: 'slide', motionTime: 20, channel: -1, sync: true, centerX: true },
    { ...newMessage('dhud', 8), motion: 'rise', motionTime: 3 },
    { ...base, motion: 'spiral', motionTime: .9, channel: 2 },
  ]};
  const clean = normalizeHudDraft(draft);
  assert.deepEqual(clean.messages.map(({motion,motionTime,channel,sync}) => [motion,motionTime,channel,sync]),
    [['slide',8,4,undefined], ['none',1.5,-1,undefined], ['spiral',.9,2,undefined]]);
  assert.equal(clean.messages[0].centerX, false);
  assert.equal(clean.messages[0].x, .5);
  assert.equal(createHudShareFragment(defaultHudDraft()), '#h2=AAEA');
  assert.deepEqual(readHudShareFragment(createHudShareFragment(draft)).draft, clean);
  assert.equal(normalizeMotionTime(.13), .3);
  assert.equal(normalizeMotionTime(2.046), 2);
});

test('motion export runs bounded refresh chains on fixed channels with literal messages', () => {
  const layers = [
    { ...base, id: 1, motion: 'slide', channel: 2, delay: .5 },
    { ...base, id: 2, motion: 'spiral', channel: 2, delay: 0, hold: 3 },
    { ...newMessage('dhud', 3), delay: 0 },
  ];
  const code = generatePawn(layers);
  assert.match(code, /public stock const PluginName/);
  assert.ok(code.includes(hudMotionMarker));
  assert.match(code, /set_task_ex\(0\.5, "HudLayer1", 8600 \+ id, player, sizeof player\)/);
  assert.match(code, /remove_task\(8633 \+ id\);\n    set_task_ex\(0\.0, "HudLayer2", 8633 \+ id, player, sizeof player\)/);
  assert.match(code, /set_task_ex\(0\.0, "HudLayer3", 0, player, sizeof player\)/);
  assert.match(code, /find_player_ex\(FindPlayer_MatchUserId, player\[0\]\)/);
  assert.match(code, /get_user_userid\(id\) != motionData\[MotionUserid\]/);
  assert.equal((code.match(/motionData\[MotionTask\] = 7533 \+ id;/g) ?? []).length, 2); // same channel cancels the previous refresh
  assert.match(code, /set_task_ex\(0\.1, "AdvanceHudLayer1", motionData\[MotionTask\], motionData, HudMotionState\)/);
  assert.match(code, /set_hudmessage\(144, 225, 255, x, y, 0, 0\.0, hold, 0\.0, 0\.0, 2, 0\);/);
  assert.match(code, /Float:hold = progress < 1\.0 \? 0\.2 : 3\.0/);
  assert.match(code, /floatcos\(phase\)/);
  assert.match(code, /show_dhudmessage\(id, "%s",/);
  assert.throws(() => parseHudPawn(code), /original setup link/);
  const broadcast = generatePawn(layers, { trigger: 'interval' });
  assert.match(broadcast, /Show|show_hudmessage\(0/);
  assert.match(broadcast, /\.flags = SetTask_Repeat/);
  assert.doesNotMatch(broadcast, /find_player_ex|get_user_userid/);
});

test('only the final stationary phase counts as hold for overlap', () => {
  const moving = { ...base, motion: 'rise', delay: 1, hold: 1 };
  const still = { ...base, delay: 1.1, fadeIn: 0, hold: .5, fadeOut: 0 };
  assert.equal(hudOverlapKind(moving, still), 'transition');
  assert.equal(hudOverlapKind(moving, {...still, delay: 2.1}), 'hold');
  assert.equal(hudOverlapKind(moving, {...still, delay: 3}), null);
});
