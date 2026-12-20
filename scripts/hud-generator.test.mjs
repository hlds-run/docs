import test from 'node:test';
import assert from 'node:assert/strict';
import {
  byteLength, createHudShareFragment, defaultHudDraft, generatePawn, limitText, maxHudShareLength,
  newMessage, normalizeHudDraft, normalizeMessage, pawnText, hudOverlapKind, hudPreviewParts, hudTimelinePhases, previewDuration, previewEnd, previewFrame, readHudShareFragment, resolutionChoices, resolutions, snapPosition,
} from '../src/lib/hud-generator.mjs';

test('limits DHUD by UTF-8 byte rather than JS length and preserves code points', () => {
  const long = 'a'.repeat(125) + '🔥' + 'b';
  assert.equal(limitText(long, 'dhud'), 'a'.repeat(125));
  assert.equal(byteLength(limitText('\u0416'.repeat(80), 'dhud')), 126);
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
  assert.equal(previewFrame(item, .26).visible, 1);
  assert.equal(previewFrame(item, 5).opacity, 0);
  assert.equal(previewFrame({ ...item, effect: 0 }, .1).opacity, .5);
});

test('share fragment restores Unicode, ordered layers, focused layer, preview and code output', () => {
  const local = {
    messages: [
      { ...newMessage('dhud', 27), text: '\u0422\u0435\u0441\u0442 🌍\n100%', color: '#123456', hold: 15 },
      { ...newMessage('hud', 4), channel: 3, effect: 2, effectColor: '#113355', x: .192, centerX: false },
    ],
    selectedIndex: 1, resolution: '2560', zoom: 2, showGrid: true, fullPlugin: true, broadcast: true, scope: 'selected',
    screenshot: 'blob:http://localhost/example',
  };
  const shared = createHudShareFragment(local);
  assert.match(shared, /^#h2=[A-Za-z0-9_-]+$/);
  assert.deepEqual(readHudShareFragment(shared), { kind: 'share', draft: normalizeHudDraft(local) });
  assert(!('screenshot' in readHudShareFragment(shared).draft));
  const empty = { ...defaultHudDraft(), messages: [], selectedIndex: -1 };
  assert.deepEqual(readHudShareFragment(createHudShareFragment(empty)), { kind: 'share', draft: empty });
});

test('share codec bounds size and handles invalid fragments without treating ordinary anchors as errors', () => {
  const payload = value => '#hud-v1=' + Buffer.from(JSON.stringify(value)).toString('base64url');
  assert.deepEqual(readHudShareFragment('#position'), { kind: 'none' });
  assert.deepEqual(readHudShareFragment('#hud-v2=AA'), { kind: 'invalid' });
  assert.deepEqual(readHudShareFragment('#hud-v1=___'), { kind: 'invalid' });
  assert.deepEqual(readHudShareFragment('#hud-v1=' + 'A'.repeat(maxHudShareLength)), { kind: 'invalid' });
  assert.deepEqual(readHudShareFragment(payload({ messages: [null] })), { kind: 'invalid' });
  assert.deepEqual(readHudShareFragment(payload({ messages: [{ type: 'hud', text: 'x'.repeat(1201) }] })), { kind: 'invalid' });
  assert.deepEqual(readHudShareFragment(payload({ messages: Array.from({ length: 25 }, () => ({ type: 'hud' })) })), { kind: 'invalid' });
  const longer = { messages: Array.from({ length: 12 }, (_, i) => ({ ...newMessage('hud', i), text: '界'.repeat(400) })) };
  assert.throws(() => createHudShareFragment(longer), { name: 'RangeError' });
});

test('older local drafts remain readable and invalid settings fall back safely', () => {
  const legacy = { messages: [newMessage('hud', 5)], resolution: '1920', showGrid: true };
  const draft = normalizeHudDraft(legacy);
  assert.equal(draft.selectedIndex, 0);
  assert.equal(draft.resolution, '1920');
  assert.equal(draft.showGrid, true);
  assert.equal(draft.zoom, 1);
  assert.equal(draft.fullPlugin, false);
  assert.equal(draft.messages[0].id, 1);
  assert.deepEqual(normalizeHudDraft({ ...legacy, selectedIndex: 200, resolution: 'constructor', scope: 'injected', zoom: 19 }),
    { ...draft, resolution: '1024' });
});

test('classic typewriter blends several visible glyphs; DHUD does not use a secondary color', () => {
  const item = { ...newMessage('hud', 1), color: '#000000', effectColor: '#ffffff',
    text: 'abcd', effect: 2, fadeIn: .25, hold: 1, fx: .5 };
  assert.equal(previewFrame(item, .249).visible, 0);
  const parts = hudPreviewParts({ ...item, frame: previewFrame(item, .5) }, .5);
  assert.deepEqual(parts.visible, [{ text: 'a', color: '#808080' }, { text: 'b', color: '#ffffff' }]);
  assert.equal(parts.hidden, 'cd');
  const dhud = { ...item, type: 'dhud' };
  const directorParts = hudPreviewParts({ ...dhud, frame: previewFrame(dhud, .5) }, .5);
  assert.deepEqual(directorParts.visible, [{ text: 'ab', color: '#000000' }]);
  assert.match(generatePawn([{ ...item, effect: 1, effectColor: '#ab1234' }]), /\{171, 18, 52, 0\}/);
});

test('grid snap advances by the selected step and timeline uses per-glyph reveal time', () => {
  assert.deepEqual([.411, .419, .434].map(value => snapPosition(value, .01)), [.41, .42, .43]);
  assert.equal(snapPosition(.413, 0), .413);
  assert.equal(snapPosition(.934, .025), .925);
  assert.equal(snapPosition(1.6, .05), 1);
  assert.equal(previewDuration({ ...newMessage('hud', 1), effect: 2, text: 'a🔥b', fadeIn:.2, hold:.5, fadeOut:.4 }), 1.5);
  const fragment = createHudShareFragment({ ...defaultHudDraft(), showGrid: true, stretch: true, gridStep:.025 });
  const result = readHudShareFragment(fragment);
  assert.equal(result.kind, 'share');
  assert.deepEqual([result.draft.showGrid, result.draft.stretch, result.draft.gridStep], [true,true,.025]);
});

test('timeline phases follow the effect and do not invent a flicker or DHUD blend key', () => {
  const ordinary = { ...newMessage('hud', 1), text: 'a🔥b', fadeIn:.25, hold:1, fadeOut:.5, fx:.4 };
  assert.deepEqual(hudTimelinePhases(ordinary).map(({key,end}) => [key,end]),
    [['fadeIn',.25],['hold',1.25],['fadeOut',1.75]]);
  assert.deepEqual(hudTimelinePhases({ ...ordinary, effect:1 }), hudTimelinePhases(ordinary));
  const typing = hudTimelinePhases({ ...ordinary, effect:2 });
  assert.equal(typing[0].name, 'Reveal ends');
  assert.equal(typing[0].end, .75);
  assert.deepEqual(typing.at(-1), {key:'fx',name:'First letter blend ends',icon:'blend',start:.25,end:.65,multiplier:1,visibleEnd:1.75});
  assert.equal(hudTimelinePhases({ ...ordinary, type:'dhud', effect:2 }).length, 3);
  assert.equal(hudTimelinePhases({ ...ordinary, text:'', effect:2 })[0].multiplier, 0);
});

test('compact link uses a short binary key while preserving old links and fine values', () => {
  const compact = createHudShareFragment(defaultHudDraft());
  assert.equal(compact, '#h2=AAEA');
  assert(compact.length < 16);
  const preset = { ...defaultHudDraft(), resolution: '1920', zoom: 2, showGrid: true, gridStep: .025,
    messages: [{ ...newMessage('hud', 8), x: .123456, y: .125, color: '#AbcDEF', centerX: false, hold: .1234 }] };
  assert.deepEqual(readHudShareFragment(createHudShareFragment(preset)).draft, normalizeHudDraft(preset));
  const legacy = '#hud-v1=' + Buffer.from(JSON.stringify({ messages: [{ type: 'hud', text: 'Old ✓' }], zoom: 2 })).toString('base64url');
  assert.equal(readHudShareFragment(legacy).draft.messages[0].text, 'Old ✓');
  assert.deepEqual(readHudShareFragment(compact + 'AA'), { kind: 'invalid' });
  assert.deepEqual(readHudShareFragment('#h3=AAEA'), { kind: 'invalid' });
  assert.deepEqual(readHudShareFragment('#h2=____'), { kind: 'invalid' });
});

test('advanced classic HUD alpha bytes survive short links and Pawn but are not emitted for DHUD', () => {
  const hud = { ...newMessage('hud', 1), alpha1: 180, alpha2: 37, effectColor: '#0f2040' };
  const draft = { ...defaultHudDraft(), messages: [hud] };
  assert.deepEqual(readHudShareFragment(createHudShareFragment(draft)).draft, normalizeHudDraft(draft));
  assert.match(generatePawn([hud]), /, -1, 180, \{15, 32, 64, 37\}\);/);
  assert.doesNotMatch(generatePawn([{ ...hud, type: 'dhud' }]), /\{15, 32, 64, 37\}/);
  assert.equal(normalizeMessage({ ...hud, alpha1: -19, alpha2: 333 }, 1).alpha1, 0);
  assert.equal(normalizeMessage({ ...hud, alpha1: -19, alpha2: 333 }, 1).alpha2, 255);
});

