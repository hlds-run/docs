import test from 'node:test';
import assert from 'node:assert/strict';
import { createHudShareFragment, defaultHudDraft, generatePawn, hudOverlapKind, hudTimelinePhases, newMessage,
  normalizeHudDraft, normalizeMessage, previewDuration, previewFrame, readHudShareFragment } from '../src/lib/hud-generator.mjs';
import { hudMotionGroups, hudMotionMarker, hudMotionPosition, hudMotions, normalizeMotionTime } from '../src/lib/hud-motion.mjs';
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
  assert.match(code, /set_task_ex\(0\.5, "HudLayer1", TASK_HUD_LAYER_1 \+ id, player, sizeof player\)/);
  assert.match(code, /remove_task\(TASK_HUD_LAYER_2 \+ id\);\n    set_task_ex\(0\.0, "HudLayer2", TASK_HUD_LAYER_2 \+ id, player, sizeof player\)/);
  assert.match(code, /set_task_ex\(0\.0, "HudLayer3", TASK_HUD_LAYER_3 \+ id, player, sizeof player\)/);
  assert.match(code, /find_player_ex\(FindPlayer_MatchUserId, player\[0\]\)/);
  assert.match(code, /get_user_userid\(id\) != motionData\[MotionUserid\]/);
  assert.equal((code.match(/motionData\[MotionTask\] = TASK_HUD_MOTION_CHANNEL_2 \+ id;/g) ?? []).length, 2); // same channel cancels the previous refresh
  assert.match(code, /set_task_ex\(HUD_MOTION_REFRESH_INTERVAL, "AdvanceHudLayer1", motionData\[MotionTask\], motionData, HudMotionState\)/);
  assert.match(code, /set_hudmessage\(144, 225, 255, x, y, 0, 0\.0, hold, 0\.0, 0\.0, 2, 0\);/);
  assert.match(code, /Float:hold = progress < 1\.0 \? HUD_MOTION_FRAME_HOLD : 3\.0/);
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

test('motion share links keep the original wire IDs', () => {
  const fixtures = new Map([
    ['slide', '#h2=AAHAwBACAQ8'], ['rise', '#h2=AAHAwBACAg8'],
    ['diagonal', '#h2=AAHAwBACAw8'], ['spiral', '#h2=AAHAwBACBA8'],
  ]);
  assert.deepEqual(hudMotions.slice(0, 5).map(([name]) => name), ['none', ...fixtures.keys()]);
  for (const [motion, link] of fixtures) {
    const restored = readHudShareFragment(link);
    assert.equal(restored.draft.messages[0].motion, motion);
    assert.equal(createHudShareFragment(restored.draft), link);
  }
  assert.deepEqual(hudMotionGroups.flatMap(([, entries]) => entries.map(([name]) => name)), hudMotions.slice(1).map(([name]) => name));
});

