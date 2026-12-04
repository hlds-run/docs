import { hudMotionPosition, motionStep, normalizeMotionFadeIn } from './hud-motion.mjs';

export const hudTrailLifetime = 1;
const trailSampleCount = 8;
const epsilon = 1e-8;

export function isPreviewTrailLayer(layer) {
  return layer.type === 'hud' && layer.motion && layer.motion !== 'none'
    && layer.motionStrength > 0 && layer.text.trim().length > 0;
}

/** Convert the layout origin to the rendered marker's edge-clamped position. */
export function hudMarkerAnchor(point, markerFraction) {
  return {
    x: Math.min(point.x, 1 - markerFraction.x),
    y: Math.min(point.y, 1 - markerFraction.y),
  };
}

export function buildHudPreviewTrail(layer, markerFraction = { x: 0, y: 0 }) {
  if (!isPreviewTrailLayer(layer)) return null;
  const start = layer.delay + normalizeMotionFadeIn(layer.motionFadeIn);
  const end = start + layer.motionTime;
  const refresh = motionStep(layer);
  const count = Math.ceil(layer.motionTime / refresh - epsilon);
  const position = time => hudMarkerAnchor(hudMotionPosition(layer, time), markerFraction);
  let from = position(start);
  const segments = [];
  for (let step = 1; step <= count; step++) {
    // Match engine preview samples but include an exact terminal hop even off-grid.
    const time = step === count ? end : start + step * refresh;
    const to = position(time);
    if (Math.abs(to.x - from.x) > epsilon || Math.abs(to.y - from.y) > epsilon) {
      segments.push({ step, time, from, to });
      from = to;
    }
  }
  const last = segments.at(-1);
  return last ? { segments, end, refresh, fadeEnd: Math.min(last.time + refresh, end) + hudTrailLifetime } : null;
}

/** Pure timeline state: pauses freeze the path and seeking never needs frame history. */
export function hudPreviewTrail(plan, time) {
  if (!plan || time == null || time >= plan.fadeEnd - epsilon) return [];
  let start = 0, end = plan.segments.length;
  while (start < end) {
    const mid = (start + end) >>> 1;
    if (plan.segments[mid].time <= time + epsilon) start = mid + 1;
    else end = mid;
  }
  const last = start - 1;
  if (last < 0) return [];
  const first = Math.max(0, last - trailSampleCount + 1);
  // One sample interval makes movement steps continuous at full strength;
  // a coordinate plateau starts fading without waiting for the configured end.
  const fadeStart = Math.min(plan.segments[last].time + plan.refresh, plan.end);
  const fading = Math.max(0, time - fadeStart) / hudTrailLifetime;
  if (fading >= 1 - epsilon) return [];
  const opacity = 1 - fading * fading * (3 - 2 * fading);
  return plan.segments.slice(first, last + 1).map((segment, index) => {
    const taper = .22 + .78 * (index + 1) / (last - first + 1);
    return { ...segment, opacity: .46 * taper * opacity };
  });
}
