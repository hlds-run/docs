import test from 'node:test';
import assert from 'node:assert/strict';
import {generateLegacyHudPawn, generatePawn, newMessage, createHudShareFragment, readHudShareFragment, defaultHudDraft} from '../src/lib/hud-generator.mjs';
import {parseHudPawn} from '../src/lib/hud-pawn-import.mjs';

const layers = [{ ...newMessage('hud', 1), sync: true, text: 'Hello %n and %s' }, newMessage('dhud', 2)];

test('full export handles four triggers; Sync HUD uses a persistent automatic-channel object', () => {
  for (const trigger of ['command', 'join', 'round', 'interval']) {
    for (const broadcast of [false, true]) {
      const code = generatePawn(layers, { full: true, trigger, broadcast, interval: 45 });
      const parsed = parseHudPawn(code);
      assert.equal(parsed.trigger, trigger);
      assert.equal(parsed.messages[0].sync, true);
      assert.equal(parsed.messages[0].text, layers[0].text);
      assert.equal(parsed.broadcast, ['round', 'interval'].includes(trigger) || (trigger === 'command' && broadcast));
      assert.equal((code.match(/CreateHudSyncObj\(\)/g) ?? []).length, 1);
      assert.throws(() => parseHudPawn(code.replace('g_HudSync1 =', 'g_HudSync2 =')));
      assert.equal(parsed.messages[1].sync, undefined);
      if (trigger === 'interval') assert.equal(parsed.interval, 45);
    }
  }
});

test('share links remain compact by default and preserve delivery settings when used', () => {
  assert.equal(createHudShareFragment(defaultHudDraft()), '#h2=AAEA');
  const draft = { ...defaultHudDraft(), messages: layers, trigger: 'interval', interval: 45 };
  const shared = readHudShareFragment(createHudShareFragment(draft));
  assert.equal(shared.draft.trigger, 'interval');
  assert.equal(shared.draft.interval, 45);
  assert.equal(shared.draft.messages[0].sync, true);
  assert.doesNotMatch(generatePawn(layers, { selectedId: 1 }), /CreateHudSyncObj|ShowSyncHudMsg|set_task_ex/);
});

