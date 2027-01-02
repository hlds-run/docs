<script setup>
import GoldSrcStudioProgress from './GoldSrcStudioProgress.vue';
import {createOperationProgress,meteredFetch} from '../lib/goldsrc-assets/studio-operation-progress.mjs';
import { isDoorSoundPath } from '../lib/goldsrc-assets/studio-bsp-door-sounds.mjs';
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, useId, watch } from 'vue';
import MapPublicationPanel from './MapPublicationPanel.vue';
import GoldSrcBspPointProperties from './GoldSrcBspPointProperties.vue';
import GoldSrcBspViewport from './GoldSrcBspViewport.vue';
import GoldSrcBspEntityList from './GoldSrcBspEntityList.vue';
import GoldSrcBspSpawnLegend from './GoldSrcBspSpawnLegend.vue';
import GoldSrcStudioTabs from './GoldSrcStudioTabs.vue';
import GoldSrcStudioEmpty from './GoldSrcStudioEmpty.vue';
import WorkbenchSplitter from './workbench/WorkbenchSplitter.vue';
import GoldSrcViewerContextMenu from './GoldSrcViewerContextMenu.vue';
import { createViewerContextGesture } from '../lib/goldsrc-assets/viewer-context-gesture.mjs';
import { BSP_MAX_BYTES, isBspPlayerSpawn, makeBspProjection, parseStudioBsp, parseStudioBspEntityLump } from '../lib/goldsrc-assets/studio-bsp.mjs';
import { createStudioWaterDemoMap } from '../lib/goldsrc-assets/studio-bsp-water-demo.mjs';
import { createStudioWorkshopMap } from '../lib/goldsrc-assets/studio-bsp-workshop.mjs';
import { changeBspPointClassField, changeBspPointFields, changeBspSpawn, readEditableBspEntities, writeEditedBspEntities } from '../lib/goldsrc-assets/studio-bsp-edit.mjs';
import { bspLiteralTargetLinks, pointBatchFields, pointEditableFields } from '../lib/goldsrc-assets/studio-bsp-point-fields.mjs';
import { bspIndexedResourceStatus, bspPointResourceRefs } from '../lib/goldsrc-assets/studio-bsp-resource-refs.mjs';
import { normalizeAssetPath } from '../vendor/cs-viewer/local-assets/source.ts';
import { findNearbyBspSpawn } from '../lib/goldsrc-assets/studio-bsp-spawn-placement.mjs';
import { parseBspWalkCollision } from '../lib/goldsrc-assets/studio-bsp-walk.mjs';
import { createBspMovementEnvironment } from '../lib/goldsrc-assets/studio-bsp-movement-env.mjs';
import { createStudioBspDoors } from '../lib/goldsrc-assets/studio-bsp-doors.mjs';
import { readBspSpawnAngles } from '../lib/goldsrc-assets/studio-bsp-entity.mjs';
import { BSP_SPAWN_STYLES, bspSpawnSymbol, bspSpawnTeam, isCounterStrikeBsp } from '../lib/goldsrc-assets/studio-bsp-spawn-teams.mjs';
import { identifyStockMap, loadStockManifest, readStockAsset } from '../lib/goldsrc-assets/studio-stock-assets.ts';
import { BSP_ACTOR_MODELS, collectBspStaticActors } from '../lib/goldsrc-assets/bsp-static-actors.ts';
import { bspArmouryPickup } from '../lib/goldsrc-assets/studio-bsp-armoury.mjs';
import { safePointSpritePath } from '../lib/goldsrc-assets/bsp-point-markers.ts';
import { indexMapArchive, isMapArchive } from '../lib/goldsrc-assets/map-package-resources.ts';
import { decodeGoldSrcFgd, fetchPinnedReGameDllFgd, GOLD_SRC_FGD_LIMITS, goldSrcFgdMarkerSprite, parseGoldSrcFgd, REGAMEDLL_FGD_URL } from '../lib/goldsrc-assets/studio-fgd.mjs';

// Production stays off unless the approved, exact runtime is staged with the site.

const GoldSrcCsPlaytest=defineAsyncComponent(()=>import('./GoldSrcCsPlaytest.vue'));
const playtestOpen=ref(false),playtestButton=ref(null),playtestBytes=shallowRef(null);
function closePlaytest(){
  playtestOpen.value=false;
  playtestBytes.value=null;
  void nextTick(()=>playtestButton.value?.focus({preventScroll:true}));
}
const props=defineProps({wadCatalog:{type:Array,default:()=>[]},active:{type:Boolean,default:true},studioDock:Boolean,inspectorVisible:{type:Boolean,default:true}});
const emit=defineEmits(['view-texture','open-package-asset']);
const canvas=ref(null),map=shallowRef(null),filename=ref('');
const mapBytes=shallowRef(null),mapExportName=ref(''),wadInput=ref(null),wads=shallowRef([]),wadError=ref(''),view=ref('3d');
const spawnEditing=ref(false), spawnDraft=shallowRef(null), spawnOriginal=shallowRef(null), spawnError=ref('');
const spawnUndo=shallowRef([]), spawnRedo=shallowRef([]), spawnPlace=ref(false);
let spawnPlacementCache=null, spawnTransform=null;
const spawnClass=ref('info_player_start'), spawnPosition=ref([0,0,0]), spawnAngles=ref([0,0,0]);
const editedEntities=computed(()=>spawnDraft.value!==null
  ? parseStudioBspEntityLump(Uint8Array.from(spawnDraft.value,c=>c.charCodeAt(0))) : null);
const effectiveEntities=computed(()=>editedEntities.value?.entities??map.value?.entities??[]);
const effectiveSpawns=computed(()=>editedEntities.value
  ? effectiveEntities.value.filter(entity=>entity.spawn) : map.value?.spawnEntities??[]);
const draftChanged=computed(()=>spawnDraft.value!==null&&spawnDraft.value!==spawnOriginal.value);
function materializeBspForPlaytest(){
  finishSpawnTransform();
  return draftChanged.value ? writeEditedBspEntities(mapBytes.value,spawnDraft.value) : mapBytes.value;
}
const outlineSpawnLegendId='studio-outline-spawn-legend-'+useId();
const counterStrikeMap=computed(()=>!!map.value&&isCounterStrikeBsp(mapExportName.value||filename.value,map.value.entities));
const outlineSpawnTeams=computed(()=>{
  const counts={ct:0,t:0,neutral:0};
  for(const spawn of effectiveSpawns.value)counts[bspSpawnTeam(spawn.classname,counterStrikeMap.value)]++;
  return counts;
});
const stockManifest=shallowRef(null),stockSelection=ref(''),currentStock=ref(''),stockStatus=ref('idle');
const packageIndex=shallowRef(null),activePackage=shallowRef(null),packageResources=shallowRef(null),packageMap=ref('');
const sourcesExpanded=ref(true), sourcesToggle=ref(null), mapHeader=ref(null), sourcesPanel=ref(null);
const sourcesId='studio-map-sources-'+useId();
const archiveSkipReason={
  directory:'Directory',
  metadata:'Package metadata',
  'non-regular':'Link or other non-regular entry',
  'unsupported-type':'Unsupported file type',
  empty:'Empty file',
};
const packageChoice=ref(''),packageStatus=ref(''),packageSound=ref(''),packageSprite=ref(''),packageReading=ref(false);
const resolverTransfer=shallowRef(null),packageTransfer=shallowRef(null),stockTransfer=shallowRef(null);
const resolverGame=ref('cstrike'), resolverQuery=ref(''), resolverReading=ref(false), resolverNotice=ref(''), resolverReceipt=shallowRef(null), resolverInput=ref(null);
const resolverGames=[['cstrike','Counter-Strike 1.6'],['valve','Half-Life'],['czero','Condition Zero']];
const resolverMapName=computed(()=>mapExportName.value?.toLowerCase().replace(/\.bsp$/,'')??'');
const validResolverName=name=>/^[a-z0-9_-]{1,63}$/i.test(name);
function beginResolverSearch(){
  sourcesExpanded.value=true;
  if(map.value&&validResolverName(resolverMapName.value))resolverQuery.value=resolverMapName.value;
  void nextTick(()=>resolverInput.value?.focus({preventScroll:true}));
}
function cancelResolver(){
  if(!resolverReading.value)return;
  mapRequest?.abort();resolverReading.value=false;working.value=false;resolverNotice.value='Map search cancelled.';
}
async function findOnlineMap(resourcesOnly=false){
  const stem=resourcesOnly?resolverMapName.value:resolverQuery.value.trim().toLowerCase().replace(/\.bsp$/,'');
  if(!validResolverName(stem)){resolverNotice.value='Enter the exact GoldSrc map name (for example de_rats).';return;}
  const original=resourcesOnly?mapBytes.value:null;
  const request=beginMapLoad();resolverReading.value=true;resolverTransfer.value=null;
  const measure=createOperationProgress();
  resolverNotice.value='';mapLoadLabel.value='Checking local and stock files…';
  try{
    const manifest=resolverGame.value==='cstrike'?await ensureStockManifest():null;
    if(request.signal.aborted)return;
    // Never download a community copy in place of a local map or a stock map.
    if(!resourcesOnly&&map.value&&resolverMapName.value===stem){
      resolverNotice.value='This map is already open. Use Find matching resources to complete its assets.';return;
    }
    if(!resourcesOnly&&manifest&&Object.hasOwn(manifest.maps,stem)){
      stockSelection.value=stem;resolverReading.value=false;await openStockMap();return;
    }
    const {resolveStudioMap,goldsrcMapCrc}=await import('../lib/goldsrc-assets/studio-asset-resolver.ts');
    const availablePaths=[...Object.keys(manifest?.files??{}),...wads.value.map(wad=>'wads/'+wad.name.toLowerCase()),...(resourcesOnly?[...(packageResources.value?.playtestEntries()??[]).map(entry=>entry.path),...(packageResources.value?.wads??[]).map(wad=>'wads/'+wad.name.toLowerCase())]:[])];
    const expectedCrc=original?goldsrcMapCrc(original,resolverGame.value):undefined;
    const resolved=await resolveStudioMap({game:resolverGame.value,map:stem,expectedCrc,availablePaths,signal:request.signal,fetchImpl:meteredFetch(event=>{if(!request.signal.aborted)resolverTransfer.value=measure(event,'Downloading map resources (measured transfers)');}),onArchiveProgress:event=>{if(!request.signal.aborted)resolverTransfer.value=measure(event);},onProgress:progress=>{
      if(!request.signal.aborted){resolverTransfer.value=null;mapLoadLabel.value=progress.detail||'Finding map assets…';}
    }});
    if(request.signal.aborted)return;
    if(!resolved){resolverNotice.value='No matching downloadable package found. The source may not permit browser downloads. Open the original BSP or archive locally.';return;}
    const {result,catalog,entry}=resolved;
    const state={name:stem+' · Online package',catalog,skipped:0,skippedEntries:[]};
    if(resourcesOnly){
      // Do not reopen or replace the BSP (including local entity edits).
      if(!original||mapBytes.value!==original||result.verification!=='matched')throw Error('The downloaded geometry does not match the open map.');
      const remoteResources=catalog.resources(entry,map.value.wadFiles);
      packageResources.value=mergePackageResources(packageResources.value,remoteResources);
      packageIndex.value=state;activePackage.value=state;packageMap.value=entry.path;packageChoice.value=entry.path;
      packageSound.value='';packageSprite.value='';packageStatus.value='';
    }else{
      await openPackagedBsp(state,entry,request);
      if(activePackage.value!==state)return;
    }
    resolverReceipt.value={source:result.source,verification:result.verification,crc:result.crc,missing:result.missing,warnings:result.warnings,fromCache:!!result.fromCache};
    resolverNotice.value='';
  }catch(reason){if(!request.signal.aborted)resolverNotice.value=reason?.message??String(reason);}
  finally{if(!request.signal.aborted){working.value=false;resolverReading.value=false;}}
}
// Prefer every already selected resource, including an explicitly ambiguous
// local path. Existing local WADs are kept above the online package.
function mergePackageResources(local,remote){
  if(!local)return remote;
  const merge=(a,b,key)=>[...new Map([...b,...a].map(entry=>[key(entry),entry])).values()];
  const playtestEntries=()=>merge(local.playtestEntries(),remote.playtestEntries().filter(entry=>!local.has(entry.path)),entry=>entry.path);
  return {wads:merge(local.wads,remote.wads.filter(wad=>!local.wadClaimed(wad.name)),wad=>wad.name.toLowerCase()),
    sounds:merge(local.sounds,remote.sounds.filter(entry=>!local.has(entry.path)),entry=>entry.path),
    sprites:merge(local.sprites,remote.sprites.filter(entry=>!local.has(entry.path)),entry=>entry.path),
    models:playtestEntries().filter(entry=>entry.path.startsWith('models/')).length,
    sky:playtestEntries().filter(entry=>entry.path.startsWith('gfx/env/')).length,
    has:path=>local.has(path)||remote.has(path),read:(path,signal)=>local.has(path)?local.read(path,signal):remote.read(path,signal),
    status:path=>local.has(path)?local.status(path):remote.status(path),playtestEntries,
    wadClaimed:name=>local.wadClaimed(name)||remote.wadClaimed(name)};
}
const renderWads=computed(()=>{
  const merged=new Map(wads.value.map(wad=>[wad.name.toLowerCase(),wad]));
  for(const wad of packageResources.value?.wads??[])if(!merged.has(wad.name.toLowerCase()))merged.set(wad.name.toLowerCase(),wad);
  return [...merged.values()];
});
function openCsPlaytest(){
  if(!playtestMapValid.value)return;
  // Give the native runtime a snapshot of the draft, without replacing the
  // original map bytes, writing user files, or requiring an export/re-import.
  try {
    playtestBytes.value=materializeBspForPlaytest();
    playtestOpen.value=!!playtestBytes.value;
  } catch(reason){spawnError.value=reason?.message??String(reason);}
}
const playtestMapName=computed(()=>mapExportName.value||filename.value);
const playtestMapValid=computed(()=>/^[a-z0-9_][a-z0-9_-]{0,62}\.bsp$/i.test(playtestMapName.value));
const playtestResources=computed(()=>[
  ...(packageResources.value?.playtestEntries()??[]),
  ...renderWads.value.map(file=>({path:file.name,file})),
]);
watch(()=>[props.active,mapBytes.value],()=>{if(playtestOpen.value)closePlaytest();});
const renderMarkerSprites=computed(()=>{
  const explicit=new Set(markerSprites.value.map(file=>file.name.toLowerCase()));
  return [...markerSprites.value,...(packageResources.value?.sprites??[]).filter(entry=>!explicit.has(entry.file.name.toLowerCase()))
    .map(entry=>({file:entry.file,path:entry.path}))];
});
function clearPackage() {
  resolverReceipt.value=null;resolverNotice.value='';
  packageIndex.value=null;activePackage.value=null;packageResources.value=null;packageMap.value='';packageChoice.value='';
  packageStatus.value='';packageSound.value='';packageSprite.value='';
}
function openPackageAsset(kind) {
  const selector=kind==='sounds'?packageSound.value:packageSprite.value;
  const entry=packageResources.value?.[kind]?.find(item=>item.path===selector);
  if(entry)emit('open-package-asset',entry.file);
}
async function openPackagedBsp(state,entry,request){
  if(entry.file.size>BSP_MAX_BYTES)throw Error('BSP: the map exceeds 128 MiB.');
  const bytes=new Uint8Array(await entry.file.arrayBuffer());
  if(request.signal.aborted)return;
  const parsed=parseStudioBsp(bytes);
  const resources=state.catalog.resources(entry,parsed.wadFiles);
  if(!allowBspReplacement())return;
  resolverReceipt.value=null;resolverNotice.value='';
  packageIndex.value=state;activePackage.value=state;packageResources.value=resources;packageMap.value=entry.path;packageChoice.value=entry.path;
  packageSound.value='';packageSprite.value='';
  packageStatus.value='';
  accept(parsed,entry.file.name,bytes);
}
async function openArchiveResult(file,existingArchive=null) {
  const request=beginMapLoad();
  packageReading.value=true;packageTransfer.value=null;
  const measure=createOperationProgress();
  try{
    const {readMapArchive}=await import('../lib/goldsrc-assets/read-map-archive.ts');
    if(request.signal.aborted)return;
    const archive=existingArchive??await readMapArchive(file,{signal:request.signal,onProgress:event=>{if(!request.signal.aborted)packageTransfer.value=measure(event);}});
    if(request.signal.aborted)return;
    const catalog=indexMapArchive(archive.entries);
    if(!catalog.maps.length)throw Error('No supported GoldSrc BSP found in this map package.');
    const state={name:file.name,catalog,skipped:archive.skipped,skippedEntries:archive.skippedEntries};
    if(catalog.maps.length===1)await openPackagedBsp(state,catalog.maps[0],request);
    else {
      sourcesExpanded.value=true;packageIndex.value=state;packageChoice.value='';packageStatus.value='Choose a map from this package. The current view stays open until selection.';
    }
  }catch(reason){if(!request.signal.aborted)error.value=reason?.message??String(reason);}
  finally{if(!request.signal.aborted){working.value=false;packageReading.value=false;}}
}
function cancelPackageRead() {
  if(!packageReading.value)return;
  mapRequest?.abort();
  packageReading.value=false;
  working.value=false;
}
async function choosePackagedBsp(){
  const state=packageIndex.value,entry=state?.catalog.maps.find(item=>item.path===packageChoice.value);
  if(!entry)return;
  const request=beginMapLoad();
  try{await openPackagedBsp(state,entry,request);}
  catch(reason){if(!request.signal.aborted)error.value=reason?.message??String(reason);}
  finally{if(!request.signal.aborted)working.value=false;}
}

