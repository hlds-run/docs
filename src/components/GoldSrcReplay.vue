<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, useId, watch } from 'vue'
import { collectDrop, type GameFile } from '../vendor/cs-viewer/local-assets/drop.ts'
import { MAX_ASSET_FILES, MAX_DEMO_BYTES } from '../vendor/cs-viewer/local-assets/source.ts'
import type { CameraMode, CsViewer, ReplaySummary } from '../vendor/cs-viewer/embed/index.ts'
import GoldSrcViewerContextMenu from './GoldSrcViewerContextMenu.vue'
import GoldSrcStudioProgress from './GoldSrcStudioProgress.vue'
import {createOperationProgress,meteredFetch} from '../lib/goldsrc-assets/studio-operation-progress.mjs'
import { createReplayStockSource, type ReplayAssetMode } from '../lib/goldsrc-assets/replay-stock-source.ts'
import type { OnlineReplayReceipt } from '../lib/goldsrc-assets/replay-resolver-source.ts'
import { isMapArchive, MAP_ARCHIVE_ACCEPT } from '../lib/goldsrc-assets/map-package-resources.ts'
import { createViewerContextGesture } from '../lib/goldsrc-assets/viewer-context-gesture.mjs'

const props = withDefaults(defineProps<{ active?: boolean }>(), { active: true })
const emit=defineEmits<{(e:'open-archive',files:File[]):void}>()
const headingId = useId()
const stage = ref<HTMLElement | null>(null)
const demoPicker = ref<HTMLInputElement | null>(null)
const directoryPicker = ref<HTMLInputElement | null>(null)
const assetPicker = ref<HTMLInputElement | null>(null)

const demo = shallowRef<File | null>(null)
const folder = shallowRef<GameFile[]>([])
const loose = shallowRef<GameFile[]>([])
const ready = shallowRef<ReplaySummary | null>(null)
const stageVisible = ref(false)
const opening = ref(false)
const picking = ref(false)
const status = ref('')
const decodeStage=shallowRef<{label:string;value?:number}|null>(null),mapStage=shallowRef<{label:string;value?:number}|null>(null)
let positionFile:File|null=null,previousPosition:number|undefined
const error = ref('')
const count = computed(() => folder.value.length + loose.value.length)
const allowStock = ref(true)
const allowCommunity = ref(true)
const onlineReceipt = shallowRef<OnlineReplayReceipt|null>(null)
const assetMode = ref<ReplayAssetMode>('local')
const canOpen = computed(() => props.active && !!demo.value && (count.value > 0 || allowStock.value || allowCommunity.value) && !opening.value && !picking.value)
const assetModeText = computed(() => onlineReceipt.value ? 'Online map package · '+(onlineReceipt.value.verification==='matched'?'Geometry CRC matched':'Map revision unverified') : ({
  local: 'Local replay ready', stock: 'Stock map from HLDS.run · Replay ready', mixed: 'Local map with HLDS.run stock assets · Replay ready',
}[assetMode.value]))

