const originalMotions = [
  ['slide', 'Horizontal slide'], ['rise', 'Bottom-to-top rise'],
  ['diagonal', 'Diagonal slide'], ['spiral', 'Spiral inward'],
];

const newMotionGroups = [
  ['Corner peeks & entrances', [
    ['peek-right', 'Bottom-right corner peek', 'peek', 'bottomRight'],
    ['peek-left', 'Bottom-left corner peek', 'peek', 'bottomLeft'],
    ['enter-left', 'Ease in from left', 'ease', 'left'],
    ['enter-right', 'Ease in from right', 'ease', 'right'],
    ['enter-top', 'Ease in from top', 'ease', 'top'],
    ['enter-bottom', 'Ease in from bottom', 'ease', 'bottom'],
    ['enter-top-left', 'Ease in from top left', 'ease', 'topLeft'],
    ['enter-top-right', 'Ease in from top right', 'ease', 'topRight'],
  ]],
  ['Bounces & springs', [
    ['bounce-left', 'Bounce from left', 'bounce', 'left'],
    ['bounce-right', 'Bounce from right', 'bounce', 'right'],
    ['bounce-top', 'Bounce from top', 'bounce', 'top'],
    ['bounce-bottom', 'Bounce from bottom', 'bounce', 'bottom'],
    ['spring-left', 'Spring from left', 'spring', 'left'],
    ['spring-right', 'Spring from right', 'spring', 'right'],
  ]],
  ['Arcs & loops', [
    ['arc', 'Upper arc', 'arc', 'left'],
    ['wave', 'Sine wave', 'wave', 'left'],
    ['zigzag', 'Zigzag', 'zigzag', 'left'],
    ['orbit-clockwise', 'Clockwise orbit', 'orbit', 1],
    ['orbit-counterclockwise', 'Counterclockwise orbit', 'orbit', -1],
  ]],
];
export const hudMotionGroups = [
  ['Classic', originalMotions],
  ...newMotionGroups.map(([group, entries]) => [group, entries.map(([name, label]) => [name, label])]),
];
// Indexes are written as one byte in share links. Keep existing entries in
// place and append new ones; the UI grouping is not a sortable wire format.
export const hudMotions = Object.freeze([
  ['none', 'None'], ...originalMotions,
  ...newMotionGroups.flatMap(([, entries]) => entries.map(([name, label]) => [name, label])),
]);
const motionProfiles = new Map(newMotionGroups.flatMap(([, entries]) =>
  entries.map(([name, , curve, start]) => [name, { curve, start }])));
const entryPositions = {
  left: [.02, null], right: [.98, null], top: [null, .02], bottom: [null, .98],
  topLeft: [.02, .02], topRight: [.98, .02], bottomLeft: [.02, .98], bottomRight: [.98, .98],
};
export const defaultMotionTime = 1.5;
export const minMotionTime = .3;
export const maxMotionTime = 8;
export const defaultMotionRate = 10;
export const maxMotionRate = 100;
export const motionRefresh = 1 / defaultMotionRate;
export function normalizeMotionRate(value) {
  const hz = value === '' || value == null ? NaN : Number(value);
  return Number.isFinite(hz) ? Math.round(clamp(hz, defaultMotionRate, maxMotionRate)) : defaultMotionRate;
}
export const motionStep = layer => 1 / normalizeMotionRate(layer.motionRate);
export const defaultMotionStrength = 100;
export const maxMotionStrength = 150;
export function motionStrengthLabel(motion) {
  const curve = motionProfiles.get(motion)?.curve;
  if (curve === 'bounce') return 'Bounce strength';
  if (curve === 'spring') return 'Spring strength';
  if (motion === 'spiral' || ['orbit', 'arc', 'wave', 'zigzag'].includes(curve)) return 'Path amplitude';
  return 'Travel range';
}
export function normalizeMotionStrength(value) {
  const number = value == null || value === '' ? NaN : Number(value);
  return Number.isFinite(number) ? Math.round(clamp(number, 0, maxMotionStrength)) : defaultMotionStrength;
}
export function normalizeMotionFadeOut(value) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.round(clamp(number, 0, 120) * 1000) / 1000 : 0;
}

export const hudMotionMarker = '// HUD Studio: position motion (edit in the visual editor)';
const spiralRadius = .22;
const spiralTurns = 12.566; // Two turns, equal on the preview and Pawn paths.
const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

export const normalizeHudMotion = value => hudMotions.some(([name]) => name === value) ? value : 'none';
export function normalizeMotionTime(value) {
  const num = value === '' || value == null ? NaN : Number(value);
  return Number.isFinite(num) ? Math.round(clamp(num, minMotionTime, maxMotionTime) * 10) / 10 : defaultMotionTime;
}

