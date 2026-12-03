import test from 'node:test';
import assert from 'node:assert/strict';
import {generatePawn, newMessage, createHudShareFragment, readHudShareFragment, defaultHudDraft} from '../src/lib/hud-generator.mjs';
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
  assert.doesNotMatch(generatePawn(layers), /CreateHudSyncObj|ShowSyncHudMsg/);
});
