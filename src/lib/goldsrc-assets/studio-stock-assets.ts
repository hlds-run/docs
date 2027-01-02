/** Read-only, versioned VFS for the authorized stock game data served with Studio. */
export interface StockMap {
  readonly bsp: string
  readonly sha256: string
  readonly wad?: string
}
export interface StockManifest {
  readonly version: 1
  readonly maps: Readonly<Record<string, StockMap>>
  readonly wads: Readonly<Record<string, { readonly path: string; readonly sha256: string }>>
  readonly files: Readonly<Record<string, { readonly bytes: number }>>
}

const MiB = 1024 * 1024
const FILE_CAPS: Readonly<Record<string, number>> = {
  bsp: 64 * MiB, wad: 64 * MiB, mdl: 32 * MiB,
  spr: 16 * MiB, tga: 12 * MiB, bmp: 12 * MiB,
  wav: 16 * MiB, mp3: 16 * MiB, ogg: 16 * MiB,
}
const MAX_MANIFEST_BYTES = 2 * MiB
const MAX_STOCK_FILES = 32_000
const MAX_STOCK_MAPS = 512
const CAPTURE_SHA256 = /^[\da-f]{64}$/
const STOCK_CATALOG_ROOT = 'https://raw.githubusercontent.com/hlds-run/goldsrc-builds/web-assets-v1/stock-assets/v1/'

function aborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw signal.reason ?? new DOMException('The asset request was canceled.', 'AbortError')
}
function object(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : null
}
/** Runtime paths are data keys, not URLs. Absolute names and encoded traversal are never accepted. */
export function stockAssetPath(input: string): string | null {
  if (typeof input !== 'string' || input.length > 300 || !/^[a-zA-Z0-9_(). +@/\-\\]+$/.test(input)) return null
  let path = input.replaceAll('\\', '/').toLowerCase()
  if (path.startsWith('env/')) path = 'gfx/' + path
  const segments = path.split('/')
  if (segments.length < 2 || segments.length > 12 || segments.some(part => !part || part === '.' || part === '..')) return null
  const allowed = FILE_CAPS[path.slice(path.lastIndexOf('.') + 1)]
  if (!allowed) return null
  const group = segments[0]
  if (group === 'gfx' ? segments[1] !== 'env' || segments.length < 3 : !['maps','wads','models','sprites','sound'].includes(group)) return null
  return path
}
export function parseStockManifest(raw: unknown): StockManifest {
  const data = object(raw)
  const rawMaps = object(data?.maps)
  const rawFiles = object(data?.files)
  const rawWads = data?.wads === undefined ? {} : object(data.wads)
  if (data?.version !== 1 || !rawMaps || !rawFiles || !rawWads) throw Error('Unsupported stock asset catalog.')
  const paths = Object.keys(rawFiles), names = Object.keys(rawMaps)
  if (paths.length > MAX_STOCK_FILES || names.length > MAX_STOCK_MAPS) throw Error('Stock asset catalog is too large.')
  const files: Record<string, { bytes: number }> = Object.create(null)
  const maps: Record<string, StockMap> = Object.create(null)
  let total = 0
  for (const path of paths) {
    const record = object(rawFiles[path])
    const size = record?.bytes
    if (path !== stockAssetPath(path) || typeof size !== 'number' || !Number.isSafeInteger(size) ||
      size < 1 || size > FILE_CAPS[path.slice(path.lastIndexOf('.') + 1)]) throw Error('Stock asset catalog contains an invalid entry.')
    total += size
    if (total > 768 * MiB) throw Error('Stock asset catalog exceeds the distribution budget.')
    files[path] = Object.freeze({ bytes: size })
  }
  for (const name of names) {
    const item = object(rawMaps[name])
    if (!/^[a-z0-9][a-z0-9_.-]{0,62}$/.test(name) || !item || item.bsp !== 'maps/' + name + '.bsp'
      || !Object.hasOwn(files, item.bsp) || typeof item.sha256 !== 'string' || !CAPTURE_SHA256.test(item.sha256)
      || (item.wad !== undefined && (item.wad !== 'maps/' + name + '.wad' || !Object.hasOwn(files, item.wad))))
      throw Error('Stock asset catalog contains an invalid map.')
    maps[name] = Object.freeze({
      bsp: item.bsp as string, sha256: item.sha256,
      ...(typeof item.wad === 'string' ? { wad: item.wad } : {}),
    })
  }
  const wads: Record<string, { path: string; sha256: string }> = Object.create(null)
  const wadNames = Object.keys(rawWads)
  if (wadNames.length > 256) throw Error('Stock WAD catalog is too large.')
  for (const name of wadNames) {
    const item = object(rawWads[name])
    if (!/^[a-z0-9_][a-z0-9_.-]{0,62}\.wad$/.test(name) || !item || item.path !== 'wads/' + name
      || !Object.hasOwn(files, item.path) || typeof item.sha256 !== 'string' || !CAPTURE_SHA256.test(item.sha256))
      throw Error('Stock asset catalog contains an invalid stock WAD.')
    wads[name] = Object.freeze({ path: item.path as string, sha256: item.sha256 })
  }
  return Object.freeze({ version: 1, maps: Object.freeze(maps), wads: Object.freeze(wads), files: Object.freeze(files) })
}

