import { indexMapArchive } from './map-package-resources.ts'
import {readMapArchive,type ArchiveProgress} from './read-map-archive.ts'
import { goldsrcMapCrc, resolveMapAssets } from './vendor/goldsrc-asset-resolver.mjs'

export { goldsrcMapCrc };
export async function extractStudioArchive(bytes: Uint8Array, name: string, {signal,onProgress}: {signal?: AbortSignal;onProgress?:(progress:ArchiveProgress)=>void} = {}) {
  const file = new File([new Uint8Array(bytes)], name)
  const result = await readMapArchive(file,{signal,onProgress})
  return Promise.all(result.entries.map(async entry=>({path: entry.path,bytes:new Uint8Array(await entry.file.arrayBuffer())})))
}

// The engine uses the same file handles for local packages and remote ones.
// This adapter is intentionally provider-agnostic: the shared resolver owns
// search, selection, CRC verification, the cache and dependency discovery.
export async function resolveStudioMap(options: Omit<Parameters<typeof resolveMapAssets>[0], 'extractArchive'>&{onArchiveProgress?:(progress:ArchiveProgress)=>void}) {
  const result = await resolveMapAssets({...options,extractArchive:(bytes,name,{signal})=>extractStudioArchive(bytes,name,{signal,onProgress:options.onArchiveProgress})})
  if (!result) return null
  const entries = Array.from(result.files, ([path,bytes])=>({path,file:new File([new Uint8Array(bytes)],path.split('/').at(-1)!,{lastModified:0})}))
  const catalog = indexMapArchive(entries)
  const entry = catalog.maps.find(item=>item.path===result.mapPath)
  if (!entry) throw Error('The online package does not contain a supported BSP.')
  return {result,catalog,entry}
}
