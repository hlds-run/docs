import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createAxialBrush, intersectBrush, moveBrush, resizeAxialBrush } from '../src/lib/goldsrc-assets/map-workshop-geometry.mjs'

const box = () => createAxialBrush([0, 0, 0], [64, 64, 64], 'BRICK')
test('creates an axial box with outward Valve 220 plane winding', () => {
  const shape = intersectBrush(box())
  assert.deepEqual(shape.bounds, { min: [0, 0, 0], max: [64, 64, 64] })
  assert.equal(shape.vertices.length, 8)
  assert.deepEqual(shape.polygons.map(p => p.normal), [[-1, 0, 0], [1, 0, 0], [0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1]])
  assert(shape.polygons.every(p => p.indices.length === 4))
})

test('intersects a tetrahedron from the planes and preserves its geometry on movement', () => {
  const faces = [
    { points: [[0, 0, 0], [0, 8, 0], [0, 0, 8]] },
    { points: [[0, 0, 0], [0, 0, 8], [8, 0, 0]] },
    { points: [[0, 0, 0], [8, 0, 0], [0, 8, 0]] },
    { points: [[8, 0, 0], [0, 0, 8], [0, 8, 0]] },
  ]
  const result = intersectBrush({ faces })
  assert.equal(result.vertices.length, 4)
  assert(result.polygons.every(p => p.indices.length === 3))
  assert.throws(() => resizeAxialBrush({ faces }, [0, 0, 0], [16, 16, 16]), /axial/)
  const moved = intersectBrush(moveBrush({ faces }, [2, 4, -1]))
  assert(Math.abs(moved.bounds.max[2] - 7) < 1e-7)
})

test('move and resize preserve UV, source metadata, face order and input', () => {
  const brush = box()
  brush.faces.reverse()
  brush.span = [1, 2]
  Object.assign(brush.faces[0], { material: 'FLOOR', uAxis: [0.6, 0.8, 0, -10], vAxis: [0.8, -0.6, 0, 39], rotation: 13, scale: [0.75, -1.5], pointSpans: [[3, 5], [6, 8], [9, 10]] })
  const before = structuredClone(brush)
  const moved = moveBrush(brush, [32, -14, 8])
  const resized = resizeAxialBrush(moved, [-9, -4, -1], [90, 60, 19])
  const metadata = object => object.faces.map(({ points, ...face }) => face)
  assert.deepEqual(brush, before)
  assert.deepEqual(metadata(moved), metadata(before))
  assert.deepEqual(metadata(resized), metadata(before))
  assert.deepEqual(resized.span, [1, 2])
  assert.deepEqual(intersectBrush(moved).bounds, { min: [32, -14, 8], max: [96, 50, 72] })
  assert.deepEqual(intersectBrush(resized).bounds, { min: [-9, -4, -1], max: [90, 60, 19] })
})

test('rejects open, reversed, duplicate, nonfinite and degenerate planes', () => {
  const b = box()
  assert.throws(() => intersectBrush({ faces: b.faces.slice(1) }), /open|volume/)
  const flipped = structuredClone(b)
  flipped.faces[0].points.reverse()
  assert.throws(() => intersectBrush(flipped), /planes|open|volume/)
  assert.throws(() => intersectBrush({ faces: [...b.faces, b.faces[0]] }), /parallel/)
  const nonfinite = structuredClone(b)
  nonfinite.faces[0].points[0][0] = NaN
  assert.throws(() => intersectBrush(nonfinite), /Invalid plane/)
  const flat = structuredClone(b)
  flat.faces[0].points[2] = flat.faces[0].points[0]
  assert.throws(() => intersectBrush(flat), /Degenerate/)
  assert.throws(() => intersectBrush({ faces: Array(65).fill(b.faces[0]) }), /64/)
  assert.throws(() => createAxialBrush([0, 0, 0], [32, 32, 0], 'BRICK'), /bounds/)
  assert.throws(() => createAxialBrush([0, 0, 0], [32, 32, 32], 'bad name'), /material/)
  assert.throws(() => moveBrush(b, [65536, 0, 0]), /Invalid plane/)
})

test('handles a non-simple apex and a sliced axial box', () => {
  const b = createAxialBrush([0, 0, 0], [4, 4, 4], 'BRICK')
  const sliced = { faces: [...b.faces, { points: [[11, 0, 0], [0, 0, 11], [0, 11, 0]] }] }
  assert.equal(intersectBrush(sliced).vertices.length, 10)
  assert.throws(() => resizeAxialBrush(sliced, [0, 0, 0], [6, 6, 6]), /axial/)
  const pyramid = { faces: [{ points: [[0, 0, 0], [4, 0, 0], [0, 4, 0]] }, ...[
    [[0, 0, 0], [2, 2, 5], [4, 0, 0]],
    [[4, 0, 0], [2, 2, 5], [4, 4, 0]],
    [[4, 4, 0], [2, 2, 5], [0, 4, 0]],
    [[0, 4, 0], [2, 2, 5], [0, 0, 0]],
  ].map(points => ({ points }))] }
  assert.equal(intersectBrush(pyramid).vertices.length, 5)
})
