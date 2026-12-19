import assert from 'node:assert/strict'
import test from 'node:test'
import { buildMapScene } from '../src/vendor/cs-viewer/bsp/scene.ts'

test('zero-opacity brush shells do not hide visible geometry', () => {
  const textures = ['lantern', 'default_zero_shell', 'explicit_zero_shell', 'visible_alpha', 'live_fx']
    .map(name => ({ name, width: 1, height: 1, pixels: Uint8Array.of(128, 128, 128, 255) }))
  const bsp = {
    vertices: Float32Array.of(0, 0, 0, 16, 0, 0, 16, 16, 0, 0, 16, 0),
    edges: Uint16Array.of(0, 1, 1, 2, 2, 3, 3, 0),
    surfEdges: Int32Array.of(0, 1, 2, 3),
    faces: textures.map((_, texInfo) => ({
      firstEdge: 0, edgeCount: 4, texInfo, styles: [255, 255, 255, 255], lightmapOffset: -1
    })),
    models: [{ origin: [0, 0, 0], firstFace: 0, faceCount: 0 }, ...textures.map((_, firstFace) => ({
      origin: [0, 0, 0], firstFace, faceCount: 1
    }))],
    texInfo: textures.map((_, textureIndex) => ({
      s: [1, 0, 0], t: [0, 1, 0], sShift: 0, tShift: 0, flags: 0, textureIndex
    })),
    lighting: new Uint8Array(),
    textures,
    entities: [
      { model: '*1', classname: 'func_illusionary', rendermode: '0', renderamt: '0' },
      { model: '*2', classname: 'func_wall', rendermode: '2' },
      { model: '*3', classname: 'func_wall', rendermode: '2', renderamt: '0' },
      { model: '*4', classname: 'func_wall', rendermode: '2', renderamt: '128' },
      { model: '*5', classname: 'func_wall', rendermode: '2', renderamt: '0', renderfx: '1' }
    ]
  }
  const built = buildMapScene(bsp)
  try {
    assert.deepEqual(built.root.children.map(mesh => mesh.name), ['lantern', 'visible_alpha', 'live_fx'])
  } finally {
    built.dispose()
  }
})
