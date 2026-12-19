/**
 * Original read-only map publication audit. It does not evaluate any map keys,
 * resolve arbitrary paths, open a game directory, or generate the live engine list.
 * GoldSrc path limit and behavior below describe the pinned upstream builds.
 */
const rebase='https://github.com/rehlds/ReHLDS/blob/8305936010ccd038af7665a17527df5c53965f58/rehlds/';
const valve='https://github.com/ValveSoftware/halflife/blob/b1b5cf5892918535619b2937bb927e46cb097ba1/dlls/';
export const MAP_PREFLIGHT_SOURCES=Object.freeze({
  wad:rebase+'engine/textures.cpp#L80-L123',
  sky:rebase+'engine/sv_main.cpp#L5542-L5586',
  generic:rebase+'engine/sv_main.cpp#L5662-L5785',
  tables:rebase+'engine/sv_main.cpp#L5787-L5856',
  pathLimit:rebase+'common/qlimits.h#L20',
  sound:valve+'sound.cpp#L221-L238',
  effects:valve+'effects.cpp',
  world:valve+'world.cpp#L670-L679',
  breakable:valve+'func_break.cpp',
});
const max={path:63,wadNames:128,archives:16,catalogEntries:262144,entityFields:240000,resources:4096,issues:100,refs:12,materials:8192};
const commonWads=new Set([
  // Engine exceptions, common base-game roots, and stock Counter-Strike 1.6 map WAD names.
  'halflife.wad','xeno.wad','decals.wad','liquids.wad','fonts.wad','gfx.wad','cached.wad','spraypaint.wad',
  'cstrike.wad','cstraining.wad','cs_assault.wad','cs_747.wad','cs_cbble.wad','cs_office.wad','de_airstrip.wad',
  'de_aztec.wad','de_storm.wad','de_vertigo.wad','cs_bdog.wad','cs_havana.wad','cs_dust.wad','de_piranesi.wad',
  'n0th1ng.wad','ajawad.wad','prodigy.wad','itsitaly.wad','torntextures.wad','chateau.wad','tswad.wad',
  'tfc.wad','opfor.wad','gearbox.wad','dod.wad','dmc.wad','ricochet.wad','czero.wad',
]);
const commonStockPaths=new Set([
  'models/player.mdl','models/hostage.mdl','models/can.mdl','models/woodgibs.mdl','models/glassgibs.mdl',
  'models/germangibs.mdl','models/hgibs.mdl','sprites/laserbeam.spr','sprites/glow01.spr','sprites/dot.spr',
  'sound/common/null.wav','sound/player/sprayer.wav',
]);
const sevenBitStem=/^[A-Za-z0-9_][A-Za-z0-9_-]*$/;
const winDevice=/^(?:aux|con|nul|prn|com[1-9]|lpt[1-9])$/i;
const goodSegment=s=>sevenBitStem.test(s)&&!winDevice.test(s);
const sortText=(a,b)=>a<b?-1:a>b?1:0;
const sortPath=(a,b)=>sortText(a.toLowerCase(),b.toLowerCase())||sortText(a,b);
const safeBspTexture=v=>typeof v==='string'&&v.length>0&&v.length<=16&&/^[ -~]+$/.test(v)&& !/[\\/:]/.test(v)?v:null;
const entityLabel=v=>typeof v==='string'&&v.length<=64&&/^[A-Za-z0-9_-]+$/.test(v)?v:'(unrecognized)';
const webName=v=>typeof v==='string'&&v.length<=max.path&&goodSegment(v)?v:null;
function resPath(raw) {
  // Standard engine path, restricted to a portable subset of valid filenames.
  // Never fix up an absolute path, a traversal step, URI or an embedded control character.
  if(typeof raw!=='string'||raw.length>max.path||raw.includes('..'))return null;
  const parts=raw.split('/'),tail=parts.pop(),m=/^([A-Za-z0-9_][A-Za-z0-9_-]*)\.([A-Za-z0-9]{3})$/.exec(tail);
  return m&&goodSegment(m[1])&&parts.every(goodSegment)?raw:null;
}
export function normalizeMapWadName(name) {
  return typeof name==='string'&&/^[^/\\]+\.wad$/i.test(name)?resPath(name):null;
}
function excludedWad(name) {
  const lower=name.toLowerCase();
  if(/pldecal|tempdecal/.test(lower))return 'client-decal';
  return commonWads.has(lower)?'stock':null;
}
function mapStem(filename) {
  return typeof filename==='string'&&/\.bsp$/i.test(filename)&&resPath('maps/'+filename)?webName(filename.slice(0,-4)):null;
}
const rule=(kind,confidence)=>Object.freeze({kind,confidence});
const modelTyped=rule('model','typed');
const renderTyped=rule('render','typed');
const spriteTyped=rule('sprite','typed');
const soundTyped=rule('sound','typed');
const modelUnknown=rule('render','uncertain');
const soundUnknown=rule('sound','uncertain');
const knownModelClasses=new Set(['cycler','cycler_sprite','cycler_wreckage','cycler_weapon','env_glow','env_sprite','monster_generic','monster_furniture']);
const uncertainSoundKeys=new Set(['sound','soundfile','noise','noise1','noise2','noise3','startsound','stopsound','movesound','rotatesound']);
function fieldRule(classname,key) {
  if(key==='model')return knownModelClasses.has(classname)?renderTyped:modelUnknown;
  if((classname==='env_beam'||classname==='env_lightning')&&key==='texture')return spriteTyped;
  if(classname==='env_laser'&&(key==='texture'||key==='endsprite'))return spriteTyped;
  if(classname==='env_shooter'&&key==='shootmodel')return modelTyped;
  if((classname==='func_breakable'||classname==='func_pushable')&&key==='gibmodel')return modelTyped;
  if((classname==='ambient_generic'&&key==='message')||(classname==='env_message'&&key==='messagesound'))return soundTyped;
  if((classname==='func_rotating'&&key==='message')||uncertainSoundKeys.has(key))return soundUnknown;
  return null;
}
function fileFromValue(rule,raw) {
  if(typeof raw!=='string'||!raw)return {skip:true};
  if(/^\*\d+$/.test(raw) && rule.kind!=='sound')return {signal:'inline-brush'};
  if(raw[0]==='!'&&rule.kind==='sound')return {signal:'sentence'};
  const ext=/\.([A-Za-z0-9]+)$/.exec(raw)?.[1]?.toLowerCase();
  const expected=rule.kind==='sound'?['wav','mp3']:rule.kind==='render'?['mdl','spr']:rule.kind==='model'?['mdl']:['spr'];
  // Plain integers/enums are common for mod fields such as movesound.
  if(rule.confidence==='uncertain'&&!ext&&!/[\\/]/.test(raw))return {skip:true};
  if(!expected.includes(ext))return {reason:'unsupported-file-value'};
  if(!resPath(raw))return {reason:'unsafe-or-nonportable-path'};
  let path=raw,confidence=rule.confidence,kind=rule.kind;
  if(kind==='sound'){
    if(/^sound\//i.test(raw))confidence='uncertain'; // HLSDK expects a sample relative to the sound directory.
    else path='sound/'+raw;
    if(ext==='mp3')confidence='uncertain'; // ordinary PRECACHE_SOUND is not an MP3 player.
  }else if(ext==='mdl'){
    kind='model'; if(!/^models\//i.test(path))return {reason:'unexpected-asset-directory'};
  }else{
    kind='sprite'; if(!/^sprites\//i.test(path))return {reason:'unexpected-asset-directory'};
  }
  if(!resPath(path))return {reason:'unsafe-or-nonportable-path'};
  return {path,kind,confidence};
}
function wadCoverage(map,catalog,issue) {
  const named=new Map(),lumps=[],wanted=new Set();
  for(const name of map.wadFiles.slice(0,max.wadNames)){
    const label=normalizeMapWadName(name);
    if(!label){issue('unsafe-or-nonportable-wad-name');continue;}
    const key=label.toLowerCase();
    if(!named.has(key))named.set(key,{name:label,excluded:excludedWad(label),copies:0,exactNameCopies:0,matchedTextureSlots:0});
  }
  if(map.wadFiles.length>max.wadNames)issue('wad-directory-limit');
  for(const m of map.materials.slice(0,max.materials)){
    if(m.kind!=='external')continue;
    const name=safeBspTexture(m.name); if(name)wanted.add(name.toLowerCase());else issue('invalid-external-texture-name');
    lumps.push({index:m.index,name,width:m.width,height:m.height});
  }
  if(map.materials.length>max.materials)issue('material-directory-limit');
  const archives=[],found=new Map();let visited=0;
  for(const entry of catalog.slice(0,max.archives)){
    const label=normalizeMapWadName(entry?.name);
    if(!label||!Array.isArray(entry.entries)){issue('unusable-open-wad-catalog');continue;}
    const key=label.toLowerCase(),declared=named.get(key);
    const archive={name:label,declared:!!declared,exactFileName:declared?.name===label,matchedTextureSlots:0};
    archives.push(archive);
    if(declared){declared.copies++;if(archive.exactFileName)declared.exactNameCopies++;}
    for(const e of entry.entries) {
      if(visited++>=max.catalogEntries){issue('open-wad-scan-limit');break;}
      if(e?.kind && e.kind!=='miptex')continue;
      const name=safeBspTexture(e?.name)?.toLowerCase();
      if(!name||!wanted.has(name))continue;
      if(!found.has(name))found.set(name,new Map());
      const matches=found.get(name);
      matches.set(archive,(matches.get(archive)||0)+1);
    }
    if(visited>max.catalogEntries)break;
  }
  if(catalog.length>max.archives)issue('open-wad-catalog-limit');
  const missingDeclared=named.size-[...named.values()].filter(x=>x.copies).length;
  const externalTextures=lumps.map(l=>{
    if(!l.name)return {...l,status:'invalid-name',declaredMatches:[],otherMatches:[]};
    const matches=found.get(l.name.toLowerCase())??[],declaredMatches=[],otherMatches=[],credit=new Set();
    for(const [a,count] of matches){
      a.matchedTextureSlots++;
      const item={archiveName:a.name,matchingEntries:count,exactFileName:a.exactFileName};
      if(a.declared){
        declaredMatches.push(item);
        credit.add(named.get(a.name.toLowerCase()));
      }else otherMatches.push(item);
    }
    for(const row of credit)row.matchedTextureSlots++;
    const count=declaredMatches.reduce((n,a)=>n+a.matchingEntries,0);
    const status=count>1?'multiple-declared-matches':count===1?'one-declared-match':otherMatches.length?'only-unlisted-matches':'no-open-match';
    return {...l,status,declaredMatches,otherMatches};
  });
  const wads=[...named.values()].map(({excluded,...a})=>({...a,mode:excluded||(!lumps.length?'embedded-only':'legacy-res-candidate')}));
  return {wads,openWads:archives,unopenedDeclaredWads:missingDeclared,externalTextures};
}
export function buildMapPublicationAudit(map,{filename='',wadCatalog=[]}={}) {
  if(map?.version!==30||!Array.isArray(map.wadFiles)||!Array.isArray(map.materials)||!Array.isArray(map.entities))throw new TypeError('Expected an inspected GoldSrc BSP v30 map.');
  const issues=[],counts=new Map(),shared=new Map(),skies=new Map();let fields=0,brushLinks=0,sentences=0,limitedResources=false;
  const issue=(code,source)=>{
    counts.set(code,(counts.get(code)||0)+1);
    if(issues.length<max.issues)issues.push(source?{code,source}:{code});
  };
  if(!Array.isArray(wadCatalog))throw new TypeError('Expected an array of open WAD directories.');
  const {wads,openWads,unopenedDeclaredWads,externalTextures}=wadCoverage(map,wadCatalog,issue);
  outer: for(const e of map.entities){
    const classname=entityLabel(e.classname),lower=classname.toLowerCase();
    for(const [rawKey,value] of e.fields){
      if(++fields>max.entityFields){issue('entity-field-scan-limit');break outer;}
      const key=typeof rawKey==='string'?rawKey.toLowerCase():'';
      const source={entityIndex:e.index,classname,key:entityLabel(rawKey)};
      if(lower==='worldspawn'&&key==='skyname'){
        if(!value)continue;
        const name=webName(value);
        if(!name||!resPath('gfx/env/'+name+'bk.tga')){issue('unsafe-or-nonportable-sky-name',source);continue;}
        if(skies.has(name))continue;
        if(skies.size>=32){issue('sky-name-limit',source);continue;}
        const suffix=['bk','dn','ft','lf','rt','up'];
        const faces=ext=>suffix.map(direction=>'gfx/env/'+name+direction+'.'+ext);
        skies.set(name,{name,mode:name.toLowerCase()==='desert'?'stock-fallback':'compare-target-install',tga:faces('tga'),bmp:faces('bmp'),source});
        continue;
      }
      const rule=fieldRule(lower,key);
      if(!rule)continue;
      const file=fileFromValue(rule,value);
      if(file.skip)continue;
      if(file.reason){issue(file.reason,source);continue;}
      if(file.signal==='inline-brush'){brushLinks++;continue;}
      if(file.signal==='sentence'){sentences++;continue;}
      let row=shared.get(file.path);
      if(!row){
        if(shared.size>=max.resources){if(!limitedResources){limitedResources=true;issue('file-reference-limit');}continue;}
        row={path:file.path,kind:file.kind,mode:commonStockPaths.has(file.path.toLowerCase())?'common-stock':file.confidence==='typed'?'typed-precache':'mod-dependent',references:0,sources:[]};
        shared.set(file.path,row);
      }else if(row.mode==='mod-dependent'&&file.confidence==='typed')row.mode='typed-precache';
      row.references++;
      if(row.sources.length<max.refs)row.sources.push(source);
    }
  }
  const references=[...shared.values()].sort((a,b)=>sortPath(a.path,b.path)),variants=new Map();
  for(const r of references){const k=r.path.toLowerCase();variants.set(k,(variants.get(k)||0)+1);}
  for(const r of references)if(variants.get(r.path.toLowerCase())>1){r.caseVariants=true;issue('entity-path-case-variants',r.sources[0]);}
  const stem=mapStem(filename),manifestFilename=(stem||'map')+'.res';
  const resCandidates=wads.filter(w=>w.mode==='legacy-res-candidate').map(w=>w.name).sort(sortPath);
  const flags=Object.fromEntries(counts);
  return {
    schema:'goldsrc-map-publication-audit',schemaVersion:1,mapFile:stem?stem+'.bsp':null,manifestFilename,inputFormat:'GoldSrc BSP v30',
    summary:{externalTextureSlots:externalTextures.length,withDeclaredNameMatch:externalTextures.filter(t=>t.declaredMatches.length).length,
      ambiguouslyMatchedSlots:externalTextures.filter(t=>t.status==='multiple-declared-matches').length,unopenedDeclaredWads,
      embeddedBrushReferences:brushLinks,engineSentenceReferences:sentences},
    wads,openWads,externalTextures,resCandidates,entityFileReferences:references,skies:[...skies.values()],diagnostics:{counts:flags,examples:issues},
    information:[
      'Legacy .res candidates are declared non-stock WAD basenames with external texture slots. Select only archives you actually ship; this is not a stock asset detector. Fixed ReHLDS may already announce these WADs.',
      'An open WAD name or lump name match does not establish texture validity, filesystem existence, load precedence, licensing, or Steam/target-mod ownership. Unopened or unlisted archives make coverage incomplete.',
      'Model/sprite paths and known WAV keys are typed-precache checks, not .res additions. Sky BMP/TGA paths are alternatives to verify, not files that this tool found.',
      'Runtime plugin/GameDLL precaches, model companions, target-game defaults, maps referenced by changelevel, overview files and FastDL hosting are not inferred. Test the map on the target server and a clean client.',
      'This inventory is local and read-only. This draft is not proof that the map or its client assets are publishable.',
    ],
  };
}
/** A line-delimited engine-format suggestion. Selecting a file here confirms it is
 * a custom distribution candidate; default/unsafe paths cannot be emitted. */
export function renderMapResSuggestion(audit,selectedPaths=[]) {
  const eligible=new Set((audit?.resCandidates??[]).slice(0,max.wadNames)),picked=new Set();
  for(const path of (Array.isArray(selectedPaths)?selectedPaths:[]).slice(0,max.wadNames)){
    if(eligible.has(path)&&normalizeMapWadName(path)&&!excludedWad(path))picked.add(path);
  }
  const selected=[...picked].sort(sortPath);
  const lines=[
    '// Review before publishing. Paths are relative to the active mod directory.',
    '// Legacy candidates only; fixed ReHLDS can already announce custom WADs.',
    '// No inferred model, sound, sprite, sky, or plugin-loaded entries.',
    ...selected
  ];
  const name=audit?.manifestFilename,stem=typeof name==='string'&&/\.res$/i.test(name)?mapStem(name.slice(0,-4)+'.bsp'):null;
  return {filename:(stem||'map')+'.res',selected,text:lines.join('\n')+'\n'};
}
export function renderMapAuditJson(audit,selectedPaths=[]) {
  const {selected}=renderMapResSuggestion(audit,selectedPaths);
  return JSON.stringify({...audit,selectedResPaths:selected},null,2)+'\n';
}

