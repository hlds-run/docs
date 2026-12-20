// This is an opt-in deployment prerequisite, not a CDN fallback.
// Distribute only after verifying notices and corresponding source of the
// approved exact Xash 1.2.1 / cs16-client 0.1.2 build and extras.
export const PINNED_CS_RUNTIME = Object.freeze({
  'client_emscripten_wasm32.wasm': '7f96eb8463db2aa236f805d9d96a0133deeb0b351021de68927ed8450bf2c13f',
  'cs_emscripten_wasm32.wasm': 'acb04a7664ce3ab65bd3ee5054601450019abf67edcf0e79491385f7059f3984',
  'filesystem_stdio.wasm': '18daf7355d9b5225570b39d8c0086a4a5b90b4769afa3f9c3350c6b672e7604e',
  'libref_webgl2.wasm': '490b685fd4ad8cb91ca798636d20727a593723be8b00899ca451196889f7c868',
  'menu_emscripten_wasm32.wasm': '6fad56ddcfae12d0650e5e85f2b4cd79e2f44cd23505d5ccb37eccf6bc240821',
  'xash.js': '85e40580f8c1b68b37b87085918c3e4b0ffaa1ffa6c252fa1e5a7ea2640dca41',
  'xash.wasm': 'a517d46bcc34a475b0a6ba09ab533b290000a2de64e0dcfe28229fe73b1a7e55',
});
const MAX_RUNTIME_FILE = 32 * 1024 * 1024;
const sha256=async bytes=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))]
  .map(byte=>byte.toString(16).padStart(2,'0')).join('');

async function readBounded(response){
  const reader=response.body?.getReader();
  if(!reader)throw new Error('The local playtest runtime was empty.');
  let count=0;
  const chunks=[];
  try {
    for(;;){
      const {done,value}=await reader.read();
      if(done)break;
      count+=value.byteLength;
      if(count>MAX_RUNTIME_FILE)throw new Error('A local playtest runtime file exceeds the download limit.');
      chunks.push(value);
    }
  } catch(error) {
    await reader.cancel().catch(()=>{});
    throw error;
  } finally { reader.releaseLock(); }
  if(chunks.length===1){const bytes=chunks[0];return bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);}
  const merged=new Uint8Array(count);
  let offset=0;
  for(const chunk of chunks){merged.set(chunk,offset);offset+=chunk.byteLength;}
  return merged.buffer;
}

export async function readPinnedCsRuntime(base, signal){
  if(base.origin!==location.origin)throw new Error('The local runtime is not configured.');
  return Object.fromEntries(await Promise.all(Object.entries(PINNED_CS_RUNTIME).map(async ([name,digest])=>{
    const response=await fetch(new URL(name,base),{signal,credentials:'omit',redirect:'error'});
    if(!response.ok||Number(response.headers.get('content-length'))>MAX_RUNTIME_FILE)
      throw new Error('The approved local playtest runtime is missing.');
    const bytes=await readBounded(response);
    if(bytes.byteLength>MAX_RUNTIME_FILE||await sha256(bytes)!==digest)
      throw new Error('The local playtest runtime failed its integrity check.');
    return [name,bytes];
  })));
}

// Cache only verified bytes for this page session. Every iframe receives an
// owned copy; transferring buffers must not detach the cached package.
let verifiedLocalRuntime;
export const hasLocalCsRuntime=()=>!!verifiedLocalRuntime;
export const copyLocalCsRuntime=()=>verifiedLocalRuntime &&
  Object.fromEntries(Object.entries(verifiedLocalRuntime).map(([name,bytes])=>[name,bytes.slice(0)]));

export async function readLocalCsRuntime(files,signal,onProgress=()=>{}){
  const paths=new Map();
  if(files.length>128)throw new Error('Choose the build output folder containing the seven pinned runtime files.');
  for(const file of files){
    if(!Object.hasOwn(PINNED_CS_RUNTIME,file.name))continue;
    if(paths.has(file.name))throw new Error('Duplicate runtime file: '+file.name);
    paths.set(file.name,file);
  }
  const bytesByName={};
  let checked=0;
  for(const [name,digest] of Object.entries(PINNED_CS_RUNTIME)){
    signal?.throwIfAborted();
    const file=paths.get(name);
    if(!file)throw new Error('Missing runtime file: '+name);
    if(file.size===0||file.size>MAX_RUNTIME_FILE)throw new Error('Invalid runtime file size: '+name);
    const bytes=await file.arrayBuffer();
    if(await sha256(bytes)!==digest)throw new Error('Runtime file does not match the pinned build: '+name);
    signal?.throwIfAborted();
    bytesByName[name]=bytes;
    onProgress(++checked,Object.keys(PINNED_CS_RUNTIME).length);
  }
  verifiedLocalRuntime=bytesByName;
}
