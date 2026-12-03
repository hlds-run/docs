import { hudMotionMarker } from './hud-motion.mjs';
import { byteLength, cleanText, generateLegacyHudPawn, generatePawn, hudDeliveryBoundary, hudTimedBoundary, hudByteLimit, maxHudLayers, newMessage } from './hud-generator.mjs';

const sourceLimit = 48 * 1024;
const encoder = new TextEncoder();
const colors = components => '#' + components.map(value => value.toString(16).padStart(2, '0')).join('');

function reader(source) {
  let offset = source.charCodeAt(0) === 0xfeff ? 1 : 0;
  const space = /[ \t\r\n]*/y;
  const identifier = /[A-Za-z_][A-Za-z0-9_]*/y;
  const numeric = /-?[0-9]+(?:\.[0-9]+)?/y;
  function skip() {
    space.lastIndex = offset;
    space.exec(source);
    offset = space.lastIndex;
  }
  function fail(message) {
    throw new SyntaxError(`Line ${source.slice(0, offset).split('\n').length}: ${message}`);
  }
  function token(pattern) {
    skip();
    pattern.lastIndex = offset;
    const match = pattern.exec(source);
    if (!match) return null;
    offset = pattern.lastIndex;
    return match[0];
  }
  function peek() {
    skip();
    return source[offset];
  }
  function symbol(value) {
    if (peek() !== value) fail(`expected '${value}'.`);
    offset++;
  }
  function word(expected) {
    const value = token(identifier);
    if (!value || (expected && value !== expected)) fail(expected ? `expected ${expected}.` : 'expected an identifier.');
    return value;
  }
  function literalNumber(label, min, max, fraction = false) {
    const lexeme = token(numeric);
    if (!lexeme || lexeme.includes('.') !== fraction) {
      fail(`expected ${label} as ${fraction ? 'a decimal literal such as 0.0' : 'an integer literal'}.`);
    }
    if (fraction && lexeme.split('.')[1].replace(/0+$/, '').length > 3) fail(`${label} can use at most three decimal places.`);
    const value = Number(lexeme);
    if (!Number.isFinite(value) || value < min || value > max) fail(`${label} must be ${min} to ${max}.`);
    return value || 0;
  }
  function string() {
    symbol('"');
    let value = '';
    while (offset < source.length) {
      const char = source[offset++];
      if (char === '"') return value;
      if (char === '^') {
        const escaped = source[offset++];
        if (escaped === 'n') value += '\n';
        else if (escaped === '^' || escaped === '"') value += escaped;
        else fail('unsupported Pawn escape; use ^^, ^" or ^n.');
      } else {
        if (char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127) fail('put multiline text in one string using ^n.');
        value += char;
      }
    }
    fail('unterminated string literal.');
  }
  function exactString(expected) {
    if (string() !== expected) fail(`expected the literal "${expected}".`);
  }
  function include() {
    if (!token(/#include[ \t]+<amxmodx>[ \t]*(?=\r?\n)/y)) fail('expected #include <amxmodx> on its own line.');
  }
  return { fail, peek, symbol, word, literalNumber, string, exactString, include };
}

function wrapperStart(p) {
  p.include();
  for (const [name, value] of [['PluginName', 'HUD Preview'], ['PluginVersion', '1.0.0'], ['PluginAuthor', 'HLDS.run Docs']]) {
    for (const word of ['public', 'stock', 'const', name]) p.word(word);
    for (const symbol of ['[', ']', '=']) p.symbol(symbol);
    p.exactString(value);
    p.symbol(';');
  }
  p.word('public'); p.word('plugin_init');
  for (const symbol of ['(', ')', '{']) p.symbol(symbol);
  p.word('register_clcmd'); p.symbol('('); p.exactString('say /hudpreview');
  p.symbol(','); p.exactString('CommandHudPreview');
  for (const symbol of [')', ';', '}']) p.symbol(symbol);
  p.word('public'); p.word('CommandHudPreview'); p.symbol('(');
  const broadcast = p.peek() === ')';
  if (!broadcast) p.word('id');
  p.symbol(')'); p.symbol('{');
  return broadcast;
}

function readPair(p, id, fn, advanced = false) {
  const type = fn === 'set_hudmessage' ? 'hud' : 'dhud';
  p.symbol('(');
  const comma = () => p.symbol(',');
  const next = (label, lo, hi, decimal) => (comma(), p.literalNumber(label, lo, hi, decimal));
  const red = p.literalNumber('red', 0, 255);
  const green = next('green', 0, 255);
  const blue = next('blue', 0, 255);
  const x = next('X position', -1, 1, true);
  const y = next('Y position', -1, 1, true);
  if ((x < 0 && x !== -1) || (y < 0 && y !== -1)) p.fail('positions must be -1.0 (centered) or 0.0 to 1.0.');
  const effect = next('effect', 0, 2);
  const fx = next('effect time', 0, 120, true);
  const hold = next('hold time', 0, 120, true);
  const fadeIn = next('fade-in time', 0, 120, true);
  const fadeOut = next('fade-out time', 0, 120, true);
  const base = newMessage(type, id);
  let { channel, alpha1, alpha2, effectColor } = base;
  if (type === 'hud') {
    channel = next('HUD channel', -1, 4);
    if (channel === 0) p.fail('the editor supports channel -1 or 1 to 4, not channel 0.');
    if (p.peek() === ',') {
      alpha1 = next('first alpha', 0, 255);
      comma(); p.symbol('{');
      const r2 = p.literalNumber('second red', 0, 255);
      const g2 = next('second green', 0, 255);
      const b2 = next('second blue', 0, 255);
      alpha2 = next('second alpha', 0, 255);
      p.symbol('}');
      effectColor = colors([r2, g2, b2]);
    } else if (effect === 1 || effect === 2) {
      effectColor = '#fffffa'; // AMXX 1.10 native's secondary RGB default.
    }
  }
  p.symbol(')'); p.symbol(';');
  const show = advanced ? p.word() : p.word(`show_${type}message`);
  const sync = advanced && type === 'hud' && show === 'ShowSyncHudMsg';
  if (!sync && show !== `show_${type}message`) p.fail(`expected show_${type}message.`);
  p.symbol('(');
  const broadcast = p.peek() === '0';
  if (broadcast) p.literalNumber('broadcast target', 0, 0);
  else p.word('id');
  if (sync) {
    if (channel !== -1) p.fail('Sync HUD requires automatic channel (-1).');
    comma(); p.word(`g_HudSync${id}`);
  }
  comma(); p.exactString('%s'); comma();
  const text = p.string();
  p.symbol(')'); p.symbol(';');
  if (text !== cleanText(text)) p.fail('message contains text the editor cannot represent.');
  if (!text.trim()) p.fail('each imported message must contain some non-blank text.');
  if (byteLength(text) > hudByteLimit(type)) p.fail(`${type.toUpperCase()} text exceeds ${hudByteLimit(type)} UTF-8 bytes.`);
  return { broadcast, message: { ...base, ...(sync ? { sync: true } : {}), text, color: colors([red, green, blue]), effectColor,
    x: x === -1 ? base.x : x, y: y === -1 ? base.y : y, centerX: x === -1, centerY: y === -1,
    effect, fx, hold, fadeIn, fadeOut, channel, alpha1, alpha2 } };
}

const detectTrigger = header => {
  if (/^public client_putinserver\(id\)$/m.test(header)) return 'join';
  if (/^public RoundStarted\(\)$/m.test(header)) return 'round';
  if (/^public RepeatHudMessage\(\)$/m.test(header)) return 'interval';
  return 'command';
};
const readInterval = header => Number(header.match(/set_task(?:_ex)?\((\d+)\.0, "RepeatHudMessage"/)?.[1]);

function readTimedProgram(parts) {
  const count = (parts.length - 1) / 2;
  if (!Number.isInteger(count) || count < 1 || count > maxHudLayers) {
    throw new SyntaxError('A timed HUD Studio plugin must have one marked message pair per layer.');
  }
  const header = parts[0];
  const trigger = detectTrigger(header);
  const interval = trigger === 'interval' ? readInterval(header) : undefined;
  const delays = new Map(Array.from(header.matchAll(/^    set_task_ex\((\d+(?:\.\d+)?), "HudLayer(\d+)"/gm),
    ([, seconds, layer]) => [Number(layer), Number(seconds)]));
  const messages = [];
  let broadcast;
  for (let index = 0; index < count; index++) {
    const p = reader(parts[index * 2 + 1]);
    const fn = p.word();
    if (fn !== 'set_hudmessage' && fn !== 'set_dhudmessage') p.fail('expected a set/show pair in the marked message block.');
    const pair = readPair(p, index + 1, fn, true);
    if (p.peek() !== undefined) p.fail('expected only one set/show pair in this layer.');
    if (broadcast === undefined) broadcast = pair.broadcast;
    if (broadcast !== pair.broadcast) p.fail('all layers must target the same recipient: id or 0.');
    messages.push({ ...pair.message, delay: delays.get(index + 1) ?? 0 });
  }
  // Inspect only literal calls; verify every byte of the surrounding program by
  // regenerating the known template. Unknown callbacks, extra statements and
  // unrepresentable schedules cannot be silently discarded during import.
  const options = { full: true, broadcast, trigger, interval };
  const matches = source => {
    const expected = source.split(hudTimedBoundary);
    return expected.length === parts.length
      && parts.every((part, index) => index % 2 === 1 || part.trimEnd() === expected[index].trimEnd());
  };
  if (!matches(generatePawn(messages, options))
    && !matches(generateLegacyHudPawn(messages, options, true))
    && !matches(generateLegacyHudPawn(messages, options))) {
    throw new SyntaxError('Edit literal set/show calls in the marked blocks. Use Timeline and export settings to change the schedule or trigger.');
  }
  return { messages, broadcast, fullPlugin: true, trigger, interval };
}

export function parseHudPawn(source) {
  if (typeof source !== 'string' || source.length > sourceLimit || encoder.encode(source).length > sourceLimit) {
    throw new RangeError('Pawn code must be a text snippet or generated plugin no larger than 48 KiB.');
  }
  const normalized = source.replaceAll('\r\n', '\n');
  if (normalized.split('\n').includes(hudMotionMarker)) {
    throw new SyntaxError('Moving HUD plugins contain dynamic position callbacks. Use the original setup link to edit this project.');
  }
  if (normalized.includes(hudTimedBoundary)) return readTimedProgram(normalized.split(hudTimedBoundary));
  const parts = normalized.split(hudDeliveryBoundary);
  if (parts.length === 3 && parts[0].startsWith('#include <amxmodx>\n')) {
    const [header, body, footer] = parts;
    const trigger = detectTrigger(header);
    const interval = trigger === 'interval' ? readInterval(header) : undefined;
    const parsed = readProgram(body, true);
    const expected = generateLegacyHudPawn(parsed.messages, { full: true, broadcast: parsed.broadcast, trigger, interval }).split(hudDeliveryBoundary);
    if (expected.length !== 3 || header !== expected[0] || footer.trimEnd() !== expected[2].trimEnd()) {
      throw new SyntaxError('Edit only the set/show calls in an advanced HUD Studio plugin. Use the export settings to change the event or interval.');
    }
    return { ...parsed, fullPlugin: true, trigger, interval };
  }
  return readProgram(source);
}

function readProgram(source, advanced = false) {
  const p = reader(source);
  const fullPlugin = p.peek() === '#';
  let broadcast = fullPlugin ? wrapperStart(p) : undefined;
  const messages = [];
  while (p.peek() !== undefined) {
    const fn = p.word();
    if (fullPlugin && fn === 'return') {
      p.word('PLUGIN_HANDLED'); p.symbol(';'); p.symbol('}');
      if (p.peek() !== undefined) p.fail('unexpected code after the generated plugin.');
      if (!messages.length) p.fail('the plugin must have at least one set/show pair.');
      return { messages, broadcast, fullPlugin };
    }
    if (fn !== 'set_hudmessage' && fn !== 'set_dhudmessage') p.fail('expected a set_hudmessage or set_dhudmessage call followed by its matching show call.');
    if (messages.length >= maxHudLayers) p.fail(`import supports at most ${maxHudLayers} messages.`);
    const pair = readPair(p, messages.length + 1, fn, advanced);
    if (broadcast === undefined) broadcast = pair.broadcast;
    else if (broadcast !== pair.broadcast) p.fail('all messages and the generated callback must agree on one recipient: id or 0.');
    messages.push(pair.message);
  }
  if (fullPlugin) p.fail('expected return PLUGIN_HANDLED; and the closing brace.');
  if (!messages.length) p.fail('enter at least one matching set/show pair.');
  return { messages, broadcast, fullPlugin };
}
