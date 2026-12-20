import { HUD_LIST_LIMITS, weaponHudFileName } from './studio-weapon-hud.mjs';

export const HUD_FOLDER_LIMITS = Object.freeze({ files:12000, mounts:6, weaponLists:512 });
const compare = (a,b) => a < b ? -1 : a > b ? 1 : 0;
const rank = source => source.mod === 'cstrike' ? 0 : source.mod === 'valve' ? 2 : 1;

export function indexHudSpriteFolder(files, mount) {
  if (files.length > HUD_FOLDER_LIMITS.files) throw Error('Choose a directory with up to 12,000 files, or open cstrike/sprites directly.');
  const sources = new Map(), lists = [], unique = new Set(), ordered = [];
  for (const file of files) {
    const path = file.webkitRelativePath;
    if (typeof path !== 'string' || path.length > 768 || /[\\:\x00-\x1f\x7f]/.test(path)) continue;
    const parts = path.split('/');
    const name=parts.at(-1), folder=parts.at(-2)?.toLowerCase();
    if (parts.length < 2 || parts.some(part=>!part || part==='.' || part==='..') || name!==file.name || parts.length>2 && folder!=='sprites') continue;
    const isList = /.txt$/i.test(name) && !!weaponHudFileName(name);
    if ((isList && file.size <= HUD_LIST_LIMITS.bytes) || /^[a-z0-9_{}!+@~=-]{1,63}.spr$/i.test(name))
      ordered.push({file,path,key:path.toLowerCase(),parts,name,isList});
  }
  ordered.sort((a,b)=>compare(a.key,b.key)||compare(a.path,b.path));
  for (const {file,path,key,parts,name,isList} of ordered) {
    if (unique.has(key)) continue;
    unique.add(key);
    const folder=parts.slice(0,-1).join('/');
    const sourceId=mount+':'+folder.toLowerCase();
    let source=sources.get(sourceId);
    if (!source) {
      source={id:sourceId,mount,mod:parts.length>2 ? parts.at(-3).toLowerCase() : '',
        gameRoot:parts.slice(0,-3).join('/').toLowerCase(),sheets:new Map()};
      sources.set(sourceId,source);
    }
    if (isList) {
      if (lists.length>=HUD_FOLDER_LIMITS.weaponLists) throw Error('More than 512 weapon lists found. Choose a narrower sprites directory.');
      lists.push({id:mount+':'+key,source,filename:name,path,file});
    } else source.sheets.set(name.slice(0,-4).toLowerCase(),{file,path});
  }
  return {sources:[...sources.values()],lists};
}
export function sortHudSpriteLists(lists) {
  return [...lists].sort((a,b)=>rank(a.source)-rank(b.source)||compare(a.path.toLowerCase(),b.path.toLowerCase())||a.source.mount-b.source.mount);
}
export function findHudFolderSprite(sources,list,stem) {
  if (!list) return null;
  const key=stem.toLowerCase(), local=list.source;
  if (local.sheets.has(key)) return local.sheets.get(key);
  const priority=s=>s.mount===local.mount ? 0 : s.mod==='valve' ? 1 : 2;
  const fallback=sources.filter(s=>s.sheets.has(key) &&
    (s.mod==='valve' && (s.mount!==local.mount || s.gameRoot===local.gameRoot) || s.mod==='' && s.mount!==local.mount));
  fallback.sort((a,b)=>priority(a)-priority(b)||a.mount-b.mount||compare(a.id,b.id));
  return fallback[0]?.sheets.get(key) ?? null;
}