const assetType = /\.(?:bsp|wad|mdl|tga|bmp|wav|mp3|ogg)$/i
const demoType = /\.dem$/i
const base = import.meta.env.BASE_URL.replace(/\/$/, '')
let viewer: CsViewer | null = null
let viewerRecording:File|null=null
let replayAssetRequests: AbortController | null = null
let version = 0
let selectionVersion = 0
let disposed = false
const replayMenu = ref<InstanceType<typeof GoldSrcViewerContextMenu> | null>(null)
let replayMenuEvents: AbortController | null = null
const cameraModes = [['third-person', 'Third person'], ['eye', 'Player eyes'], ['free', 'Free camera']] as const
const playbackRates = [0.25, 0.5, 1, 2, 4, 8]
const replayMenuState = shallowRef({ playing: false, mode: 'third-person' as CameraMode, rate: 1 })
const replayGroups = computed(() => [
  { id: 'transport', label: 'Playback', items: [
    { id: 'toggle', label: replayMenuState.value.playing ? 'Pause' : 'Play', icon: replayMenuState.value.playing ? 'pause' : 'play' },
    { id: 'restart', label: 'Seek to beginning', icon: 'restart' },
  ] },
  { id: 'camera', label: 'Camera', items: cameraModes.map(([id, label]) => ({
    id, label, role: 'menuitemradio' as const, checked: replayMenuState.value.mode === id,
  })) },
  { id: 'speed', label: 'Playback speed', items: playbackRates.map(rate => ({
    id: 'speed:' + rate, label: rate + '×', role: 'menuitemradio' as const, checked: replayMenuState.value.rate === rate,
  })) },
])
function useReplayMenu(current: CsViewer): void {
  replayMenuEvents?.abort()
  const controller = new AbortController()
  replayMenuEvents = controller
  const canvas = current.viewportCanvas
  canvas.tabIndex = 0
  canvas.setAttribute('aria-haspopup', 'menu')
  canvas.setAttribute('aria-label', 'Interactive 3D demo. Right-click or press Shift+F10 for replay settings.')
  const gesture = createViewerContextGesture((event: MouseEvent | KeyboardEvent) => {
    replayMenuState.value = { playing: current.isPlaying, mode: current.cameraMode, rate: current.playbackSpeed }
    void replayMenu.value?.openEvent(event)
  }, () => !!ready.value && props.active && current === viewer)
  const handlers = { pointerdown: gesture.down, pointermove: gesture.move, pointerup: gesture.up,
    pointercancel: gesture.cancel, pointerleave: gesture.cancel, contextmenu: gesture.native, keydown: gesture.key }
  for (const [type, handler] of Object.entries(handlers)) canvas.addEventListener(type, handler, { signal: controller.signal })
}
function chooseReplayContext(id: string): void {
  if (!ready.value || !viewer) return
  if (id === 'toggle') viewer.toggle()
  else if (id === 'restart') viewer.seek(0)
  else if (id === 'third-person' || id === 'eye' || id === 'free') viewer.setMode(id)
  else if (id.startsWith('speed:')) {
    const rate = Number(id.slice(6))
    if (playbackRates.includes(rate)) viewer.setSpeed(rate)
  }
}


function reasonText(reason: unknown): string {
  return reason instanceof Error ? reason.message : String(reason)
}

function asFiles(files: FileList | ArrayLike<File> | readonly File[] | null): GameFile[] {
  return Array.from(files ?? [], file => ({ file, path: (file as File&{archivePath?:string}).archivePath || file.webkitRelativePath || file.name }))
}

function isDemo(file: File): boolean {
  return demoType.test(file.name)
}

function validDemo(file: File): boolean {
  return isDemo(file) && file.size > 0 && file.size <= MAX_DEMO_BYTES
}

function closeViewport(): void {
  if(viewer&&ready.value&&viewerRecording){positionFile=viewerRecording;previousPosition=viewer.currentTime;}
  decodeStage.value=null;mapStage.value=null;
  status.value = ''
  replayAssetRequests?.abort()
  replayAssetRequests = null
  assetMode.value = 'local'
  onlineReceipt.value = null
  replayMenu.value?.close()
  replayMenuEvents?.abort()
  replayMenuEvents = null
  version++
  const current = viewer
  viewer = null
  viewerRecording=null
  current?.destroy()
  stageVisible.value = false
  opening.value = false
  ready.value = null
}

function selectionsChanged(): void {
  closeViewport()
  error.value = ''
  status.value = ''
}

function beginSelection(): number {
  picking.value = false
  return ++selectionVersion
}

/** Pass the same File selected in the inspector. Preserve all viewport assets. */
function setDemo(file: File): boolean {
  beginSelection()
  if (!file || !validDemo(file)) {
    error.value = 'Choose a non-empty GoldSrc DEM up to 256 MiB.'
    return false
  }
  if (demo.value !== file) {
    demo.value = file
    selectionsChanged()
  }
  return true
}

function appendLoose(files: GameFile[]): GameFile[] {
  // Replacing an exact selected path is deliberate; close directory variants
  // with the same game path but a different root remain separate selections.
  const next = new Map(loose.value.map(entry => [entry.path || entry.file.name, entry]))
  for (const entry of files) next.set(entry.path || entry.file.name, entry)
  return [...next.values()]
}

