const radians = degrees => degrees * Math.PI / 180;
const wrapYaw = degrees => ((degrees % 360) + 360) % 360;
const clean = n => Math.abs(n) < 0.00001 ? 0 : n;

export const plot = ([x, y], radius = 72) => [120 + x * radius, 105 - y * radius];
export const unit = degrees => [clean(Math.cos(radians(degrees))), clean(Math.sin(radians(degrees)))];

export function yawReadout(current, target) {
  const raw = target - current;
  const shortest = wrapYaw(raw + 180) - 180;
  const from = plot(unit(current), 49);
  const to = plot(unit(current + shortest), 49);
  return {
    raw,
    wrapped: wrapYaw(target),
    shortest,
    radians: radians(target).toFixed(3),
    turn: shortest === 0 ? 'No turn' : shortest === -180 ? 'Clockwise (half-turn tie)' :
      shortest > 0 ? 'Counterclockwise' : 'Clockwise',
    arc: shortest === 0 ? '' : `M ${from.join(' ')} A 49 49 0 0 ${shortest > 0 ? 0 : 1} ${to.join(' ')}`,
  };
}

export function forwardReadout(yaw, pitch) {
  const [cosYaw, sinYaw] = unit(yaw);
  const [horizontal, sinPitch] = unit(pitch);
  const x = clean(horizontal * cosYaw);
  const y = clean(horizontal * sinYaw);
  const z = clean(-sinPitch);
  return { top: [x, y], side: [horizontal, z], vector: [x, y, z].map(n => (Math.abs(n) < 0.0005 ? 0 : n).toFixed(3)).join(', ') };
}

export const degrees = value => `${value < 0 ? '−' : ''}${Math.abs(value)}°`;
export const signed = value => value > 0 ? `+${degrees(value)}` : degrees(value);
