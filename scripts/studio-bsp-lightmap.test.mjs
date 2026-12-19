import assert from 'node:assert/strict'
import test from 'node:test'
import { buildMapScene } from '../src/vendor/cs-viewer/bsp/scene.ts'

test('BSP lightmap blocks use float32 face extents and are not moved with brush origins', () => {
  // Both faces use identical local geometry and a 3×3 RGB bake. The
  // serialized float32 T vector projects Z=96 to -64 when rounded as qrad
  // does; as a JS double it instead begins an extra row at floor(-64.000001/16).
  const face = lightmapOffset => ({
    firstEdge: 0, edgeCount: 4, texInfo: 0, styles: [0, 255, 255, 255], lightmapOffset
  })
  const bsp = {
    vertices: Float32Array.of(0, 0, 48, 32, 0, 48, 32, 0, 96, 0, 0, 96),
    edges: Uint16Array.of(0, 1, 1, 2, 2, 3, 3, 0),
    surfEdges: Int32Array.of(0, 1, 2, 3),
    faces: [face(0), face(27)],
    texInfo: [{ s: [1, 0, 0], t: [0, 0, Math.fround(-2 / 3)], sShift: 0, tShift: 0, textureIndex: 0, flags: 0 }],
    textures: [{ name: 'fixture', width: 1, height: 1, pixels: Uint8Array.of(128, 128, 128, 255) }],
    models: [{ origin: [0, 0, 0], firstFace: 0, faceCount: 1 }, { origin: [0, 0, 0], firstFace: 1, faceCount: 1 }],
    lighting: Uint8Array.from({ length: 54 }, (_, i) => 16 + i),
    entities: [{ model: '*1', origin: '39 7 11' }]
  }
  const built = buildMapScene(bsp)
  try {
    assert.equal(built.root.children.length, 1)
    const { geometry, material } = built.root.children[0]
    const positions = geometry.getAttribute('position')
    const uv = geometry.getAttribute('uv')
    const bakedUv = geometry.getAttribute('lightmapUv')
    const atlas = material.uniforms.lightmap.value.image
    const readLumel = i => {
      const x = Math.floor(bakedUv.getX(i) * atlas.width)
      const y = Math.floor(bakedUv.getY(i) * atlas.height)
      const index = 4 * (y * atlas.width + x)
      return [...atlas.data.subarray(index, index + 3)]
    }
    const corners = [6, 8, 2, 0]
    for (let i = 0; i < 4; i++) {
      const moved = 4 + i
      assert.equal(positions.getX(moved) - positions.getX(i), 39)
      assert.equal(positions.getY(moved) - positions.getY(i), 11)
      assert.equal(positions.getZ(moved) - positions.getZ(i), -7)
      assert.deepEqual([uv.getX(moved), uv.getY(moved)], [uv.getX(i), uv.getY(i)])
      const value = 16 + 3 * corners[i]
      assert.deepEqual(readLumel(i), [value, value + 1, value + 2])
      assert.deepEqual(readLumel(moved), [value + 27, value + 28, value + 29])
    }
  } finally {
    built.dispose()
  }
})