function acceptSelection(files: GameFile[]): boolean {
  const selectedDemo = files.find(item => isDemo(item.file))?.file
  const assets = files.filter(({ file }) => assetType.test(file.name))
  if (!selectedDemo && !assets.length) {
    error.value = 'Choose a GoldSrc DEM, its BSP, or a supported folder of game assets.'
    return false
  }
  if (selectedDemo && !validDemo(selectedDemo)) {
    error.value = 'Choose a non-empty GoldSrc DEM up to 256 MiB.'
    return false
  }
  const combined = assets.length ? appendLoose(assets) : loose.value
  if (folder.value.length + combined.length > MAX_ASSET_FILES) {
    error.value = 'Select at most 32,000 game files.'
    return false
  }
  if (assets.length || (selectedDemo && selectedDemo !== demo.value)) {
    if (selectedDemo) demo.value = selectedDemo
    loose.value = combined
    selectionsChanged()
  }
  return true
}

/** Archive decoding and multi-recording selection are owned by the shared Studio shell. */
async function acceptWithArchives(files:GameFile[], pending:number):Promise<boolean>{
  if(pending!==selectionVersion||disposed)return false;
  if(files.some(entry=>isMapArchive(entry.file.name))){emit('open-archive',files.map(entry=>entry.file));return true;}
  return acceptSelection(files);
}
/** The surrounding Asset Studio can route its own multi-file drop here. */
async function openFiles(files: FileList | ArrayLike<File> | readonly File[] | null): Promise<boolean> {
  const pending=beginSelection()
  if (files && files.length > MAX_ASSET_FILES) {
    error.value = 'Select at most 32,000 game files.'
    return false
  }
  return acceptWithArchives(asFiles(files),pending)
}

function studioDocument(){return demo.value?{name:demo.value.name}:null}
defineExpose({ openFiles, setDemo, studioDocument })

function onDemoPick(event: Event): void {
  const input = event.target as HTMLInputElement
  const selection = input.files?.[0]
  input.value = ''
  if (selection&&isMapArchive(selection.name))emit('open-archive',[selection]);else if (selection) setDemo(selection)
}

function onFolderPick(event: Event): void {
  const input = event.target as HTMLInputElement
  beginSelection()
  if ((input.files?.length ?? 0) > MAX_ASSET_FILES) {
    input.value = ''
    error.value = 'Select at most 32,000 game files.'
    return
  }
  const files = asFiles(input.files).filter(item => assetType.test(item.file.name))
  input.value = ''
  if (!files.length) {
    error.value = 'No supported assets found. Select a folder containing maps/, models/, sound/, or WAD files.'
    return
  }
  if (files.length + loose.value.length > MAX_ASSET_FILES) {
    error.value = 'Select at most 32,000 game files.'
    return
  }
  folder.value = files
  selectionsChanged()
}

function onAssetsPick(event: Event): void {
  const input = event.target as HTMLInputElement
  if (input.files?.length) void openFiles(input.files)
  input.value = ''
}

async function onDrop(event: DragEvent): Promise<void> {
  const transfer = event.dataTransfer
  if (!transfer) return
  const pending = beginSelection()
  picking.value = true
  error.value = ''
  try {
    const files = await collectDrop(transfer)
    if (disposed || pending !== selectionVersion) return
    await acceptWithArchives(files,pending)
  } catch (reason) {
    if (!disposed && pending === selectionVersion) error.value = reasonText(reason)
  } finally { if (pending === selectionVersion) picking.value = false }
}

function clear(): void {
  beginSelection()
  demo.value = null
  folder.value = []
  loose.value = []
  selectionsChanged();
  positionFile=null;previousPosition=undefined;
}

function replayDuration(seconds: number): string {
  if (!Number.isFinite(seconds)) return 'unknown duration'
  const total = Math.max(0, Math.floor(seconds))
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor(total / 60) % 60
  const remain = total % 60
  return hours ? hours + ' h ' + minutes + ' min ' + remain + ' s' : minutes + ' min ' + remain + ' s'
}

