import * as THREE from 'three'
import { buildSkybox, type SkyFaces } from '../../vendor/cs-viewer/render/skybox.ts'
import { loadStockManifest, readStockAsset } from './studio-stock-assets.ts'

export const MAP_SKY_MASK = 1

export function mapSkyName(entities: readonly { classname?: string; skyname?: string }[]): string | null {
  const name = entities.find(entity => entity.classname === 'worldspawn')?.skyname?.trim().toLowerCase()
  return name && /^[a-z0-9_][a-z0-9_.-]{0,62}$/.test(name) ? name : null
}

export async function loadMapStockSky(name: string, signal: AbortSignal) {
  // Requests must use exact, known catalogue paths; no paths/URLs from BSP text.
  if (!/^[a-z0-9_][a-z0-9_.-]{0,62}$/.test(name)) return null
  signal.throwIfAborted()
  const manifest = await loadStockManifest(signal)
  if (!manifest) return null
  const sides = ['ft','bk','up','dn','rt','lf'] as const
  const paths = sides.map(side => 'gfx/env/' + name + side + '.tga')
  if (paths.some(path => !Object.hasOwn(manifest.files,path))) return null
  const faces: SkyFaces = {}
  await Promise.all(paths.map(async (path,i) => {
    const bytes = await readStockAsset(manifest,path,signal)
    if (!bytes || bytes.byteLength < 18 || bytes[1] !== 0 || ![2,10].includes(bytes[2]) || ![24,32].includes(bytes[16])) return
    const header = new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
    const w=header.getUint16(12,true),h=header.getUint16(14,true)
    if (w !== h || w < 1 || w > 1024) return
    if (bytes[2] === 2 && bytes.length < 18 + bytes[0] + w*h*(bytes[16]/8)) return
    faces[sides[i]] = bytes
  }))
  signal.throwIfAborted()
  if (Object.keys(faces).length !== 6) return null
  return createMaskedMapSky(faces)
}

// Draw after opaque BSP geometry wrote both depth and the sky stencil.
// Reuse the exact same axis/material/UV convention as the replay viewport.
export function createMaskedMapSky(faces: SkyFaces) {
  const sky = buildSkybox(faces)
  if (!sky) return null
  const materials = Array.isArray(sky.mesh.material) ? sky.mesh.material : [sky.mesh.material]
  for (const material of materials) {
    material.stencilWrite = true
    material.stencilRef = MAP_SKY_MASK
    material.stencilWriteMask = 0
    material.stencilFuncMask = MAP_SKY_MASK
    material.stencilFunc = THREE.EqualStencilFunc
    material.depthTest = false
    material.toneMapped = false
  }
  sky.mesh.renderOrder = 20
  return sky
}
