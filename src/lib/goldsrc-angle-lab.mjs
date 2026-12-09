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

// Fixed cameras, not body-relative views. The columns and rows select two
// world axes; preserving the components also preserves foreshortening.
export const playerViews = [
  { id: 'front', title: 'Front · YZ', camera: 'Seen from +X', horizontal: 1, vertical: 2, axes: ['Y', 'Z'] },
  { id: 'side', title: 'Side · XZ', camera: 'Seen from −Y', horizontal: 0, vertical: 2, axes: ['X', 'Z'] },
  { id: 'top', title: 'Top · XY', camera: 'Seen from +Z', horizontal: 0, vertical: 1, axes: ['X', 'Y'] },
];

export const projectView = (point, { horizontal, vertical }) => [point[horizontal], point[vertical]];
export const playerPoint = point => plot(point, 66);
const pathPoint = point => point.join(' ');
const vecText = n => (Math.abs(n) < 0.0005 ? 0 : n).toFixed(3);
export const projectionReadout = ([h, v]) => h === 0 && v === 0
  ? 'No length in this plane' : `(${vecText(h)}, ${vecText(v)})`;

export function playerViewReadout(yaw, pitch) {
  const { top: [x, y], side: [, z] } = forwardReadout(yaw, pitch);
  const direction = [x, y, z];
  const [cosYaw, sinYaw] = unit(yaw);
  // Rigid upright body. The head's face point and the sight ray use the
  // true look vector, while limbs turn with the horizontal body heading.
  const bodyPoint = (along, across, height) => [
    along * cosYaw - across * sinYaw, along * sinYaw + across * cosYaw, height,
  ];
  const joints = [
    [[0, 0, -.20], [0, 0, -.56]],
    [[0, -.21, -.27], [0, .21, -.27]],
    [[0, -.21, -.27], [.08, -.29, -.44], [.20, -.24, -.55]],
    [[0, .21, -.27], [-.07, .28, -.44], [.05, .24, -.60]],
    [[0, -.12, -.54], [0, .12, -.54]],
    [[0, -.12, -.54], [.16, -.12, -.77], [.09, -.12, -1.02], [.22, -.12, -1.02]],
    [[0, .12, -.54], [-.12, .12, -.77], [-.23, .12, -1.02], [-.10, .12, -1.02]],
  ];
  return playerViews.map(view => {
    const projection = projectView(direction, view);
    const zero = projection.every(n => n === 0);
    const [tipX, tipY] = playerPoint(projection);
    const angle = Math.atan2(105 - tipY, tipX - 120);
    const headSize = Math.min(7, Math.hypot(tipX - 120, tipY - 105) / 2);
    const headWing = sign => pathPoint([
      tipX - headSize * Math.cos(angle + sign * .52),
      tipY + headSize * Math.sin(angle + sign * .52),
    ]);
    const limb = joints.map(points => points.map((p, index) =>
      (index === 0 ? 'M ' : 'L ') + pathPoint(playerPoint(projectView(bodyPoint(...p), view)))
    ).join(' ')).join(' ');
    const [faceX, faceY] = playerPoint(projectView(direction.map(n => n * .15), view));
    return {
      ...view, projection, zero, tipX, tipY, faceX, faceY, limb,
      arrow: `M 120 105 L ${tipX} ${tipY} M ${headWing(-1)} L ${tipX} ${tipY} L ${headWing(1)}`,
      readout: projectionReadout(projection),
    };
  });
}
