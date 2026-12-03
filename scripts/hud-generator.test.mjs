import test from 'node:test';
import assert from 'node:assert/strict';
import { byteLength, generatePawn, limitText, newMessage, normalizeMessage, pawnText, previewFrame } from '../src/lib/hud-generator.mjs';

test('limits DHUD by UTF-8 byte rather than JS length and preserves code points', () => {
  const long = 'a'.repeat(125) + '🔥' + 'b';
  assert.equal(limitText(long, 'dhud'), 'a'.repeat(125));
  assert.equal(byteLength(limitText('Ж'.repeat(80), 'dhud')), 126);
  assert.equal(byteLength(limitText('a'.repeat(481), 'hud')), 480);
});

test('Pawn escapes caret, quotes and newlines; percent is literal via the %s argument', () => {
  assert.equal(pawnText('a^"\r\n100%\u0000', 'hud'), 'a^^^"^n100%');
  const snippet = generatePawn([{ ...newMessage('hud', 1), text: '100% ^"\nDone' }]);
  assert.match(snippet, /show_hudmessage\(id, "%s", "100% \^\^\^"\^nDone"\);/);
});

test('exports correct coordinates, arguments, recipients and layer order', () => {
  const hud = { ...newMessage('hud', 1), centerY: true, effect: 2, effectColor: '#010203', channel: 4 };
  const dhud = { ...newMessage('dhud', 2), centerX: false, x: .834, y: .22 };
  const code = generatePawn([dhud, hud], { broadcast: true, full: true });
  assert.match(code, /public stock const PluginName\[\]/);
  assert.match(code, /register_clcmd\("say \/hudpreview"/);
  assert.match(code, /set_dhudmessage\(255, 212, 92, 0\.834, 0\.22, 0, 0\.25, 4\.0, 0\.15, 0\.4\);\n    show_dhudmessage\(0/);
  assert.match(code, /set_hudmessage\(144, 225, 255, -1\.0, -1\.0, 2, 0\.25, 4\.0, 0\.15, 0\.4, 4, 0, \{1, 2, 3, 0\}\);/);
  assert(code.indexOf('show_dhudmessage') < code.indexOf('show_hudmessage'));
  assert.doesNotMatch(generatePawn([hud, dhud], { selectedId: 2 }), /set_hudmessage/);
  assert.equal(generatePawn([{ ...hud, text: '\n' }]), '');
});

test('normalizes invalid stored settings and previews fade and reveal timing', () => {
  const item = normalizeMessage({ type: 'hud', x: -88, y: 1.2, effect: 2, fadeIn: .2,
    hold: .5, fadeOut: .3, text: 'Demo', channel: 9, color: 'invalid' }, 99);
  assert.deepEqual([item.id, item.x, item.y, item.channel, item.color], [99, 0, 1, -1, '#90e1ff']);
  assert.equal(previewFrame(item, .26).visible, 2);
  assert.equal(previewFrame(item, 5).opacity, 0);
  assert.equal(previewFrame({ ...item, effect: 0 }, .1).opacity, .5);
});
