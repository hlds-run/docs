import { add, length, mul, sub, validBounds, vec3 } from './render-math.mjs';

export const STUDIO_CAMERA_SOURCES = ['auto', 'outside', 'modelEye', 'viewmodelOrigin'];

/**
 * Initial first-person placement in Studio units. Both the model file name and geometry are
 * needed to infer an authored-at-origin viewmodel. Direction is derived from the bounds or
 * current orbit heading, since arbitrary models need not share a forward axis.
 */
export function resolveStudioFirstPerson({
  modelEye, filename, source = 'auto', bounds, aim, radius, yaw, pitch, distance,
}) {
  const scale = Number.isFinite(radius) && radius > 0 ? radius : 1;
  const center = vec3(aim) ? Array.from(aim).slice(0, 3) : [0, 0, 0];
  const heading = Number.isFinite(yaw) ? yaw : 0;
  const elevation = Number.isFinite(pitch) ? pitch : 0;
  const orbitDistance = Number.isFinite(distance) ? Math.max(distance, scale * 1.15) : scale * 3;
  const orbitOutward = [Math.cos(heading) * Math.cos(elevation),
    Math.sin(heading) * Math.cos(elevation), Math.sin(elevation)];
  const outside = () => ({
    source: 'outside', eye: add(center, mul(orbitOutward, orbitDistance)), yaw: heading, pitch: elevation,
  });

  if (source === 'outside') return outside();

  if ((source === 'auto' || source === 'modelEye') && vec3(modelEye)) {
    const eye = Array.from(modelEye).slice(0, 3);
    const offset = sub(eye, center);
    const centerDistance = length(offset);
    const deepInside = validBounds(bounds) && eye.every((coordinate, axis) => {
      const margin = (bounds.max[axis] - bounds.min[axis]) * .18;
      return coordinate > bounds.min[axis] + margin && coordinate < bounds.max[axis] - margin;
    });
    // GoldSrc headers often leave the field exactly zero. Reject a near-center point and wild
    // outliers, but do not require the authored viewpoint to be outside the model bounds.
    if (length(eye) > 1e-6 && centerDistance > scale * .08 && centerDistance <= scale * 4 && (source === 'modelEye' || !deepInside)) {
      // If the eye is horizontally offset, look away from the torso; otherwise retain the
      // current horizontal viewing heading. Don't pitch upward merely because the eye is high.
      const offsetXY = Math.hypot(offset[0], offset[1]);
      return {
        source: 'modelEye', eye,
        yaw: offsetXY > scale * .07 ? Math.atan2(-offset[1], -offset[0]) : heading,
        pitch: 0,
      };
    }
  }

  const basename = String(filename ?? '').split(/[/\\]/).pop();
  if (source === 'viewmodelOrigin' || (source === 'auto' && /^v_.+\.mdl$/i.test(basename))) {
    // At the authored origin, face toward the displaced visible mesh. A centered mesh cannot
    // provide a direction, so a prefixed name alone never puts the camera inside its geometry.
    const horizontal = Math.hypot(center[0], center[1]);
    if (length(center) > scale * .15) return {
      source: 'viewmodelOrigin', eye: [0, 0, 0],
      yaw: horizontal > 1e-8 ? Math.atan2(-center[1], -center[0]) : heading,
      pitch: Math.atan2(-center[2], horizontal),
    };
  }
  return outside();
}
