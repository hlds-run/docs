import { Wad } from '../bsp/miptex.ts'
import type { Bsp } from '../bsp/parser.ts'
import { normalizeAssetPath, type AssetSource } from './source.ts'

export function worldspawnWadNames(value = ''): string[] {
  const names: string[] = []
  // A BSP often records obsolete Windows absolute paths; use only deduplicated
  // WAD basenames, and never open or resolve those paths on the host.
  for (const raw of value.split(';').slice(0, 64)) {
    const basename = raw.trim().split(/[\\/]/).at(-1) ?? ''
    const name = normalizeAssetPath(basename)
    if (name?.endsWith('.wad') && !name.includes('/') && !names.includes(name)) names.push(name)
  }
  return names
}

export async function fillExternalMapTextures(bsp: Bsp, map: string, source: AssetSource, requireDimensions = false): Promise<string[]> {
  const pending = new Map<string, number[]>()
  for (const [i, texture] of bsp.textures.entries()) {
    if (texture.name && !texture.pixels && texture.width > 0 && texture.height > 0) {
      const key = texture.name.toLowerCase()
      const existing = pending.get(key)
      if (existing) existing.push(i)
      else pending.set(key, [i])
    }
  }
  if (!pending.size) return []

  // Preserve the upstream extraction convention for URL-backed embedders; the
  // raw game-directory variant looks in WADs supplied in this local session.
  const listed = worldspawnWadNames(bsp.entities.find(entity => entity.classname === 'worldspawn')?.wad)
  const listedPaths = listed.map(name => 'wads/' + name)
  const supplied = source.wadPaths?.() ?? []
  const upstreamPaths = ['maps/' + map + '.wad', ...listedPaths]
  const suppliedSet = new Set(supplied)
  const paths = new Set(source.preferIndexedWads
    ? [...listedPaths.filter(path => suppliedSet.has(path)), ...supplied.slice(0, 64), ...upstreamPaths]
    : [...upstreamPaths, ...supplied])
  let texels = bsp.textures.reduce((sum, item) => sum + (item.pixels ? item.width * item.height : 0), 0)
  for (const path of [...paths].slice(0, 65)) {
    let wad: Wad
    try {
      const bytes = await source.read(path)
      if (!bytes) continue
      wad = new Wad(bytes)
    } catch { continue }
    for (const [name, indices] of pending) {
      try {
        const texture = wad.get(name)
        if (!texture?.pixels) continue
        const compatible = requireDimensions
          ? indices.filter(index => bsp.textures[index].width === texture.width && bsp.textures[index].height === texture.height)
          : indices
        if (!compatible.length || texels + texture.width * texture.height > 33_554_432) continue
        texels += texture.width * texture.height
        for (const index of compatible) bsp.textures[index] = texture
        if (compatible.length === indices.length) pending.delete(name)
        else pending.set(name, indices.filter(index => !compatible.includes(index)))
      } catch { /* a bad lump does not discard other textures from this archive */ }
    }
    if (!pending.size) break
  }
  return [...pending.keys()]
}
