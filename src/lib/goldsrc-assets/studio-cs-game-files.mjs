const GAME_FILE_LIMIT = 16000;
const GAME_ASSET_LIMIT = 12000;
const GAME_ASSET_BYTES = 550 * 1024 * 1024;
const MAX_GAME_FILE_BYTES = 128 * 1024 * 1024;
const safeGameSegment = /^[a-z0-9._ +!{}&()\[\]#-]{1,120}$/i;
const gameAssetExtension = /\.(wad|mdl|spr|wav|mp3|ogg|tga|bmp|png|dds|pal|res|txt|lst|kv|nav|dat|sc)$/i;

export function isCsGameAssetPath(path) {
  if(typeof path!=='string' || path!==path.toLowerCase() || !gameAssetExtension.test(path))return false;
  const segments=path.split('/');
  return segments.length>=2 && ['valve','cstrike'].includes(segments[0]) &&
    segments.every(segment=>safeGameSegment.test(segment) && segment!=='.' && segment!=='..') &&
    (!path.endsWith('.sc') || /^(valve|cstrike)\/events\//.test(path));
}

export function assertCsGameAssetSet(entries) {
  if(![...entries.keys()].some(path=>path.startsWith('valve/')) ||
    ![...entries.keys()].some(path=>path.startsWith('cstrike/models/'))) {
    throw new Error('Choose the common folder that contains both valve/ and cstrike/ with game assets. A dedicated-server-only folder may not include the full CS 1.6 client assets.');
  }
  let bytes=0;
  for(const file of entries.values())bytes+=file.size;
  if(entries.size>GAME_ASSET_LIMIT || bytes>GAME_ASSET_BYTES)
    throw new Error('Choose a smaller game folder (up to 12,000 assets and 550 MiB).');
  return bytes;
}

// Capture relative paths at the file picker so the sandbox can validate them
// explicitly without depending on directory-picker metadata after transfer.
export function collectCsGameAssets(files) {
  if(files.length>GAME_FILE_LIMIT)throw new Error('Choose a smaller game folder containing valve/ and cstrike/.');
  const chosen=new Map();
  for(const file of files) {
    const segments=(file.webkitRelativePath??'').toLowerCase().split('/');
    const i=segments.findIndex(part=>part==='valve'||part==='cstrike');
    if(i<0)continue;
    const path=segments.slice(i).join('/');
    if(isCsGameAssetPath(path) && file.size<=MAX_GAME_FILE_BYTES && !chosen.has(path))chosen.set(path,file);
  }
  assertCsGameAssetSet(chosen);
  return [...chosen];
}

export function unpackCsGameAssets(assets) {
  if(!Array.isArray(assets) || assets.length>GAME_ASSET_LIMIT)throw new Error('Invalid local game assets.');
  const chosen=new Map();
  for(const pair of assets) {
    if(!Array.isArray(pair) || pair.length!==2)continue;
    const [path,file]=pair;
    if(isCsGameAssetPath(path) && file instanceof File && file.size<=MAX_GAME_FILE_BYTES && !chosen.has(path))
      chosen.set(path,file);
  }
  return chosen;
}
