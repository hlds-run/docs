import { normalizeAssetPath, type LocalAssetSource, type AssetSource } from '../../vendor/cs-viewer/local-assets/source.ts'

type StockIndex = {
  readonly maps: Readonly<Record<string, { readonly bsp: string; readonly wad?: string }>>
  readonly files: Readonly<Record<string, { readonly bytes: number }>>
}
type StockApi<M extends StockIndex> = {
  loadStockManifest(signal?: AbortSignal): Promise<M | null>
  readStockAsset(manifest: M, path: string, signal?: AbortSignal): Promise<Uint8Array | ArrayBuffer | null>
  identifyStockMap(manifest: M, bytes: Uint8Array, filename: string, signal?: AbortSignal): Promise<{ readonly bsp: string } | null>
}
export type ReplayAssetMode = 'local' | 'stock' | 'mixed'

// Never construct URLs here. Vendor requests must match an exact normalized
// path in the verified first-party index before reaching the stock VFS.
export function createReplayStockSource<M extends StockIndex>(
  local: LocalAssetSource, api: StockApi<M>, signal: AbortSignal,
  onAssetMode?: (value: ReplayAssetMode) => void,
): AssetSource {
  let manifest: Promise<M | null> | null = null
  let verified: { manifest: M; stem: string; wad?: string; local: boolean } | null = null
  const getManifest = () => manifest ??= api.loadStockManifest(signal).catch(() => {
    signal.throwIfAborted()
    return null // Offline/no stock publication does not prevent local replay.
  })
  async function stockRead(index: M, path: string) {
    signal.throwIfAborted()
    if (path !== normalizeAssetPath(path) || !Object.hasOwn(index.files, path)) return null
    const bytes = await api.readStockAsset(index, path, signal)
    signal.throwIfAborted()
    return bytes == null ? null : bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  }
  return {
    wadPaths: () => local.wadPaths(),
    preferIndexedWads: true,
    async read(request) {
      signal.throwIfAborted()
      const key = normalizeAssetPath(request)
      if (!key) throw Error('Invalid replay asset path.')
      const mapMatch = /^maps\/([a-z0-9_][a-z0-9_.-]{0,62})\.bsp$/.exec(key)
      if (mapMatch) {
        const stem = mapMatch[1]
        verified = null
        const localBytes = await local.read(key)
        signal.throwIfAborted()
        // An explicitly selected but ambiguous BSP must never be replaced.
        if (!localBytes && local.hasSelection(key)) return null
        const index = await getManifest()
        signal.throwIfAborted()
        if (!index || !Object.hasOwn(index.maps, stem)) return localBytes
        const entry = index.maps[stem]
        const data = localBytes ?? await stockRead(index, entry.bsp)
        if (!data) return null
        let matches = false
        try { matches = (await api.identifyStockMap(index, data, stem + '.bsp', signal))?.bsp === entry.bsp }
        catch (error) {
          signal.throwIfAborted()
          if (!localBytes) throw error
          return localBytes
        }
        signal.throwIfAborted()
        if (matches) {
          verified = { manifest: index, stem, wad: entry.wad, local: localBytes !== null }
          if (!localBytes) onAssetMode?.('stock')
        }
        // A custom same-name local map stays local-only; unexpected stock
        // bytes must not be used, even if they downloaded successfully.
        return matches ? data : localBytes
      }
      const localKey = verified && key === 'maps/' + verified.stem + '.wad' ? 'wads/' + verified.stem + '.wad' : key
      const localBytes = await local.read(localKey)
      signal.throwIfAborted()
      if (localBytes || local.hasSelection(localKey) || !verified) return localBytes
      let paths: string[] = []
      if (key === 'maps/' + verified.stem + '.wad' && verified.wad) paths = [verified.wad]
      else if (/^wads\/[^/]+\.wad$/.test(key)) paths = [key, key.slice(5)]
      else if (/^env\/.+\.(tga|bmp)$/.test(key)) paths = ['gfx/' + key, key]
      else if (/^(?:models\/.+\.mdl|sound\/.+\.(wav|mp3|ogg))$/.test(key)) paths = [key]
      for (const path of paths) {
        const bytes = await stockRead(verified.manifest, path)
        if (bytes) {
          if (verified.local) onAssetMode?.('mixed')
          return bytes
        }
      }
      return null
    },
  }
}
