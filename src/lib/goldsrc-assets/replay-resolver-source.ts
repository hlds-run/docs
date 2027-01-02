import {normalizeAssetPath,type LocalAssetSource,type AssetSource} from '../../vendor/cs-viewer/local-assets/source.ts'
import {goldsrcMapCrc} from './vendor/goldsrc-asset-resolver.mjs'
import type {resolveStudioMap} from './studio-asset-resolver.ts'

export type OnlineReplayReceipt = NonNullable<Awaited<ReturnType<typeof resolveStudioMap>>>['result']

type StockSource={ paths:readonly string[]; read(path:string):Promise<Uint8Array|null> };
type Options={
  game:string; map:string; expectedCrc?:number; signal:AbortSignal;
  resolve: (options: {game:string; map:string; expectedCrc?:number; availablePaths?:string[]; signal:AbortSignal; onProgress?: (progress:{phase:string;detail:string})=>void}) => Promise<{result:OnlineReplayReceipt}|null>;
  stock?: StockSource|Promise<StockSource|null>;
  onProgress?:(progress:{phase:string;detail:string})=>void;
  onResolved?:(result:OnlineReplayReceipt)=>void;
}

/** The viewer requests the map first, then its actual game-relative paths.
 * Do not change the renderer or replace a selected local map (even ambiguous).
 * Only a missing/mismatched stock map can trigger a community resolution. */
export function createReplayResolverSource(local: LocalAssetSource, primary:AssetSource, options:Options):AssetSource & {prefetchMap():void} {
  const mapPath='maps/'+options.map.toLowerCase().replace(/\.bsp$/,'')+'.bsp'
  let online:OnlineReplayReceipt|null=null;
  let resolution:Promise<OnlineReplayReceipt|null>|null=null;
  const stockTask=Promise.resolve(options.stock??null);
  function localKey(key:string){return key===mapPath.replace(/\.bsp$/,'.wad')?'wads/'+key.slice(5):key}
  function canonical(key:string){return localKey(key).replace(/^env\//,'gfx/env/')}
  let mapRequest:Promise<Uint8Array|null>|null=null;
  const loadMap=async()=>{
    const result=await primary.read(mapPath);
    options.signal.throwIfAborted();
    if(local.hasSelection(mapPath))return result;
    if(result){
      try{if(!options.expectedCrc||goldsrcMapCrc(result,options.game)===(options.expectedCrc>>>0))return result;}catch{/* incompatible stock BSP */}
    }
    const stock=await stockTask;options.signal.throwIfAborted();
    resolution??=options.resolve({game:options.game,map:options.map,expectedCrc:options.expectedCrc,availablePaths:[...(stock?.paths??[]),...local.wadPaths()],signal:options.signal,onProgress:options.onProgress}).then(value=>value?.result??null);
    online=await resolution;
    options.signal.throwIfAborted();
    if(online){options.onResolved?.(online);return online.files.get(mapPath)??null;}
    return null;
  };
  const requestMap=()=>mapRequest??=loadMap();
  return {
    // Start independently of the DEM decoder, but retain the same promise for
    // the renderer. The read still enforces local priority and checksum.
    prefetchMap(){void requestMap().catch(()=>{});},
    preferIndexedWads:true,
    wadPaths:()=>[...new Set([...(primary.wadPaths?.()??[]),...Array.from(online?.files.keys()??[]).filter(path=>path.startsWith('wads/'))])],
    async read(path){
      options.signal.throwIfAborted();
      const key=normalizeAssetPath(path);
      if(!key)throw Error('Invalid replay asset path.');
      if(key===mapPath)return requestMap();
      if(!online)return primary.read(key);
      const supplied=await local.read(localKey(key));
      options.signal.throwIfAborted();
      if(supplied||local.hasSelection(localKey(key)))return supplied;
      const packaged=online.files.get(canonical(key));
      if(packaged)return packaged;
      const stock=await stockTask;if(!stock)return null;const commonStock=new Set(stock.paths);
      // Only already indexed first-party stock resources; never a URL from a DEM.
      const wanted=canonical(key);
      for(const candidate of [wanted,wanted.startsWith('wads/')?wanted.slice(5):wanted]){
        if(!candidate.startsWith('maps/')&&commonStock.has(candidate))return stock.read(candidate);
      }
      return null;
    },
  };
}