for (const [motion] of hudMotions.slice(5)) {
  test(`${motion}: finite, bounded, visibly moving, anchored and shareable`, () => {
    const baseLayer = normalizeMessage({ ...base, motion, channel: 3, motionTime: 1.7 }, 1);
    const draft = { ...defaultHudDraft(), messages: [baseLayer] };
    const shared = readHudShareFragment(createHudShareFragment(draft));
    assert.deepEqual(shared.draft, normalizeHudDraft(draft));
    for (const [x, y] of [[.6, .4], [0, 0], [1, 0], [0, 1], [1, 1]]) {
      const layer = { ...baseLayer, x, y };
      for (let i = 0; i <= 25; ++i) {
        const point = hudMotionPosition(layer, layer.delay + i / 10);
        assert(point.x >= 0 && point.x <= 1 && point.y >= 0 && point.y <= 1, JSON.stringify(point));
      }
      assert.deepEqual(hudMotionPosition(layer, layer.delay + layer.motionTime), { x, y });
      assert.deepEqual(hudMotionPosition(layer, null), { x, y });
    }
    const samples = Array.from({ length: 17 }, (_, index) => hudMotionPosition(baseLayer, baseLayer.delay + index / 10));
    assert(new Set(samples.map(({ x, y }) => `${x}:${y}`)).size > 8);
    const pawn = generatePawn([{...baseLayer, delay:0}]);
    assert.match(pawn, /set_task_ex\(0\.0, "HudLayer1"/);
    assert.match(pawn, /set_task_ex\(HUD_MOTION_REFRESH_INTERVAL, "AdvanceHudLayer1"/);
    assert.match(pawn, /new Float:x = 0\.6, Float:y = 0\.4;/);
    assert.match(pawn, /set_hudmessage\([^\n]*, x, y, 0, 0\.0, hold, 0\.0, 0\.0, 3,/);
    assert.throws(() => parseHudPawn(pawn), /original setup link/);
  });
}

test('peeks rise first and bounce directions and orbit orientation are distinct', () => {
  const path = (motion, p) => {
    const layer = normalizeMessage({ ...base, motion, delay: 0, motionTime: 1, x: .5, y: .5 }, 1);
    return hudMotionPosition(layer, p);
  };
  assert.deepEqual(path('peek-left', 0), {x:.02,y:.98});
  assert.deepEqual(path('peek-right', 0), {x:.98,y:.98});
  assert(.98 - path('peek-left', .2).y > path('peek-left', .2).x - .02);
  assert.deepEqual(path('bounce-left', 0), {x:.02,y:.5});
  assert.deepEqual(path('bounce-right', 0), {x:.98,y:.5});
  assert.deepEqual(path('bounce-top', 0), {x:.5,y:.02});
  assert.deepEqual(path('bounce-bottom', 0), {x:.5,y:.98});
  assert(path('bounce-left', .4).x > path('bounce-left', .5).x);
  assert(path('spring-left', .6).x > .5);
  assert.deepEqual(path('orbit-clockwise', 0), {x:.5,y:.5});
  assert(path('orbit-clockwise', .2).y > .5);
  assert(path('orbit-counterclockwise', .2).y < .5);
  assert.deepEqual(path('orbit-clockwise', 1), {x:.5,y:.5});
});

test('motion settings round-trip without changing defaults in earlier links', () => {
  const draft = { ...defaultHudDraft(), messages: [
    { ...base, motion: 'peek-right', motionStrength: 42, motionTime: 2.3, motionFadeOut: .375 },
    { ...base, motion: 'bounce-left', motionStrength: 0 },
    { ...base, motion: 'wave', motionStrength: 175, motionFadeOut: 125 },
    { ...newMessage('dhud', 8), motionStrength: 54, motionFadeOut: 15 },
  ] };
  const clean = normalizeHudDraft(draft);
  assert.deepEqual(clean.messages.map(({motionStrength,motionFadeOut})=>[motionStrength,motionFadeOut]), [[42,.375],[0,0],[150,120],[100,0]]);
  assert.deepEqual(readHudShareFragment(createHudShareFragment(draft)).draft, clean);
  assert.equal(readHudShareFragment('#h2=AAHAwBACAQ8').draft.messages[0].motionStrength,100);
  assert.equal(readHudShareFragment('#h2=AAHAwBACAQ8').draft.messages[0].motionFadeOut,0);
});

test('motion strength affects the path without moving the chosen anchor', () => {
  const motion = (preset, strength=100) => normalizeMessage({...base,motion:preset,motionStrength:strength,delay:0},1);
  assert.deepEqual(hudMotionPosition(motion('peek-right', 0), .3), {x:.6,y:.4});
  assert.equal(hudMotionPosition(motion('wave', 0), .3).y,.4);
  assert.equal(hudMotionPosition(motion('arc', 150), .5).y < hudMotionPosition(motion('arc', 100), .5).y,true);
  const bounce=motion('bounce-left',0);
  assert.deepEqual(hudMotionPosition(bounce,0),{x:.02,y:.4});
  assert.deepEqual(hudMotionPosition(bounce,.5),{x:.6,y:.4});
  assert(hudMotionPosition(motion('spring-left', 150),.6).x > hudMotionPosition(motion('spring-left', 30),.6).x);
  assert.deepEqual(hudMotionPosition(motion('spring-right', 150), 1), {x:.6,y:.4});
});

test('motion final fade starts after arrival and hold, and only the final Pawn send fades', () => {
  const layer = normalizeMessage({...base,motion:'wave',motionFadeOut:.6},1);
  assert.equal(previewDuration(layer),2.1);
  assert.deepEqual(hudTimelinePhases(layer).map(({key})=>key),['motionTime','hold','motionFadeOut']);
  assert.equal(previewFrame(layer,2.1).opacity,1);
  assert.equal(previewFrame(layer,2.65).opacity,1);
  assert(Math.abs(previewFrame(layer,2.95).opacity-.5) < 1e-8);
  assert.equal(previewFrame(layer,3.25).opacity,0);
  assert.deepEqual(hudMotionPosition(layer,2.95),{x:.6,y:.4});
  const pawn=generatePawn([layer]);
  assert.match(pawn,/new Float:fadeOut = progress < 1\.0 \? 0\.0 : 0\.6;/);
  assert.match(pawn,/set_hudmessage\([^\n]*, x, y, 0, 0\.0, hold, 0\.0, fadeOut,/);
});

test('entrance fade holds position, then travel, hold and exit are separate', () => {
  const layer = normalizeMessage({ ...base, motion: 'slide', motionFadeIn: .43, motionFadeOut: .4 }, 5);
  assert.equal(layer.motionFadeIn, .4);
  const start = hudMotionPosition(layer, layer.delay);
  assert.deepEqual(hudMotionPosition(layer, layer.delay + .3), start);
  assert.deepEqual(hudMotionPosition(layer, layer.delay + .4), start);
  assert.notDeepEqual(hudMotionPosition(layer, layer.delay + .51), start);
  assert.ok(Math.abs(previewFrame(layer, layer.delay + .2).opacity - .5) < 1e-8);
  assert.equal(previewFrame(layer, layer.delay + .5).opacity, 1);
  assert.ok(Math.abs(previewFrame(layer, layer.delay + 2.1).opacity - .5) < 1e-8);
  assert.equal(previewFrame(layer, layer.delay + 2.3).opacity, 0);
  assert.deepEqual(hudTimelinePhases(layer).map(({key}) => key),
    ['motionFadeIn', 'motionTime', 'hold', 'motionFadeOut']);
  const pawn = generatePawn([layer]);
  assert.match(pawn, /entering \? 0\.4 : 0\.0/);
  assert.match(pawn, /motionData\[MotionEntering\] = false/);
  assert.match(pawn, /set_task_ex\(entering \? fadeIn : HUD_MOTION_REFRESH_INTERVAL/);
  assert.match(pawn, /progress < 1\.0 \? 0\.0 : 0\.4/);
  assert.match(pawn, /set_hudmessage\([^\n]*hold, fadeIn, fadeOut,/);
});

test('each easing changes travel pace without changing endpoints; timing settings share losslessly', () => {
  const points = [];
  for (const motionEasing of ['ease-in', 'linear', 'ease-in-out', 'ease-out']) {
    const layer = normalizeMessage({ ...base, motion: 'slide', motionEasing, motionFadeIn: .2 }, 5);
    const restored = readHudShareFragment(createHudShareFragment({ ...defaultHudDraft(), messages: [layer] })).draft.messages[0];
    assert.equal(restored.motionEasing, motionEasing);
    assert.equal(restored.motionFadeIn, .2);
    assert.equal(hudMotionPosition(layer, layer.delay + 1.2).x, .6);
    points.push(hudMotionPosition(layer, layer.delay + .4).x);
    assert.equal(generatePawn([layer]).includes('progress = progress'), motionEasing === 'ease-in' || motionEasing === 'ease-in-out');
  }
  assert.ok(points[0] < points[2] && points[2] < points[1] && points[1] < points[3]);
  const staticLayer = normalizeMessage({ ...base, motionEasing: 'ease-out', motionFadeIn: 4 }, 5);
  assert.equal(staticLayer.motionEasing, 'linear');
  assert.equal(staticLayer.motionFadeIn, 0);
});

test('motion update rates change sampling without changing arrival or ordinary HUD', () => {
  const make = motionRate => normalizeMessage({ ...newMessage('hud', 1), motion: 'slide', x:.62, centerX:false, motionTime:1, motionRate }, 1);
  const a = make(20), b = make(100);
  assert.deepEqual(hudMotionPosition(a, .04), hudMotionPosition(a, 0));
  assert.ok(hudMotionPosition(b, .04).x > hudMotionPosition(b, 0).x);
  assert.ok(hudMotionPosition(a, .05).x > hudMotionPosition(a, .04).x);
  assert.deepEqual(hudMotionPosition(a, 1), hudMotionPosition(b, 1));
  assert.equal(make(0).motionRate, 10);
  assert.equal(make(999).motionRate, 100);
  assert.equal(make('bad').motionRate, 10);
  assert.equal(normalizeMessage({ ...b, type:'dhud' }, 1).motionRate, 10);
  const draft = { ...defaultHudDraft(), messages:[a, b] };
  assert.deepEqual(readHudShareFragment(createHudShareFragment(draft)).draft, normalizeHudDraft(draft));
  assert.equal(readHudShareFragment(createHudShareFragment({ ...draft, messages:[make(10)] })).draft.messages[0].motionRate, 10);
});

test('fast exports use server frames, named scheduling, and at most one current update per HUD channel', () => {
  const moving = (id, rate, channel, fade) => ({...newMessage('hud', id), motion:'slide', motionRate:rate, channel, motionFadeIn:fade});
  const code = generatePawn([moving(1,20,1,.5), moving(2,100,2,0), moving(3,10,1,0)], { full:true });
  assert.match(code, /#include <fakemeta>/);
  assert.match(code, /register_forward\(FM_StartFrame, "OnHudMotionFrame"\)/);
  assert.match(code, /if \(now >= Float:g_HudMotion\[slot\]\[MotionNext\]\)/);
  assert.match(code, /get_user_userid\(id\) != motionData\[MotionUserid\]/);
  assert.match(code, /StartHudMotion\(id, 1, id, true\)/);
  assert.match(code, /StartHudMotion\(1 \* HUD_TASK_SLOT_STRIDE \+ id, 2, id, false\)/);
  assert.match(code, /StartHudMotion\(id, 3, id, false\)/);
  for (const rate of [10,20,100]) assert.ok(code.includes(`updatesPerSecond = ${rate}.0;`));
  assert.doesNotMatch(code, /set_task_ex\([^\n]*"AdvanceHudLayer/);
  const legacyRate = generatePawn([moving(1,10,1,0)], { full:true });
  assert.doesNotMatch(legacyRate, /FM_StartFrame/);
  assert.match(legacyRate, /set_task_ex\(HUD_MOTION_REFRESH_INTERVAL, "AdvanceHudLayer1"/);
  const broadcast = generatePawn([moving(1,100,1,0)], { full:true, broadcast:true });
  assert.match(broadcast, /StartHudMotion\(0, 1\)/);
  assert.match(broadcast, /show_hudmessage\(0, "%s"/);
});