const stockChoices=computed(()=>Object.keys(stockManifest.value?.maps??{}).sort());
const mapExamples = [
  { id:'de_train',label:'Train',info:'Ladders, stairs and upper catwalks' },
  { id:'cs_militia',label:'Militia',info:'Ladders and shallow water' },
  { id:'de_dust2',label:'Dust II',info:'Outdoor light and covered passages' },
];
function openMapExample(id){
  stockSelection.value=id;
  void openStockMap();
}
const stockEntry=computed(()=>currentStock.value?stockManifest.value?.maps[currentStock.value]??null:null);
let stockManifestRequest=null, stockManifestController=null, mapRequest=null;
function ensureStockManifest() {
  if (stockManifest.value) return Promise.resolve(stockManifest.value);
  if (stockManifestRequest) return stockManifestRequest;
  const controller = new AbortController();
  stockManifestController = controller;
  stockStatus.value = 'loading';
  stockManifestRequest = loadStockManifest(controller.signal).then(manifest => {
    if (controller.signal.aborted) return null;
    stockManifest.value = manifest;
    stockStatus.value = manifest ? 'ready' : 'unavailable';
    return manifest;
  }).catch(() => {
    if (!controller.signal.aborted) stockStatus.value = 'unavailable';
    return null;
  }).finally(() => { if (stockManifestController === controller) stockManifestRequest = null; });
  return stockManifestRequest;
}
watch(() => props.active, active => { if (active && stockStatus.value === 'idle') void ensureStockManifest(); }, { immediate:true });
const readMapStockWad = computed(() => {
  const bytes = mapBytes.value, name = filename.value, local = packageResources.value;
  if (!bytes) return undefined;
  let matchTask = null, subset = null;
  return async (path, signal) => {
    if (signal.aborted) throw new DOMException('The map changed.', 'AbortError');
    const archiveName=path.split('/').at(-1);
    if (archiveName && local?.wadClaimed(archiveName)) return null;
    const manifest = await ensureStockManifest();
    if (!manifest || signal.aborted) return null;
    if (path.startsWith('maps/')) {
      // Identify by bytes, then request the small ready-made map subset. A
      // custom map with the same name may only use its declared stock WADs.
      matchTask ??= identifyStockMap(manifest,bytes,name);
      const entry = await matchTask;
      if (signal.aborted || mapBytes.value !== bytes) return null;
      if (!entry?.wad) return null;
      currentStock.value=entry.bsp.slice('maps/'.length,-'.bsp'.length);
      subset ??= await readStockAsset(manifest,entry.wad,signal);
      return subset;
    }
    const key = path.startsWith('wads/') ? path.slice(5) : '';
    const archive = manifest.wads[key];
    return archive ? readStockAsset(manifest,archive.path,signal,archive.sha256) : null;
  };
});
async function openStockMap() {
  const manifest = stockManifest.value;
  const stem = stockSelection.value;
  const entry = stem ? manifest?.maps[stem] : null;
  if (!entry || !props.active) return;
  const request = beginMapLoad();
  try {
    mapLoadLabel.value = 'Loading stock map: '+stem+'…';
    const measure=createOperationProgress();
    const bytes = await readStockAsset(manifest, entry.bsp, request.signal,undefined,event=>{if(!request.signal.aborted)stockTransfer.value=measure({...event,phase:'stock'},'Downloading stock map: '+stem);});
    if (request.signal.aborted) return;
    if (!bytes) throw Error('The selected stock BSP is unavailable.');
    const match = await identifyStockMap(manifest, bytes, stem + '.bsp', request.signal);
    if (request.signal.aborted) return;
    if (match?.bsp !== entry.bsp) throw Error('The stock BSP does not match the catalog.');
    const parsed=parseStudioBsp(bytes);
    if(!allowBspReplacement())return;
    clearPackage();
    accept(parsed, stem + '.bsp', bytes, stem);
  } catch (reason) { if (!request.signal.aborted) error.value = reason?.message ?? String(reason); }
  finally { if (!request.signal.aborted) working.value = false; }
}
function beginMapLoad() {
  mapRequest?.abort();
  mapRequest = new AbortController();
  error.value = '';
  packageReading.value = false;
  resolverReading.value = false;
  working.value = true;
  mapLoadLabel.value = 'Reading map…';stockTransfer.value=null;
  return mapRequest;
}

const mapLoadLabel=ref('Reading map…');
const working=ref(false),error=ref(''),plane=ref('XY'),zoom=ref(1),pan=ref([0,0]),showSpawns=ref(true);
const viewportAnchor=ref(null),entityFocus=ref(0),viewportComponent=ref(null),viewportPanel=ref('');
const workspace = ref(null), workspaceWidth = ref(0), dockHeight = ref(0);
const inspector = ref(null), detailsHeading = ref(null);
const inspectorSize = ref(300), outlinerSize = ref(230);
const mobilePane = ref('outliner'), inspectorId = 'studio-map-inspector-' + useId();
const sideBySide = computed(() => workspaceWidth.value >= 815);
const tripleDock=computed(()=>props.studioDock&&workspaceWidth.value>=1040);
const outlinerDockId=inspectorId+'-left-dock',viewportDockId=inspectorId+'-viewport-dock';
const dockOptions=computed(()=>props.studioDock&&sideBySide.value&&props.inspectorVisible ? '#'+viewportDockId:undefined);
function studioDocument(){return map.value?{name:filename.value,file:currentLocalFile.value,stage:viewportComponent.value?.isPhoto?.()?'photo':spawnEditing.value?'edit':'inspect'}:null}
function studioInspect(){view.value='3d';viewportComponent.value?.studioInspect?.()}
function studioCommands(){return [
  {id:'map:edit',label:'Edit player spawns',group:'Edit',stage:'edit',icon:'edit',disabled:!map.value,run:beginSpawnEdit},
  {id:'map:playtest',label:'Play in CS',group:'Playtest',stage:'playtest',icon:'play',disabled:!playtestMapValid.value,run:openCsPlaytest},
  {id:'map:save',label:'Download edited BSP',group:'Export',stage:'export',icon:'export',disabled:!draftChanged.value,run:exportEditedBsp},
  {id:'map:sources',label:'Map sources',group:'File',icon:'folder',disabled:!map.value,run:()=>sourcesExpanded.value=!sourcesExpanded.value},
  {id:'map:resolver',label:'Find map online',group:'File',icon:'search',run:beginResolverSearch},
  {id:'map:wad',label:'Open WAD textures',group:'File',icon:'textures',run:()=>wadInput.value?.click()},
  {id:'map:3d',label:'3D viewport',group:'View',icon:'models',disabled:!map.value,run:()=>view.value='3d'},
  {id:'map:outline',label:'Orthographic outline',group:'View',icon:'maps',disabled:!map.value,run:()=>view.value='outline'},
  ...(viewportComponent.value?.studioCommands?.()??[]),
]}
function openStudioMenu(event){return view.value==='3d'?viewportComponent.value?.openStudioMenu?.(event):!!(map.value&&outlineMenu.value&&(outlineMenu.value.openEvent(event),true))}