type StockProgress=(progress:{bytes:number;total:number})=>void
async function download(fetcher: typeof fetch, url: string, maximum: number, cache: RequestCache, signal?: AbortSignal, expected?: number, mode: RequestMode = 'same-origin',onProgress?:StockProgress): Promise<Uint8Array | null> {
  aborted(signal)
  const controller = new AbortController()
  const cancel = () => controller.abort(signal?.reason)
  signal?.addEventListener('abort',cancel,{once:true})
  const timer = setTimeout(()=>controller.abort(new DOMException('Downloading this stock asset timed out.','TimeoutError')),25_000)
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined
  try {
    const response = await fetcher(url,{ signal:controller.signal, mode, credentials:'omit', redirect:'error', referrerPolicy:'no-referrer', cache })
    if (response.status === 404) { await response.body?.cancel(); return null }
    if (!response.ok || !response.body) throw Error('The stock asset is not available.')
    reader = response.body.getReader()
    const chunks: Uint8Array[] = []
    const exact = expected === undefined ? null : new Uint8Array(expected)
    let size = 0,lastProgress=0
    const encoding=response.headers.get('content-encoding'),length=Number(response.headers.get('content-length'));
    const total=expected??((!encoding||encoding==='identity')&&Number.isFinite(length)&&length>0?length:0);
    onProgress?.({bytes:0,total})
    while (true) {
      const result = await reader.read()
      if (result.done) break
      const offset = size
      size += result.value.byteLength
      if (size > maximum) throw Error('The stock asset exceeds its declared size.')
      if (exact) exact.set(result.value,offset)
      else chunks.push(result.value)
      const now=performance.now();if(now-lastProgress>=100){lastProgress=now;onProgress?.({bytes:size,total})}
    }
    aborted(signal)
    if (!size || (expected !== undefined && size !== expected)) throw Error('The stock asset size does not match the catalog.')
    onProgress?.({bytes:size,total})
    if (exact) return exact
    const bytes = new Uint8Array(size)
    let offset = 0
    for (const chunk of chunks) { bytes.set(chunk,offset); offset += chunk.byteLength }
    return bytes
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort',cancel)
    if (reader) {
      try { await reader.cancel() } catch { /* aborted or finished */ }
      reader.releaseLock()
    }
  }
}

export function createStockAssetClient(root: string, fetcher: typeof fetch = globalThis.fetch) {
  const remote = root === STOCK_CATALOG_ROOT
  if (!remote && !/^\/(?:[A-Za-z0-9_-]+\/)*stock-assets\/v[1-9]\d*\/$/.test(root)) throw Error('Invalid stock asset root.')
  const mode = remote ? 'cors' : 'same-origin'
  let catalog: StockManifest | null = null
  return {
    async load(signal?: AbortSignal,onProgress?:StockProgress): Promise<StockManifest | null> {
      aborted(signal)
      if (catalog) return catalog
      const data = await download(fetcher,root + 'manifest.json',MAX_MANIFEST_BYTES,'default',signal,undefined,mode,onProgress)
      if (!data) return null
      const parsed = parseStockManifest(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(data)))
      aborted(signal)
      catalog = parsed
      return parsed
    },
    async read(manifest: StockManifest, path: string, signal?: AbortSignal, revision?: string,onProgress?:StockProgress): Promise<Uint8Array | null> {
      const key = stockAssetPath(path)
      if (!key || !Object.hasOwn(manifest.files,key)) return null
      const expected = manifest.files[key].bytes
      if (!Number.isSafeInteger(expected) || expected < 1 || expected > FILE_CAPS[key.slice(key.lastIndexOf('.') + 1)])
        throw Error('The stock asset has an invalid size.')
      const encoded = key.split('/').map(encodeURIComponent).join('/')
      return download(fetcher,root + encoded + (revision && CAPTURE_SHA256.test(revision) ? '?v=' + revision : ''),expected,'force-cache',signal,expected,mode,onProgress)
    },
  }
}

const env = (import.meta as ImportMeta & { env?: { BASE_URL?: string; PUBLIC_GOLDSRC_STOCK_EXTERNAL?: string } }).env
const basePath = (env?.BASE_URL ?? '/').replace(/\/+$/, '')
const browserStock = createStockAssetClient(env?.PUBLIC_GOLDSRC_STOCK_EXTERNAL === 'true'
  ? STOCK_CATALOG_ROOT : basePath + '/stock-assets/v1/')
export const loadStockManifest = browserStock.load
export const readStockAsset = browserStock.read

/** A map-specific subset is never chosen for custom BSP bytes on the basis of names alone. */
export async function identifyStockMap(manifest: StockManifest, bytes: Uint8Array, filename: string, signal?: AbortSignal): Promise<StockMap | null> {
  aborted(signal)
  const stem = String(filename).split(/[\\/]/).at(-1)?.toLowerCase().replace(/\.bsp$/, '')
  if (!globalThis.crypto?.subtle || !bytes.byteLength)
    return null
  const candidates = Object.keys(manifest.maps).filter(name=>manifest.files[manifest.maps[name].bsp]?.bytes===bytes.byteLength)
  if (!candidates.length) return null
  if (stem && candidates.includes(stem)) candidates.sort((a,b)=>a===stem?-1:b===stem?1:0)
  const view = bytes.buffer instanceof ArrayBuffer
    ? new Uint8Array(bytes.buffer,bytes.byteOffset,bytes.byteLength)
    : new Uint8Array(bytes)
  const digest = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256',view))
  aborted(signal)
  const hash = [...digest].map(byte=>byte.toString(16).padStart(2,'0')).join('')
  for (const name of candidates) if (manifest.maps[name].sha256 === hash) return manifest.maps[name]
  return null
}