test('timed exports round-trip all event triggers, recipients and Sync HUD', () => {
  const timed = [{ ...layers[0], delay: 2.71 }, { ...layers[1], delay: .001 }, newMessage('hud', 3)];
  for (const trigger of ['command', 'join', 'round', 'interval']) {
    for (const broadcast of [false, true]) {
      const expectedBroadcast = ['round', 'interval'].includes(trigger) || (trigger === 'command' && broadcast);
      const code = generatePawn(timed, { trigger, broadcast, interval: 45 });
      assert.match(code, /#include <amxmisc>/);
      if (trigger === 'interval') assert.match(code, /set_task_ex\(45\.0, "RepeatHudMessage", TASK_HUD_INTERVAL, \.flags = SetTask_Repeat\);/);
      assert.match(code, /clamps set_task_ex delays below 0\.1 seconds \(including 0\.0\) to 0\.1/);
      assert.match(code, /CreateHudSyncObj\(\)/);
      assert.equal(code.includes('get_user_userid(id)'), !expectedBroadcast);
      assert.equal(code.includes('find_player_ex(FindPlayer_MatchUserId, player[0])'), !expectedBroadcast);
      assert.ok(code.indexOf('set_task_ex(0.001, "HudLayer2"') < code.indexOf('set_task_ex(2.71, "HudLayer1"'));
      assert.match(code, expectedBroadcast
        ? /set_task_ex\(0\.0, "HudLayer3", TASK_HUD_LAYER_3\);/
        : /set_task_ex\(0\.0, "HudLayer3", TASK_HUD_LAYER_3 \+ id, player, sizeof player\);/);
      const parsed = parseHudPawn(code);
      assert.equal(parsed.fullPlugin, true);
      assert.equal(parsed.trigger, trigger);
      assert.equal(parsed.broadcast, expectedBroadcast);
      assert.deepEqual(parsed.messages.map(({delay}) => delay), [2.71, .001, 0]);
      const edited = parseHudPawn(code.replace('Hello %n and %s', 'Ready!'));
      assert.equal(edited.messages[0].text, 'Ready!');
      assert.equal(edited.messages[0].sync, true);
      if (trigger === 'interval') assert.equal(parsed.interval, 45);
      assert.throws(() => parseHudPawn(code.replace('set_task_ex(2.71', 'set_task_ex(123.0')));
      assert.throws(() => parseHudPawn(code.replace('    // HUD Studio: timed message', '    pause("ad");\n    // HUD Studio: timed message')));
      assert.throws(() => parseHudPawn(code.replace('0.001', '0.0001')));
    }
  }
  assert.doesNotMatch(generatePawn(timed, { selectedId: 3 }), /plugin_init|HudLayer/);
});

test('a complete export schedules one initial task per layer, including all-zero projects', () => {
  for (const broadcast of [false, true]) {
    const staticLayers = layers.map(layer => ({ ...layer, sync: false }));
    for (const count of [1, 2]) {
      const code = generatePawn(staticLayers.slice(0, count), { full: count === 1, broadcast });
      const scheduled = Array.from(code.matchAll(/set_task_ex\(([^,]+), "HudLayer(\d+)"/g), ([, delay, id]) => [delay, Number(id)]);
      assert.deepEqual(scheduled, [[ '0.0', 1 ], [ '0.0', 2 ]].slice(0, count));
      assert.equal(code.includes('get_user_userid(id)'), !broadcast);
      assert.equal((code.match(/find_player_ex\(FindPlayer_MatchUserId/g) ?? []).length, broadcast ? 0 : count);
      assert.equal(parseHudPawn(code).messages.length, count);
      assert.doesNotMatch(code, /stock HudLayer/);
    }
  }
});

test('old downloads with direct sends and mixed timed layers remain importable', () => {
  const { text } = layers[0];
  const direct = generateLegacyHudPawn(layers, { full: true, trigger: 'join' });
  assert.doesNotMatch(direct, /set_task_ex/);
  const oldTimed = generateLegacyHudPawn([layers[0], { ...layers[1], delay: 1.4 }], { full: true });
  assert.match(oldTimed, /HudLayer1\(id\);/);
  assert.match(oldTimed, /set_task_ex\(1\.4, "HudLayer2"/);
  for (const [source, expected] of [[direct, [0, 0]], [oldTimed, [0, 1.4]]]) {
    const imported = parseHudPawn(source);
    assert.deepEqual(imported.messages.map(({ delay }) => delay), expected);
    assert.equal(imported.messages[0].text, text);
    assert.throws(() => parseHudPawn(source.replace('public plugin_init()\n{', 'public plugin_init()\n{\n    pause("ad");')));
  }
});

test('named task ranges are distinct by recipient, layer, motion channel and repeat trigger', () => {
  const sample = [{ ...layers[0], motion: 'peek-right', channel: 2 }, layers[1], { ...newMessage('hud', 3), motion: 'wave', channel: 4 }];
  const code = generatePawn(sample, {trigger:'interval', interval:12});
  const field = code.match(/enum \(\+= HUD_TASK_SLOT_STRIDE\)\n\{([^}]*)\}/)?.[1];
  assert.match(code, /HUD_TASK_SLOT_STRIDE = MAX_PLAYERS \+ 1/);
  assert.deepEqual(field?.match(/TASK_HUD_(?:LAYER_\d+|MOTION_CHANNEL_\d+|INTERVAL)/g), [
    'TASK_HUD_LAYER_1', 'TASK_HUD_LAYER_2', 'TASK_HUD_LAYER_3',
    'TASK_HUD_MOTION_CHANNEL_2', 'TASK_HUD_MOTION_CHANNEL_4', 'TASK_HUD_INTERVAL',
  ]);
  assert.match(code, /set_task_ex\(12\.0, "RepeatHudMessage", TASK_HUD_INTERVAL, \.flags = SetTask_Repeat\);/);
  for (const [id, channel] of [[1,2],[3,4]]) {
    assert.ok(code.includes(`remove_task(TASK_HUD_LAYER_${id});`));
    assert.ok(code.includes(`motionData[MotionTask] = TASK_HUD_MOTION_CHANNEL_${channel};`));
  }
  assert.doesNotMatch(code, /\b(?:7500|8600)\b/);
  assert.doesNotMatch(code, /remove_task\(TASK_HUD_LAYER_2\)/);
  assert.match(generatePawn([layers[1]], {full:true}), /const TASK_HUD_LAYER_1 = MAX_PLAYERS \+ 1;/);
});

test('older all-scheduled plugins with anonymous task IDs still import', () => {
  for (const trigger of ['command', 'join', 'round', 'interval']) {
    const source = generateLegacyHudPawn(layers, {full:true, trigger, interval:33}, true);
    assert.doesNotMatch(source, /TASK_HUD_/);
    assert.equal(parseHudPawn(source).messages.length, layers.length);
    assert.equal(parseHudPawn(source).trigger, trigger);
    assert.throws(() => parseHudPawn(source.replace('"HudLayer1"', '"UnexpectedCallback"')));
  }
});