async function openReplay(): Promise<void> {
  const recording = demo.value
  if (!recording || !canOpen.value) return
  closeViewport()
  error.value = ''
  opening.value = true
  stageVisible.value = true
  status.value = 'Preparing the 3D viewer…'
  decodeStage.value={label:'Reading demo'};mapStage.value={label:'Checking map and resources'}
  const request = version
  const controller = new AbortController()
  replayAssetRequests = controller
  try {
    // The DEM parser, inlined worker and Three.js renderer load only on demand.
    const { createCsViewer, LocalAssetSource } = await import('../vendor/cs-viewer/embed/index.ts')
    if (disposed || request !== version) return
    const local = new LocalAssetSource([...folder.value, ...loose.value])
    if (!local.fileCount && !allowStock.value && !allowCommunity.value) throw Error('Select the original BSP or allow map downloads.')
    const mapMeasure=createOperationProgress(),decodeMeasure=createOperationProgress();
    const updateMap=(label:string,value?:number)=>{if(!disposed&&request===version)mapStage.value={label,value};};
    const reportMap=(event:{phase?:string;bytes?:number;total?:number},label?:string)=>{if(!disposed&&request===version)mapStage.value=mapMeasure(event,label);};
    const downloadMeter=meteredFetch(event=>reportMap(event,'Downloading map resources (measured transfers)'));
    const rawStock=allowStock.value?await import('../lib/goldsrc-assets/studio-stock-assets.ts'):null;
    let manifestTask:ReturnType<NonNullable<typeof rawStock>['loadStockManifest']>|null=null;
    // Share the catalog promise, so a slow network cannot delay DEM decoding.
    const stockApi=rawStock?{...rawStock,loadStockManifest:(signal?:AbortSignal)=>manifestTask??=rawStock.loadStockManifest(signal,p=>reportMap({...p,phase:'stock-catalog'},'Downloading stock catalog')),
      readStockAsset:(manifest:Parameters<NonNullable<typeof rawStock>['readStockAsset']>[0],path:string,signal?:AbortSignal,revision?:string)=>rawStock.readStockAsset(manifest,path,signal,revision,p=>reportMap({...p,phase:'stock-'+path},'Downloading '+path))}:null;
    let assets = stockApi
      ? createReplayStockSource(local, stockApi,
        controller.signal, mode => { if (!disposed && request === version) assetMode.value = mode })
      : local
    if(allowCommunity.value){
      const {readHeader}=await import('../vendor/cs-viewer/demo/container.ts');
      const {readStartupMapCrc}=await import('../vendor/cs-viewer/demo/map-crc.ts');
      const startup=new Uint8Array(await recording.slice(0,4*1024*1024).arrayBuffer());
      const header=readHeader(startup);
      const mapCrc=readStartupMapCrc(startup);
      const game=header.gameDir.toLowerCase();
      const {createReplayResolverSource}=await import('../lib/goldsrc-assets/replay-resolver-source.ts');
      const {resolveStudioMap}=await import('../lib/goldsrc-assets/studio-asset-resolver.ts');
      const stock=stockApi&&game==='cstrike'?stockApi.loadStockManifest(controller.signal).then(manifest=>manifest?{paths:Object.keys(manifest.files),read:(path:string)=>stockApi.readStockAsset(manifest,path,controller.signal)}:null).catch(()=>null):null;
      controller.signal.throwIfAborted();
      const resolver=createReplayResolverSource(local,assets,{game,map:header.mapName.toLowerCase().replace(/\.bsp$/,''),expectedCrc:mapCrc,signal:controller.signal,
        resolve:options=>resolveStudioMap({...options,fetchImpl:downloadMeter,onArchiveProgress:event=>reportMap(event)}),onProgress:p=>updateMap(p.detail),onResolved:receipt=>{if(!disposed&&request===version){onlineReceipt.value=receipt;updateMap('Map package ready',100)}},
        ...(stock?{stock}:{})});
      assets=resolver;
      resolver.prefetchMap();
    }
    await nextTick()
    if (disposed || request !== version || !stage.value) return
    const requestedTime=new URLSearchParams(location.search).get('t');
    const explicitTime=requestedTime!==null&&requestedTime.trim()!==''&&Number.isFinite(Number(requestedTime))?Number(requestedTime):undefined;
    const current = createCsViewer(stage.value, {
      assetSource: assets,
      autoplay: false,
      ...(positionFile===recording&&Number.isFinite(previousPosition)?{startTime:previousPosition}:explicitTime!==undefined?{startTime:explicitTime}:{}),
      keyboard: false,
      volume: 0,
    })
    viewer = current
    viewerRecording=recording
    current.setActive(props.active)
    current.on('progress', message => {
      if(disposed||request!==version)return;
      if(message.phase==='map'){decodeStage.value={label:'Demo decoded',value:100};if(!onlineReceipt.value)updateMap(message.stage);}
      else if(message.phase==='prepare'){decodeStage.value={label:'Demo decoded',value:100};updateMap(message.stage);}
      else decodeStage.value=decodeMeasure({phase:message.phase,bytes:message.bytes,total:message.total},message.stage);
    })
    const result = await current.load(recording)
    if (disposed || request !== version) return
    ready.value = result
    decodeStage.value=null;mapStage.value=null;
    useReplayMenu(current)
    status.value = ''
  } catch (reason) {
    if (!disposed && request === version) {
      closeViewport()
      error.value = reasonText(reason)+(allowCommunity.value&&/Map .* not found/i.test(reasonText(reason))?' Online lookup did not find a matching browser-downloadable package. Download the original archive and add it here.':'')
      status.value = ''
    }
  } finally { if (request === version) opening.value = false }
}