const inspectorMax = computed(() => Math.min(440, Math.floor(workspaceWidth.value * .44)));
const inspectorWidth = computed(() => Math.max(244, Math.min(inspectorSize.value, inspectorMax.value)));
const outlinerMax = computed(() => Math.max(150, dockHeight.value - 148));
const outlinerHeight = computed(() => Math.min(outlinerSize.value, outlinerMax.value));
let workspaceObserver, workspaceFrame = 0;
function inspectEntity(index, focusDetails = true) {
  finishSpawnTransform();
  selection.value = index;
  if (!sideBySide.value) {
    mobilePane.value = 'details';
    if (focusDetails) void nextTick(() => detailsHeading.value?.focus({ preventScroll: true }));
  }
}
watch(workspace, (element) => {
  workspaceObserver?.disconnect();
  if (workspaceFrame) cancelAnimationFrame(workspaceFrame);
  workspaceFrame = 0;
  if (!element || typeof ResizeObserver === 'undefined') return;
  const sync = () => {
    if (workspaceFrame) return;
    workspaceFrame = requestAnimationFrame(() => {
      workspaceFrame = 0;
      if (workspace.value !== element) return;
      workspaceWidth.value = element.clientWidth;
      dockHeight.value = inspector.value?.clientHeight ?? 0;
    });
  };
  workspaceObserver = new ResizeObserver(sync);
  workspaceObserver.observe(element);
  if (inspector.value) workspaceObserver.observe(inspector.value);
  sync();
}, { flush: 'post' });

const entityFilter=ref(''),materialFilter=ref('all'),materialPage=ref(0),selection=ref(-1);
const pageSize=30, axisLabels={XY:'Top · X/Y',XZ:'Front · X/Z',YZ:'Side · Y/Z'};
const fgdPicker = ref(null), upstreamFgd = shallowRef(null), localFgd = shallowRef(null);
const fgdLoading = ref(false), upstreamFgdUnavailable = ref(false), fgdError = ref('');
const markerPicker = ref(null), markerFolderPicker = ref(null), markerSprites = shallowRef([]);
const markerFilesNotice = ref('');
function importMarkerSprites(event) {
  const inputs = event.target.files;
  const found = [];
  let omitted = 0;
  if (inputs) for (const file of inputs) {
    if (!/\.spr$/i.test(file.name)) continue;
    if (file.size < 1 || file.size > 16 * 1024 * 1024 || found.length >= 2048) { omitted++; continue; }
    found.push(file);
  }
  event.target.value = '';
  if (found.length) markerSprites.value = found;
  markerFilesNotice.value = omitted
    ? 'Skipped ' + omitted + ' files outside the marker catalog limits.'
    : found.length ? '' : 'No .spr files found in that selection.';
}
const staticActors = computed(() => collectBspStaticActors(map.value?.entities ?? [],path=>packageResources.value?.has(path)??false));
const readActorAsset = computed(() => {
  const manifest=stockManifest.value,local=packageResources.value;
  if(!manifest && !local)return undefined;
  return (path,signal)=>{
    // If the package claims the path—even ambiguously—do not replace it with a stock file.
    if(local?.has(path))return local.read(path,signal);
    const parent=path.replace(/(?:t|[0-9]{2})[.]mdl$/,'.mdl');
    const stockPath=BSP_ACTOR_MODELS.has(path) ||
      (parent!==path && BSP_ACTOR_MODELS.has(parent) && !local?.has(parent));
    return stockPath && manifest ? readStockAsset(manifest,path,signal) : Promise.resolve(null);
  };
});
const readDoorSound = computed(() => {
  const local=packageResources.value, manifest=stockManifest.value;
  if(!local && !manifest)return undefined;
  return (path,signal)=>{
    if(!isDoorSoundPath(path))return Promise.resolve(null);
    if(local?.has(path))return local.read(path,signal);
    return manifest ? readStockAsset(manifest,path,signal) : Promise.resolve(null);
  };
});
const fgdMapMarkers = computed(() => {
  const catalog = map.value;
  if (!catalog) return [];
  const rows = [];
  for (const entity of catalog.entities) {
    if (!entity.origin || entity.fields.some(([key,val]) => key.toLowerCase() === 'model' && /^\*[1-9]\d*$/.test(val))) continue;
    const definition = definitionFor(entity.classname);
    if (definition?.kind === 'solid') continue;
    const model=entity.fields.find(([key])=>key.toLowerCase()==='model')?.[1];
    const sprite=(model && /^env_(?:sprite|glow)$/i.test(entity.classname) && safePointSpritePath(model)) || goldSrcFgdMarkerSprite(entity, definition);
    const targetName=entity.fields.find(([key])=>key.toLowerCase()==='targetname')?.[1]?.trim();
    const side=bspSpawnTeam(entity.classname,counterStrikeMap.value);
    const pickup=bspArmouryPickup(entity);
    const description=pickup ? pickup.label+' · quantity '+pickup.count : targetName || (entity.classname.toLowerCase()==='info_bomb_target' ? 'Legacy bomb-site center · radius 256 units' : definition?.description?.trim());
    const label=side!=='neutral'?BSP_SPAWN_STYLES[side].label+(targetName?' · '+targetName:''):description;
    rows.push({ entityIndex: entity.index, origin: entity.origin, classname: entity.classname, ...(label ? { label:label.slice(0,100) } : {}),
      ...(side!=='neutral'?{spawnTeam:side}:sprite?{sprite}:{}) });
    if (rows.length >= 4096) break;
  }
  return rows;
});
let fgdRequest, localFgdGeneration = 0;
const fgd = computed(() => localFgd.value?.catalog ?? upstreamFgd.value);
const definitionFor = classname => {
  const definition = fgd.value?.classes.get(String(classname).toLowerCase());
  return definition?.kind === 'base' ? null : definition;
};
const entities = computed(() => {
  const query = entityFilter.value.trim().toLowerCase();
  return effectiveEntities.value.filter(e => !query || e.classname.toLowerCase().includes(query)
    || definitionFor(e.classname)?.description.toLowerCase().includes(query)) ?? [];
});
watch(map, async value => {
  if (!value || fgdRequest || upstreamFgd.value || upstreamFgdUnavailable.value) return;
  const controller = new AbortController();
  fgdRequest = controller;
  fgdLoading.value = true;
  try {
    const catalog = await fetchPinnedReGameDllFgd(controller.signal);
    if (!controller.signal.aborted && catalog.classes.size) upstreamFgd.value = catalog;
    else if (!controller.signal.aborted) upstreamFgdUnavailable.value = true;
  } catch {
    if (!controller.signal.aborted) upstreamFgdUnavailable.value = true;
  } finally { if (!controller.signal.aborted) fgdLoading.value = false; }
});
async function openLocalFgd(event) {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file) return;
  const generation = ++localFgdGeneration;
  fgdError.value = '';
  try {
    if (!/\.fgd$/i.test(file.name) || file.size > GOLD_SRC_FGD_LIMITS.chars) throw Error('Choose an .fgd file up to 512 KiB.');
    const text = decodeGoldSrcFgd(new Uint8Array(await file.arrayBuffer()));
    const catalog = parseGoldSrcFgd(text);
    if (![...catalog.classes.values()].some(item => item.kind !== 'base')) throw Error('No concrete entity definitions were found.');
    if (generation === localFgdGeneration) localFgd.value = { filename: file.name, catalog };
  } catch (reason) { if (generation === localFgdGeneration) fgdError.value = reason?.message ?? String(reason); }
}
function useDefaultFgd() {
  localFgdGeneration++;
  localFgd.value = null;
  fgdError.value = '';
}
function fieldType(key) { return selectedDefinition.value?.keys.get(key.toLowerCase()); }
function valueLabel(key, value) {
  const field = fieldType(key);
  if (!field) return '';
  if (field.type === 'choices') return field.options.find(item => item.value === value)?.label ?? '';
  if (field.type !== 'flags' || !/^\d{1,10}$/.test(value)) return '';
  const mask = BigInt(value);
  return field.options.filter(item => {
    if (!/^\d{1,10}$/.test(item.value)) return false;
    const flag = BigInt(item.value);
    return flag > 0n && (mask & flag) === flag;
  }).map(item => item.label).join(', ');
}
const materials=computed(()=>map.value?.materials.filter(m=>materialFilter.value==='all'||m.kind===materialFilter.value)??[]);
const shownMaterials=computed(()=>materials.value.slice(materialPage.value*pageSize,(materialPage.value+1)*pageSize));
const selected=computed(()=>effectiveEntities.value[selection.value]??null);
const selectedSpawn=computed(()=>selected.value&&isBspPlayerSpawn(selected.value.classname)?selected.value:null);
function resetSpawnEditor(){
  spawnPlacementCache=spawnTransform=null;spawnEditing.value=false;spawnDraft.value=spawnOriginal.value=null;spawnPlace.value=false;
  spawnError.value='';spawnUndo.value=[];spawnRedo.value=[];
}
function beginSpawnEdit(){
  if(!mapBytes.value)return;
  try {
    if(spawnDraft.value===null)spawnDraft.value=spawnOriginal.value=readEditableBspEntities(mapBytes.value);
    spawnEditing.value=true;spawnError.value='';
    loadSpawnInputs();
  } catch(reason){spawnError.value=reason?.message??String(reason);}
}
function field(fields,key){return [...fields].reverse().find(([name])=>name===key)?.[1];}
function loadSpawnInputs(){
  const row=selectedSpawn.value;
  if(!row)return;
  spawnPosition.value=[...(row.origin??[0,0,0])];
  const angles=field(row.fields,'angles'),vector=angles?.trim().split(/\s+/).map(Number);
  const a=readBspSpawnAngles(angles,field(row.fields,'angle'));
  spawnAngles.value=vector?.length===3&&vector.every(Number.isFinite)?vector:[a.pitch,a.yaw,0];
}
watch(selectedSpawn,()=>{
  if(spawnTransform?.selection===selection.value)return;
  finishSpawnTransform();
  loadSpawnInputs();
  spawnPlace.value=false;
});
const MAX_SPAWN_HISTORY=8, MAX_HISTORY_BYTES=16*1024*1024;
function record(stack,state){
  const next=[...stack,state].slice(-MAX_SPAWN_HISTORY);
  let cost=next.reduce((sum,item)=>sum+item.raw.length*2,0);
  while(next.length>1&&cost>MAX_HISTORY_BYTES)cost-=next.shift().raw.length*2;
  return next;
}
function updateSpawnTransform(group,index,event){
  if(!spawnEditing.value||spawnDraft.value===null||!selectedSpawn.value)return;
  if(!spawnTransform)spawnTransform={raw:spawnDraft.value,selection:selection.value,error:''};
  const inputs=group==='origin'?spawnPosition:spawnAngles;
  const text=event.target.value;
  inputs.value[index]=text;
  const vector=inputs.value.map(value=>String(value).trim()===''?NaN:Number(value));
  if(!vector.every(Number.isFinite))return;
  try {
    const changed=changeBspSpawn(spawnDraft.value,{type:'set',index:selection.value,[group]:vector});
    spawnDraft.value=changed.raw;
    spawnError.value=spawnTransform.error='';
  } catch(reason){
    spawnError.value=spawnTransform.error=reason?.message??String(reason);
  }
}
function finishSpawnTransform(cancel=false){
  if(!spawnTransform)return;
  const {raw,selection:previous,error}=spawnTransform;
  spawnTransform=null;
  if(cancel)spawnDraft.value=raw;
  else if(raw!==spawnDraft.value){
    spawnUndo.value=record(spawnUndo.value,{raw,selection:previous});
    spawnRedo.value=[];
  }
  spawnError.value=cancel?'':error;
  loadSpawnInputs();
}
function spawnTransformKey(event){
  if(event.key!=='Enter'&&event.key!=='Escape')return;
  event.preventDefault();
  event.stopPropagation();
  finishSpawnTransform(event.key==='Escape');
  event.target.blur();
}
watch(()=>props.active,active=>{if(!active)finishSpawnTransform();});
function applySpawn(action){
  finishSpawnTransform();
  if(!spawnEditing.value||spawnDraft.value===null)return;
  try{
    const before={raw:spawnDraft.value,selection:selection.value};
    const edited=action.type==='point-fields'
      ? changeBspPointFields(before.raw,selection.value,selectedDefinition.value,action.updates)
      : action.type==='point-class-field'
        ? changeBspPointClassField(before.raw,selection.value,selectedDefinition.value,action.key,action.value,action.count)
        : changeBspSpawn(before.raw,{index:selection.value,...action});
    if(edited.raw===before.raw)return;
    spawnUndo.value=record(spawnUndo.value,before);
    spawnRedo.value=[];spawnError.value='';spawnDraft.value=edited.raw;
    if(edited.selection>=0&&edited.selection!==selection.value) {
      if(action.type==='add'||action.type==='clone')entityFilter.value='';
      inspectEntity(edited.selection);
    }else selection.value=edited.selection;
  }catch(reason){spawnError.value=reason?.message??String(reason);}
}
function undoSpawn(redo=false){
  finishSpawnTransform();
  const from=redo?spawnRedo:spawnUndo,to=redo?spawnUndo:spawnRedo;
  if(!from.value.length)return;
  to.value=record(to.value,{raw:spawnDraft.value,selection:selection.value});
  const item=from.value.at(-1);
  from.value=from.value.slice(0,-1);
  spawnDraft.value=item.raw;selection.value=item.selection;spawnError.value='';
}
function addSpawn(clone=false){
  finishSpawnTransform();
  const current=selectedSpawn.value;
  const bytes=mapBytes.value;
  try {
    if(!spawnPlacementCache||spawnPlacementCache.bytes!==bytes){
      const doors=createStudioBspDoors(bytes,map.value.entities);
      const collision=parseBspWalkCollision(bytes,map.value.entities,doors,null,counterStrikeMap.value);
      spawnPlacementCache={bytes,environment:{...collision,...createBspMovementEnvironment(bytes,map.value)}};
    }
    const environment=spawnPlacementCache.environment;
    const occupied=effectiveSpawns.value.map(spawn=>spawn.origin);
    const seeds=current ? [current] : effectiveSpawns.value.slice(0,8);
    if(!seeds.length){
      const center=map.value.bounds.min.map((n,i)=>(n+map.value.bounds.max[i])/2);
      const floor=environment.spawnPoint(center);
      if(floor)seeds.push({origin:floor,fields:[]});
    }
    for(const seed of seeds){
      const {yaw}=readBspSpawnAngles(field(seed.fields,'angles'),field(seed.fields,'angle'));
      const origin=findNearbyBspSpawn(environment,seed.origin,occupied,yaw);
      if(!origin)continue;
      applySpawn(clone?{type:'clone',origin}:{type:'add',classname:spawnClass.value,origin,angles:[0,0,0]});
      return;
    }
  } catch { /* Missing/unsupported hulls are not grounds for guessing a position. */ }
  spawnError.value='No clear spot nearby. Select a spawn in a more open area, or use Place on floor in 3D to move the selected spawn.';
}
function toggleSpawnPlacement(){
  spawnPlace.value=!spawnPlace.value;
  if(spawnPlace.value){view.value='3d';void nextTick(()=>viewportAnchor.value?.scrollIntoView({block:'nearest'}));}
}
function acceptSpawnPlacement(point){
  if(!spawnPlace.value)return;
  if(!point){spawnError.value='No walkable world floor at this point. Try an inside view or enter coordinates.';return;}
  spawnPlace.value=false;
  applySpawn({type:'set',origin:point});
}
function exportEditedBsp(){
  try{
    const bytes=materializeBspForPlaytest();
    const base=String(mapExportName.value||filename.value).replace(/\.bsp$/i,'').replace(/[^a-z0-9_-]/gi,'_').slice(0,48)||'map';
    const url=URL.createObjectURL(new Blob([bytes],{type:'application/octet-stream'}));
    const a=Object.assign(document.createElement('a'),{href:url,download:base+'_edited.bsp'});
    a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }catch(reason){spawnError.value=reason?.message??String(reason);}
}
const selectedDefinition = computed(() => selected.value ? definitionFor(selected.value.classname) : null);
const selectedFgdPoint=computed(()=>selected.value && selectedDefinition.value?.kind==='point' &&
  !selected.value.fields.some(([key,val])=>key.toLowerCase()==='model'&&val.trim().startsWith('*')) ? selected.value : null);
