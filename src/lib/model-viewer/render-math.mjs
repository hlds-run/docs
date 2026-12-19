// Small Z-up camera and picking helpers. Coordinates stay in studio units.
export const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (v, s) => [v[0] * s, v[1] * s, v[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const length = (v) => Math.hypot(v[0], v[1], v[2]);
export const normalize = (v) => {
  const scale = length(v);
  return scale > 1e-14 ? mul(v, 1 / scale) : [0, 0, 0];
};
export const vec3 = (x) => !!x && x.length >= 3 && Number.isFinite(x[0])
  && Number.isFinite(x[1]) && Number.isFinite(x[2]);

export function validBounds(bounds) {
  return vec3(bounds?.min) && vec3(bounds?.max)
    && bounds.min.every((v, i) => v <= bounds.max[i]);
}

export function clipMatrix(a, b) {
  const out = new Float32Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      out[c * 4 + r] = a[r] * b[c * 4] + a[r + 4] * b[c * 4 + 1]
        + a[r + 8] * b[c * 4 + 2] + a[r + 12] * b[c * 4 + 3];
    }
  }
  return out;
}

export function makeCamera({
  aim, eyeOverride = null, yaw, pitch, distance, aspect, radius,
  fov = Math.PI / 4, projection = 'perspective', orthoHalfHeight = 1,
}) {
  const cosPitch = Math.cos(pitch);
  const outward = [Math.cos(yaw) * cosPitch, Math.sin(yaw) * cosPitch, Math.sin(pitch)];
  const forward = mul(outward, -1);
  // A fixed compass at zenith/nadir; cross(forward, worldUp) is unstable there.
  const right = [-Math.sin(yaw), Math.cos(yaw), 0];
  const up = normalize(cross(right, forward));
  const eye = eyeOverride ?? add(aim, mul(outward, distance));
  const near = Math.max(0.0001, Math.min(distance, radius) / 1000);
  const orbitOffset = length(sub(eye, aim));
  const far = Math.max(near * 2, orbitOffset + 20 * radius, distance * 10);
  const view = [
    right[0], up[0], -forward[0], 0,
    right[1], up[1], -forward[1], 0,
    right[2], up[2], -forward[2], 0,
    -dot(right, eye), -dot(up, eye), dot(forward, eye), 1,
  ];
  const tangent = Math.tan(fov / 2);
  const ortho = projection === 'orthographic';
  const p = ortho
    ? [
      1 / (orthoHalfHeight * aspect), 0, 0, 0,
      0, 1 / orthoHalfHeight, 0, 0,
      0, 0, -2 / (far - near), 0,
      0, 0, -(far + near) / (far - near), 1,
    ]
    : [
      1 / (tangent * aspect), 0, 0, 0,
      0, 1 / tangent, 0, 0,
      0, 0, -(far + near) / (far - near), -1,
      0, 0, -2 * near * far / (far - near), 0,
    ];
  return {
    aspect, eye, forward, right, up, near, far, tangent, ortho, orthoHalfHeight,
    matrix: clipMatrix(p, view),
  };
}

export function pixelRay(camera, ndcX, ndcY) {
  const size = camera.ortho ? camera.orthoHalfHeight : camera.tangent;
  const offset = add(
    mul(camera.right, ndcX * camera.aspect * size),
    mul(camera.up, ndcY * size),
  );
  return camera.ortho
    ? { origin: add(camera.eye, offset), direction: camera.forward }
    : { origin: camera.eye, direction: normalize(add(camera.forward, offset)) };
}

export function hitTriangle(ray, p, k) {
  // Double-sided Möller–Trumbore for the exact posed, drawn vertices.
  // Scalar operations avoid allocations while walking large meshes.
  const ax = p[k], ay = p[k + 1], az = p[k + 2];
  const bx = p[k + 3] - ax, by = p[k + 4] - ay, bz = p[k + 5] - az;
  const cx = p[k + 6] - ax, cy = p[k + 7] - ay, cz = p[k + 8] - az;
  const [dx, dy, dz] = ray.direction;
  const qx = dy * cz - dz * cy, qy = dz * cx - dx * cz, qz = dx * cy - dy * cx;
  const determinant = bx * qx + by * qy + bz * qz;
  const scale = Math.hypot(bx, by, bz) * Math.hypot(cx, cy, cz);
  if (!scale || Math.abs(determinant) < scale * 1e-10) return null;
  const inverse = 1 / determinant;
  const sx = ray.origin[0] - ax, sy = ray.origin[1] - ay, sz = ray.origin[2] - az;
  const u = (sx * qx + sy * qy + sz * qz) * inverse;
  if (u < -1e-8 || u > 1 + 1e-8) return null;
  const rx = sy * bz - sz * by, ry = sz * bx - sx * bz, rz = sx * by - sy * bx;
  const v = (dx * rx + dy * ry + dz * rz) * inverse;
  if (v < -1e-8 || u + v > 1 + 1e-8) return null;
  const distance = (cx * rx + cy * ry + cz * rz) * inverse;
  return distance >= 0 ? { distance, barycentric: [1 - u - v, u, v] } : null;
}

export function hitAabb(ray, bounds, maxDistance = Infinity) {
  if (!bounds) return true;
  let begin = 0, end = maxDistance;
  for (let axis = 0; axis < 3; axis++) {
    const d = ray.direction[axis], p = ray.origin[axis];
    if (Math.abs(d) < 1e-12) {
      if (p < bounds.min[axis] || p > bounds.max[axis]) return false;
      continue;
    }
    const a = (bounds.min[axis] - p) / d, b = (bounds.max[axis] - p) / d;
    begin = Math.max(begin, Math.min(a, b));
    end = Math.min(end, Math.max(a, b));
    if (begin > end) return false;
  }
  return true;
}

export function applyBone(pose, bone, x, y, z, direction = false) {
  if (!pose || !Number.isInteger(bone) || bone < 0 || pose.length < (bone + 1) * 16) {
    return [x, y, z];
  }
  const i = bone * 16;
  return [
    x * pose[i] + y * pose[i + 4] + z * pose[i + 8] + (direction ? 0 : pose[i + 12]),
    x * pose[i + 1] + y * pose[i + 5] + z * pose[i + 9] + (direction ? 0 : pose[i + 13]),
    x * pose[i + 2] + y * pose[i + 6] + z * pose[i + 10] + (direction ? 0 : pose[i + 14]),
  ];
}

export function niceStep(target) {
  const base = 10 ** Math.floor(Math.log10(Math.max(1e-12, target)));
  const part = target / base;
  return (part >= 5 ? 5 : part >= 2 ? 2 : 1) * base;
}

