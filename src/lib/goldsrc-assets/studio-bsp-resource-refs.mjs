const extensions={
  model:/[.]mdl$/i,
  sprite:/[.]spr$/i,
  sound:/[.](?:wav|mp3|ogg)$/i,
};
const expectedRoot={model:'models/',sprite:'sprites/',sound:'sound/'};
const fallback=new Map([['model','model'],['sprite','sprite'],['noise','sound'],['noise1','sound'],['noise2','sound'],['noise3','sound'],['sample','sound'],['sound','sound']]);
const pathTypes=new Map([['studio','model'],['model','model'],['sprite','sprite'],['sound','sound']]);

/**
 * Literal file fields only: no inferred NPC/ambient assets, sound events or runtime targets.
 * The supplied lookup checks already indexed names and must not read bytes or initiate fetches.
 */
export function bspPointResourceRefs(entity,definition,normalizePath,lookup) {
  if(!entity || definition?.kind!=='point')return {rows:[],total:0};
  const rows=[],seen=new Set();
  for(const [key,value] of entity.fields){
    const name=key.toLowerCase(), text=value,descriptor=definition.keys.get(name);
    if(!text.trim() || text.startsWith('*') || descriptor?.io || descriptor?.alternateTypes?.length)continue;
    const defined=pathTypes.get(descriptor?.type);
    let kind=defined??fallback.get(name);
    if(!defined && (name==='model'||name==='sprite') && extensions.sprite.test(text))kind='sprite';
    if(!kind || (!defined && !extensions[kind].test(text)))continue;
    const rawPath=text.replaceAll('\\','/');
    const candidate=kind==='sound'&&!/^sound\//i.test(rawPath)?'sound/'+rawPath:rawPath;
    const path=normalizePath(candidate);
    const valid=path && path.startsWith(expectedRoot[kind]) && extensions[kind].test(path)
      && !/[\x00-\x1f\x7f]/.test(value);
    const identity=name+'\x00'+(valid?path:value);
    if(seen.has(identity))continue;
    seen.add(identity);
    if(rows.length<24)rows.push({key,value,path:valid?path:null,status:valid?lookup(path):'invalid'});
  }
  return {rows,total:seen.size};
}

export function bspIndexedResourceStatus(path,{packageStatus,stockFiles,stockExpected}={}) {
  const local=packageStatus?.(path);
  if(local==='present'||local==='ambiguous')return local;
  if(stockFiles && Object.hasOwn(stockFiles,path))return 'stock';
  if(stockExpected && !stockFiles)return 'unavailable';
  if(local==='absent' || stockFiles)return 'absent';
  return 'unscanned';
}
