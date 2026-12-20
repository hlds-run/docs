// Valve 220 plane geometry: no I/O, parser, or renderer dependencies.
const MAX_COORD = 65536
const MAX_FACES = 64
const EPS = 1e-5
const sub = (a, b) => a.map((n, i) => n - b[i])
const add = (a, b) => a.map((n, i) => n + b[i])
const mul = (a, k) => a.map(n => n * k)
const dot = (a, b) => a.reduce((acc, n, i) => acc + n * b[i], 0)
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const length = a => Math.hypot(...a)
const unit = a => mul(a, 1 / length(a))
const near = (a, b) => length(sub(a, b)) <= EPS
const validPoint = p => Array.isArray(p) && p.length === 3 && [0, 1, 2].every(i => Number.isFinite(p[i]) && Math.abs(p[i]) <= MAX_COORD)
const fail = message => { throw new RangeError(message) }

function facePlane(face, index) {
  const p = face?.points
  if (!Array.isArray(p) || p.length !== 3 || ![0, 1, 2].every(i => validPoint(p[i]))) fail(`Invalid plane points at face ${index}`)
  const a = sub(p[0], p[1])
  const b = sub(p[2], p[1])
  // MAP's outward plane winding is opposite the usual rendered triangle winding.
  const c = cross(a, b)
  const size = length(c)
  if (size <= EPS || size <= length(a) * length(b) * 1e-10) fail(`Degenerate plane at face ${index}`)
  const normal = mul(c, 1 / size).map(n => n || 0)
  return { normal, distance: dot(normal, p[0]) }
}

