import { defaultMotionRate, maxMotionRate, normalizeMotionRate, defaultMotionStrength, defaultMotionTime, hudMotionMarker, hudMotionEasings, hudMotions, maxMotionStrength, maxMotionTime, minMotionTime, motionRefresh,
  normalizeHudMotion, normalizeMotionEasing, normalizeMotionFadeIn, normalizeMotionFadeOut, normalizeMotionStrength, normalizeMotionTime, pawnMotionCoordinates, pawnMotionEasing } from './hud-motion.mjs';

const encoder = new TextEncoder();
export const gridSteps = [.01, .025, .05, .1];
export const resolutions = {
  '640x480': { width: 640, height: 480, aspect: '4:3', stretched: true },
  '800x600': { width: 800, height: 600, aspect: '4:3', stretched: true },
  '1024': { width: 1024, height: 768, aspect: '4:3', stretched: true },
  '1152x864': { width: 1152, height: 864, aspect: '4:3', stretched: true },
  '1280x720': { width: 1280, height: 720, aspect: '16:9', stretched: false },
  '1280x800': { width: 1280, height: 800, aspect: '16:10', stretched: false },
  '1280x960': { width: 1280, height: 960, aspect: '4:3', stretched: true },
  '1280x1024': { width: 1280, height: 1024, aspect: '5:4', stretched: false },
  '1366x768': { width: 1366, height: 768, aspect: '≈16:9', stretched: false },
  '1440x900': { width: 1440, height: 900, aspect: '16:10', stretched: false },
  '1600x900': { width: 1600, height: 900, aspect: '16:9', stretched: false },
  '1600x1200': { width: 1600, height: 1200, aspect: '4:3', stretched: true },
  '1680x1050': { width: 1680, height: 1050, aspect: '16:10', stretched: false },
  '1920': { width: 1920, height: 1080, aspect: '16:9', stretched: false },
  '1920x1200': { width: 1920, height: 1200, aspect: '16:10', stretched: false },
  '2560': { width: 2560, height: 1440, aspect: '16:9', stretched: false },
};
export const resolutionChoices = Object.entries(resolutions)
  .sort(([, a], [, b]) => a.width - b.width || a.height - b.height);


export function bounded(value, min, max, fallback = min) {
  const num = value === '' || value == null ? NaN : Number(value);
  return Number.isFinite(num) ? Math.min(max, Math.max(min, num)) : fallback;
}

