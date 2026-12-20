import * as THREE from 'three'
import type { AssetSource } from '../local-assets/source.ts'
import { parseTga } from '../bsp/tga.ts'
import { createImageTexture } from './texture.ts'
import { padSkyFaces } from './sky-seams.mjs'

/**
 * The map's skybox: six images that GoldSrc names `<sky>{rt,lf,ft,bk,up,dn}`.
 *
 * Without it, every `sky*` face in the BSP — which the renderer skips, because
 * the engine does too — leaves a flat hole in outdoor areas.
 */

/** GoldSrc sky suffixes, in Quake axis order. */
const SUFFIX_BY_QUAKE_AXIS = {
  '+x': 'ft',
  '-x': 'bk',
  '+y': 'lf',
  '-y': 'rt',
  '+z': 'up',
  '-z': 'dn'
} as const

/**
 * Three.js orders box faces +X, -X, +Y, -Y, +Z, -Z. Mapping those onto Quake
 * axes (Three +Y is Quake +Z, Three +Z is Quake -Y) gives this order.
 */
const FACE_ORDER = [
  SUFFIX_BY_QUAKE_AXIS['+x'],
  SUFFIX_BY_QUAKE_AXIS['-x'],
  SUFFIX_BY_QUAKE_AXIS['+z'],
  SUFFIX_BY_QUAKE_AXIS['-z'],
  SUFFIX_BY_QUAKE_AXIS['-y'],
  SUFFIX_BY_QUAKE_AXIS['+y']
] as const

/** Comfortably inside the camera's far plane, and far beyond any GoldSrc map. */
const SKY_SIZE = 8000

export interface Skybox {
  mesh: THREE.Mesh
  dispose(): void
}

export type SkyFaces = Partial<Record<string, Uint8Array>>

/**
 * Loads the six faces for `skyName` from `baseUrl`. Returns null when the map
 * has no sky, or its images are not among the extracted assets.
 */
export async function loadSkyFaces(source: AssetSource, skyName: string): Promise<SkyFaces | null> {
  if (!/^[A-Za-z0-9_][A-Za-z0-9_.-]{0,62}$/.test(skyName)) return null
  const faces: SkyFaces = {}
  await Promise.all(
    (['rt', 'lf', 'ft', 'bk', 'up', 'dn'] as const).map(async (side) => {
      for (const extension of ['tga', 'bmp']) {
        try {
          const bytes = await source.read('env/' + skyName + side + '.' + extension)
          if (!bytes) continue
          faces[side] = bytes
          return
        } catch {
          /* try the next extension */
        }
      }
    })
  )
  return Object.keys(faces).length === 6 ? faces : null
}

export function buildSkybox(faces: SkyFaces): Skybox | null {
  const materials: THREE.Material[] = []
  const textures: THREE.Texture[] = []

  let decoded: ReturnType<typeof parseTga>[]
  try {
    decoded = FACE_ORDER.map(side => {
      const bytes = faces[side]
      if (!bytes) throw Error('Missing sky face')
      return parseTga(bytes)
    })
  } catch {
    return null
  }

  const geometry = new THREE.BoxGeometry(SKY_SIZE, SKY_SIZE, SKY_SIZE)
  const { position, uv } = geometry.attributes
  // BoxGeometry gives TL, TR, BL, BR per face. Match the shared positions
  // rather than duplicating the face orientation and corner flip tables.
  const faceCorners = FACE_ORDER.map((_, face) => Array.from({ length: 4 }, (_, corner) => {
    const vertex = face * 4 + corner
    return [position.getX(vertex), position.getY(vertex), position.getZ(vertex)].join(',')
  }))
  const padded = padSkyFaces(decoded, faceCorners)

  for (const [face, image] of padded.entries()) {
    // At u/v=0 or 1, interpolate halfway between the original edge and its
    // adjacent face. The two sides of an edge therefore share one sample.
    for (let vertex = face * 4; vertex < (face + 1) * 4; vertex++) {
      uv.setXY(vertex, (1 + uv.getX(vertex) * (image.width - 2)) / image.width,
        (1 + uv.getY(vertex) * (image.height - 2)) / image.height)
    }
    const texture = createImageTexture(image.pixels, image.width, image.height)
    texture.colorSpace = THREE.SRGBColorSpace
    texture.minFilter = THREE.LinearFilter
    texture.magFilter = THREE.LinearFilter
    // Use only the authentic neighboring texels, not repeat wrapping.
    texture.wrapS = THREE.ClampToEdgeWrapping
    texture.wrapT = THREE.ClampToEdgeWrapping
    texture.needsUpdate = true
    textures.push(texture)

    materials.push(
      new THREE.MeshBasicMaterial({
        map: texture,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false
      })
    )
  }

  const mesh = new THREE.Mesh(geometry, materials)
  mesh.name = 'skybox'
  // Drawn first and never occluding anything: it is a backdrop, not geometry.
  mesh.renderOrder = -1
  mesh.frustumCulled = false

  return {
    mesh,
    dispose() {
      mesh.geometry.dispose()
      for (const material of materials) material.dispose()
      for (const texture of textures) texture.dispose()
    }
  }
}