test('all resolution presets round-trip; the first h2 links remain unchanged', () => {
  assert.deepEqual(resolutionChoices.slice(0, 3).map(([key]) => key), ['640x480','800x600','1024']);
  for (const [resolution, preset] of resolutionChoices) {
    const input = { ...defaultHudDraft(), resolution, zoom: 2, stretch: true, showGrid: true };
    assert.deepEqual(readHudShareFragment(createHudShareFragment(input)).draft, normalizeHudDraft(input));
    if (preset.stretched) assert.equal(preset.width / preset.height, 4 / 3);
  }
  assert.equal(readHudShareFragment('#h2=AAEA').draft.resolution, '1024');
  assert.equal(createHudShareFragment(defaultHudDraft()), '#h2=AAEA');
  assert.equal(resolutions['1280x1024'].aspect, '5:4');
  assert.equal(readHudShareFragment('#h2=A38').kind, 'invalid');
});

test('delays round to milliseconds, clamp to 120, and keep zero-delay h2 share unchanged', () => {
  assert.equal(normalizeMessage({ delay: -1 }, 1).delay, 0);
  assert.equal(normalizeMessage({ delay: 9997 }, 1).delay, 120);
  assert.equal(normalizeMessage({ delay: 2.71828 }, 1).delay, 2.718);
  assert.equal(createHudShareFragment(defaultHudDraft()), '#h2=AAEA');
  const draft = { ...defaultHudDraft(), messages: [0, .001, 2.718, 120].map((delay, id) => ({
    ...newMessage(id % 2 ? 'hud' : 'dhud', id), delay, ...(id === 1 ? { sync: true } : {}),
  })) };
  const shared = createHudShareFragment(draft);
  assert.deepEqual(readHudShareFragment(shared), { kind: 'share', draft: normalizeHudDraft(draft) });
  const invalid = '#h2=' + Buffer.from([0, 1, 128, 128, 8, 0]).toString('base64url');
  assert.equal(readHudShareFragment(invalid).kind, 'invalid');
});