const pointProperties=computed(()=>pointEditableFields(selectedFgdPoint.value,selectedDefinition.value));
const pointLinks=computed(()=>selectedFgdPoint.value ? bspLiteralTargetLinks(effectiveEntities.value,selectedFgdPoint.value) : null);
const pointBatch=computed(()=>pointBatchFields(effectiveEntities.value,selectedFgdPoint.value?.classname,selectedDefinition.value));
const pointResources=computed(()=>bspPointResourceRefs(selectedFgdPoint.value,selectedDefinition.value,normalizeAssetPath,path=>
  bspIndexedResourceStatus(path,{
    packageStatus:packageResources.value?.status,
    stockFiles:currentStock.value?stockManifest.value?.files:undefined,
    stockExpected:!!currentStock.value,
  })));
function inspectPointLink(index){entityFilter.value='';inspectEntity(index);}
const selectedPickup = computed(() => bspArmouryPickup(selected.value));
const worldMessage=computed(()=>map.value?.entities.find(e=>e.classname.toLowerCase()==='worldspawn')?.fields.find(([k])=>k==='message')?.[1]??'');
const textureStats=shallowRef(null);
const unopenedWads=computed(()=>map.value?.wadFiles.filter(name=>!renderWads.value.some(wad=>wad.name.toLowerCase()===name.toLowerCase()))??[]);
const showWadNotice=computed(()=>externalCount.value>0 && (textureStats.value ? textureStats.value.missing.length>0 : view.value!=='3d' && !stockEntry.value?.wad && unopenedWads.value.length>0));
const externalCount=computed(()=>map.value?.materials.filter(m=>m.kind==='external').length??0);
const textureMatches=computed(()=>{
  const found=new Map(), requested=new Set(map.value?.wadFiles.map(name=>name.toLowerCase())??[]);
  const ordered=[...props.wadCatalog].sort((a,b)=>Number(requested.has(b.name.toLowerCase()))-Number(requested.has(a.name.toLowerCase())));
  for(const a of ordered) for(const entry of a.entries) {
    const name=entry.name.toLowerCase();
    if (!found.has(name)) found.set(name,{id:a.id,archive:a.name,index:entry.index});
  }
  return found;
});
const suppliedExternal=computed(()=>map.value?.materials.filter(m=>m.kind==='external' && textureMatches.value.has(m.name.toLowerCase())).length??0);
const missingSpawnOrigins=computed(()=>effectiveEntities.value.filter(e=>isBspPlayerSpawn(e.classname)&&!e.origin).length);
let mounted=false,observer,themeObserver,frame=0,pointer=null,pathCache=null;
const outlineMenu=ref(null);
const outlineGesture=createViewerContextGesture(e=>outlineMenu.value?.openEvent(e),()=>props.active && !!map.value && view.value==='outline');
const outlineGroups=computed(()=>[
  {id:'view',label:'View',items:[
    {id:'fit',label:'Fit map',icon:'fit'}, {id:'zoomIn',label:'Zoom in'}, {id:'zoomOut',label:'Zoom out'},
    {id:'spawns',label:'Player starts',role:'menuitemcheckbox',checked:showSpawns.value},
  ]},
  {id:'projection',label:'Projection',items:Object.entries(axisLabels).map(([id,label])=>({id,label,role:'menuitemradio',checked:plane.value===id}))},
]);
function chooseOutlineContext(id) {
  if(id==='fit')resetView();
  else if(id==='zoomIn')scaleBy(1.25);
  else if(id==='zoomOut')scaleBy(.8);
  else if(id==='spawns')showSpawns.value=!showSpawns.value;
  else if(Object.hasOwn(axisLabels,id))plane.value=id;
}
watch([view,()=>props.active,map],()=>{pointer=null;outlineTouches.clear();outlineMenu.value?.close();});
function resetView() { zoom.value=1;pan.value=[0,0]; }
const currentLocalFile = shallowRef(null);
function hasOpenLocalFile(file) {
  return !!file && !working.value && currentLocalFile.value === file;
}
function allowBspReplacement(){
  finishSpawnTransform();
  return !draftChanged.value||window.confirm('Replace this edited BSP? Download the edited BSP first to keep its changes.');
}
function accept(parsed,name,bytes,stockStem='',exportName=name,localFile=null) {
  currentLocalFile.value=localFile;
  const compact = typeof window !== 'undefined' && window.matchMedia('(max-width: 700px)').matches;
  const returnFocus = compact && sourcesPanel.value?.contains(document.activeElement);
  if(compact || props.studioDock) sourcesExpanded.value=false;
  currentStock.value=stockStem;
  resetSpawnEditor();pathCache=null;textureStats.value=null;map.value=parsed;mapBytes.value=bytes;filename.value=name;mapExportName.value=exportName;view.value='3d';entityFilter.value='';materialPage.value=0;materialFilter.value='all';selection.value=-1;plane.value='XY';mobilePane.value='outliner';resetView();
  void nextTick(()=>{
    redraw();
    if(!compact || !props.active || map.value!==parsed)return;
    mapHeader.value?.scrollIntoView({block:'start'});
    if(returnFocus) sourcesToggle.value?.focus({preventScroll:true});
  });
}
function addWads(files) {
  if (!files.length) return;
  const maxBytes=64*1024*1024;
  const chosen=new Map(wads.value.map(wad=>[wad.name.toLowerCase(),wad]));
  wadError.value='';
  for (const wad of files) {
    if (!wad.size || wad.size>maxBytes) {
      wadError.value='Choose non-empty WAD archives up to 64 MiB apiece.';
      continue;
    }
    chosen.set(wad.name.toLowerCase(),wad);
  }
  const next=[...chosen.values()];
  if (next.length>8 || next.reduce((sum,wad)=>sum+wad.size,0)>2*maxBytes) {
    wadError.value='Clear the selection first. The map can use up to 8 WADs or 128 MiB at a time.';
    return;
  }
  wads.value=next;
}
async function openFiles(files) {
  const incoming=Array.from(files??[]);
  const packages=incoming.filter(file=>isMapArchive(file.name));
  if(packages.length){
    if(packages.length!==1 || incoming.some(file=>/\.bsp$/i.test(file.name))){
      error.value='Open one map archive at a time.';
      return;
    }
    await openArchiveResult(packages[0]);
    return;
  }
  const incomingWads=incoming.filter(x=>/\.wad$/i.test(x.name));
  const file=incoming.find(x=>/\.bsp$/i.test(x.name));
  if(!file||hasOpenLocalFile(file)){addWads(incomingWads);return;}
  const request=beginMapLoad();
  try {
    if(file.size>BSP_MAX_BYTES)throw new Error('BSP: the map exceeds 128 MiB.');
    const bytes=new Uint8Array(await file.arrayBuffer());if(request.signal.aborted)return;
    const parsed=parseStudioBsp(bytes);
    if(!allowBspReplacement())return;
    addWads(incomingWads);
    clearPackage();
    accept(parsed,file.name,bytes,'',file.name,file);

  } catch(e) {if(!request.signal.aborted)error.value=e?.message??String(e);}
  finally {if(!request.signal.aborted)working.value=false;}
}
function getOverviewSource(){return map.value ? {map:map.value,name:mapExportName.value} : null;}
function getOpenDocumentStatus(file) {
  return hasOpenLocalFile(file) ? (draftChanged.value ? 'edited' : 'open') : null;
}
defineExpose({openFiles,openArchiveResult,getOpenDocumentStatus,activateOpenLocalFile:hasOpenLocalFile,getOverviewSource,materializeBspForPlaytest,studioDocument,studioCommands,openStudioMenu,studioInspect});
function sample() {
  beginMapLoad();working.value=false;
  try {
    const bytes=createStudioWorkshopMap();
    const parsed=parseStudioBsp(bytes);
    if(!allowBspReplacement())return;
    clearPackage();
    accept(parsed,'Workshop Yard · example map',bytes,'','workshop_yard.bsp');
  } catch(e) {error.value=e?.message??String(e);}
}
function waterSample() {
  beginMapLoad();working.value=false;
  try{
    const bytes=createStudioWaterDemoMap();
    const parsed=parseStudioBsp(bytes);
    if(!allowBspReplacement())return;
    clearPackage();
    accept(parsed,'water-lab.bsp',bytes);
  }catch(reason){error.value=reason?.message??String(reason);}
}
function pick(event) {void openFiles(event.target.files);event.target.value='';}
function clearWads(){wads.value=[];wadError.value='';}
function worldPath(m,axes) {
  if(pathCache?.map===m&&pathCache.plane===plane.value)return pathCache.path;
  const path=new Path2D(),v=m.vertices,e=m.worldEdges,[a,b]=axes;
  for(let i=0;i<e.length;i+=2){const p=e[i]*3,q=e[i+1]*3;if(v[p+a]===v[q+a]&&v[p+b]===v[q+b])continue;path.moveTo(v[p+a],v[p+b]);path.lineTo(v[q+a],v[q+b]);}
  pathCache={map:m,plane:plane.value,path};return path;
}
function spawnDirection(fields) {
  const values=Object.fromEntries(fields);
  const {pitch,yaw}=readBspSpawnAngles(values.angles,values.angle);
  const r=Math.PI/180;
  return [Math.cos(pitch*r)*Math.cos(yaw*r),Math.cos(pitch*r)*Math.sin(yaw*r),-Math.sin(pitch*r)];
}
function draw() {
  frame=0;const el=canvas.value,m=map.value;if(!el||!m)return;
  const width=el.clientWidth,height=el.clientHeight;if(!width||!height)return;
  const r=Math.min(window.devicePixelRatio||1,2),w=Math.round(width*r),h=Math.round(height*r);
  if(el.width!==w||el.height!==h){el.width=w;el.height=h;}
  const ctx=el.getContext('2d');if(!ctx)return;
  const {axes,scale,x,y,point}=makeBspProjection(m.bounds,plane.value,width,height,zoom.value,pan.value);
  const css=getComputedStyle(el),line=css.getPropertyValue('--map-lines').trim(),grid=css.getPropertyValue('--map-grid').trim(),ink=css.color;
  ctx.setTransform(r,0,0,r,0,0);ctx.clearRect(0,0,width,height);
  const gridUnits=2**Math.round(Math.log2(55/scale)),gridPx=gridUnits*scale;
  ctx.strokeStyle=grid;ctx.lineWidth=1;ctx.beginPath();
  const mod=(a,b)=>((a%b)+b)%b;
  for(let xx=mod(x,gridPx);xx<width;xx+=gridPx){ctx.moveTo(xx,0);ctx.lineTo(xx,height);}
  for(let yy=mod(y,gridPx);yy<height;yy+=gridPx){ctx.moveTo(0,yy);ctx.lineTo(width,yy);}
  ctx.stroke();
  ctx.save();ctx.translate(x,y);ctx.scale(scale,-scale);ctx.strokeStyle=line;ctx.lineWidth=1.05/scale;ctx.stroke(worldPath(m,axes));ctx.restore();
  if(showSpawns.value){
    const theme=document.documentElement.dataset.theme==='light'?'light':'color';
    const teamMap=counterStrikeMap.value;
    for(const e of effectiveSpawns.value) {
      const [xs,ys]=point(e.origin);if(xs < -8 || xs > width+8 || ys < -8 || ys > height+8)continue;
      const side=bspSpawnTeam(e.classname,teamMap),shape=bspSpawnSymbol(side,4.2);
      ctx.fillStyle=BSP_SPAWN_STYLES[side][theme];
      ctx.strokeStyle=css.getPropertyValue('--map-bg').trim();ctx.lineWidth=1.5;
      ctx.beginPath();
      if(shape.length){
        ctx.moveTo(xs+shape[0][0],ys+shape[0][1]);
        for(const [u,v] of shape.slice(1))ctx.lineTo(xs+u,ys+v);
        ctx.closePath();
      }else ctx.arc(xs,ys,4.2,0,Math.PI*2);
      ctx.fill();ctx.stroke();
      const d=spawnDirection(e.fields);
      if (d) {
        const [u,v]=[d[axes[0]],-d[axes[1]]];
        const mag=Math.hypot(u,v);
        if(mag>.01){
          const qx=xs+u*24,qy=ys+v*24,tx=u/mag,ty=v/mag;
          ctx.strokeStyle=ctx.fillStyle;ctx.lineWidth=1.6;ctx.beginPath();
          ctx.moveTo(xs,ys);ctx.lineTo(qx,qy);
          ctx.moveTo(qx-tx*6+ty*3,qy-ty*6-tx*3);ctx.lineTo(qx,qy);ctx.lineTo(qx-tx*6-ty*3,qy-ty*6+tx*3);ctx.stroke();
        }
      }
    }
  }
  if(selected.value?.origin){
    const [xs,ys]=point(selected.value.origin);ctx.strokeStyle=ink;ctx.lineWidth=2;ctx.beginPath();ctx.arc(xs,ys,7,0,Math.PI*2);
    ctx.moveTo(xs-10,ys);ctx.lineTo(xs+10,ys);ctx.moveTo(xs,ys-10);ctx.lineTo(xs,ys+10);ctx.stroke();
  }
  ctx.fillStyle=ink;ctx.font='12px system-ui';ctx.textBaseline='top';ctx.textAlign='left';ctx.fillText('+'+'XYZ'[axes[1]]+' ↑     +'+'XYZ'[axes[0]]+' →',9,9);
  ctx.strokeStyle=ink;ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(10,height-13);ctx.lineTo(10+gridPx,height-13);ctx.stroke();
  ctx.textBaseline='bottom';ctx.fillText(gridUnits+' units',10,height-17);
}
function redraw(){if(mounted&&!frame)frame=requestAnimationFrame(draw);}
function scaleBy(mult,anchor) {
  const before=zoom.value;const after=Math.max(.15,Math.min(32,before*mult));zoom.value=after;
  const ratio=after/before,el=canvas.value;if(!el)return;
  const [x,y]=anchor??[el.clientWidth/2,el.clientHeight/2];
  pan.value=[x-el.clientWidth/2+(pan.value[0]-x+el.clientWidth/2)*ratio,y-el.clientHeight/2+(pan.value[1]-y+el.clientHeight/2)*ratio];
}
function wheel(e){if(document.activeElement!==canvas.value&&!e.ctrlKey)return;e.preventDefault();const p=e.currentTarget.getBoundingClientRect();scaleBy(e.deltaY<0?1.18:1/1.18,[e.clientX-p.left,e.clientY-p.top]);}
const outlineTouches=new Map();
function down(e) {
  outlineGesture.down(e);
  if(e.button!==0)return;
  if(e.pointerType==='touch') {
    if(outlineTouches.size>=2)return;
    outlineTouches.set(e.pointerId,[e.clientX,e.clientY]);
  }else{
    e.currentTarget.focus({preventScroll:true});
    pointer=[e.pointerId,e.clientX,e.clientY];
  }
  e.currentTarget.setPointerCapture(e.pointerId);
}
function move(e) {
  outlineGesture.move(e);
  if(outlineTouches.has(e.pointerId)) {
    const old=[...outlineTouches.values()];
    const previous=outlineTouches.get(e.pointerId);
    outlineTouches.set(e.pointerId,[e.clientX,e.clientY]);
    if(old.length===2) {
      const after=[...outlineTouches.values()], bounds=e.currentTarget.getBoundingClientRect();
      const midpoint=pts=>[(pts[0][0]+pts[1][0])/2,(pts[0][1]+pts[1][1])/2];
      const distance=pts=>Math.hypot(pts[0][0]-pts[1][0],pts[0][1]-pts[1][1]);
      const a=midpoint(old),b=midpoint(after),span=distance(old);
      if(span>=8)scaleBy(Math.max(8,distance(after))/span,[a[0]-bounds.left,a[1]-bounds.top]);
      pan.value=[pan.value[0]+b[0]-a[0],pan.value[1]+b[1]-a[1]];
    }else{
      pan.value=[pan.value[0]+e.clientX-previous[0],pan.value[1]+e.clientY-previous[1]];
    }
    return;
  }
  if(!pointer||pointer[0]!==e.pointerId)return;
  pan.value=[pan.value[0]+e.clientX-pointer[1],pan.value[1]+e.clientY-pointer[2]];
  pointer=[e.pointerId,e.clientX,e.clientY];
}
function up(e) {
  if(e.type==='pointerup')outlineGesture.up(e);else outlineGesture.cancel(e);
  outlineTouches.delete(e.pointerId);
  if(pointer?.[0]===e.pointerId)pointer=null;
}
function key(e){
  outlineGesture.key(e);
  const delta={ArrowLeft:[28,0],ArrowRight:[-28,0],ArrowUp:[0,28],ArrowDown:[0,-28]}[e.key];
  if(delta)pan.value=[pan.value[0]+delta[0],pan.value[1]+delta[1]];
  else if(e.key==='+'||e.key==='=')scaleBy(1.25);else if(e.key==='-')scaleBy(.8);else if(e.key==='Home')resetView();else return;
  e.preventDefault();
}
function centerSelection(){const e=selected.value,el=canvas.value;if(!e?.origin||!el)return;const pr=makeBspProjection(map.value.bounds,plane.value,el.clientWidth,el.clientHeight,zoom.value,pan.value),p=pr.point(e.origin);pan.value=[pan.value[0]+el.clientWidth/2-p[0],pan.value[1]+el.clientHeight/2-p[1]];}
function canLocate(e){return Boolean(e?.origin || e?.fields.some(([key,val])=>key==='model' && /^\*[1-9]\d*$/.test(val)));}
async function showEntity3D(){view.value='3d';entityFocus.value++;await nextTick();viewportAnchor.value?.scrollIntoView({block:'nearest'});}
watch(canvas,el=>{observer?.disconnect();if(el&&typeof ResizeObserver!=='undefined'){observer=new ResizeObserver(redraw);observer.observe(el);}redraw();},{flush:'post'});
watch([plane,zoom,pan,showSpawns,selection,effectiveSpawns],redraw);watch(plane,resetView);
onMounted(()=>{mounted=true;themeObserver=new MutationObserver(redraw);themeObserver.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme','class']});redraw();});
onBeforeUnmount(()=>{mounted=false;if(frame)cancelAnimationFrame(frame);observer?.disconnect();themeObserver?.disconnect();workspaceObserver?.disconnect();if(workspaceFrame)cancelAnimationFrame(workspaceFrame);fgdRequest?.abort();stockManifestController?.abort();mapRequest?.abort();localFgdGeneration++;pathCache=null;});
</script>

<template>
  <section class="bsp-panel" :data-studio-dock="studioDock" :data-map-loaded="!!map" :data-inspector-visible="inspectorVisible" aria-label="GoldSrc BSP map inspector">
    <input type="file" accept=".wad" hidden multiple ref="wadInput" @change="pick" />
    <div v-if="map" ref="mapHeader" class="bsp-filebar bsp-current-map">
      <div class="bsp-current-title">
        <h3>{{ filename }}</h3>
        <span v-if="draftChanged" class="bsp-local-draft">Edited locally</span>
        <span v-if="resolverReceipt" class="bsp-local-draft" data-resolver-result>Online assets · {{ resolverReceipt.verification==='matched'?'Geometry CRC matched':'Map revision unverified' }}</span>
      </div>
      <button ref="playtestButton" type="button" class="bsp-playtest-button" :disabled="!playtestMapValid" :title="!playtestMapValid?'Map name is not supported for Play in CS.':'Play in CS'"
        @click="openCsPlaytest">Play in CS</button>
      <button ref="sourcesToggle" type="button" class="bsp-source-toggle" :aria-controls="sourcesId"
        :aria-expanded="sourcesExpanded" @click="sourcesExpanded=!sourcesExpanded">Map sources</button>
      <p v-if="!playtestMapValid" class="bsp-playtest-name-hint" role="status">
        <strong>Play in CS unavailable.</strong> The BSP name must start with a letter, digit, or underscore
        and use at most 63 letters (A–Z), digits, underscores, or hyphens before .bsp. You can still use Walk below.
      </p>
    </div>
    <GoldSrcCsPlaytest v-if="playtestOpen && playtestBytes" :map-name="playtestMapName" :map-bytes="playtestBytes"
      :map-resources="playtestResources" @close="closePlaytest" />
    <div :id="sourcesId" ref="sourcesPanel" class="bsp-map-sources" :data-compact-closed="map && !sourcesExpanded">
    <GoldSrcStudioEmpty v-if="!map" icon="maps" format="GOLDSRC BSP / VERSION 30" title="Explore a GoldSrc map">
      Use the folder button to open a BSP or map archive, or try the sample. Matching WAD files can be added before or after opening the map.
      <template #actions>
        <button type="button" @click="wadInput.click()">Open WAD textures</button>
        <button type="button" class="bsp-subtle" @click="sample">Try a layout sample</button>
      </template>
    </GoldSrcStudioEmpty>
    <div v-else class="bsp-filebar">
      <div class="actions">
        <button type="button" @click="wadInput.click()">Open WAD textures</button>
      </div>
    </div>
    <section v-if="packageIndex" class="bsp-map-package" aria-label="Map archive contents">
      <strong>{{ packageIndex.name }}</strong>
      <p class="sub">Archive files are opened locally. Nothing is uploaded.</p>
      <div v-if="packageIndex.catalog.maps.length>1" class="actions">
        <label>Map in archive <select aria-label="Map in archive" v-model="packageChoice"><option value="" disabled>Choose a BSP</option>
          <option v-for="entry in packageIndex.catalog.maps" :key="entry.path" :value="entry.path">{{ entry.path }}</option>
        </select></label>
        <button type="button" :disabled="!packageChoice||working" @click="choosePackagedBsp">Open map from archive</button>
      </div>
      <p v-if="packageStatus" class="sub" role="status">{{ packageStatus }}</p>
      <details v-if="packageIndex.skipped" class="bsp-archive-skipped">
        <summary>Skipped archive entries ({{ packageIndex.skipped }})</summary>
        <ul v-if="packageIndex.skippedEntries.length" class="bsp-archive-skipped__list">
          <li v-for="(entry,index) in packageIndex.skippedEntries" :key="index">
            <code>{{ entry.path ? entry.path + (entry.reason === 'directory' ? '/' : '') : '(unnamed entry)' }}</code>
            <span> · {{ archiveSkipReason[entry.reason] }}</span>
          </li>
        </ul>
        <p v-if="packageIndex.skippedEntries.length < packageIndex.skipped" class="sub">
          {{ packageIndex.skipped - packageIndex.skippedEntries.length }} skipped entries not listed.
        </p>
      </details>
      <details v-if="packageIndex === activePackage && packageMap && packageResources">
        <summary>Local map resources</summary>
        <p class="sub">{{ packageMap }} · {{ packageResources.wads.length }} matched WADs · {{ packageResources.models }} models · {{ packageResources.sprites.length }} sprites · {{ packageResources.sounds.length }} sounds · {{ packageResources.sky }} sky images</p>
        <div v-if="packageResources.sounds.length" class="actions">
          <label>Archive sound <select aria-label="Archive sound" v-model="packageSound"><option value="" disabled>Choose sound</option>
            <option v-for="entry in packageResources.sounds" :key="entry.path" :value="entry.path">{{ entry.path }}</option>
          </select></label><button type="button" :disabled="!packageSound" @click="openPackageAsset('sounds')">Open in Audio</button>
        </div>
        <div v-if="packageResources.sprites.length" class="actions">
          <label>Archive sprite <select aria-label="Archive sprite" v-model="packageSprite"><option value="" disabled>Choose sprite</option>
            <option v-for="entry in packageResources.sprites" :key="entry.path" :value="entry.path">{{ entry.path }}</option>
          </select></label><button type="button" :disabled="!packageSprite" @click="openPackageAsset('sprites')">Open in Sprites</button>
        </div>
      </details>
    </section>
    <div v-if="active" class="bsp-stock-control actions" aria-label="Stock Counter-Strike maps">
      <label v-if="stockChoices.length">Stock CS 1.6 map
        <select v-model="stockSelection" aria-label="Stock CS 1.6 map">
          <option value="" disabled>Choose a stock map</option>
          <option v-for="name in stockChoices" :key="name" :value="name">{{ name }}</option>
        </select>
      </label>
      <button v-if="stockChoices.length" type="button" :disabled="!stockSelection || working" @click="openStockMap">Open stock map</button>
      <GoldSrcStudioProgress v-else-if="stockStatus==='loading'" label="Loading the stock map list…" />
      <template v-else-if="stockStatus==='unavailable'">
        <span class="sub">Stock files are unavailable. Local maps still work.</span>
        <button type="button" @click="ensureStockManifest">Retry stock map list</button>
      </template>
    </div>
    <section v-if="active" class="bsp-map-package bsp-online-resolver" aria-label="Online map resolver">
      <form class="actions" @submit.prevent="findOnlineMap(false)">
        <label>Game <select v-model="resolverGame" aria-label="Map resolver game" :disabled="working"><option v-for="[id,label] in resolverGames" :key="id" :value="id">{{ label }}</option></select></label>
        <label>Map name <input ref="resolverInput" v-model="resolverQuery" aria-label="Online map name" placeholder="de_rats" maxlength="67" autocomplete="off" :disabled="working" /></label>
        <button type="submit" :disabled="working||!resolverQuery.trim()">Find map online</button>
      </form>
      <p class="sub">Search public map packages by exact name. Files are downloaded directly to this browser, checked and kept local. No DEM or local file is uploaded.</p>
      <button v-if="map && !currentStock && validResolverName(resolverMapName)" type="button" :disabled="working" @click="findOnlineMap(true)">Find matching resources</button>
      <div v-if="resolverReading" class="actions"><GoldSrcStudioProgress :label="resolverTransfer?.label??mapLoadLabel" :value="resolverTransfer?.value"/><button type="button" @click="cancelResolver">Cancel map search</button></div>
      <p v-if="resolverNotice" class="sub" role="status">{{ resolverNotice }} <a :href="'https://gamebanana.com/games/'+({cstrike:4254,valve:34,czero:4660}[resolverGame])" target="_blank" rel="noopener noreferrer">Browse source downloads</a>.</p>
      <div v-if="resolverReceipt" class="sub" aria-label="Online asset receipt">
        <p><strong>{{ resolverReceipt.verification==='matched'?'Geometry CRC matched':'Exact map revision not verified' }}</strong> · CRC {{ resolverReceipt.crc }}<template v-if="resolverReceipt.fromCache"> · Cached locally</template> · <a :href="resolverReceipt.source.url" target="_blank" rel="noopener noreferrer">{{ resolverReceipt.source.provider }} source</a><template v-if="resolverReceipt.source.archiveUrl"> · <a :href="resolverReceipt.source.archiveUrl" target="_blank" rel="noopener noreferrer">Original download</a></template></p>
        <p>Map and asset rights remain with their creators. Redistribution rights are not verified; Studio only loads the original files locally.</p>
        <p v-if="resolverReceipt.missing.length">{{ resolverReceipt.missing.length }} declared assets not found in the package or selected catalog.</p>
        <p v-else>No missing declared assets identified. Dynamic resources can still be absent.</p>
        <details v-if="resolverReceipt.missing.length"><summary>Missing declared resources</summary><ul><li v-for="path in resolverReceipt.missing.slice(0,100)" :key="path"><code>{{ path }}</code></li></ul></details>
        <p v-for="warning in resolverReceipt.warnings" :key="warning">{{ warning }}</p>
      </div>
    </section>
    <details v-if="active" class="bsp-map-examples">
      <summary>Map examples</summary>
      <div class="bsp-examples-list">
        <button type="button" :disabled="working" @click="sample"><strong>Workshop Yard</strong><small>Built in · ramp and low passage</small></button>
        <button type="button" :disabled="working" @click="waterSample"><strong>Water Lab</strong><small>Built in · deep water, steps and a downhill ramp</small></button>
        <button v-for="example in mapExamples.filter(item=>stockChoices.includes(item.id))" :key="example.id" type="button"
          :disabled="working" @click="openMapExample(example.id)"><strong>{{ example.label }}</strong><small>{{ example.info }}</small></button>
      </div>
    </details>
    </div>
    <p v-if="currentStock" class="sub">
      <strong>Stock CS 1.6:</strong> {{ currentStock }}.
      <template v-if="textureStats?.stock"> {{ textureStats.stock }} texture{{ textureStats.stock === 1 ? '' : 's' }} supplied by the stock subset. Local WADs take precedence.</template>
      <template v-else-if="textureStats?.stockWadStatus==='unavailable'"> The stock texture subset could not supply the remaining textures. Open the map’s WAD files manually.</template>
      <template v-else-if="stockEntry?.wad && !textureStats"> The stock texture subset is used only if the 3D viewport still needs textures after checking local WADs.</template>
    </p>
    <p v-else-if="textureStats?.stock" class="sub">Standard WADs supplied {{ textureStats.stock }} texture{{ textureStats.stock === 1 ? '' : 's' }}.</p>
    <div v-if="wads.length" class="actions sub"><span>Selected WADs: {{ wads.map(wad=>wad.name).join(', ') }}</span><button type="button" @click="clearWads">Clear map WADs</button></div>
    <p v-if="wadError" role="alert">{{ wadError }}</p>
    <section v-if="map && showWadNotice" class="bsp-wad-notice" aria-label="Missing map dependencies">
      <strong>Some map textures are unavailable</strong>
      <p v-if="unopenedWads.length">Listed in the BSP and not opened:
        <span class="bsp-wad-names"><template v-for="(name,index) in unopenedWads" :key="name"><span v-if="index">, </span><code>{{ name }}</code></template></span>
      </p>
      <p v-if="textureStats?.missing.length">{{ textureStats.missing.length }} texture{{ textureStats.missing.length === 1 ? '' : 's' }} not found.
        <template v-if="!unopenedWads.length">The BSP does not identify which archive contains each texture.</template>
      </p>
      <p v-if="!currentStock" class="sub">Standard WADs listed by the map are checked automatically. Custom WADs still need to be added.</p>
      <p>Look next to the game’s <code>maps</code> folder, in the mod directory (for example <code>cstrike/</code> or <code>valve/</code>), or in the map’s original download.</p>
      <button type="button" @click="wadInput.click()">Add missing WADs</button>
    </section>
    <div v-if="packageReading" class="actions"><GoldSrcStudioProgress :label="packageTransfer?.label??'Reading archive…'" :value="packageTransfer?.value" /><button type="button" @click="cancelPackageRead">Cancel archive import</button></div><GoldSrcStudioProgress v-else-if="working && !resolverReading" :label="stockTransfer?.label??mapLoadLabel" :value="stockTransfer?.value" /><p v-if="error" role="alert">{{ error }}</p>
    <template v-if="map">
      <div class="bsp-spawn-edit-toolbar actions" aria-label="Spawn editor controls">
        <button v-if="!spawnEditing" type="button" @click="beginSpawnEdit">Edit player spawns</button>
        <template v-else>
          <label>New spawn class <select v-model="spawnClass">
            <option value="info_player_start">{{ counterStrikeMap ? 'Counter-Terrorist' : 'Player start' }}</option>
            <option value="info_player_deathmatch">{{ counterStrikeMap ? 'Terrorist' : 'Deathmatch' }}</option>
            <option v-if="!counterStrikeMap" value="info_player_coop">Co-op</option>
          </select></label>
          <button type="button" @click="addSpawn()">Add spawn</button>
          <button type="button" :disabled="!spawnUndo.length" @click="undoSpawn()">Undo map edit</button>
          <button type="button" :disabled="!spawnRedo.length" @click="undoSpawn(true)">Redo map edit</button>
          <button type="button" :disabled="!draftChanged" @click="exportEditedBsp">Download edited BSP</button>
        </template>
      </div>
      <p v-if="spawnEditing" class="sub">Select a spawn or FGD-defined point entity in the Outliner. The original BSP, geometry and lighting are unchanged.</p>
      <p v-if="spawnError" role="alert">{{ spawnError }}</p>
      <div ref="workspace" class="bsp-workspace" :class="{ 'bsp-workspace--docked': sideBySide, 'bsp-workspace--triple':tripleDock, 'bsp-workspace--no-inspector':sideBySide&&studioDock&&!inspectorVisible }"
        :style="{ '--map-inspector-width': inspectorWidth + 'px', '--map-outliner-height': outlinerHeight + 'px' }">
        <div v-if="studioDock" :id="outlinerDockId" v-show="tripleDock" class="bsp-left-dock"></div>
        <div class="bsp-main-view">
      <GoldSrcStudioTabs v-model="view" :items="[['3d','3D viewport'],['outline','Orthographic outline']]"
        label="Map view" prefix="studio-map" />
      <div v-show="view==='3d'" ref="viewportAnchor" id="studio-map-panel-3d" role="tabpanel" aria-labelledby="studio-map-tab-3d">
        <GoldSrcBspViewport ref="viewportComponent" :active="active && view==='3d'" :inspector-target="dockOptions" @panel-change="viewportPanel=$event" :bytes="mapBytes" :filename="filename" :wads="renderWads" :local-sky="packageResources" :stock-wad="readMapStockWad" :static-actors="staticActors" :read-actor-asset="readActorAsset" :read-door-sound="readDoorSound" :point-markers="fgdMapMarkers" :marker-sprites="renderMarkerSprites" :selected-entity="selected" :focus-request="entityFocus" :draft-spawns="draftChanged ? effectiveSpawns : null" :place-spawn="spawnPlace" @place-spawn="acceptSpawnPlacement" @inspect-entity="inspectEntity($event, false)" @textures="textureStats=$event" />

      </div>
      <div v-show="view==='outline'" id="studio-map-panel-outline" role="tabpanel" aria-labelledby="studio-map-tab-outline">
      <div class="actions" aria-label="Map controls">
        <label>Projection <select v-model="plane"><option v-for="(label,id) in axisLabels" :key="id" :value="id">{{ label }}</option></select></label>
        <button type="button" aria-label="Zoom out" @click="scaleBy(.8)">Zoom out</button><button type="button" aria-label="Zoom in" @click="scaleBy(1.25)">Zoom in</button><button type="button" @click="resetView">Fit map</button>
        <label><input type="checkbox" v-model="showSpawns" /> Player starts</label>
      </div>
      <GoldSrcBspSpawnLegend v-if="showSpawns" :id="outlineSpawnLegendId" :counts="outlineSpawnTeams" />
      <canvas v-if="view==='outline'" ref="canvas" tabindex="0" role="img" aria-haspopup="menu" aria-label="Map wire outline in the selected orthographic plane. Player starts have direction arrows."
        :aria-describedby="showSpawns && (outlineSpawnTeams.ct || outlineSpawnTeams.t) ? outlineSpawnLegendId : undefined"
        @wheel="wheel" @pointerdown="down" @pointermove="move" @pointerup="up" @pointercancel="up" @lostpointercapture="up" @pointerleave="outlineGesture.cancel" @contextmenu="outlineGesture.native" @keydown="key">Map outlines, player positions and map bounds are also described below.</canvas>
      <GoldSrcViewerContextMenu ref="outlineMenu" label="Map outline settings" :groups="outlineGroups" @select="chooseOutlineContext" />
      <p class="sub">Drag to pan or pinch to zoom. Right-click or press Shift+F10 for view settings. Focus the view to zoom with the wheel or +/−; arrow keys pan and Home fits. Select an entity in the Outliner to mark its origin.</p>
      </div>
        </div>
        <WorkbenchSplitter v-if="sideBySide && (!studioDock||inspectorVisible)" :model-value="inspectorWidth" :min="244" :max="inspectorMax"
          :default-size="300" orientation="vertical" anchor="end" label="Resize map inspector" :controls="inspectorId"
          @update:model-value="inspectorSize=$event" />
        <aside :id="inspectorId" ref="inspector" v-show="tripleDock || !sideBySide || !studioDock || inspectorVisible" class="bsp-inspector" aria-label="Map inspector">
          <GoldSrcStudioTabs v-if="!sideBySide" v-model="mobilePane" :items="[['outliner','Outliner'],['details','Details']]"
            label="Map inspector panes" :prefix="inspectorId" />

          <section v-show="sideBySide || mobilePane === 'outliner'" :id="inspectorId + '-panel-outliner'" class="bsp-inspector-pane bsp-outliner"
            :role="sideBySide ? 'region' : 'tabpanel'" :aria-labelledby="sideBySide ? inspectorId + '-outliner-heading' : inspectorId + '-tab-outliner'">
            <header class="bsp-dock-heading">
              <h4 :id="inspectorId + '-outliner-heading'">Outliner</h4>
              <span class="sub">Entities ({{ effectiveEntities.length }})</span>
            </header>
            <label class="bsp-outliner-search">Class filter <input type="search" v-model="entityFilter" /></label>
            <GoldSrcBspEntityList :entities="entities" :selection="selection" :count-id="inspectorId + '-entity-count'"
              @select="inspectEntity">
              <template #description="{entity}"><small v-if="definitionFor(entity.classname)?.description"
                class="bsp-friendly">{{ definitionFor(entity.classname).description }}</small></template>
            </GoldSrcBspEntityList>
            <footer class="bsp-outliner-footer">
              <span :id="inspectorId + '-entity-count'" class="sub" role="status">{{ entities.length }} {{ entities.length === 1 ? 'match' : 'matches' }}</span>
            </footer>
          </section>
          <WorkbenchSplitter v-if="sideBySide && !tripleDock" :model-value="outlinerHeight" :min="150" :max="outlinerMax"
            :default-size="230" orientation="horizontal" label="Resize map outliner" :controls="inspectorId + '-panel-outliner'"
            @update:model-value="outlinerSize=$event" />
          <div v-if="studioDock && sideBySide" class="bsp-inspector-head">
            <strong>Inspector</strong><div class="bsp-inspector-actions">
              <button type="button" :aria-pressed="!viewportPanel" @click="viewportComponent?.openInspector('entity')">Entity</button>
              <button type="button" :aria-pressed="viewportPanel==='view'" @click="viewportComponent?.openInspector('view')">View</button>
              <button type="button" :aria-pressed="viewportPanel==='photo'" @click="viewportComponent?.openInspector('photo')">Photo</button>
            </div>
          </div>
          <div :id="viewportDockId" v-show="!!viewportPanel && sideBySide" class="bsp-viewport-dock"></div>
          <section v-show="(sideBySide && !viewportPanel) || (!sideBySide && mobilePane === 'details')" :id="inspectorId + '-panel-details'" class="bsp-inspector-pane bsp-properties"
            :role="sideBySide ? 'region' : 'tabpanel'" :aria-labelledby="sideBySide ? inspectorId + '-details-heading' : inspectorId + '-tab-details'">
            <header class="bsp-dock-heading"><h4 :id="inspectorId + '-details-heading'" ref="detailsHeading" tabindex="-1">Details</h4></header>
            <div class="bsp-dock-scroll">
              <div v-if="selected" class="props">
                <h5>#{{ selected.index }} {{ selected.classname }}</h5>
                <p v-if="selectedPickup" class="sub">{{ selectedPickup.label }} · quantity {{ selectedPickup.count }} · <code>{{ selectedPickup.model }}</code></p>
                <p v-if="selectedDefinition?.description" class="sub">{{ selectedDefinition.description }}</p>
                <div class="actions">
                  <button v-if="canLocate(selected)" type="button" @click="showEntity3D">Show in 3D</button>
                  <button v-if="selected.origin" type="button" @click="view='outline';void nextTick(centerSelection)">Center in outline</button>
                </div>
                <div v-if="spawnEditing&&selectedSpawn" class="bsp-spawn-fields" aria-label="Selected spawn edit">
                  <fieldset>
                    <legend>Position (map units)</legend>
                    <label v-for="(axis,i) in ['X','Y','Z']" :key="axis">{{ axis }}
                      <input :value="spawnPosition[i]" type="number" step="any" :aria-label="'Spawn '+axis"
                        @input="updateSpawnTransform('origin',i,$event)" @blur="finishSpawnTransform()" @keydown="spawnTransformKey" />
                    </label>
                  </fieldset>
                  <fieldset>
                    <legend>Angles (degrees)</legend>
                    <label v-for="(axis,i) in ['Pitch','Yaw','Roll']" :key="axis">{{ axis }}
                      <input :value="spawnAngles[i]" type="number" step="any" :aria-label="'Spawn '+axis"
                        @input="updateSpawnTransform('angles',i,$event)" @blur="finishSpawnTransform()" @keydown="spawnTransformKey" />
                    </label>
                  </fieldset>
                  <div class="actions">
                    <button type="button" @click="toggleSpawnPlacement">{{ spawnPlace ? 'Cancel floor placement' : 'Place on floor in 3D' }}</button>
                    <button type="button" @click="addSpawn(true)">Clone spawn</button>
                    <button type="button" @click="applySpawn({type:'delete'})">Delete spawn</button>
                  </div>
                </div>
                <GoldSrcBspPointProperties v-if="pointLinks" :key="selected.index" :fields="pointProperties" :links="pointLinks"
                  :editing="spawnEditing" :class-name="selected.classname" :batch="pointBatch" :resources="pointResources"
                  @edit="beginSpawnEdit" @apply="(key,value)=>applySpawn({type:'point-fields',updates:[[key,value]]})"
                  @apply-class="(key,value,count)=>applySpawn({type:'point-class-field',key,value,count})"
                  @inspect="inspectPointLink" />
                <dl><template v-for="([k,v],i) in selected.fields" :key="i">
                  <dt :title="fieldType(k)?.description || undefined">
                    {{ k }}<small v-if="fieldType(k)?.displayName && fieldType(k).displayName !== k" class="bsp-friendly">{{ fieldType(k).displayName }}</small>
                  </dt>
                  <dd>{{ v }}<small v-if="valueLabel(k,v)" class="bsp-friendly">{{ valueLabel(k,v) }}</small></dd>
                </template></dl>
              </div>
              <p v-else class="sub">Select an entity in the Outliner to inspect its BSP properties.</p>
            </div>
          </section>
        </aside>
      </div>
      <details class="bsp-fgd-control">
        <summary>Entity definitions (FGD)</summary>
        <p v-if="localFgd" class="sub">Using local file <strong>{{ localFgd.filename }}</strong>.</p>
        <GoldSrcStudioProgress v-else-if="fgdLoading" label="Loading ReGameDLL entity definitions…" />
        <p v-else-if="upstreamFgd" class="sub">Using <a :href="REGAMEDLL_FGD_URL" target="_blank" rel="noopener noreferrer">ReGameDLL definitions</a>.</p>
        <p v-else-if="upstreamFgdUnavailable" class="sub">Upstream definitions aren’t available. Raw map fields still work; open a local FGD to add labels.</p>
        <p class="sub">The default FGD is fetched from GitHub. Map and game files stay local. FGD includes are ignored.</p>
        <input ref="fgdPicker" type="file" accept=".fgd" hidden @change="openLocalFgd" />
        <div class="actions">
          <button type="button" @click="fgdPicker?.click()">Open local FGD</button>
          <button v-if="localFgd" type="button" @click="useDefaultFgd">Use default definitions</button>
          <input ref="markerPicker" type="file" accept=".spr" multiple hidden @change="importMarkerSprites" />
          <input ref="markerFolderPicker" type="file" webkitdirectory multiple hidden @change="importMarkerSprites" />
          <button type="button" @click="markerPicker?.click()">Open marker sprites</button>
          <button type="button" @click="markerFolderPicker?.click()">Open sprite folder</button>
          <button v-if="markerSprites.length" type="button" @click="markerSprites=[];markerFilesNotice=''">Clear marker sprites</button>
        </div>
        <p v-if="markerSprites.length || markerFilesNotice" class="sub">{{ markerSprites.length }} local sprite files available. {{ markerFilesNotice }}</p>
        <p v-if="fgdError" role="alert">{{ fgdError }}</p>
        <ul v-if="fgd?.warnings.length" class="sub"><li v-for="warning in fgd.warnings" :key="warning">{{ warning }}</li></ul>
      </details>
      <details>
        <summary>Geometry and entity classes</summary>
        <p v-if="worldMessage" class="sub">{{ worldMessage }}</p>
        <p class="stats">{{ map.worldFaceCount.toLocaleString() }} world faces · {{ (map.worldEdges.length/2).toLocaleString() }} world edges · {{ effectiveEntities.length.toLocaleString() }} entities · {{ effectiveSpawns.length }} located player starts</p>
        <p>{{ map.worldEdges.length ? "World geometry bounds" : "Fallback view bounds" }}: {{ map.bounds.min.join(', ') }} → {{ map.bounds.max.join(', ') }} (X, Y, Z in map units). {{ map.faceCount.toLocaleString() }} faces across {{ map.brushModelCount }} brush models. The orthographic outline omits separate brush models.</p>
        <p v-if="missingSpawnOrigins">{{ missingSpawnOrigins }} player starts have no explicit valid origin and are not plotted.</p>
        <ul class="classes"><li v-for="e in (editedEntities?.classCounts??map.classCounts).slice(0,120)" :key="e.classname">{{ e.classname }}: {{ e.count }}</li></ul>
        <p v-if="(editedEntities?.classCounts??map.classCounts).length>120">Showing the 120 most frequent classes. Search the Outliner for any entity.</p>
      </details>
      <MapPublicationPanel :map="map" :filename="filename" :wad-catalog="wadCatalog" />
      <details><summary>Texture dependencies ({{ map.materials.length }})</summary>
        <p>Worldspawn WADs: {{ map.wadFiles.join(', ') || 'none listed' }}. {{ externalCount }} texture headers refer to external pixel data. The BSP does not say which particular WAD supplies a texture.</p>
        <p v-if="wadCatalog.length">{{ suppliedExternal }} of {{ externalCount }} external names match open WAD textures. A name match is not proof of the game’s search order.</p>
        <p v-else>Open archives in the WAD browser to look up external texture names.</p>
        <label>Show <select v-model="materialFilter" @change="materialPage=0"><option value="all">All texture entries</option><option value="external">External references</option><option value="embedded">Embedded textures</option><option value="missing">Missing slots</option></select></label>
        <ul class="rows"><li v-for="m in shownMaterials" :key="m.index">#{{ m.index }} {{ m.name||'(unnamed slot)' }} · {{ m.kind }} <small v-if="m.width">{{ m.width }} × {{ m.height }}</small>
          <button v-if="m.kind==='external' && textureMatches.has(m.name.toLowerCase())" type="button" @click="emit('view-texture',textureMatches.get(m.name.toLowerCase()))">Preview in {{ textureMatches.get(m.name.toLowerCase()).archive }}</button></li></ul>
        <div class="actions"><button type="button" :disabled="materialPage===0" @click="materialPage--">Previous textures</button><button type="button" :disabled="(materialPage+1)*pageSize>=materials.length" @click="materialPage++">Next textures</button></div>
      </details>
    </template>
  </section>
</template>
<style scoped>
.bsp-panel{--map-bg:#101c26;--map-lines:#7cc6d1;--map-grid:#233644;min-width:0}
:global([data-theme=light]) .bsp-panel{--map-bg:#f5f9fa;--map-lines:#347781;--map-grid:#dbe5e8}
.bsp-panel p{margin:.5rem 0}.bsp-panel h3,.bsp-panel h4{margin:.75rem 0 .2rem;overflow-wrap:anywhere}.sub,.stats,.bsp-panel small{color:var(--sl-color-gray-2);font-size:.84rem}.actions{display:flex;align-items:center;gap:.45rem;flex-wrap:wrap}
.bsp-panel button,.bsp-panel select,.bsp-panel input[type=search]{font:inherit;color:inherit;background:var(--sl-color-bg-nav);border:1px solid var(--sl-color-gray-5);padding:.32rem .55rem;border-radius:.35rem;max-width:100%}.bsp-panel button:not(:disabled){cursor:pointer}.bsp-panel .primary,.bsp-panel button[aria-pressed=true]{border-color:var(--sl-color-accent);color:var(--sl-color-text-accent)}.bsp-panel label{display:inline-flex;align-items:center;gap:.35rem;max-width:100%}
.bsp-panel canvas{display:block;width:100%;height:clamp(16rem,48vh,32rem);margin:.6rem 0;background:var(--map-bg);color:var(--map-lines);border:1px solid var(--sl-color-gray-5);border-radius:.4rem;touch-action:none;cursor:grab}.bsp-panel canvas:active{cursor:grabbing}.bsp-panel canvas:focus-visible{outline:2px solid var(--sl-color-accent)}
.bsp-wad-notice{margin:.5rem 0 .75rem;padding:.65rem .75rem;border:1px solid #d88a36;border-inline-start:4px solid #d88a36;border-radius:.42rem;background:color-mix(in srgb,#cf7821 12%,var(--sl-color-bg));font-size:.84rem;overflow-wrap:anywhere}
.bsp-archive-skipped__list{margin:.35rem 0;padding-inline-start:1.15rem;max-block-size:16rem;overflow:auto}
.bsp-archive-skipped__list code{white-space:normal;overflow-wrap:anywhere;user-select:text}
.bsp-map-package{margin-block:.45rem;padding:.45rem .6rem;border:1px solid var(--sl-color-gray-5);border-radius:.35rem;overflow-wrap:anywhere}.bsp-stock-control{margin-block:.45rem .6rem}.bsp-online-resolver label{display:flex;flex-direction:column;min-width:0}.bsp-online-resolver input{max-width:100%;min-width:0;padding:.45rem;border:1px solid var(--sl-color-gray-5);border-radius:.35rem;background:var(--sl-color-bg);color:var(--sl-color-text)}.bsp-online-resolver .actions{align-items:flex-end;flex-wrap:wrap}.bsp-online-resolver button{min-height:2.4rem}.bsp-wad-names code{white-space:nowrap}.bsp-wad-notice button{min-height:2.4rem}
.bsp-filebar{margin-block-end:.5rem;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:.45rem}.bsp-filebar h3{margin:0;font:650 .83rem/1.3 var(--sl-font-mono)}.bsp-panel button.bsp-subtle{background:transparent;border-color:transparent;color:var(--sl-color-text-accent)}
.bsp-panel details{border-top:1px solid var(--sl-color-gray-5);padding:.5rem 0}.bsp-panel summary{cursor:pointer;font-weight:600}.rows,.classes{list-style:none;padding:0;max-height:18rem;overflow:auto;overflow-wrap:anywhere}.rows li{margin:.12rem 0}.classes{columns:2}.props dl{display:grid;grid-template-columns:minmax(5rem,1fr) 3fr;gap:.28rem .55rem;max-height:18rem;overflow:auto}.props dd{margin:0;white-space:pre-wrap;overflow-wrap:anywhere}.props dt{font-weight:600;overflow-wrap:anywhere}

.bsp-workspace { display:grid; min-width:0; gap:.65rem; }
.bsp-workspace--docked { grid-template-columns:minmax(0,1fr) .75rem var(--map-inspector-width); gap:0; align-items:start; }
.bsp-main-view,.bsp-inspector { min-width:0; }
.bsp-inspector { display:flex; flex-direction:column; min-height:0; }
.bsp-workspace--docked .bsp-inspector { height:clamp(28rem,63vh,42rem); }
.bsp-inspector-pane { min-width:0; min-height:0; display:flex; flex-direction:column; gap:.35rem; padding:.48rem .55rem;
  background:var(--sl-color-bg-sidebar); border:1px solid var(--sl-color-gray-5); border-radius:.4rem; overflow:hidden; }
.bsp-workspace--docked .bsp-outliner { flex:0 0 var(--map-outliner-height); }
.bsp-workspace--docked .bsp-properties { flex:1 1 0; }
.bsp-dock-heading { display:flex; justify-content:space-between; align-items:baseline; gap:.3rem; padding-block-end:.35rem;
  border-block-end:1px solid var(--sl-color-gray-5); }
.bsp-dock-heading h4 { margin:0; font-size:.86rem; }
.bsp-outliner-search { flex-wrap:wrap; flex:none; font-size:.76rem; }
.bsp-outliner-search input { width:min(100%,13rem); flex:1 1 7rem; }
.bsp-dock-scroll { min-height:0; max-height:18rem; overflow:auto; overscroll-behavior:contain; overflow-wrap:anywhere; }
.bsp-workspace--docked .bsp-dock-scroll { flex:1 1 auto; max-height:none; }
.bsp-workspace--docked .bsp-entity-scroll { flex:1 1 auto; max-height:none; }
.bsp-outliner-footer { flex:none; padding-block-start:.25rem; border-block-start:1px solid var(--sl-color-gray-5); }
.bsp-properties .actions button { font-size:.73rem; padding:.25rem .35rem; }
.bsp-spawn-edit-toolbar { margin-block:.6rem; }
.bsp-spawn-fields fieldset { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:.25rem; margin:.4rem 0; padding:.3rem; min-width:0; }
.bsp-spawn-fields label { display:grid; font-size:.72rem; min-width:0; }
.bsp-spawn-fields input { min-width:0; width:100%; box-sizing:border-box; }
.bsp-properties .props h5 { margin:.25rem 0 .45rem; font-size:.82rem; }
.bsp-properties .props dl { max-height:none; overflow:visible; font: .74rem/1.3 var(--sl-font-mono); grid-template-columns:minmax(5rem,1fr) minmax(0,1.55fr); }

.bsp-fgd-control { margin-block:.45rem; }
.bsp-friendly { display:block; min-width:0; color:var(--sl-color-gray-2); overflow-wrap:anywhere; }
.bsp-current-map{scroll-margin-block-start:calc(var(--sl-nav-height, 3.5rem) + .75rem); margin-block-end:.34rem}
.bsp-current-title{display:flex;flex-wrap:wrap;align-items:center;gap:.22rem .5rem;min-inline-size:0}.bsp-current-map h3{min-width:0;overflow-wrap:anywhere}
.bsp-local-draft{color:var(--sl-color-text-accent);background:var(--sl-color-accent-low);border-radius:.25rem;padding:.1rem .35rem;font-size:.73rem;line-height:1.2;white-space:nowrap}
.bsp-source-toggle{display:none}
.bsp-playtest-button{min-block-size:44px;white-space:nowrap;margin-inline-start:auto}
.bsp-playtest-name-hint{flex:1 0 100%;min-inline-size:0;margin:0;color:var(--sl-color-gray-2);font-size:.77rem;line-height:1.45}
@media (max-width:700px){
  .bsp-current-map{display:flex;align-items:center;justify-content:space-between;gap:.45rem}
  .bsp-source-toggle{display:inline-flex;align-items:center;flex-shrink:0;min-block-size:44px}
  .bsp-map-sources[data-compact-closed="true"]{display:none}
}
.bsp-map-examples{margin-block:.35rem .58rem}
.bsp-examples-list{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(12rem,100%),1fr));gap:.35rem;margin-top:.4rem}
.bsp-examples-list button{display:grid;justify-items:start;gap:.22rem;padding:.38rem .5rem;text-align:start}
</style>

