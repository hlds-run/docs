const encoder = new TextEncoder();
export const resolutions = {
  '1024': { width: 1024, height: 768, stretched: true },
  '1920': { width: 1920, height: 1080, stretched: false },
  '2560': { width: 2560, height: 1440, stretched: false },
};

export function bounded(value, min, max, fallback = min) {
  const num = value === '' || value == null ? NaN : Number(value);
  return Number.isFinite(num) ? Math.min(max, Math.max(min, num)) : fallback;
}

export function newMessage(type, id, index = 0) {
  return {
    id, type, text: type === 'dhud' ? 'Match starts now' : 'Welcome to the server',
    color: type === 'dhud' ? '#ffd45c' : '#90e1ff', effectColor: '#ffffff',
    x: .15, y: Math.min(.25 + index * .085, .85), centerX: true, centerY: false,
    effect: 0, fx: .25, hold: 4, fadeIn: .15, fadeOut: .4, channel: -1,
  };
}

export function cleanText(value) {
  return String(value ?? '').replace(/\r\n?/g, '\n').replace(/\t/g, ' ').replace(/[\x00-\x09\x0b-\x1f\x7f]/g, '').toWellFormed();
}

export const hudByteLimit = type => type === 'dhud' ? 127 : 480;
export const byteLength = value => encoder.encode(cleanText(value)).length;

export function limitText(value, type) {
  let total = 0;
  let result = '';
  for (const char of cleanText(value)) {
    total += encoder.encode(char).length;
    if (total > hudByteLimit(type)) break;
    result += char;
  }
  return result;
}

export function normalizeMessage(input, id) {
  const type = input?.type === 'dhud' ? 'dhud' : 'hud';
  const base = newMessage(type, id);
  const number = (key, min, max) => bounded(input?.[key], min, max, base[key]);
  const hex = key => /^#[0-9a-f]{6}$/i.test(input?.[key]) ? input[key] : base[key];
  return {
    id, type, text: typeof input?.text === 'string' ? input.text.slice(0, 1200) : base.text,
    x: number('x', 0, 1), y: number('y', 0, 1),
    centerX: typeof input?.centerX === 'boolean' ? input.centerX : base.centerX,
    centerY: typeof input?.centerY === 'boolean' ? input.centerY : base.centerY,
    color: hex('color'), effectColor: hex('effectColor'),
    effect: Math.round(number('effect', 0, 2)), fx: number('fx', 0, 120),
    hold: number('hold', 0, 120), fadeIn: number('fadeIn', 0, 120), fadeOut: number('fadeOut', 0, 120),
    channel: [-1, 1, 2, 3, 4].includes(Number(input?.channel)) ? Number(input.channel) : -1,
  };
}

const float = value => Number(value.toFixed(3)).toString().replace(/^(-?\d+)$/, '$1.0');
const rgb = hex => [1, 3, 5].map(offset => parseInt(hex.slice(offset, offset + 2), 16));

export function pawnText(text, type) {
  return limitText(text, type).replaceAll('^', '^^').replaceAll('"', '^"').replaceAll('\n', '^n');
}

export function generatePawn(messages, { full = false, broadcast = false, selectedId } = {}) {
  const entries = messages.filter(message => selectedId == null || selectedId === message.id)
    .map(message => normalizeMessage(message, message.id))
    .filter(message => limitText(message.text, message.type).trim());
  const target = broadcast ? '0' : 'id';
  const body = entries.map(message => {
    const { type, color, effectColor, x, y, centerX, centerY, effect, fx, hold, fadeIn, fadeOut, channel, text } = message;
    const args = [...rgb(color), float(centerX ? -1 : x), float(centerY ? -1 : y), effect,
      float(fx), float(hold), float(fadeIn), float(fadeOut)];
    if (type === 'hud') {
      args.push(channel);
      if (effect === 2 && effectColor.toLowerCase() !== '#ffffff') args.push(0, '{' + [...rgb(effectColor), 0].join(', ') + '}');
    }
    return `set_${type}message(${args.join(', ')});\nshow_${type}message(${target}, "%s", "${pawnText(text, type)}");`;
  }).join('\n\n');
  if (!body) return '';
  if (!full) return body + '\n';
  return `#include <amxmodx>

public stock const PluginName[] = "HUD Preview";
public stock const PluginVersion[] = "1.0.0";
public stock const PluginAuthor[] = "HLDS.run Docs";

public plugin_init()
{
    register_clcmd("say /hudpreview", "CommandHudPreview");
}

public CommandHudPreview(${broadcast ? '' : 'id'})
{
${body.split('\n').map(line => line && '    ' + line).join('\n')}
    return PLUGIN_HANDLED;
}
`;
}

export function previewFrame(message, elapsed) {
  const { type, text, effect, fadeIn, hold, fadeOut, fx } = message;
  const chars = Array.from(limitText(text, type));
  if (elapsed == null) return { text: chars.join(''), opacity: 1, fxActive: false };
  const entry = effect === 2 ? fadeIn * chars.length : fadeIn;
  const end = entry + hold + fadeOut;
  if (elapsed >= end) return { text: chars.join(''), opacity: 0, fxActive: false };
  const endFade = fadeOut > 0 ? bounded((end - elapsed) / fadeOut, 0, 1) : 1;
  const startFade = effect !== 2 && fadeIn > 0 ? bounded(elapsed / fadeIn, 0, 1) : 1;
  return {
    text: chars.join(''),
    visible: effect === 2 && fadeIn > 0 ? Math.min(chars.length, 1 + Math.floor(elapsed / fadeIn)) : undefined,
    opacity: startFade * endFade,
    fxActive: elapsed < entry + (effect === 2 ? fx : 0),
    flicker: effect === 1 && Math.floor(elapsed * 12) % 7 === 0,
  };
}
