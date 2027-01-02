import { normalizeAssetPath } from '../../vendor/cs-viewer/local-assets/source.ts'

type Entry = { path: string; file: File }
export type PackagedBsp = Entry & { root: string; stem: string }
const ASSETS=new Set(['wad','mdl','spr','tga','wav','mp3','ogg'])
const MAX_MAPS=64
const MIB=1024*1024
export const MAP_ARCHIVE_ACCEPT = '.zip,.rar,.7z,.tar,.tgz,.gz,.tbz,.tbz2,.bz2,.txz,.xz,.tzst,.zst,application/zip,application/x-zip-compressed,application/vnd.rar,application/x-rar-compressed,application/x-7z-compressed,application/x-tar,application/gzip,application/x-gzip,application/x-bzip2,application/x-xz,application/zstd,application/x-zstd'
export const isMapArchive = (name:string) => /\.(?:zip|rar|7z|tar|tgz|gz|tbz|tbz2|bz2|txz|xz|tzst|zst)$/i.test(name)
const within=(root:string,path:string)=>!root || path.startsWith(root+'/')
const canonical=(path:string) => {
  const match=path.match(/^(?:models|sprites|gfx\/env|env|sound)\/(.+)$/)
  return match ? path.replace(/^env\//,'gfx/env/') : null
}

export function indexMapArchive(entries: readonly Entry[]) {
  const safe = new Map<string,Entry|null>()
  for(const entry of entries){
    const path=normalizeAssetPath(entry.path)
    if(!path || !entry.file.size)continue
    safe.set(path,safe.has(path)?null:{path,file:entry.file})
  }
  const maps:PackagedBsp[]=[]
  for(const entry of safe.values()){
    if(!entry)continue
    const parts=entry.path.split('/')
    const stem=parts.at(-1)?.replace(/\.bsp$/,'')
    if(!entry.path.endsWith('.bsp') || !stem || !/^[a-z0-9_][a-z0-9_.-]{0,62}$/.test(stem))continue
    const lastMaps=parts.lastIndexOf('maps',parts.length-2)
    const root=parts.slice(0,lastMaps<0?parts.length-1:lastMaps).join('/')
    maps.push({...entry,root,stem})
  }
  if(maps.length>MAX_MAPS)throw Error('The package contains more than 64 maps; open a smaller package.')
  maps.sort((a,b)=>a.path.localeCompare(b.path))
  function resources(map:PackagedBsp, declared:readonly string[]) {
    const byPath=new Map<string,Entry|null>(), wadEntries=new Map<string,Entry|null>()
    const declaredNames=new Set(declared.map(path=>path.split(/[\\/]/).at(-1)?.trim().toLowerCase()))
    for(const [path,entry] of safe){
      if(!within(map.root,path))continue
      const rel=map.root?path.slice(map.root.length+1):path
      const ext=rel.slice(rel.lastIndexOf('.')+1)
      if(!ASSETS.has(ext))continue
      const name=rel.split('/').at(-1)!
      if(ext==='wad'){
        if(rel.includes("/") && !/^(?:maps|wads)\/[^/]+$/.test(rel))continue
        // Respect worldspawn declarations and a package's own map-name WAD, not other maps' archives.
        if(!declaredNames.has(name)&&name!==map.stem+'.wad')continue
        wadEntries.set(name,wadEntries.has(name)?null:entry)
        continue
      }
      const key=canonical(rel)
      if(!key)continue
      byPath.set(key,byPath.has(key)?null:entry)
    }
    const wads=Array.from(wadEntries.values()).filter((e):e is Entry=>!!e).map(e=>e.file)
    const sounds=Array.from(byPath).flatMap(([path,entry])=>entry&&path.startsWith('sound/')?[{...entry,path}]:[])
    const sprites=Array.from(byPath).flatMap(([path,entry])=>entry&&path.startsWith('sprites/')&&path.endsWith('.spr')?[{...entry,path}]:[])
    const models=Array.from(byPath).filter(([path,entry])=>entry&&path.startsWith('models/')&&path.endsWith('.mdl')).length
    const sky=Array.from(byPath).filter(([path,entry])=>entry&&path.startsWith('gfx/env/')&&path.endsWith('.tga')).length
    const safePath=(path:string)=>{const normalized=normalizeAssetPath(path);return normalized?byPath.get(normalized):undefined}
    function has(path:string) { return safePath(path)!==undefined }
    async function read(path:string,signal:AbortSignal){
      signal.throwIfAborted()
      const entry=safePath(path)
      if(!entry)return null
      const cap=path.endsWith('.mdl')?32*MIB:path.endsWith('.tga')?12*MIB:16*MIB
      if(entry.file.size>cap)return null
      const bytes=new Uint8Array(await entry.file.arrayBuffer())
      signal.throwIfAborted()
      return bytes.byteLength===entry.file.size?bytes:null
    }
    function playtestEntries() {
      return Array.from(byPath).flatMap(([path,entry])=>entry?[{path,file:entry.file}]:[])
    }
    const status=(path:string)=>{const entry=safePath(path);return entry===null?'ambiguous':entry?'present':'absent'}
    return {wads,sounds,sprites,models,sky,has,read,status,playtestEntries,wadClaimed:(name:string)=>wadEntries.has(name.toLowerCase())}
  }
  return {maps,resources}
}