// Keep this component mounted with v-show when switching Asset Studio panels.
// Pausing protects audio and keeps the selected File handles/transport in this tab.
watch([allowStock,allowCommunity], selectionsChanged)
watch(() => props.active, active => {
  if (!active) replayMenu.value?.close()
  viewer?.setActive(active)
})

onBeforeUnmount(() => {
  disposed = true
  beginSelection()
  closeViewport()
  demo.value = null
  folder.value = []
  loose.value = []
})
</script>

<template>
  <section class="replay-panel not-content" :aria-labelledby="headingId" @dragover.prevent.stop @drop.prevent.stop="onDrop">
    <header class="replay-heading">
      <div>
        <h2 :id="headingId">GoldSrc 3D demo replay</h2>
        <p>Reconstruct a supported Counter-Strike 1.6 recording with optional stock and community map packages.</p>
      </div>
      <span class="replay-chip">No file upload</span>
    </header>

    <div class="replay-actions">
      <button type="button" @click="demoPicker?.click()">Choose DEM / archive</button>
      <button type="button" @click="directoryPicker?.click()">Choose game directory</button>
      <button type="button" @click="assetPicker?.click()">Add BSP / WAD / assets</button>
      <input ref="demoPicker" hidden type="file" :accept="'.dem,'+MAP_ARCHIVE_ACCEPT" @change="onDemoPick" />
      <input ref="directoryPicker" hidden type="file" webkitdirectory multiple @change="onFolderPick" />
      <input ref="assetPicker" hidden type="file" multiple
        :accept="'.bsp,.wad,.mdl,.tga,.bmp,.wav,.mp3,.ogg,'+MAP_ARCHIVE_ACCEPT" @change="onAssetsPick" />
    </div>

    <p class="replay-caption">
      Or drop a DEM, recording archive, game directory or original map archive here. Add the original BSP for custom versions of stock maps.
      Local game files take priority. Online sources receive only the map name and game, never your DEM.
    </p>
    <label class="replay-stock-option"><input v-model="allowStock" type="checkbox" /> Download matching stock game files from HLDS.run when needed</label>
    <label class="replay-stock-option"><input v-model="allowCommunity" type="checkbox" /> Find missing maps in public map archives</label>
    <p class="replay-selection" data-replay-selection>
      <strong>{{ demo?.name || 'No DEM selected' }}</strong> · {{ count.toLocaleString('en') }} game files selected
    </p>
    <div class="replay-actions">
      <button type="button" class="replay-primary" :disabled="!canOpen" @click="openReplay">Open 3D replay</button>
      <button type="button" :disabled="!demo && !count" @click="clear">Clear replay session</button>
    </div>
    <p v-if="picking || status" role="status">{{ picking ? 'Reading selected files or map archive…' : status }}</p>
    <div v-if="opening" class="replay-load-stages" aria-label="Replay loading progress"><GoldSrcStudioProgress v-if="decodeStage" :label="decodeStage.label" :value="decodeStage.value"/><GoldSrcStudioProgress v-if="mapStage" :label="mapStage.label" :value="mapStage.value"/><button type="button" @click="closeViewport">Cancel replay loading</button></div>
    <p v-if="error" class="replay-error" role="alert">{{ error }}</p>
    <p v-if="ready" class="replay-ready" role="status" data-replay-ready>
      {{ ready.mapName }} · {{ ready.players.length }} players · {{ replayDuration(ready.duration) }} · {{ assetModeText }}
      <template v-if="onlineReceipt"> · <a :href="onlineReceipt.source.url" target="_blank" rel="noopener noreferrer">{{ onlineReceipt.source.provider }} source</a> · {{ onlineReceipt.missing.length }} missing declared assets · Redistribution rights unverified</template>
    </p>
    <div ref="stage" v-show="stageVisible" class="replay-stage" data-replay-stage role="region" aria-label="3D replay viewport" />
    <GoldSrcViewerContextMenu ref="replayMenu" label="3D demo replay settings" :groups="replayGroups" @select="chooseReplayContext" />
    <p class="replay-caption">
      Requires WebGL2. This spectator preview is not the game engine; exact mod, protocol and sound fidelity can differ.
      Based on <a href="https://github.com/Elkhan-Isayev/cs-viewer/tree/0119107125ab7f6d09956101716db894d9f586fd">Elkhan Isayev’s cs-viewer</a>
      (<a :href="base + '/licenses/cs-viewer.txt'">MIT notices</a>). The DEM and selected files stay on this device.
    </p>
  </section>