function fromCoordinates({ motion, x, y }) {
  const fromX = x > .05 ? .02 : .96;
  const fromY = y < .9 ? .94 : .99;
  return { x: motion === 'rise' ? x : fromX, y: motion === 'slide' ? y : fromY };
}

// These operators run the same fixed formulas as numbers in the preview and
// emit equivalent Pawn expressions on export. No project values become code.
const previewMath = {
  add: (a, b) => a + b, sub: (a, b) => a - b, mul: (a, b) => a * b, div: (a, b) => a / b,
  sin: Math.sin, cos: Math.cos, abs: Math.abs, floor: Math.floor,
  less: (a, b, yes, no) => a < b ? yes : no, local: (_name, value) => value,
};
function pawnMath(lines) {
  const num = value => {
    if (typeof value === 'string') return value;
    const rounded = Number(value.toFixed(7));
    return Number.isInteger(rounded) ? `${rounded}.0` : String(rounded);
  };
  const op = symbol => (a, b) => `(${num(a)} ${symbol} ${num(b)})`;
  return {
    add: op('+'), sub: op('-'), mul: op('*'), div: op('/'),
    sin: value => `floatsin(${num(value)})`, cos: value => `floatcos(${num(value)})`,
    abs: value => `floatabs(${num(value)})`,
    floor: value => `float(floatround(${num(value)}, floatround_floor))`,
    less: (a, b, yes, no) => `(${num(a)} < ${num(b)} ? ${num(yes)} : ${num(no)})`,
    local(name, value) { lines.push(`        new Float:${name} = ${num(value)};`); return name; },
    num,
  };
}
function profilePosition({ curve, start }, { x, y }, progress, strength, math) {
  const { add, sub, mul, div, sin, cos, abs, floor, less, local } = math;
  const square = n => mul(n, n);
  const oneLess = n => sub(1, n);
  const ease = n => mul(square(n), sub(3, mul(2, n)));
  const lerp = (a, b, t) => a == null ? b : add(a, mul(sub(b, a), t));
  const range = (anchor, point) => strength === 1 ? point : add(anchor, mul(sub(point, anchor), strength));
  // Keep the same decimal constants for both the JS and Pawn paths.
  const pi = 3.141593;
  if (curve === 'orbit') {
    const radius = local('radius', mul(.18 * strength, sin(mul(pi, progress))));
    const phase = local('phase', mul(6.283186, progress));
    return {
      x: add(x, mul(radius, cos(phase))),
      y: add(y, mul(mul(start, radius), sin(phase))),
    };
  }
  const [fromX, fromY] = entryPositions[start];
  if (curve === 'peek') {
    // Let the rise lead the lateral movement, without sending negative
    // coordinates that GoldSrc would interpret as a centering sentinel.
    const blend = local('blend', ease(progress));
    return { x: range(x, lerp(fromX, x, square(blend))), y: range(y, lerp(fromY, y, blend)) };
  }
  if (curve === 'bounce') {
    const bounce = (offset, height) => add(height, mul(7.5625, square(sub(progress, div(offset, 2.75)))));
    const rebound = local('rebound', less(progress, div(2, 2.75), bounce(1.5, .75),
      less(progress, div(2.5, 2.75), bounce(2.25, .9375), bounce(2.625, .984375))));
    const blend = local('blend', less(progress, div(1, 2.75), bounce(0, 0), range(1, rebound)));
    return { x: lerp(fromX, x, blend), y: lerp(fromY, y, blend) };
  }
  if (curve === 'spring') {
    const t = local('delta', sub(progress, 1));
    const overshoot = Math.round(170 * strength) / 100;
    const blend = local('blend', add(1, mul(square(t), add(mul(1 + overshoot, t), overshoot))));
    return { x: lerp(fromX, x, blend), y: lerp(fromY, y, blend) };
  }
  if (curve === 'ease') {
    const blend = local('blend', ease(progress));
    return {
      x: fromX == null ? x : range(x, lerp(fromX, x, blend)),
      y: fromY == null ? y : range(y, lerp(fromY, y, blend)),
    };
  }
  let offset = 0;
  if (curve === 'arc') offset = mul(-.22, sin(mul(pi, progress)));
  if (curve === 'wave') offset = mul(.13, mul(sin(mul(12.566372, progress)), oneLess(progress)));
  if (curve === 'zigzag') {
    const cycle = local('cycle', mul(3, progress));
    const peak = sub(1, mul(4, abs(sub(sub(cycle, floor(cycle)), .5))));
    offset = mul(.56, mul(mul(progress, oneLess(progress)), peak));
  }
  return {
    x: lerp(fromX, x, ease(progress)),
    y: add(y, mul(offset, strength)),
  };
}