export function newMessage(type, id, index = 0) {
  return {
    id, type, text: type === 'dhud' ? 'Match starts now' : 'Welcome to the server',
    color: type === 'dhud' ? '#ffd45c' : '#90e1ff', effectColor: '#ffffff',
    x: .15, y: Math.min(.25 + index * .085, .85), centerX: true, centerY: false,
    effect: 0, fx: .25, delay: 0, motion: 'none', motionTime: defaultMotionTime, motionRate: defaultMotionRate, motionStrength: defaultMotionStrength, motionFadeOut: 0, motionFadeIn: 0, motionEasing: 'linear', hold: 4, fadeIn: .15, fadeOut: .4, channel: -1, alpha1: 0, alpha2: 0,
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

export const normalizeHudDelay = value => Math.round(bounded(value, 0, 120) * 1000) / 1000;

export function normalizeMessage(input, id) {
  const type = input?.type === 'dhud' ? 'dhud' : 'hud';
  const base = newMessage(type, id);
  const motion = type === 'hud' ? normalizeHudMotion(input?.motion) : 'none';
  const moving = motion !== 'none';
  const number = (key, min, max) => bounded(input?.[key], min, max, base[key]);
  const hex = key => /^#[0-9a-f]{6}$/i.test(input?.[key]) ? input[key] : base[key];
  return {
    id, type, ...(type === 'hud' && !moving && input?.sync === true ? { sync: true } : {}), text: typeof input?.text === 'string' ? input.text.slice(0, 1200) : base.text,
    x: moving ? Math.round((input?.centerX === true ? .5 : number('x', 0, 1)) * 1000) / 1000 : number('x', 0, 1),
    y: moving ? Math.round((input?.centerY === true ? .5 : number('y', 0, 1)) * 1000) / 1000 : number('y', 0, 1),
    centerX: moving ? false : typeof input?.centerX === 'boolean' ? input.centerX : base.centerX,
    centerY: moving ? false : typeof input?.centerY === 'boolean' ? input.centerY : base.centerY,
    color: hex('color'), effectColor: hex('effectColor'),
    effect: Math.round(number('effect', 0, 2)), fx: number('fx', 0, 120),
    delay: normalizeHudDelay(input?.delay),
    motion, motionTime: moving ? normalizeMotionTime(input?.motionTime) : defaultMotionTime,
    motionRate: moving ? normalizeMotionRate(input?.motionRate) : defaultMotionRate,
    motionStrength: moving ? normalizeMotionStrength(input?.motionStrength) : defaultMotionStrength,
    motionFadeIn: moving ? normalizeMotionFadeIn(input?.motionFadeIn) : 0,
    motionEasing: moving ? normalizeMotionEasing(input?.motionEasing) : 'linear',
    motionFadeOut: moving ? normalizeMotionFadeOut(input?.motionFadeOut) : 0,
    hold: number('hold', 0, 120), fadeIn: number('fadeIn', 0, 120), fadeOut: number('fadeOut', 0, 120),
    channel: [1, 2, 3, 4].includes(Number(input?.channel)) ? Number(input.channel) : moving ? 4 : -1,
    alpha1: Math.round(number('alpha1', 0, 255)), alpha2: Math.round(number('alpha2', 0, 255)),
  };
}

const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
export const hudTriggers = Object.freeze(['command', 'join', 'round', 'interval']);
export const normalizeHudTrigger = value => hudTriggers.includes(value) ? value : 'command';
export const normalizeHudInterval = value => Math.round(bounded(value, 5, 600, 30));
export const maxHudLayers = 24;
export const maxHudShareLength = 8000;
const legacySharePrefix = '#hud-v1=';
const sharePrefix = '#h2=';
const shareEnvelope = /^#(?:hud-v[^=]*|h\d+)=/;
const shareAlphabet = /^[A-Za-z0-9_-]+$/;

export function defaultHudDraft() {
  return {
    messages: [newMessage('hud', 1)], selectedIndex: 0,
    resolution: '1024', zoom: 1, showGrid: false, gridStep: .01, stretch: false, fullPlugin: false, broadcast: false, scope: 'all',
  };
}

export function normalizeHudDraft(input) {
  const draft = defaultHudDraft();
  if (!Array.isArray(input?.messages)) return draft;
  const messages = input.messages.slice(0, maxHudLayers).map((item, index) => normalizeMessage(item, index + 1));
  const selectedIndex = Number.isInteger(input.selectedIndex) && input.selectedIndex >= 0 && input.selectedIndex < messages.length
    ? input.selectedIndex : messages.length ? 0 : -1;
  return {
    messages, selectedIndex,
    resolution: typeof input.resolution === 'string' && Object.hasOwn(resolutions, input.resolution) ? input.resolution : draft.resolution,
    zoom: [1, 1.5, 2].includes(input.zoom) ? input.zoom : draft.zoom,
    showGrid: input.showGrid === true,
    gridStep: gridSteps.includes(input.gridStep) ? input.gridStep : draft.gridStep,
    stretch: input.stretch === true,
    fullPlugin: input.fullPlugin === true,
    broadcast: input.broadcast === true,
    scope: input.scope === 'selected' ? 'selected' : 'all',
    ...(normalizeHudTrigger(input.trigger) !== 'command' ? { trigger: input.trigger } : {}),
    ...(normalizeHudTrigger(input.trigger) === 'interval' ? { interval: normalizeHudInterval(input.interval) } : {}),
  };
}

// Wire order and defaults are part of v2. A future format must not change
// them underneath old links. Only non-default layer fields are transmitted.
const wireFields = Object.freeze(['text', 'color', 'effectColor', 'x', 'y', 'centerX', 'centerY',
  'effect', 'fx', 'hold', 'fadeIn', 'fadeOut', 'channel', 'alpha1', 'alpha2']);
const wireResolutions = ['1024', '1920', '2560'];
// The unused low-bit value 3 introduces a resolution index without changing
// earlier h2 links. Freeze this order; do not derive it from the UI menu.
const extraWireResolutions = ['640x480', '800x600', '1152x864', '1280x720', '1280x800', '1280x960',
  '1280x1024', '1366x768', '1440x900', '1600x900', '1600x1200', '1680x1050', '1920x1200'];
const wireZoom = [1, 1.5, 2];
const wireGrid = [.01, .025, .05, .1];
const wireChannels = [-1, 1, 2, 3, 4];
const wireDelayFlag = 131072;
const wireMotionFlag = 262144;
const wireMotionOptionsFlag = 524288;
const wireMotionTimingFlag = 1048576;
const wireMotionRateFlag = 2097152;
function v2Layer(type) {
  return {
    type, text: type === 'dhud' ? 'Match starts now' : 'Welcome to the server',
    color: type === 'dhud' ? '#ffd45c' : '#90e1ff', effectColor: '#ffffff',
    x: .15, y: .25, centerX: true, centerY: false, effect: 0,
    fx: .25, delay: 0, hold: 4, fadeIn: .15, fadeOut: .4, channel: -1, alpha1: 0, alpha2: 0,
  };
}

function pushUnsigned(output, number) {
  while (number >= 128) {
    output.push((number & 127) | 128);
    number >>>= 7;
  }
  output.push(number);
}

function pushDecimal(output, number, factor) {
  const quantized = Math.round(number * factor);
  // Preserve explicitly entered sub-step values instead of rounding silently.
  if (quantized / factor === number) return pushUnsigned(output, quantized + 1);
  output.push(0);
  const bytes = new Uint8Array(8);
  new DataView(bytes.buffer).setFloat64(0, number, true);
  output.push(...bytes);
}

export function createHudShareFragment(input) {
  const draft = normalizeHudDraft(input);
  const bytes = [];
  const resolutionIndex = wireResolutions.indexOf(draft.resolution);
  const flags = (resolutionIndex < 0 ? 3 : resolutionIndex) | (wireZoom.indexOf(draft.zoom) << 2)
    | (Number(draft.showGrid) << 4) | (wireGrid.indexOf(draft.gridStep) << 5)
    | (Number(draft.stretch) << 7) | (Number(draft.fullPlugin) << 8)
    | (Number(draft.broadcast) << 9) | (Number(draft.scope === 'selected') << 10)
    | (hudTriggers.indexOf(draft.trigger ?? 'command') << 11);
  pushUnsigned(bytes, flags);
  if (draft.trigger === 'interval') pushUnsigned(bytes, draft.interval);
  if (resolutionIndex < 0) pushUnsigned(bytes, extraWireResolutions.indexOf(draft.resolution));
  pushUnsigned(bytes, draft.messages.length | (Math.max(0, draft.selectedIndex) << 5));
  for (const layer of draft.messages) {
    const defaults = v2Layer(layer.type);
    let mask = (layer.type === 'dhud' ? 1 : 0) | (layer.sync ? 65536 : 0) | (layer.delay ? wireDelayFlag : 0) | (layer.motion !== 'none' ? wireMotionFlag : 0);
    if (layer.motion !== 'none' && (layer.motionStrength !== defaultMotionStrength || layer.motionFadeOut > 0)) mask |= wireMotionOptionsFlag;
    if (layer.motion !== 'none' && (layer.motionFadeIn > 0 || layer.motionEasing !== 'linear')) mask |= wireMotionTimingFlag;
    if (layer.motion !== 'none' && layer.motionRate !== defaultMotionRate) mask |= wireMotionRateFlag;
    for (const [index, key] of wireFields.entries()) if (layer[key] !== defaults[key]) mask |= 2 << index;
    pushUnsigned(bytes, mask);
    for (const [index, key] of wireFields.entries()) {
      if (!(mask & (2 << index))) continue;
      const value = layer[key];
      if (key === 'text') {
        const content = encoder.encode(value.toWellFormed());
        pushUnsigned(bytes, content.length);
        bytes.push(...content);
      } else if (key === 'color' || key === 'effectColor') {
        bytes.push(...rgb(value));
        // Case has no color meaning, but existing drafts preserve the input's spelling.
        bytes.push(Array.from(value.slice(1)).reduce((mask, char, i) => mask | (/[A-F]/.test(char) ? 1 << i : 0), 0));
      } else if (['effect', 'alpha1', 'alpha2'].includes(key)) bytes.push(value);
      else if (key === 'channel') bytes.push(wireChannels.indexOf(value));
      else if (key !== 'centerX' && key !== 'centerY') pushDecimal(bytes, value, key === 'x' || key === 'y' ? 1000 : 100);
    }
    if (mask & wireDelayFlag) pushUnsigned(bytes, Math.round(layer.delay * 1000));
    if (mask & wireMotionFlag) bytes.push(hudMotions.findIndex(([name]) => name === layer.motion), Math.round(layer.motionTime * 10));
    if (mask & wireMotionOptionsFlag) {
      bytes.push(layer.motionStrength);
      pushUnsigned(bytes, Math.round(layer.motionFadeOut * 1000));
    }
    if (mask & wireMotionTimingFlag) {
      bytes.push(hudMotionEasings.findIndex(([id]) => id === layer.motionEasing));
      pushUnsigned(bytes, Math.round(layer.motionFadeIn * 10));
    }
    if (mask & wireMotionRateFlag) bytes.push(layer.motionRate);
    if (bytes.length > Math.floor(maxHudShareLength * 3 / 4)) throw new RangeError('HUD share link is too long');
  }
  const base64 = btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
  const fragment = sharePrefix + base64;
  if (fragment.length > maxHudShareLength) throw new RangeError('HUD share link is too long');
  return fragment;
}

function readV2Draft(bytes) {
  let offset = 0;
  const fail = () => { throw new RangeError('Invalid HUD share code'); };
  function byte() {
    if (offset >= bytes.length) fail();
    return bytes[offset++];
  }
  function take(length) {
    if (length > bytes.length - offset) fail();
    const out = bytes.subarray(offset, offset + length);
    offset += length;
    return out;
  }
  function unsigned(max) {
    let count = 0, shift = 0;
    for (;;) {
      const current = byte();
      count += (current & 127) << shift;
      if (count > max || shift > 21 || (shift && current === 0)) fail();
      if (!(current & 128)) return count;
      shift += 7;
    }
  }
  function decimal(factor, max) {
    const code = unsigned(max * factor + 1);
    let value = (code - 1) / factor;
    if (!code) {
      const raw = take(8);
      value = new DataView(raw.buffer, raw.byteOffset, raw.byteLength).getFloat64(0, true);
    }
    if (!Number.isFinite(value) || value < 0 || value > max) fail();
    return value;
  }
  const flags = unsigned(8191), position = flags & 3;
  const trigger = hudTriggers[flags >> 11];
  const interval = trigger === 'interval' ? unsigned(600) : undefined;
  if (interval !== undefined && interval < 5) fail();
  const resolution = position === 3 ? extraWireResolutions[unsigned(extraWireResolutions.length - 1)] : wireResolutions[position];
  const packing = unsigned(1023), zoom = wireZoom[(flags >> 2) & 3];
  const count = packing & 31, selectedIndex = packing >> 5;
  if (!resolution || !zoom || count > maxHudLayers || (count ? selectedIndex >= count : selectedIndex !== 0)) fail();
  const messages = [];
  for (let layerIndex = 0; layerIndex < count; layerIndex++) {
    const mask = unsigned(2 * wireMotionRateFlag - 1);
    if ((mask & (wireMotionOptionsFlag | wireMotionTimingFlag | wireMotionRateFlag)) && !(mask & wireMotionFlag)) fail();
    if ((mask & 65537) === 65537 || ((mask & wireMotionFlag) && (mask & 65537))) fail();
    const layer = v2Layer(mask & 1 ? 'dhud' : 'hud');
    if (mask & 65536) layer.sync = true;
    for (const [index, key] of wireFields.entries()) {
      if (!(mask & (2 << index))) continue;
      if (key === 'text') {
        layer.text = decoder.decode(take(unsigned(3600)));
        if (layer.text.length > 1200) fail();
      } else if (key === 'color' || key === 'effectColor') {
        const hex = Array.from(take(3), n => n.toString(16).padStart(2, '0')).join('');
        const upper = byte();
        if (upper > 63) fail();
        layer[key] = '#' + Array.from(hex, (char, i) => upper & (1 << i) ? char.toUpperCase() : char).join('');
      } else if (key === 'centerX' || key === 'centerY') layer[key] = !layer[key];
      else if (key === 'effect') {
        layer[key] = byte();
        if (layer[key] > 2) fail();
      } else if (key === 'alpha1' || key === 'alpha2') layer[key] = byte();
      else if (key === 'channel') {
        layer[key] = wireChannels[byte()];
        if (layer[key] == null) fail();
      } else layer[key] = key === 'x' || key === 'y' ? decimal(1000, 1) : decimal(100, 120);
    }
    if (mask & wireDelayFlag) {
      const ms = unsigned(120000);
      if (!ms) fail();
      layer.delay = ms / 1000;
    }
    if (mask & wireMotionFlag) {
      const index = byte(), duration = byte() / 10;
      if (!hudMotions[index] || !index || duration < minMotionTime || duration > maxMotionTime) fail();
      layer.motion = hudMotions[index][0];
      layer.motionTime = duration;
    }
    if (mask & wireMotionOptionsFlag) {
      const strength = byte(), fadeOutMs = unsigned(120000);
      if (strength > maxMotionStrength || (strength === defaultMotionStrength && !fadeOutMs)) fail();
      layer.motionStrength = strength;
      layer.motionFadeOut = fadeOutMs / 1000;
    }
    if (mask & wireMotionTimingFlag) {
      const easing = byte(), fadeInTenths = unsigned(1200);
      if (!hudMotionEasings[easing] || (!easing && !fadeInTenths)) fail();
      layer.motionEasing = hudMotionEasings[easing][0];
      layer.motionFadeIn = fadeInTenths / 10;
    }
    if (mask & wireMotionRateFlag) {
      layer.motionRate = byte();
      if (layer.motionRate <= defaultMotionRate || layer.motionRate > maxMotionRate) fail();
    }
    messages.push(layer);
  }
  if (offset !== bytes.length) fail();
  return { messages, selectedIndex, resolution, zoom,
    gridStep: wireGrid[(flags >> 5) & 3], showGrid: Boolean(flags & 16), stretch: Boolean(flags & 128),
    trigger, interval, fullPlugin: Boolean(flags & 256), broadcast: Boolean(flags & 512), scope: flags & 1024 ? 'selected' : 'all' };
}

function readLegacyShare(bytes) {
  const input = JSON.parse(decoder.decode(bytes));
  if (!Array.isArray(input?.messages) || input.messages.length > maxHudLayers
    || input.messages.some(item => !item || !['hud', 'dhud'].includes(item.type)
      || (item.text !== undefined && (typeof item.text !== 'string' || item.text.length > 1200)))) {
    throw new RangeError('Invalid legacy HUD link');
  }
  return input;
}

// Distinguish ordinary in-page anchors from recognizable but invalid share links.
export function readHudShareFragment(fragment) {
  if (!shareEnvelope.test(fragment)) return { kind: 'none' };
  const invalid = { kind: 'invalid' };
  const current = fragment.startsWith(sharePrefix);
  if ((!current && !fragment.startsWith(legacySharePrefix)) || fragment.length > maxHudShareLength) return invalid;
  const payload = fragment.slice((current ? sharePrefix : legacySharePrefix).length);
  if (!shareAlphabet.test(payload)) return invalid;
  try {
    const bytes = Uint8Array.from(atob(payload.replaceAll('-', '+').replaceAll('_', '/')), char => char.charCodeAt(0));
    return { kind: 'share', draft: normalizeHudDraft(current ? readV2Draft(bytes) : readLegacyShare(bytes)) };
  } catch {
    return invalid;
  }
}

const float = value => Number(value.toFixed(3)).toString().replace(/^(-?\d+)$/, '$1.0');
const rgb = hex => [1, 3, 5].map(offset => parseInt(hex.slice(offset, offset + 2), 16));

export function pawnText(text, type) {
  return limitText(text, type).replaceAll('^', '^^').replaceAll('"', '^"').replaceAll('\n', '^n');
}

export const hudDeliveryBoundary = '    // HUD Studio: message calls\n';
export const hudTimedBoundary = '    // HUD Studio: timed message\n';
const indentPawn = body => body.split('\n').map(line => line && '    ' + line).join('\n');
// Prior runtimes used literal ranges. Keep their exact spelling for strict
// import validation only; new exports use named Pawn constants below.
const legacyTaskIds = { layerBase: 8600, motionBase: 7500, stride: 33 };


export function generatePawn(messages, options) {
  return generatePawnProgram(messages, options, 'named');
}

// Import can recognize both earlier download templates without relaxing
// verification of the surrounding code. Only new exports use named IDs.
export function generateLegacyHudPawn(messages, options, scheduled = false) {
  return generatePawnProgram(messages, options, scheduled ? 'scheduled' : 'direct');
}

function frameMotionSupport(channels, entries, broadcast, hasEntrance) {
  const size = broadcast ? String(channels.length) : `${channels.length} * HUD_TASK_SLOT_STRIDE`;
  const cases = entries.flatMap((layer, index) => layer.motion === 'none' ? []
    : [`        case ${index + 1}: AdvanceHudLayer${index + 1}(motionData);`]).join('\n');
  return `const HUD_MOTION_SLOTS = ${size};
new g_HudMotion[HUD_MOTION_SLOTS][HudMotionState];
new bool:g_HudMotionPending;

StartHudMotion(slot, layer${broadcast ? '' : ', id'}${hasEntrance ? ', bool:entering' : ''})
{
    g_HudMotion[slot][MotionLayer] = layer;
${broadcast ? '' : '    g_HudMotion[slot][MotionUserid] = get_user_userid(id);\n    g_HudMotion[slot][MotionSlot] = id;\n'}    g_HudMotion[slot][MotionStart] = _:get_gametime();
${hasEntrance ? '    g_HudMotion[slot][MotionEntering] = entering;\n' : ''}    SendHudMotionFrame(g_HudMotion[slot]);
}

SendHudMotionFrame(motionData[])
{
    switch (motionData[MotionLayer])
    {
${cases}
    }
}

public OnHudMotionFrame()
{
    if (!g_HudMotionPending)
    {
        return FMRES_IGNORED;
    }

    new Float:now = get_gametime();
    g_HudMotionPending = false;
    for (new slot = 0; slot < HUD_MOTION_SLOTS; slot++)
    {
        if (!g_HudMotion[slot][MotionLayer])
        {
            continue;
        }

        // Send only the current position. Never catch up with a burst.
        if (now >= Float:g_HudMotion[slot][MotionNext])
        {
            SendHudMotionFrame(g_HudMotion[slot]);
        }
        else
        {
            g_HudMotionPending = true;
        }
    }

    return FMRES_IGNORED;
}

`;
}

function generatePawnProgram(messages, { full = false, broadcast = false, selectedId, trigger: rawTrigger, interval } = {}, format) {
  const legacy = format === 'direct';
  const namedTasks = format === 'named';
  const entries = messages.filter(message => selectedId == null || selectedId === message.id)
    .map(message => normalizeMessage(message, message.id))
    .filter(message => limitText(message.text, message.type).trim());
  const hasMotion = entries.some(({ motion }) => motion !== 'none');
  const frameMotion = namedTasks && entries.some(layer => layer.motionRate > defaultMotionRate);
  const timed = hasMotion || entries.some(({ delay }) => delay > 0) || (!legacy && (full || entries.length > 1));
  full ||= timed;
  const trigger = full ? normalizeHudTrigger(rawTrigger) : 'command';
  const sendAll = trigger === 'round' || trigger === 'interval' || (trigger === 'command' && broadcast);
  const target = sendAll ? '0' : 'id';
  const syncIds = entries.flatMap((message, index) => full && message.sync ? [index + 1] : []);
  const pairs = entries.map((message, index) => {
    const { type, color, effectColor, x, y, centerX, centerY, effect, fx, hold, fadeIn, fadeOut, channel, alpha1, alpha2, text } = message;
    if (message.motion !== 'none') {
      const entryFade = namedTasks && message.motionFadeIn > 0 ? 'fadeIn' : '0.0';
      const terminalFade = namedTasks && message.motionFadeOut > 0 ? 'fadeOut' : '0.0';
      return `set_hudmessage(${[...rgb(color), 'x', 'y', 0, '0.0', 'hold', entryFade, terminalFade, channel, alpha1].join(', ')});\nshow_hudmessage(${target}, "%s", "${pawnText(text, type)}");`;
    }
    const args = [...rgb(color), float(centerX ? -1 : x), float(centerY ? -1 : y), effect,
      float(fx), float(hold), float(fadeIn), float(fadeOut)];
    if (type === 'hud') {
      args.push(full && message.sync ? -1 : channel);
      if (effect === 1 || effect === 2 || alpha1 || alpha2) args.push(alpha1, '{' + [...rgb(effectColor), alpha2].join(', ') + '}');
    }
    const show = full && message.sync ? `ShowSyncHudMsg(${target}, g_HudSync${index + 1}` : `show_${type}message(${target}`;
    return `set_${type}message(${args.join(', ')});\n${show}, "%s", "${pawnText(text, type)}");`;
  });
  const body = pairs.join('\n\n');
  if (!body) return '';
  if (!full) return body + '\n';
  if (timed || trigger !== 'command' || syncIds.length) {
    const declarations = syncIds.map(index => `new g_HudSync${index};\n`).join('');
    const init = syncIds.map(index => `    g_HudSync${index} = CreateHudSyncObj();\n`).join('');
    const registration = {
      command: '    register_clcmd("say /hudpreview", "CommandHudPreview");\n',
      join: '',
      round: '    register_logevent("RoundStarted", 2, "1=Round_Start");\n',
      interval: `    set_task(${float(normalizeHudInterval(interval))}, "RepeatHudMessage", 0, "", 0, "b");\n`,
    }[trigger];
    const callback = {
      command: `CommandHudPreview(${sendAll ? '' : 'id'})`, join: 'client_putinserver(id)',
      round: 'RoundStarted()', interval: 'RepeatHudMessage()',
    }[trigger];
    if (timed) {
      const layerTask = index => `TASK_HUD_LAYER_${index + 1}`;
      const channelTask = channel => `TASK_HUD_MOTION_CHANNEL_${channel}`;
      const repeatTask = 'TASK_HUD_INTERVAL';
      const movingChannels = [...new Set(entries.filter(layer => layer.motion !== 'none').map(layer => layer.channel))].sort();
      const hasEntrance = namedTasks && entries.some(layer => layer.motionFadeIn > 0);
      const names = [...entries.map((_, index) => layerTask(index)), ...(frameMotion ? [] : movingChannels.map(channelTask)),
        ...(trigger === 'interval' ? [repeatTask] : [])];
      const taskStride = frameMotion && !sendAll
        ? '// Each task group reserves one ID for broadcast and one per player slot.\nconst HUD_TASK_SLOT_STRIDE = MAX_PLAYERS + 1;\n'
        : '';
      const taskDeclaration = !namedTasks ? '' : names.length === 1
        ? `${taskStride}const ${names[0]} = MAX_PLAYERS + 1;\n\n`
        : `// Each task group reserves one ID for broadcast and one per player slot.
const HUD_TASK_SLOT_STRIDE = MAX_PLAYERS + 1;
enum (+= HUD_TASK_SLOT_STRIDE)
{
    ${names[0]} = HUD_TASK_SLOT_STRIDE,
    ${names.slice(1).join(',\n    ')}
};

`;
      const taskFor = base => base + (sendAll ? '' : ' + id');
      const playerArgs = sendAll ? '' : ', player, sizeof player';
      const send = [];
      if (!sendAll) send.push('    new player[1];', '    player[0] = get_user_userid(id);');
      if (entries.some(({ delay }) => delay < .1 && (!legacy || delay > 0))) {
        send.push(legacy
          ? '    // AMX Mod X clamps nonzero set_task_ex delays below 0.1 seconds to 0.1.'
          : '    // AMX Mod X clamps set_task_ex delays below 0.1 seconds (including 0.0) to 0.1.');
      }
      // Schedule in timeline order; entries retain source order when delays tie.
      const schedule = entries.map(({ delay }, index) => ({ delay, index })).sort((a, b) => a.delay - b.delay);
      for (const { delay, index } of schedule) {
        const name = `HudLayer${index + 1}`;
        if (legacy && !delay) send.push(`    ${name}(${sendAll ? '' : 'id'});`);
        else if (namedTasks) {
          const taskId = taskFor(layerTask(index));
          if (entries[index].motion !== 'none') send.push(`    remove_task(${taskId});`);
          send.push(`    set_task_ex(${float(delay)}, "${name}", ${taskId}${playerArgs});`);
        } else if (entries[index].motion !== 'none') {
          const taskId = taskFor(legacyTaskIds.layerBase + index * legacyTaskIds.stride);
          send.push(`    remove_task(${taskId});`,
            `    set_task_ex(${float(delay)}, "${name}", ${taskId}${playerArgs});`);
        } else send.push(`    set_task_ex(${float(delay)}, "${name}"${sendAll ? '' : ', 0, player, sizeof player'});`);
      }
      const helpers = entries.map((layer, index) => {
        const scheduled = !legacy || layer.delay > 0;
        const name = `HudLayer${index + 1}`;
        const format = scheduled
          ? `public ${name}(${sendAll ? '' : 'const player[]'})`
          : `stock ${name}(${sendAll ? '' : 'id'})`;
        const resolve = scheduled && !sendAll
          ? '    new id = find_player_ex(FindPlayer_MatchUserId, player[0]);\n    if (!id || !is_user_connected(id))\n    {\n        return;\n    }\n\n'
          : '';
        if (layer.motion === 'none') {
          return `${format}\n{\n${resolve}${hudTimedBoundary}${indentPawn(pairs[index])}\n${hudTimedBoundary}}\n`;
        }
        const advance = `Advance${name}`;
        const entrance = namedTasks && layer.motionFadeIn > 0;
        // One active refresh chain per fixed HUD channel and recipient. A
        // new motion on that same channel replaces it, just as a send would.
        const taskId = taskFor(namedTasks ? channelTask(layer.channel) : legacyTaskIds.motionBase + (layer.channel - 1) * legacyTaskIds.stride);
        const channelIndex = movingChannels.indexOf(layer.channel);
        const frameSlot = sendAll ? String(channelIndex) : channelIndex ? `${channelIndex} * HUD_TASK_SLOT_STRIDE + id` : 'id';
        const start = frameMotion
          ? `    StartHudMotion(${frameSlot}, ${index + 1}${sendAll ? '' : ', id'}${hasEntrance ? ', ' + entrance : ''});`
          : `    new motionData[HudMotionState];
${sendAll ? '' : '    motionData[MotionUserid] = get_user_userid(id);\n    motionData[MotionSlot] = id;\n'}    motionData[MotionStart] = _:get_gametime();
    motionData[MotionTask] = ${taskId};
    remove_task(motionData[MotionTask]);
${entrance ? '    motionData[MotionEntering] = true;\n' : ''}    ${advance}(motionData);`;
        const invalidMotion = frameMotion ? '        motionData[MotionLayer] = 0;\n' : '';
        const continueMotion = frameMotion
          ? `        const Float:updatesPerSecond = ${float(layer.motionRate)};
        motionData[MotionNext] = _:(now + ${entrance ? '(entering ? fadeIn : 1.0 / updatesPerSecond)' : '1.0 / updatesPerSecond'});
        g_HudMotionPending = true;`
          : `        set_task_ex(${entrance ? 'entering ? fadeIn : HUD_MOTION_REFRESH_INTERVAL' : namedTasks ? 'HUD_MOTION_REFRESH_INTERVAL' : float(motionRefresh)}, "${advance}", motionData[MotionTask], motionData, HudMotionState);`;
        return `${format}
{
${resolve}${start}
}

public ${advance}(motionData[])
{
${sendAll ? '' : '    new id = motionData[MotionSlot];\n    if (!is_user_connected(id) || get_user_userid(id) != motionData[MotionUserid])\n    {\n' + invalidMotion + '        return;\n    }\n\n'}${frameMotion ? '    new Float:now = get_gametime();\n' : ''}${entrance ? `    new bool:entering = bool:motionData[MotionEntering];
    new Float:fadeIn = entering ? ${float(layer.motionFadeIn)} : 0.0;
    if (entering)
    {
        motionData[MotionStart] = _:(${frameMotion ? 'now' : 'get_gametime()'} + fadeIn);
        motionData[MotionEntering] = false;
    }
` : ''}    new Float:progress = floatclamp((${frameMotion ? 'now' : 'get_gametime()'} - Float:motionData[MotionStart]) / ${float(layer.motionTime)}, 0.0, 1.0);
${namedTasks ? pawnMotionEasing(layer) : ''}${pawnMotionCoordinates(layer, float)}
    new Float:hold = progress < 1.0 ? ${namedTasks ? 'HUD_MOTION_FRAME_HOLD' : '0.2'} : ${float(layer.hold)};
${namedTasks && layer.motionFadeOut > 0 ? `    new Float:fadeOut = progress < 1.0 ? 0.0 : ${float(layer.motionFadeOut)};\n` : ''}${indentPawn(pairs[index])}
    if (progress < 1.0)
    {
${continueMotion}
    }${frameMotion ? '\n    else\n    {\n        motionData[MotionLayer] = 0;\n    }' : ''}
}
`;

      }).join('\n');
      const motionSupport = hasMotion ? `${hudMotionMarker}
// Repeating a send is not a native HUD effect; timing follows server frames.
${namedTasks ? `${frameMotion ? '' : `const Float:HUD_MOTION_REFRESH_INTERVAL = ${float(motionRefresh)};\n`}const Float:HUD_MOTION_FRAME_HOLD = 0.2;

` : ''}enum _:HudMotionState
{
    MotionUserid,
    MotionSlot,
    MotionStart,
    ${frameMotion ? 'MotionLayer,\n    MotionNext' : 'MotionTask'}${hasEntrance ? ',\n    MotionEntering' : ''}
};

` : '';
      const frameSupport = frameMotion ? frameMotionSupport(movingChannels, entries, sendAll, hasEntrance) : '';
      const frameRegistration = frameMotion ? '    register_forward(FM_StartFrame, "OnHudMotionFrame");\n' : '';
      return `#include <amxmodx>
#include <amxmisc>
${frameMotion ? '#include <fakemeta>\n' : ''}
${taskDeclaration}${motionSupport}${frameSupport}// AMXX 1.8.2 does not support public arrays.
#if AMXX_VERSION_NUM > 182
public stock const PluginName[] = "HUD Preview";
public stock const PluginVersion[] = "1.0.0";
public stock const PluginAuthor[] = "HLDS.run Docs";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/";
public stock const PluginDescription[] = "Preview generated HUD and DHUD messages.";
#endif

${declarations ? declarations + '\n' : ''}public plugin_init()
{
${trigger === 'interval' ? `    set_task_ex(${float(normalizeHudInterval(interval))}, "RepeatHudMessage"${namedTasks ? ', ' + repeatTask : ''}, .flags = SetTask_Repeat);\n` : registration}${frameRegistration}${init}}

public ${callback}
{
${send.join('\n')}
${trigger === 'command' ? '    return PLUGIN_HANDLED;\n' : ''}}

${helpers}`;
    }
    return `#include <amxmodx>

// AMXX 1.8.2 does not support public arrays.
#if AMXX_VERSION_NUM > 182
public stock const PluginName[] = "HUD Preview";
public stock const PluginVersion[] = "1.0.0";
public stock const PluginAuthor[] = "HLDS.run Docs";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/";
public stock const PluginDescription[] = "Preview generated HUD and DHUD messages.";
#endif

${declarations ? declarations + '\n' : ''}public plugin_init()
{
${registration}${init}}

public ${callback}
{
${hudDeliveryBoundary}${indentPawn(body)}
${hudDeliveryBoundary}${trigger === 'command' ? '    return PLUGIN_HANDLED;\n' : ''}}
`;
  }
  return `#include <amxmodx>

// AMXX 1.8.2 does not support public arrays.
#if AMXX_VERSION_NUM > 182
public stock const PluginName[] = "HUD Preview";
public stock const PluginVersion[] = "1.0.0";
public stock const PluginAuthor[] = "HLDS.run Docs";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/";
public stock const PluginDescription[] = "Preview generated HUD and DHUD messages.";
#endif

public plugin_init()
{
    register_clcmd("say /hudpreview", "CommandHudPreview");
}

public CommandHudPreview(${broadcast ? '' : 'id'})
{
${indentPawn(body)}
    return PLUGIN_HANDLED;
}
`;
}

export function snapPosition(value, step = 0) {
  const coordinate = bounded(value, 0, 1);
  const snapped = gridSteps.includes(step) ? Math.round((coordinate + 1e-10) / step) * step : coordinate;
  return Math.round(bounded(snapped, 0, 1) * 1000) / 1000;
}

export function previewDuration(message) {
  if (message.motion && message.motion !== 'none') return normalizeMotionFadeIn(message.motionFadeIn) + normalizeMotionTime(message.motionTime) + message.hold + normalizeMotionFadeOut(message.motionFadeOut);
  const steps = message.effect === 2 ? Array.from(limitText(message.text, message.type)).length : 1;
  return message.fadeIn * steps + message.hold + message.fadeOut;
}

/** Absolute endpoint on the shared preview timeline. */
export function previewEnd(message) {
  return normalizeHudDelay(message.delay) + previewDuration(message);
}

/** Classify temporal intersection; callers check geometry separately. */
export function hudOverlapKind(a, b) {
  function window(layer) {
    const message = normalizeMessage(layer, layer.id);
    const text = limitText(message.text, message.type);
    if (!text.trim()) return null;
    const { delay, motion, motionTime, effect, fadeIn, hold, fadeOut, motionFadeIn = 0, motionFadeOut } = message;
    if (motion !== 'none') {
      const holdStart = delay + motionFadeIn + motionTime, holdEnd = holdStart + hold;
      return { start: delay, end: holdEnd + motionFadeOut, holdStart, holdEnd };
    }
    const holdStart = delay + fadeIn * (effect === 2 ? Array.from(text).length : 1);
    const holdEnd = holdStart + hold;
    return {
      start: delay + (effect === 2 ? fadeIn : 0),
      end: holdEnd + fadeOut,
      holdStart, holdEnd,
    };
  }
  const left = window(a), right = window(b);
  const overlaps = (aStart, aEnd, bStart, bEnd) => Math.min(aEnd, bEnd) - Math.max(aStart, bStart) > 1e-8;
  if (!left || !right || !overlaps(left.start, left.end, right.start, right.end)) return null;
  return overlaps(left.holdStart, left.holdEnd, right.holdStart, right.holdEnd) ? 'hold' : 'transition';
}

/** Timing controls from the Valve/GoldSrc message renderer. Only the classic
 * typewriter has a separately timed color transition, measured per glyph. */
export function hudTimelinePhases(layer) {
  if (!layer) return [];
  const message = normalizeMessage(layer, layer.id);
  const { type, effect, text, delay, motion, motionTime, motionFadeIn = 0, motionFadeOut, fadeIn, hold, fadeOut, fx } = message;
  if (motion !== 'none') {
    const travelStart = delay + motionFadeIn, arrival = travelStart + motionTime, fade = arrival + hold;
    const phases = [
      { key: 'motionTime', name: 'Motion ends', icon: 'move', start: travelStart, end: arrival, multiplier: 1 },
      { key: 'hold', name: motionFadeOut > 0 ? 'Fade out starts' : 'Message ends', icon: motionFadeOut > 0 ? 'sunset' : 'stop', start: arrival, end: fade, multiplier: 1 },
    ];
    if (motionFadeIn > 0) phases.unshift({ key: 'motionFadeIn', name: 'Initial fade in ends', icon: 'sunrise', start: delay, end: travelStart, multiplier: 1 });
    if (motionFadeOut > 0) phases.push({ key: 'motionFadeOut', name: 'Message ends', icon: 'stop', start: fade, end: fade + motionFadeOut, multiplier: 1 });
    return phases;
  }
  const typewriter = effect === 2;
  const glyphs = Array.from(limitText(text, type)).length;
  const multiplier = typewriter ? glyphs : 1;
  const entry = delay + fadeIn * multiplier, fade = entry + hold, end = fade + fadeOut;
  const phases = [
    { key: 'fadeIn', name: typewriter ? 'Reveal ends' : 'Fade in ends', icon: typewriter ? 'type' : 'sunrise', start: delay, end: entry, multiplier },
    { key: 'hold', name: 'Fade out starts', icon: 'sunset', start: entry, end: fade, multiplier: 1 },
    { key: 'fadeOut', name: 'Message ends', icon: 'stop', start: fade, end, multiplier: 1 },
  ];
  if (typewriter && type === 'hud' && glyphs) {
    phases.push({ key: 'fx', name: 'First letter blend ends', icon: 'blend',
      start: delay + fadeIn, end: delay + fadeIn + fx, multiplier: 1, visibleEnd: fade });
  }
  return phases;
}

export function previewFrame(message, elapsed) {
  const { type, text, effect, fadeIn, hold, fadeOut } = message;
  const chars = Array.from(limitText(text, type));
  if (elapsed == null) return { text: chars.join(''), opacity: 1 };
  elapsed -= normalizeHudDelay(message.delay);
  if (elapsed < 0) return { text: chars.join(''), opacity: 0 };
  if (message.motion && message.motion !== 'none') {
    const end = previewDuration(message), fade = normalizeMotionFadeOut(message.motionFadeOut);
    const opacity = elapsed + 1e-9 >= end ? 0 : fade > 0 ? bounded((end - elapsed) / fade, 0, 1) : 1;
    const entry = normalizeMotionFadeIn(message.motionFadeIn);
    return { text: chars.join(''), opacity: opacity * (entry > 0 ? bounded(elapsed / entry, 0, 1) : 1) };
  }
  const entry = effect === 2 ? fadeIn * chars.length : fadeIn;
  const end = entry + hold + fadeOut;
  if (elapsed + 1e-9 >= end) return { text: chars.join(''), opacity: 0 };
  const endFade = fadeOut > 0 ? bounded((end - elapsed) / fadeOut, 0, 1) : 1;
  const startFade = effect !== 2 && fadeIn > 0 ? bounded(elapsed / fadeIn, 0, 1) : 1;
  return {
    text: chars.join(''),
    visible: effect === 2 ? Math.min(chars.length, fadeIn > 0 ? Math.floor((elapsed + 1e-9) / fadeIn) : chars.length) : undefined,
    opacity: startFade * endFade,
    flicker: effect === 1 && Math.floor(elapsed * 12) % 7 === 0,
  };
}


function mix(from, to, ratio) {
  const values = from.map((value, index) => Math.round(value + (to[index] - value) * ratio));
  return '#' + values.map(value => value.toString(16).padStart(2, '0')).join('');
}

/**
 * Approximates the classic message renderer's two-color typewriter. Hidden
 * glyphs still participate in text layout so moving baselines don't fake motion.
 * DHUD has a single color; old and replacement clients differ on UTF-8 timing.
 */
export function hudPreviewParts(message, elapsed) {
  const { text, visible, flicker } = message.frame;
  const { type, effect, color, effectColor, fadeIn, hold, fx } = message;
  const local = elapsed == null ? null : elapsed - normalizeHudDelay(message.delay);
  if (local != null && local < 0) return { visible: [], hidden: text };
  if (visible === undefined) {
    return { visible: [{ text, color: type === 'hud' && flicker ? effectColor : color }], hidden: '' };
  }
  const glyphs = Array.from(text);
  const primary = rgb(color);
  const secondary = rgb(effectColor);
  const fading = local > fadeIn * glyphs.length + hold;
  const parts = [];
  for (let i = 0; i < visible; i++) {
    const age = Math.max(0, local - fadeIn * (i + 1));
    const tint = type === 'hud' && effect === 2 && fx > 0 && age < fx && !fading
      ? mix(secondary, primary, age / fx) : color;
    const tail = parts.at(-1);
    if (tail?.color === tint) tail.text += glyphs[i];
    else parts.push({ text: glyphs[i], color: tint });
  }
  return { visible: parts, hidden: glyphs.slice(visible).join('') };
}
