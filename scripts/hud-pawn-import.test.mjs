import test from 'node:test';
import assert from 'node:assert/strict';
import { generateLegacyHudPawn, generatePawn, newMessage } from '../src/lib/hud-generator.mjs';
import { parseHudPawn } from '../src/lib/hud-pawn-import.mjs';

const hud = { ...newMessage('hud', 8), text: '\u041f\u0440\u0438\u0432\u0435\u0442 🌍, ^"\n100%', color: '#062b07',
  effect: 2, effectColor: '#112233', alpha1: 17, alpha2: 99, x: .031, centerX: false, centerY: true,
  hold: 15.125, channel: 4 };
const dhud = { ...newMessage('dhud', 27), text: 'Ready!', color: '#fffdfa', effect: 1, centerX: true, y: .23 };
const one = generatePawn([hud]);

for (const full of [false, true]) {
  for (const broadcast of [false, true]) {
    test(`exact ${full ? 'plugin' : 'snippet'} round trip (${broadcast ? 'broadcast' : 'one player'})`, () => {
      const exporter = full ? generatePawn : generateLegacyHudPawn;
      const code = exporter([dhud, hud], { full, broadcast });
      const result = parseHudPawn(code);
      assert.deepEqual(result.messages.map(({ type, text }) => ({ type, text })),
        [{ type: 'dhud', text: dhud.text }, { type: 'hud', text: hud.text }]);
      assert.deepEqual(result.messages.map(message => message.id), [1, 2]);
      assert.equal(result.messages[1].alpha1, 17);
      assert.equal(result.messages[1].alpha2, 99);
      assert.equal(result.messages[1].effectColor, '#112233');
      assert.equal(result.broadcast, broadcast);
      assert.equal(result.fullPlugin, full);
      assert.equal(exporter(result.messages, { full: result.fullPlugin, broadcast: result.broadcast }), code);
    });
  }
}

test('imports literal edits but rejects incompatible syntax', () => {
  assert.equal(parseHudPawn(one.replace('0.031, -1.0', '0.542, 0.125')).messages[0].x, .542);
  assert.throws(() => parseHudPawn(one.replace('0.031, -1.0', 'x + 1.0, -1.0')), /decimal literal/);
  assert.throws(() => parseHudPawn(one.replace('0.031, -1.0', '-0.5, -1.0')), /positions must be/);
  assert.throws(() => parseHudPawn(one.replace('0.031, -1.0', '0.5421, -1.0')), /three decimal/);
  assert.throws(() => parseHudPawn(one.replace('0.031, -1.0', '0.031, -1')), /decimal literal/);
  assert.throws(() => parseHudPawn(one.replace('6, 43, 7', '300, 43, 7')), /red must be/);
});

test('rejects mismatched calls, statements, recipients, argument counts and unrecognized format strings', () => {
  assert.throws(() => parseHudPawn(one.replace('show_hudmessage', 'show_dhudmessage')), /expected show_hudmessage/);
  assert.throws(() => parseHudPawn(one.replace('show_hudmessage', 'server_print')), /expected show_hudmessage/);
  assert.throws(() => parseHudPawn(one.split('\n')[0]), /expected show_hudmessage/);
  assert.throws(() => parseHudPawn(one + generatePawn([dhud], { broadcast: true })), /agree on one recipient/);
  assert.throws(() => parseHudPawn(one.replace('"%s"', '"%d"')), /literal "%s"/);
  assert.throws(() => parseHudPawn(one.replace('{17, 34, 51, 99}', '{17, 34, 51}')), /expected ','/);
  assert.throws(() => parseHudPawn(one.replace('51, 99}', '51, 99, 3}')), /expected '}'/);
  assert.throws(() => parseHudPawn(one.replace('100%', '100%^x')), /unsupported Pawn escape/);
});

test('rejects changes to the generated wrapper or incompatible recipients', () => {
  const plugin = generatePawn([hud], { full: true });
  assert.throws(() => parseHudPawn(plugin.replace('return PLUGIN_HANDLED;', 'server_print("hello");\nreturn PLUGIN_HANDLED;')), /Edit literal set\/show calls/);
  assert.throws(() => parseHudPawn(plugin.replace('show_hudmessage(id', 'show_hudmessage(0')), /Edit literal set\/show calls/);
  assert.throws(() => parseHudPawn(plugin + 'public helper() {}'), /Edit literal set\/show calls/);
});

test('bounds text, layer count and whole source without trimming it into a different program', () => {
  const code = generatePawn([{ ...dhud, text: 'needle' }]);
  assert.throws(() => parseHudPawn(code.replace('needle', '\u0416'.repeat(64))), /127 UTF-8 bytes/);
  assert.throws(() => parseHudPawn(one.repeat(25)), /at most 24 messages/);
  assert.throws(() => parseHudPawn('a'.repeat(49000) + '界'.repeat(500)), /48 KiB/);
  assert.throws(() => parseHudPawn(''), /at least one/);
});
