import assert from 'node:assert/strict'
import test from 'node:test'
import { BoxGeometry } from 'three'
import { padSkyFaces } from '../src/vendor/cs-viewer/render/sky-seams.mjs'

const shape = new BoxGeometry(2, 2, 2)
const pos = shape.attributes.position
const layout = Array.from({ length: 6 }, (_, side) => Array.from({ length: 4 }, (_, turn) => {
  const v = side * 4 + turn
  return [pos.getX(v), pos.getY(v), pos.getZ(v)].join(',')
}))
const edges = [[0, 1], [2, 3], [0, 2], [1, 3]]
const size = 8
const input = layout.map((_, side) => ({
  width: size, height: size,
  pixels: Uint8Array.from({ length: size * size * 4 }, (_, i) => (side * 41 + i * 19) & 255)
}))
const pixel = (face, x, y) => [...face.pixels.subarray((y * face.width + x) * 4, (y * face.width + x + 1) * 4)]
const out = padSkyFaces(input, layout)

test('filters across all sky face seams without modifying authored pixels', () => {
  for (const [i, face] of out.entries()) {
    assert.equal(face.width, size + 2)
    assert.equal(face.height, size + 2)
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      assert.deepEqual(pixel(face, x + 1, y + 1), pixel(input[i], x, y))
    }
    for (const [edge, [a, b]] of edges.entries()) {
      const first = layout[i][a], last = layout[i][b]
      const other = layout.findIndex((ids, j)=> i !== j && ids.includes(first) && ids.includes(last))
      const [m, n] = [first, last].map(v=>layout[other].indexOf(v))
      const x0=m&1?size-1:0, x1=n&1?size-1:0
      const y0=m&2?size-1:0, y1=n&2?size-1:0
      for (let d = 0; d < size; d++) {
        const x=edge<2?d+1:edge===2?0:size+1
        const y=edge>=2?d+1:edge===0?0:size+1
        assert.deepEqual(pixel(face, x, y),pixel(input[other],
          Math.round(x0+(x1-x0)*d/(size-1)),Math.round(y0+(y1-y0)*d/(size-1))))
      }
    }
  }
})

test('all three representations of each sky cube corner share the same gutter color', () => {
  for (const id of new Set(layout.flat())) {
    const pixels = out.flatMap((f, i)=>layout[i].flatMap((key, j)=>key===id ? [
      pixel(f, j&1?size+1:0, j&2?size+1:0)
    ] : []))
    assert.equal(pixels.length, 3)
    assert.deepEqual(pixels, [pixels[0], pixels[0], pixels[0]])
  }
})
