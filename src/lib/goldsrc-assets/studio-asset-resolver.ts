import { indexMapArchive } from './map-package-resources.ts'
import {readMapArchive} from './read-map-archive.ts'
import { goldsrcMapCrc, resolveMapAssets } from './vendor/goldsrc-asset-resolver.mjs'

export { goldsrcMapCrc };
export async function extractStudioArchive(bytes: Uint8Array, name: string, {signal}: {signal?: AbortSignal} = {}) {
  const file = new File([new Uint8Array(bytes)], name)
  const result = await readMapArchive(file,{signal})
  return Promise.all(result.entries.map(async entry=>({path: entry.path,bytes:new Uint8Array(await entry.file.arrayBuffer())})))
}

// The engine uses the same file handles for local packages and remote ones.
// This adapter is intentionally provider-agnostic: the shared resolver owns
// search, selection, CRC verification, the cache and dependency discovery.
export async function resolveStudioMap(options: Omit<Parameters<typeof resolveMapAssets>[0], 'extractArchive'>) {
  const result = await resolveMapAssets({...options,extractArchive:extractStudioArchive})
  if (!result) return null
  const entries = Array.from(result.files, ([path,bytes])=>({path,file:new File([new Uint8Array(bytes)],path.split('/').at(-1)!,{lastModified:0})}))
  const catalog = indexMapArchive(entries)
  const entry = catalog.maps.find(item=>item.path===result.mapPath)
  if (!entry) throw Error('The online package does not contain a supported BSP.')
  return {result,catalog,entry}
}
