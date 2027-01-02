// Canonical, browser-only resolver shared by Replay Lab and GoldSrc Studio.
// Provider responses and archive members are untrusted data, never code.
const MiB=1024*1024, MAX_ARCHIVE=64*MiB, MAX_FILE=64*MiB, MAX_TOTAL=192*MiB;
const MAP=/^[a-z0-9_-]{1,63}$/i, GAME=/^[a-z0-9_-]{1,32}$/i;
const gameIds={cstrike:4254,czero:4660,valve:34};
const table=Uint32Array.from({length:256},(_,i)=>{for(let n=0;n<8;n++)i=(i>>>1)^((i&1)?0xedb88320:0);return i>>>0;});
export function normalizeGoldSrcPath(value){
  if(typeof value!=='string'||value.length>240)return null;
  let p=value.replaceAll('\\','/').toLowerCase();
  if(p.startsWith('/')||/[:\x00-\x1f\x7f]/.test(p))return null;
  const parts=p.split('/');
  if(parts.some(s=>!s||s==='.'||s==='..'||!/^[-a-z0-9_. @+()]+$/.test(s)))return null;
  const top=parts.findIndex(s=>['maps','models','sprites','sound','gfx','overviews','wads','env'].includes(s));
  if(/\.wad$/.test(parts.at(-1)))p='wads/'+parts.at(-1);
  else if(top>=0)p=(parts[top]==='env'?'gfx/':'')+parts.slice(top).join('/');
  else if(/\.(bsp|res)$/.test(parts.at(-1)))p='maps/'+parts.at(-1);
  else return null;
  if(!/^(?:maps\/[\w(). @+-]+\.(?:bsp|res)|wads\/[\w(). @+-]+\.wad|models\/(?:[\w(). @+-]+\/)*[\w(). @+-]+\.mdl|sprites\/(?:[\w(). @+-]+\/)*[\w(). @+-]+\.spr|sound\/(?:[\w(). @+-]+\/)*[\w(). @+-]+\.wav|gfx\/env\/[\w(). @+-]+\.(?:tga|bmp)|overviews\/[\w(). @+-]+\.(?:txt|bmp|tga|spr))$/.test(p))return null;
  // Do not load soundtracks, background music, or executables.
  if(p.startsWith('sound/')&&/(?:^|\/)(?:music|songs?|soundtrack)(?:\/|[_. -])/.test(p))return null;
  return p;
}
function asBytes(value){return value instanceof Uint8Array?value:value instanceof ArrayBuffer?new Uint8Array(value):null;}
function bspLumps(bytes){
  if(!(bytes instanceof Uint8Array)||bytes.length<124||bytes.length>MAX_FILE)throw Error('Invalid BSP size');
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  if(view.getInt32(0,true)!==30)throw Error('Expected GoldSrc BSP v30');
  return Array.from({length:15},(_,i)=>{const offset=view.getInt32(4+i*8,true),length=view.getInt32(8+i*8,true);
    if(offset<0||length<0||offset+length>bytes.length||length&&offset<124)throw Error('Invalid BSP lump bounds');
    return bytes.subarray(offset,offset+length);
  });
}
export function goldsrcMapCrc(bytes,game='cstrike'){
  const lumps=bspLumps(asBytes(bytes));let crc=0xffffffff;
  for(let i=0;i<lumps.length;i++){if(i===(game==='bshift'?1:0))continue;for(const byte of lumps[i])crc=(crc>>>8)^table[(crc^byte)&255];}
  return crc>>>0; // GoldSrc CRC_MapFile skips the entity lump and omits final XOR.
}
function dependencyPaths(bytes,game){
  const entities=bspLumps(bytes)[game==='bshift'?1:0];if(entities.length>4*MiB)return [];
  const text=new TextDecoder().decode(entities),paths=new Set();
  for(const [,key,value] of text.matchAll(/"([^"\r\n]{1,128})"\s+"([^"\r\n]{0,4096})"/g)){
    if(key.toLowerCase()==='wad'){for(const wad of value.split(';')){const name=wad.trim().replaceAll('\\','/').split('/').at(-1);const p=normalizeGoldSrcPath(name);if(p)paths.add(p);}}
    else if(key.toLowerCase()==='skyname'&&MAP.test(value)){for(const face of ['rt','bk','lf','ft','up','dn'])paths.add('gfx/env/'+value.toLowerCase()+face+'.tga');}
    else if(/\.(?:mdl|spr|wav)$/i.test(value)){const p=normalizeGoldSrcPath(/\.wav$/i.test(value)&&!/^sound\//i.test(value)?'sound/'+value:value);if(p)paths.add(p);}
  }
  return [...paths];
}
export function resolveMapPackage(entries,{game='cstrike',map,expectedCrc,requiredPaths=[],availablePaths=[],source={provider:'local'}}={}){
  if(!MAP.test(map||'')||!GAME.test(game))throw Error('Invalid map or game name');
  const mapPath='maps/'+map.toLowerCase()+'.bsp', files=new Map();let total=0,count=0;
  for(const entry of entries){
    if(++count>4096)throw Error('Too many archive members');
    const p=normalizeGoldSrcPath(entry.path),bytes=asBytes(entry.bytes);
    if(!p||!bytes||!bytes.length)continue;
    if(bytes.length>MAX_FILE||(total+=bytes.length)>MAX_TOTAL)throw Error('Archive assets exceed limits');
    if(p.startsWith('maps/')&&p!==mapPath&&p!==mapPath.replace(/\.bsp$/,'.res'))continue;
    if(files.has(p))throw Error('Ambiguous duplicate archive path: '+p);
    files.set(p,bytes);
  }
  const bsp=files.get(mapPath);if(!bsp)return null;
  const crc=goldsrcMapCrc(bsp,game),check=Number.isInteger(expectedCrc)&&expectedCrc!==0;
  if(check&&crc!==(expectedCrc>>>0))return null;
  const needed=new Set([mapPath,...dependencyPaths(bsp,game),...requiredPaths.map(normalizeGoldSrcPath).filter(Boolean)]);
  const res=files.get(mapPath.replace(/\.bsp$/,'.res'));
  if(res&&res.length<=MiB)for(const line of new TextDecoder().decode(res).split(/\r?\n/)){const p=normalizeGoldSrcPath(line.split('//')[0].trim().replace(/^"|"$/g,''));if(p)needed.add(p);}
  const available=new Set(availablePaths.map(normalizeGoldSrcPath).filter(Boolean)),missing=[...needed].filter(p=>!files.has(p)&&!available.has(p));
  // Map geometry match is not a guarantee of matching entities or ancillary assets.
  return {files,mapPath,crc,verification:check?'matched':'unverified',dependencies:[...needed],missing,source,warnings:check?['Geometry checksum matches; resource revisions are not individually verified.']:['No recorded geometry checksum; map revision is unverified.']};
}
const cacheName='goldsrc-assets-v1', cacheLimit=4;
function openCache(){
  if(!globalThis.indexedDB)return Promise.resolve(null);
  return new Promise(resolve=>{const r=indexedDB.open(cacheName,1);r.onupgradeneeded=()=>r.result.createObjectStore('maps',{keyPath:'key'});r.onsuccess=()=>resolve(r.result);r.onerror=r.onblocked=()=>resolve(null);});
}
async function cacheRead(key){const db=await openCache();if(!db)return null;return new Promise(resolve=>{const tx=db.transaction('maps'),r=tx.objectStore('maps').get(key);r.onsuccess=()=>resolve(r.result||null);r.onerror=()=>resolve(null);tx.oncomplete=()=>db.close();});}
async function cacheWrite(key,result){const db=await openCache();if(!db)return;return new Promise(resolve=>{const tx=db.transaction('maps','readwrite'),store=tx.objectStore('maps');store.put({key,at:Date.now(),source:result.source,entries:[...result.files].map(([path,bytes])=>({path,bytes}))});const r=store.openCursor(),entries=[];r.onsuccess=()=>{const cursor=r.result;if(cursor){entries.push({key:cursor.primaryKey,at:cursor.value.at});cursor.continue();}else for(const item of entries.sort((a,b)=>b.at-a.at).slice(cacheLimit))store.delete(item.key);};tx.oncomplete=tx.onabort=tx.onerror=()=>{db.close();resolve();};});}
async function boundedResponse(url,{fetchImpl,signal,max=MAX_ARCHIVE,allowFinal}){
  signal?.throwIfAborted();const timeout=AbortSignal.timeout(30000),s=signal?AbortSignal.any([signal,timeout]):timeout;
  const response=await fetchImpl(url,{credentials:'omit',referrerPolicy:'no-referrer',signal:s,mode:'cors'});
  if(!response.ok||!response.body)throw Error('Source unavailable: HTTP '+response.status);
  if(allowFinal&&response.url&&!allowFinal(response.url))throw Error('Unexpected download host');
  const length=Number(response.headers.get('content-length'));if(length>max)throw Error('Download exceeds limit');
  const reader=response.body.getReader(),chunks=[];let total=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;if((total+=value.length)>max)throw Error('Download exceeds limit');chunks.push(value);}}
  finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
  const bytes=new Uint8Array(total);let at=0;for(const chunk of chunks){bytes.set(chunk,at);at+=chunk.length;}return bytes;
}
function safeGb(url){try{const u=new URL(url);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&(u.hostname==='gamebanana.com'||u.hostname==='files.gamebanana.com'||/^filecache\d+\.gamebanana\.com$/.test(u.hostname));}catch{return false;}}
const GB='https://gamebanana.com/apiv11/';
const archiveName=/\.(?:zip|rar|7z|tar|gz|bz2)$/i;
// Public CDN endpoints verified against the provider download and the original
// demo geometry. The generic download redirects through a host without CORS;
// a known public CDN object avoids that extra hop, with a pinned archive hash.
// If a CDN shard disappears or the bytes change, normal provider search resumes.
const verifiedPackages={
  de_tuscan:{crc:4256015598,mod:85281,file:'de_tuscan_3.zip',size:4366316,sha256:'b79cfe6d8aa0e755e1c4326c86587432bffe2515e661d9c02c77efe760b116ac',cdn:'https://filecache39.gamebanana.com/mods/de_tuscan_3.zip'},
  de_mirage:{crc:2603219986,mod:84487,file:'de_mirage.7z',size:3043983,sha256:'9f855d922a1c240d684f526c3f40dbf7b2259409dad41816c6faa8d12cadf332',cdn:'https://filecache39.gamebanana.com/mods/de_mirage.7z'},
  kz_shrubhop_h:{crc:663371080,provider:'KZ-Rush',source:'https://kz-rush.ru/en/maps/cs16/kz_shrubhop_h',file:'kz_shrubhop_h.zip',size:3170820,sha256:'1a4c20ce38644fd8a27f416a595229f568162585e195f16b00aef3820fcbc51d',cdn:'https://hlds-run.github.io/replay-lab/map-packages/kz_shrubhop_h.zip'},
};
async function sha256(bytes){
  const digest=await crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
}