function polygonOrder(ids, vertices, normal) {
  const center = mul(ids.map(id => vertices[id]).reduce(add), 1 / ids.length)
  const u = unit(cross(Math.abs(normal[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0], normal))
  const v = cross(normal, u)
  const angle = id => {
    const d = sub(vertices[id], center)
    return Math.atan2(dot(d, v), dot(d, u))
  }
  return ids.sort((a, b) => angle(a) - angle(b))
}

/**
 * Intersect outward Valve 220 planes. Polygons are in input face order,
 * counter-clockwise when seen from outside, and refer to shared vertex indices.
 * Reject open, redundant, degenerate, out-of-range and non-finite brushes.
 */
export function intersectBrush(brush) {
  if (!Array.isArray(brush?.faces) || brush.faces.length < 4 || brush.faces.length > MAX_FACES) fail('A brush needs between 4 and 64 planes')
  const planes = Array.from(brush.faces).map(facePlane)
  for (let i = 0; i < planes.length; i++) {
    for (let j = 0; j < i; j++) {
      if (length(sub(planes[i].normal, planes[j].normal)) <= 1e-10) fail('Brush contains parallel planes on the same side')
    }
  }
  const vertices = []
  for (let i = 0; i < planes.length - 2; i++) {
    const a = planes[i]
    for (let j = i + 1; j < planes.length - 1; j++) {
      const b = planes[j]
      for (let k = j + 1; k < planes.length; k++) {
        const c = planes[k]
        const bc = cross(b.normal, c.normal)
        const det = dot(a.normal, bc)
        if (Math.abs(det) <= 1e-10) continue
        const ca = cross(c.normal, a.normal)
        const ab = cross(a.normal, b.normal)
        const p = [0, 1, 2].map(n => (a.distance * bc[n] + b.distance * ca[n] + c.distance * ab[n]) / det)
        if (planes.some(q => dot(q.normal, p) - q.distance > EPS)) continue
        if (!p.every(n => Number.isFinite(n) && Math.abs(n) <= MAX_COORD + EPS)) fail('Brush intersection is out of range')
        if (!vertices.some(q => near(q, p))) {
          vertices.push(p.map(n => Math.max(-MAX_COORD, Math.min(MAX_COORD, n)) || 0))
          if (vertices.length > 2 * MAX_FACES - 4) fail('Brush has too many vertices')
        }
      }
    }
  }
  if (vertices.length < 4) fail('Brush has no enclosed volume')
  const inside = mul(vertices.reduce(add), 1 / vertices.length)
  const edges = new Map()
  const polygons = planes.map(({ normal, distance }, faceIndex) => {
    const ids = vertices.flatMap((p, index) => Math.abs(dot(normal, p) - distance) <= 2 * EPS ? [index] : [])
    if (ids.length < 3 || distance - dot(normal, inside) <= EPS) fail('Brush has an open or degenerate face')
    const ordered = polygonOrder(ids, vertices, normal)
    let twiceArea = 0
    const base = vertices[ordered[0]]
    for (let i = 1; i + 1 < ordered.length; i++) {
      twiceArea += dot(normal, cross(sub(vertices[ordered[i]], base), sub(vertices[ordered[i + 1]], base)))
    }
    if (twiceArea <= EPS) fail('Brush has a zero-area polygon')
    for (let i = 0; i < ordered.length; i++) {
      const a = ordered[i]
      const b = ordered[(i + 1) % ordered.length]
      const key = a < b ? `${a}:${b}` : `${b}:${a}`
      const edge = edges.get(key) ?? [0, 0]
      edge[a < b ? 0 : 1]++
      edges.set(key, edge)
    }
    return { faceIndex, normal, distance, indices: ordered }
  })
  if ([...edges.values()].some(([fwd, rev]) => fwd !== 1 || rev !== 1)) fail('Brush has an open or non-manifold edge')
  const min = [0, 1, 2].map(i => Math.min(...vertices.map(v => v[i])))
  const max = [0, 1, 2].map(i => Math.max(...vertices.map(v => v[i])))
  return { vertices, polygons, bounds: { min, max } }
}

function axialPoints(min, max) {
  if (!validPoint(min) || !validPoint(max) || max.some((n, i) => n - min[i] <= 2 * EPS)) fail('Invalid axial brush bounds')
  const [x, y, z] = min
  const [X, Y, Z] = max
  return [
    [[x, y, z], [x, Y, z], [x, y, Z]],
    [[X, y, z], [X, y, Z], [X, Y, z]],
    [[x, y, z], [x, y, Z], [X, y, z]],
    [[x, Y, z], [X, Y, z], [x, Y, Z]],
    [[x, y, z], [X, y, z], [x, Y, z]],
    [[x, y, Z], [x, Y, Z], [X, y, Z]],
  ]
}

export function createAxialBrush(min, max, material) {
  if (typeof material !== 'string' || material.length > 255 || !/^[^\s"()[\]{}]+$/u.test(material) || material.startsWith('//')) fail('Invalid brush material token')
  const brush = {
    faces: axialPoints(min, max).map((points, i) => ({
      points, material,
      uAxis: i < 2 ? [0, 1, 0, 0] : [1, 0, 0, 0],
      vAxis: i < 4 ? [0, 0, -1, 0] : [0, -1, 0, 0],
      rotation: 0,
      scale: [1, 1],
    })),
  }
  intersectBrush(brush)
  return brush
}

/** World texture axes/shifts and all other face metadata stay unchanged. */
export function moveBrush(brush, delta) {
  intersectBrush(brush)
  if (!validPoint(delta)) fail('Invalid brush movement')
  const moved = { ...brush, faces: brush.faces.map(face => ({ ...face, points: face.points.map(p => add(p, delta)) })) }
  intersectBrush(moved)
  return moved
}

/** Resize only a six-face axial box; preserves input face order and metadata. */
export function resizeAxialBrush(brush, min, max) {
  const { polygons } = intersectBrush(brush)
  const replacements = axialPoints(min, max)
  const axes = polygons.map(({ normal }) => normal.findIndex((n, i) => n !== 0 && normal.every((other, j) => i === j || other === 0)))
  if (axes.length !== 6 || axes.some(i => i < 0)) fail('Resize requires a six-face axial brush')
  const resized = {
    ...brush,
    faces: brush.faces.map((face, i) => ({
      ...face,
      points: replacements[axes[i] * 2 + Number(polygons[i].normal[axes[i]] > 0)],
    })),
  }
  intersectBrush(resized)
  return resized
}