test('one project playhead offsets phases, visibility, and typewriter colors by the layer delay', () => {
  const message = { ...newMessage('hud', 1), delay: 2.17, effect: 2, color: '#000000', effectColor: '#ffffff', text: 'abcd', fx: .5, fadeIn: .25, hold: 1, fadeOut: .25 };
  const [unshifted, shifted] = [hudTimelinePhases({ ...message, delay: 0 }), hudTimelinePhases(message)];
  assert.deepEqual(shifted.map(({start,end,visibleEnd}, i) => [start - unshifted[i].start, end - unshifted[i].end, (visibleEnd ?? start) - (unshifted[i].visibleEnd ?? unshifted[i].start)]
    .map(time => +time.toFixed(3))), Array.from({length: 4}, () => [2.17,2.17,2.17]));
  assert.equal(previewDuration(message), 2.25);
  assert.equal(previewEnd(message), 4.42);
  assert.equal(previewFrame(message, 2.169).opacity, 0);
  assert.equal(previewFrame(message, null).opacity, 1);
  assert.equal(previewFrame(message, 2.419).visible, 0);
  assert.equal(previewFrame(message, 2.42).visible, 1);
  const elapsed = 2.67;
  assert.deepEqual(hudPreviewParts({ ...message, frame: previewFrame(message, elapsed) }, elapsed),
    { visible: [{text:'a',color:'#808080'},{text:'b',color:'#ffffff'}], hidden:'cd' });
  assert.equal(previewFrame(message, previewEnd(message)).opacity, 0);
});

test('overlap excludes nonconcurrent layers and distinguishes hold from transitions', () => {
  const message = { ...newMessage('hud', 1), delay: 0, text: 'Demo', fadeIn: .25, hold: 1, fadeOut: .25 };
  assert.equal(hudOverlapKind(message, { ...message, delay: 1.5 }), null);
  assert.equal(hudOverlapKind(message, { ...message, delay: 1.25 }), 'transition');
  assert.equal(hudOverlapKind(message, { ...message, delay: .75 }), 'hold');
  assert.equal(hudOverlapKind(message, { ...message, hold: 0 }), 'transition');
  assert.equal(hudOverlapKind(message, { ...message, text: '  ' }), null);
  const typing = { ...message, delay: 1.25, effect: 2 };
  assert.equal(hudOverlapKind(message, typing), null); // first glyph lands at 1.5s, after the previous layer ends
  assert.equal(hudOverlapKind(message, { ...typing, delay: 0 }), 'hold');
  assert.equal(hudOverlapKind(message, { ...typing, delay: .35 }), 'transition'); // all glyphs revealed after previous hold
});