export async function resolveMapAssets({game='cstrike',map,expectedCrc,requiredPaths=[],availablePaths=[],extractArchive,signal,onProgress=()=>{},fetchImpl=fetch}={}){
  game=String(game).toLowerCase();map=String(map||'').toLowerCase();
  if(!MAP.test(map)||!GAME.test(game))throw Error('Invalid map or game name');
  const options={game,map,expectedCrc,requiredPaths,availablePaths},checked=Number.isInteger(expectedCrc)&&expectedCrc!==0;
  const key=game+'/'+map+'/'+(checked?expectedCrc>>>0:'unverified');
  const progress=(phase,detail)=>onProgress({phase,detail});
  progress('cache','Checking local map cache');
  const cached=await cacheRead(key).catch(()=>null)||(checked?await cacheRead(game+'/'+map+'/unverified').catch(()=>null):null);signal?.throwIfAborted();
  if(cached){try{const result=resolveMapPackage(cached.entries,{...options,source:cached.source});if(result){result.fromCache=true;return result;}}catch{}}
  const finish=result=>{if(result)void cacheWrite(key,result).catch(()=>{});return result;};
  const get=(url,max,allowFinal=safeGb)=>boundedResponse(url,{fetchImpl,signal,max,allowFinal});
  const json=async url=>JSON.parse(new TextDecoder().decode(await get(url,2*MiB)));
  const warnings=[];
  const pinned=game==='cstrike'&&Object.hasOwn(verifiedPackages,map)?verifiedPackages[map]:null;
  if(pinned&&(!checked||(expectedCrc>>>0)===pinned.crc)&&typeof extractArchive==='function'){
    try{
      progress('download','Downloading verified '+map+' package');
      const bytes=await get(pinned.cdn,MAX_ARCHIVE,pinned.provider==="KZ-Rush"?url=>url===pinned.cdn:safeGb);
      if(bytes.length!==pinned.size||await sha256(bytes)!==pinned.sha256)throw Error('Verified archive checksum mismatch');
      progress('extract','Extracting map assets');
      const entries=await extractArchive(bytes,pinned.file,{signal});
      signal?.throwIfAborted();
      progress('verify','Checking BSP geometry');
      const result=resolveMapPackage(entries,{...options,source:{provider:pinned.provider||'GameBanana',url:pinned.source||'https://gamebanana.com/mods/'+pinned.mod,archiveUrl:pinned.cdn}});
      if(result&&result.crc===pinned.crc)return finish(result);
      warnings.push('Verified package BSP does not match');
    }catch(e){if(signal?.aborted)throw e;warnings.push(String(e.message||e));}
  }
  progress('search','Searching GameBanana for '+map);
  if((gameIds[game]||checked)&&typeof extractArchive==='function'){
    try{
      const data=await json(GB+'Util/Search/Results?'+new URLSearchParams({_sSearchString:map,_sModelName:'Mod',...(gameIds[game]?{_idGameRow:gameIds[game]}:{}),_nPage:1}));
      const candidates=(data._aRecords||[]).filter(r=>r._aRootCategory?._sName==='Maps'&&r._bHasFiles&&Number.isSafeInteger(r._idRow)&&typeof r._sName==='string')
        .sort((a,b)=>Number(b._sName.toLowerCase()===map)-Number(a._sName.toLowerCase()===map)).slice(0,5);
      let attempted=0;
      for(const row of candidates){
        signal?.throwIfAborted();
        try{
          const p=await json(GB+'Mod/'+row._idRow+'/ProfilePage');
          // Do not fetch records flagged by moderators or known unauthorized uploads.
          if(p._bIsPrivate||p._bIsTrashed||p._bIsWithheld||p._sModeratorNotice)continue;
          for(const file of [...(p._aFiles||[])].sort((a,b)=>Number(String(b._sFile||'').toLowerCase().includes(map))-Number(String(a._sFile||'').toLowerCase().includes(map)))){
            if(attempted>=6)break;
            if(file._bIsArchived||!archiveName.test(file._sFile||'')||!Number.isSafeInteger(file._nFilesize)||file._nFilesize<=0||file._nFilesize>MAX_ARCHIVE||!/^https:\/\/gamebanana\.com\/dl\/\d+$/.test(file._sDownloadUrl||'')||file._sAvResult&&file._sAvResult!=='clean')continue;
            attempted++;
            try{
              progress('download','Downloading '+row._sName);
              const bytes=await get(file._sDownloadUrl,MAX_ARCHIVE);if(bytes.length!==file._nFilesize)throw Error('Archive size mismatch');
              progress('extract','Extracting map assets');
              const entries=await extractArchive(bytes,file._sFile,{signal});
              signal?.throwIfAborted();progress('verify','Checking BSP geometry');
              const result=resolveMapPackage(entries,{...options,source:{provider:'GameBanana',url:'https://gamebanana.com/mods/'+row._idRow,archiveUrl:file._sDownloadUrl}});
              if(result)return finish(result);
              warnings.push('No matching BSP in '+row._sName);
            }catch(e){if(signal?.aborted)throw e;warnings.push(String(e.message||e));}
          }
        }catch(e){if(signal?.aborted)throw e;warnings.push(String(e.message||e));}
      }
    }catch(e){if(signal?.aborted)throw e;warnings.push(String(e.message||e));}
  }
  // The public repository is a direct-download fallback, not a rehost. Use
  // an immutable tree revision, and never search/download arbitrary repositories.
  if(game==='cstrike'){
    const repo='TheBestPlan/cs16-maps',revision='9d79e0b75d0c38d9c10cdb3528753ea3ee7fa5cf';
    const treeUrl='https://api.github.com/repos/'+repo+'/git/trees/'+revision+'?recursive=1';
    const trustedGitHub=url=>{try{const u=new URL(url);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&['api.github.com','media.githubusercontent.com','raw.githubusercontent.com'].includes(u.hostname);}catch{return false;}};
    try{
      progress('search','Searching pinned public map archive');
      let tree=null;
      try{tree=JSON.parse(new TextDecoder().decode(await get(treeUrl,2*MiB,trustedGitHub)));}catch(e){if(signal?.aborted)throw e;}
      const candidates=(tree?.tree||[]).filter(entry=>entry.type==='blob'&&typeof entry.path==='string'&&entry.path.toLowerCase().endsWith('/cstrike/maps/'+map+'.bsp'));
      // GitHub API is rate-limited independently of its public media service.
      // The pinned repository uses this conventional package path; try it
      // directly when the tree is unavailable, rather than needing credentials.
      if(candidates.length===0&&!tree)candidates.push({path:'counter-strike/'+map+'/cstrike/maps/'+map+'.bsp'});
      if(candidates.length===1){
        const mapEntry=candidates[0],prefix=mapEntry.path.slice(0,-('maps/'+map+'.bsp').length),base='https://media.githubusercontent.com/media/'+repo+'/'+revision+'/';
        const download=async entry=>{const suffix=entry.path.split('/').map(encodeURIComponent).join('/');try{return await get(base+suffix,MAX_FILE,trustedGitHub);}catch(e){if(signal?.aborted)throw e;return get('https://raw.githubusercontent.com/'+repo+'/'+revision+'/'+suffix,MAX_FILE,trustedGitHub);}};
        progress('download','Downloading '+map+' from public archive');
        const bsp=await download(mapEntry);
        const source={provider:'GitHub map archive',url:'https://github.com/'+repo+'/tree/'+revision+'/'+prefix.split('/').filter(Boolean).map(encodeURIComponent).join('/'),archiveUrl:base+mapEntry.path.split('/').map(encodeURIComponent).join('/')};
        const initial=resolveMapPackage([{path:'maps/'+map+'.bsp',bytes:bsp}],{...options,source});
        if(initial){
          const entries=[{path:'maps/'+map+'.bsp',bytes:bsp}];let total=bsp.length,needed=new Set(initial.dependencies),available=new Set(availablePaths.map(normalizeGoldSrcPath).filter(Boolean));
          let matching=[];
          if(tree){
            matching=(tree.tree||[]).filter(e=>e.type==='blob'&&typeof e.path==='string'&&e.path.startsWith(prefix)&&e.path!==mapEntry.path).map(e=>({entry:e,path:normalizeGoldSrcPath(e.path.slice(prefix.length))})).filter(e=>e.path&&(needed.has(e.path)||/^(?:wads|models|sprites|gfx|overviews)\//.test(e.path)||e.path==='maps/'+map+'.res')).sort((a,b)=>Number(needed.has(b.path))-Number(needed.has(a.path))).slice(0,128);
          }else{
            // Without a listing only fetch explicit map/resource references.
            const resPath='maps/'+map+'.res';
            try{const res=await download({path:prefix+resPath});if(res.length<=MiB){entries.push({path:resPath,bytes:res});total+=res.length;needed=new Set(resolveMapPackage(entries,{...options,source}).dependencies);}}catch(e){if(signal?.aborted)throw e;}
            matching=[...needed].filter(p=>p!==initial.mapPath&&!available.has(p)).slice(0,48).map(path=>({entry:{path:prefix+path},path}));
          }
          for(let offset=0;offset<matching.length&&total<MAX_TOTAL;offset+=4){
            signal?.throwIfAborted();await Promise.all(matching.slice(offset,offset+4).map(async ({entry,path})=>{
              try{
                let bytes;try{bytes=await download(entry);}catch(e){if(signal?.aborted)throw e;if(tree||!path.startsWith('wads/'))throw e;bytes=await download({path:prefix+path.slice(5)});}
                if(total+bytes.length<=MAX_TOTAL){entries.push({path,bytes});total+=bytes.length;}
              }catch(e){if(signal?.aborted)throw e;warnings.push('Unavailable resource: '+path);}
            }));
          }
          progress('verify','Checking BSP geometry and packaged assets');
          const result=resolveMapPackage(entries,{...options,source});if(result){result.warnings.push(...warnings.filter(w=>w.startsWith('Unavailable resource:')).slice(0,10));return finish(result);}
        }
      }
    }catch(e){if(signal?.aborted)throw e;warnings.push(String(e.message||e));}
  }
  // Verified archive fallback for this archived community map, not a bulk mirror.
  if(game==='cstrike'&&map==='bkz_goldbhop'&&checked&&expectedCrc>>>0===1706523608){
    const archiveUrl='https://ia601000.us.archive.org/view_archive.php?archive=%2F28%2Fitems%2Fteam9000-launch-cs-1.6-maps%2Fcstrike-1.6-maps.zip&file=cstrike-1.6-maps%2Fmaps%2Fbkz_goldbhop.bsp';
    try{progress('download','Checking archived community BSP');const bytes=await get(archiveUrl,MAX_FILE,u=>{const p=new URL(u);return p.protocol==='https:'&&p.hostname.endsWith('.archive.org');});
      const result=resolveMapPackage([{path:'maps/'+map+'.bsp',bytes}],{...options,source:{provider:'Internet Archive',url:'https://archive.org/details/team9000-launch-cs-1.6-maps',archiveUrl}});if(result)return finish(result);
    }catch(e){if(signal?.aborted)throw e;warnings.push(String(e.message||e));}
  }
  progress('search',warnings.length?'No verified package: '+warnings[0]:'No compatible map package found');
  return null;
}
