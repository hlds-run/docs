export const hudMotions = Object.freeze([
  ['none', 'None'], ['slide', 'Horizontal slide'], ['rise', 'Bottom-to-top rise'],
  ['diagonal', 'Diagonal slide'], ['spiral', 'Spiral inward'],
]);
export const defaultMotionTime = 1.5;
export const minMotionTime = .3;
export const maxMotionTime = 8;
export const motionRefresh = .1;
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

/** A moving layer uses absolute left/top coordinates, never the centering sentinel. */
export function hudMotionPosition(layer, elapsed) {
  if (layer.motion === 'none' || !layer.motion || elapsed == null) return { x: layer.x, y: layer.y };
  const time = Math.max(0, elapsed - layer.delay);
  if (time + 1e-8 >= layer.motionTime) return { x: layer.x, y: layer.y };
  const progress = clamp(Math.floor((time + 1e-8) / motionRefresh) * motionRefresh / layer.motionTime, 0, 1);
  if (layer.motion === 'spiral') {
    const radius = spiralRadius * (1 - progress);
    return {
      x: clamp(layer.x + radius * Math.cos(progress * spiralTurns), 0, 1),
      y: clamp(layer.y + radius * Math.sin(progress * spiralTurns), 0, 1),
    };
  }
  const start = fromCoordinates(layer);
  return { x: start.x + (layer.x - start.x) * progress, y: start.y + (layer.y - start.y) * progress };
}

export function pawnMotionCoordinates(layer, float) {
  const x = float(layer.x), y = float(layer.y);
  if (layer.motion === 'spiral') {
    return [
      `    new Float:phase = progress * ${float(spiralTurns)}, Float:radius = ${float(spiralRadius)} * (1.0 - progress);`,
      `    new Float:x = floatclamp(${x} + radius * floatcos(phase), 0.0, 1.0);`,
      `    new Float:y = floatclamp(${y} + radius * floatsin(phase), 0.0, 1.0);`,
    ].join('\n');
  }
  const start = fromCoordinates(layer);
  const formula = (from, to) => from === to ? float(to) : `${float(from)} + (${float(to)} - ${float(from)}) * progress`;
  return [
    `    new Float:x = ${formula(start.x, layer.x)};`,
    `    new Float:y = ${formula(start.y, layer.y)};`,
  ].join('\n');
}
