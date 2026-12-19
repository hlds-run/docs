/** A renderer dependency, not a global fetch hook. One reader per viewer session. */
export interface AssetSource {
  read(path: string): Promise<Uint8Array | null>
  wadPaths?(): readonly string[]
  preferIndexedWads?: boolean
}

export const MAX_ASSET_FILES = 32_000
export const MAX_DEMO_BYTES = 128 * 1024 * 1024

const MiB = 1024 * 1024
const ASSET_TYPES = /\.(?:bsp|wad|mdl|tga|bmp|wav|mp3|ogg)$/i
const LIMITS: Readonly<Record<string, number>> = {
  bsp: 64 * MiB, wad: 64 * MiB, mdl: 32 * MiB, tga: 12 * MiB, bmp: 12 * MiB,
  wav: 16 * MiB, mp3: 16 * MiB, ogg: 16 * MiB
}

/** Engine paths are ASCII-style relative paths; nothing is URL-decoded. */
export function normalizeAssetPath(value: string): string | null {
  if (typeof value !== 'string' || value.length === 0 || value.length > 512 ||
    /[\x00-\x1f\x7f%?#:]/u.test(value)) return null
  const path = value.replaceAll('\\', '/')
  const parts = path.split('/')
  if (parts.length > 32 || parts.some(part => part.length === 0 || part === '.' || part === '..')) return null
  return parts.map(part => part.replace(/[A-Z]/g, letter => letter.toLowerCase())).join('/')
}

/** Only a map stem can select a .bsp. This is safe even when the demo supplied it. */
export function replayMapName(value: string): string {
  const name = value.replace(/\.bsp$/i, '')
  if (!/^[A-Za-z0-9_][A-Za-z0-9_.-]{0,62}$/.test(name))
    throw Error('The DEM header does not contain a valid GoldSrc map name.')
  return name.toLowerCase()
}

export interface LocalAssetFile {
  name: string
  size: number
  webkitRelativePath?: string
  arrayBuffer(): Promise<ArrayBuffer>
}

export interface LocalSelection {
  file: LocalAssetFile
  path?: string
}

type Entry = { file: LocalAssetFile; rank: number }
const GAME_ORDER = new Map([
  ['cstrike_addon', 0], ['cstrike', 10], ['cstrike_downloads', 20],
  ['czero', 30], ['valve_addon', 50], ['valve_hd', 60], ['valve', 70]
])

function indexPath(path: string): { key: string; rank: number } | null {
  const parts = path.split('/')
  const file = parts.at(-1)!
  let root = 0
  let rank = 40
  for (let i = 0; i + 1 < parts.length; i++) {
    const found = GAME_ORDER.get(parts[i])
    if (found != null) { root = i + 1; rank = found }
  }
  const rel = parts.slice(root)
  const extension = file.slice(file.lastIndexOf('.') + 1)
  if (extension === 'wad') {
    // WADs are located by basename from worldspawn, independent of drive names
    // from the computer that compiled the map.
    return { key: 'wads/' + file, rank: parts.length === 1 ? 5 : rank }
  }
  const folder = extension === 'bsp' ? 'maps' : extension === 'mdl' ? 'models'
    : extension === 'wav' || extension === 'mp3' || extension === 'ogg' ? 'sound' : 'env'
  const start = rel.indexOf(folder)
  if (start >= 0 && start + 1 < rel.length) return { key: rel.slice(start).join('/'), rank }
  if (parts.length === 1) return { key: folder + '/' + file, rank: 5 }
  return null
}

function requestPath(path: string): string | null {
  const clean = normalizeAssetPath(path)
  if (!clean || !ASSET_TYPES.test(clean)) return null
  if (clean.startsWith('gfx/env/')) return clean.slice(4)
  if (clean.endsWith('.wad') && !clean.startsWith('wads/') && !clean.startsWith('maps/'))
    return !clean.includes('/') ? 'wads/' + clean : null
  return clean
}

/**
 * Session-scoped File handles. Indexing never reads data; requesting an asset
 * does not fetch, cache persistently, or inspect a path outside the selection.
 * Identically-ranked conflicting paths are unresolved, not picked at random.
 */
export class LocalAssetSource implements AssetSource {
  private entries = new Map<string, Entry | null>()
  private rank = new Map<string, number>()
  private missing = new Set<string>()

  constructor(selection: Iterable<LocalSelection | LocalAssetFile>) {
    let count = 0
    for (const item of selection) {
      if (++count > MAX_ASSET_FILES) throw Error('Select at most 32,000 game files.')
      const file = 'file' in item ? item.file : item
      const path = normalizeAssetPath(('file' in item && item.path) || file.webkitRelativePath || file.name)
      if (!path || !ASSET_TYPES.test(path)) continue
      const record = indexPath(path)
      if (!record) continue
      const existing = this.rank.get(record.key)
      if (existing == null || existing > record.rank) {
        this.rank.set(record.key, record.rank)
        this.entries.set(record.key, { file, rank: record.rank })
      } else if (existing === record.rank && this.entries.get(record.key)?.file !== file) {
        this.entries.set(record.key, null)
      }
    }
  }

  get fileCount(): number { return this.entries.size }
  hasSelection(path: string): boolean {
    const key = requestPath(path)
    return key !== null && this.entries.has(key)
  }
  get unresolved(): readonly string[] { return [...this.missing] }
  wadPaths(): readonly string[] {
    return [...this.entries].filter(([key, file]) => key.startsWith('wads/') && file)
      .map(([key]) => key).sort()
  }

  async read(path: string): Promise<Uint8Array | null> {
    const key = requestPath(path)
    if (!key) throw Error('Invalid local asset path.')
    const entry = this.entries.get(key)
    if (!entry) {
      this.missing.add(key)
      return null
    }
    const cap = LIMITS[key.slice(key.lastIndexOf('.') + 1)]
    if (!Number.isSafeInteger(entry.file.size) || entry.file.size <= 0 || entry.file.size > cap)
      throw Error('A selected asset is empty or above its processing limit: ' + key)
    const bytes = new Uint8Array(await entry.file.arrayBuffer())
    if (bytes.byteLength <= 0 || bytes.byteLength > cap || bytes.byteLength !== entry.file.size)
      throw Error('A selected asset changed or is above its processing limit: ' + key)
    return bytes
  }
}

/** Preserve upstream URL options, but only callers that choose them get HTTP reads. */
export function makeHttpAssetSource(base: string): AssetSource {
  return {
    async read(path) {
      const key = requestPath(path)
      if (!key) throw Error('Invalid asset path.')
      const encoded = key.split('/').map(encodeURIComponent).join('/')
      const response = await fetch(base.replace(/\/$/, '') + '/' + encoded)
      if (!response.ok) return null
      const extension = key.slice(key.lastIndexOf('.') + 1)
      const length = Number(response.headers.get('Content-Length'))
      if (length > LIMITS[extension]) throw Error('Asset exceeds its processing limit: ' + key)
      const bytes = new Uint8Array(await response.arrayBuffer())
      if (bytes.byteLength > LIMITS[extension]) throw Error('Asset exceeds its processing limit: ' + key)
      return bytes
    }
  }
}
