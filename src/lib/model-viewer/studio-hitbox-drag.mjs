import { applyBone, clamp, dot, sub } from './render-math.mjs';

const sides = ['min', 'max'];
export const HANDLE_AXES = ['X', 'Y', 'Z'];

function cameraPoint(camera, point, width, height, vector = false) {
  const relative = vector ? point : sub(point, camera.eye);
  const x = dot(camera.right, relative), y = dot(camera.up, relative), depth = dot(camera.forward, relative);
  const halfHeight = camera.ortho ? camera.orthoHalfHeight : camera.tangent;
  return { x: x * width / (2 * camera.aspect * halfHeight), y: -y * height / (2 * halfHeight), depth,
    w: camera.ortho ? Number(!vector) : depth };
}

// The origin is a face center in bone space. An axis displacement in native units
// is projected homogeneously to CSS pixels (including the perspective divide).
export function projectHitboxHandles(box, pose, camera, width, height, index) {
  if (!(width > 0 && height > 0) || !camera) return [];
  const center = box.min.map((v, i) => (v + box.max[i]) / 2);
  const handles = [];
  for (const side of sides) for (let axis = 0; axis < 3; axis++) {
    const value = box[side][axis];
    const p = [...center]; p[axis] = value;
    const d = [0, 0, 0]; d[axis] = 1;
    const origin = cameraPoint(camera, applyBone(pose, box.bone, ...p), width, height);
    const dir = cameraPoint(camera, applyBone(pose, box.bone, ...d, true), width, height, true);
    if (!(origin.depth > camera.near && origin.depth < camera.far)) continue;
    const x = origin.x / origin.w + width / 2, y = origin.y / origin.w + height / 2;
    if (x < 15 || x > width - 15 || y < 15 || y > height - 15) continue;
    const dx = (dir.x - origin.x / origin.w * dir.w) / origin.w;
    const dy = (dir.y - origin.y / origin.w * dir.w) / origin.w;
    const speed = Math.hypot(dx, dy);
    if (!Number.isFinite(speed) || speed < .04) continue;
    const opposite = box[side === 'min' ? 'max' : 'min'][axis];
    const limit = 1e6;
    let low = Math.min(value, -limit), high = Math.max(value, limit);
    if (side === 'min') high = Math.min(high, opposite);
    else low = Math.max(low, opposite);
    // Keep the dragged face in front of the near plane.
    const nearDelta = (camera.near * 2 - origin.depth) / dir.depth;
    if (dir.depth > 0) low = Math.max(low, Math.min(value, value + nearDelta));
    if (dir.depth < 0) high = Math.min(high, Math.max(value, value + nearDelta));
    handles.push({ key:side + axis, index, side, axis, x, y, value, low, high, depth:origin.depth,
      ux:dx / speed, uy:dy / speed, speed, perspectiveSlope:dir.w / origin.w });
  }
  // Prefer the front handle if projected targets overlap. Rotating the model or
  // editing the XYZ fields remains available for an occluded face.
  return handles.sort((a,b) => a.depth - b.depth).reduce((out, handle) => {
    if (!out.some(p => Math.hypot(handle.x - p.x, handle.y - p.y) < 25)) out.push(handle);
    return out;
  }, []);
}

export function hitboxValueFromDrag(handle, dx, dy) {
  const pixels = dx * handle.ux + dy * handle.uy;
  const divisor = handle.speed - handle.perspectiveSlope * pixels;
  if (divisor <= handle.speed * 1e-8)
    return pixels > 0 ? handle.high : handle.low;
  return clamp(handle.value + pixels / divisor, handle.low, handle.high);
}
