import assert from 'node:assert/strict'
import test from 'node:test'
import { buildMapScene } from '../src/vendor/cs-viewer/bsp/scene.ts'

test('BSP reference lighting remaps source texels before filtering and switches back losslessly', () => {
  const rgba = Uint8Array.of(128, 160, 192, 0)
  const bsp = {
    vertices: Float32Array.of(0, 0, 0, 16, 0, 0, 16, 16, 0, 0, 16, 0),
    edges: Uint16Array.of(0, 1, 1, 2, 2, 3, 3, 0),
    surfEdges: Int32Array.of(0, 1, 2, 3),
    faces: [0, -1].map(lightmapOffset => ({
      firstEdge: 0, edgeCount: 4, texInfo: 0, styles: [lightmapOffset < 0 ? 255 : 0, 255, 255, 255], lightmapOffset
    })),
    models: [{ origin: [0, 0, 0], firstFace: 0, faceCount: 2 }],
    texInfo: [{ s: [1, 0, 0], t: [0, 1, 0], sShift: 0, tShift: 0, textureIndex: 0, flags: 0 }],
    textures: [{ name: '{masked', width: 1, height: 1, pixels: rgba }],
    lighting: Uint8Array.of(32, 80, 160, 32, 80, 160, 32, 80, 160, 32, 80, 160),
    entities: []
  }
  const studio = buildMapScene(bsp)
  const referenceAtBuild = buildMapScene(bsp, { lightingProfile: 'reference' })
  try {
    const { material, geometry } = studio.root.children[0]
    const { diffuseMap, lightmap, overbright, masked, brightness, displayGamma, lightingView } = material.uniforms
    const lightUv = geometry.getAttribute('lightmapUv')
    const sample = i => {
      const { data, width } = lightmap.value.image
      const x = Math.floor(lightUv.getX(i) * width), y = Math.floor(lightUv.getY(i) * width)
      return [...data.subarray((y * width + x) * 4, (y * width + x) * 4 + 4)]
    }
    const raw = lightmap.value.image.data
    assert.strictEqual(diffuseMap.value.image.data, rgba)
    assert.equal(overbright.value, 2)
    assert.deepEqual(sample(0), [32, 80, 160, 255])
    assert.deepEqual(sample(4), [128, 128, 128, 255])
    assert.equal(masked.value, true)

    studio.setBrightness(0.9)
    studio.setDisplayGamma(1.2)
    studio.setLightingView('lightmap')
    studio.setLightingProfile('reference')
    assert.deepEqual([...diffuseMap.value.image.data], [146, 175, 203, 0])
    assert.deepEqual(sample(0), [33, 82, 165, 255])
    assert.deepEqual(sample(4), [191, 191, 191, 255])
    assert.equal(overbright.value, 4 / 3)
    assert.equal(referenceAtBuild.root.children[0].material.uniforms.overbright.value, 4 / 3)
    assert.deepEqual([...rgba], [128, 160, 192, 0])

    studio.setLightingProfile('studio')
    assert.strictEqual(diffuseMap.value.image.data, rgba)
    assert.strictEqual(lightmap.value.image.data, raw)
    assert.equal(overbright.value, 2)
    assert.deepEqual(sample(0), [32, 80, 160, 255])
    assert.equal(brightness.value, 0.9)
    assert.equal(displayGamma.value, 1.2)
    assert.equal(lightingView.value, 2)
  } finally {
    studio.dispose()
    referenceAtBuild.dispose()
  }
})