</template>

<style scoped>
.replay-load-stages{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,15rem),1fr));gap:.6rem;align-items:end}.replay-load-stages button{justify-self:start}
.replay-panel {
  display: grid;
  min-width: 0;
  gap: .65rem;
  padding: clamp(.85rem, 2vw, 1.2rem);
  border: 1px solid var(--sl-color-gray-5);
  border-radius: .65rem;
  background: var(--sl-color-bg-nav);
  color: var(--sl-color-text);
}
.replay-panel, .replay-panel * { box-sizing: border-box; }
.replay-panel h2, .replay-panel p { margin: 0; }
.replay-panel h2 { font-size: 1.17rem; }
.replay-heading, .replay-actions { display: flex; flex-wrap: wrap; align-items: center; gap: .45rem .7rem; }
.replay-heading { justify-content: space-between; }
.replay-chip {
  padding: .23rem .55rem;
  border-radius: 999px;
  color: var(--sl-color-accent-high);
  background: var(--sl-color-accent-low);
  font-size: .76rem;
}
.replay-heading p, .replay-caption { color: var(--sl-color-gray-2); font-size: .86rem; }
.replay-selection, .replay-ready { font-size: .9rem; }
.replay-selection strong, .replay-error { overflow-wrap: anywhere; }
.replay-error {
  border-inline-start: .2rem solid var(--sl-color-red-high, #f08895);
  padding-inline-start: .55rem;
}
.replay-actions button {
  border: 1px solid var(--sl-color-gray-5);
  border-radius: .39rem;
  background: var(--sl-color-bg);
  padding: .35rem .62rem;
  color: inherit;
  font: inherit;
  font-size: .86rem;
  cursor: pointer;
}
.replay-actions button:disabled { opacity: .53; cursor: default; }
.replay-actions button:hover:not(:disabled) { border-color: var(--sl-color-text-accent); }
.replay-actions .replay-primary {
  background: var(--sl-color-accent-low);
  border-color: var(--sl-color-accent);
  color: var(--sl-color-accent-high);
  font-weight: 650;
}
.replay-stage {
  min-width: 0;
  height: clamp(24rem, 62vh, 52rem);
  position: relative;
  border: 1px solid var(--sl-color-gray-5);
  border-radius: .5rem;
  overflow: hidden;
  background: #101721;
}
@media (max-width: 42rem) {
  .replay-stage { height: clamp(22rem, 65vh, 40rem); }
}
</style>