// Keep preset-specific geometry and optional travel timing independent.
export const hudMotionEasings = Object.freeze([
  ['linear', 'Preset timing (no extra easing)'], ['ease-in', 'Ease in'],
  ['ease-out', 'Ease out'], ['ease-in-out', 'Ease in and out'],
]);
export const normalizeMotionEasing = value => hudMotionEasings.some(([id]) => id === value) ? value : 'linear';
export const normalizeMotionFadeIn = value => clamp(Math.round((Number(value) || 0) * 10) / 10, 0, 120);
const easingFormulas = {
  'ease-in': 't * t',
  'ease-out': '1.0 - (1.0 - t) * (1.0 - t)',
  'ease-in-out': 't * t * (3.0 - 2.0 * t)',
};

function easeTravel(progress, easing) {
  if (easing === 'ease-in') return progress * progress;
  if (easing === 'ease-out') return 1 - (1 - progress) ** 2;
  if (easing === 'ease-in-out') return progress * progress * (3 - 2 * progress);
  return progress;
}

export function pawnMotionEasing(layer) {
  const formula = easingFormulas[normalizeMotionEasing(layer.motionEasing)];
  return formula ? `    progress = ${formula.replaceAll('t', 'progress')};\n` : '';
}

/** A moving layer uses absolute left/top coordinates, never the centering sentinel. */
export function hudMotionPosition(layer, elapsed) {
  if (layer.motion === 'none' || !layer.motion || elapsed == null) return { x: layer.x, y: layer.y };
  const time = Math.max(0, elapsed - layer.delay - normalizeMotionFadeIn(layer.motionFadeIn));
  if (time + 1e-8 >= layer.motionTime) return { x: layer.x, y: layer.y };
  const step = motionStep(layer);
  const progress = easeTravel(clamp(Math.floor((time + 1e-8) / step) * step / layer.motionTime, 0, 1), layer.motionEasing);
  const strength = normalizeMotionStrength(layer.motionStrength) / 100;
  const profile = motionProfiles.get(layer.motion);
  if (profile) {
    const point = profilePosition(profile, layer, progress, strength, previewMath);
    return { x: clamp(point.x, 0, 1), y: clamp(point.y, 0, 1) };
  }
  if (layer.motion === 'spiral') {
    const radius = spiralRadius * strength * (1 - progress);
    return {
      x: clamp(layer.x + radius * Math.cos(progress * spiralTurns), 0, 1),
      y: clamp(layer.y + radius * Math.sin(progress * spiralTurns), 0, 1),
    };
  }
  const start = fromCoordinates(layer);
  const convert = (from, to) => strength === 1
    ? from + (to - from) * progress
    : clamp(to + (from - to) * strength * (1 - progress), 0, 1);
  return { x: convert(start.x, layer.x), y: convert(start.y, layer.y) };
}

export function pawnMotionCoordinates(layer, float) {
  const x = float(layer.x), y = float(layer.y);
  const strength = normalizeMotionStrength(layer.motionStrength) / 100;
  const profile = motionProfiles.get(layer.motion);
  if (profile) {
    const lines = [`    new Float:x = ${x}, Float:y = ${y};`, '    if (progress < 1.0)', '    {'];
    const math = pawnMath(lines);
    const point = profilePosition(profile, { x, y }, 'progress', strength, math);
    lines.push(`        x = floatclamp(${math.num(point.x)}, 0.0, 1.0);`);
    lines.push(`        y = floatclamp(${math.num(point.y)}, 0.0, 1.0);`, '    }');
    return lines.join('\n');
  }
  if (layer.motion === 'spiral') {
    return [
      `    new Float:phase = progress * ${float(spiralTurns)}, Float:radius = ${String(spiralRadius)}${strength === 1 ? '' : ' * ' + float(strength)} * (1.0 - progress);`,
      `    new Float:x = floatclamp(${x} + radius * floatcos(phase), 0.0, 1.0);`,
      `    new Float:y = floatclamp(${y} + radius * floatsin(phase), 0.0, 1.0);`,
    ].join('\n');
  }
  const start = fromCoordinates(layer);
  const formula = (from, to) => from === to ? float(to) : strength === 1
    ? `${float(from)} + (${float(to)} - ${float(from)}) * progress`
    : `floatclamp(${float(to)} + (${float(from)} - ${float(to)}) * ${float(strength)} * (1.0 - progress), 0.0, 1.0)`;
  return [
    `    new Float:x = ${formula(start.x, layer.x)};`,
    `    new Float:y = ${formula(start.y, layer.y)};`,
  ].join('\n');
}
