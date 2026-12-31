<script setup lang="ts">
import GoldSrcStudioProgress from './GoldSrcStudioProgress.vue';
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, useId, watch } from 'vue'
import GoldSrcViewportShell from './GoldSrcViewportShell.vue'
import GoldSrcMapTouchControls from './GoldSrcMapTouchControls.vue'
import GoldSrcStudioIconButton from './GoldSrcStudioIconButton.vue'
import GoldSrcViewportPopover from './GoldSrcViewportPopover.vue'
import GoldSrcBspSpawnLegend from './GoldSrcBspSpawnLegend.vue'
import GoldSrcViewerContextMenu from './GoldSrcViewerContextMenu.vue'
import { fromContextGroups } from '../lib/goldsrc-assets/studio-command-registry.mjs'
import { createViewerContextGesture } from '../lib/goldsrc-assets/viewer-context-gesture.mjs'
import { mapBokehShapes, type MapBokehShape } from '../lib/goldsrc-assets/map-bokeh.ts'
import type { MapAntialias } from '../lib/goldsrc-assets/map-antialias.ts'
import type { BspMove, MapSkyStatus, BspNavigation, BspStockWadSource, BspViewMode, BspViewportStats, WorldVisibility, createBspViewport } from '../lib/goldsrc-assets/bsp-viewport.ts'

import { neutralPhotoGrade, photoPresets, photoAspects, photoCrop, blendPhotoGrade, readPhotoLooks, type SavedPhotoLook, type PhotoGrade } from '../lib/goldsrc-assets/map-photo-settings.ts'
import { safeMapPngName } from '../lib/goldsrc-assets/map-preview-export.ts'
import type { BspPointMarker, BspPointSpriteSelection } from '../lib/goldsrc-assets/bsp-point-markers.ts'
import type { BspLocalSky } from '../lib/goldsrc-assets/map-stock-sky.ts'
import type { BspActorAssetReader, BspStaticActor } from '../lib/goldsrc-assets/bsp-static-actors.ts'
import { BSP_SPAWN_STYLES, bspSpawnTeam } from '../lib/goldsrc-assets/studio-bsp-spawn-teams.mjs'

type InspectorEntity = { index?: number; classname: string; origin: number[] | null; fields: readonly (readonly string[])[] }
const props = defineProps<{ active?: boolean; inspectorTarget?: string; bytes: Uint8Array; filename: string; wads: readonly File[]; stockWad?: BspStockWadSource; selectedEntity?: InspectorEntity | null; draftSpawns?: readonly InspectorEntity[] | null; placeSpawn?: boolean; focusRequest?: number; pointMarkers?: readonly BspPointMarker[]; markerSprites?: readonly BspPointSpriteSelection[]; localSky?:BspLocalSky; staticActors?: readonly BspStaticActor[]; readActorAsset?: BspActorAssetReader; readDoorSound?:BspActorAssetReader }>()
const emit = defineEmits<{ textures: [stats: BspViewportStats | null]; 'place-spawn': [point:[number,number,number] | null]; 'inspect-entity': [index: number]; 'panel-change': [kind: string] }>()
const located = shallowRef<ReturnType<ReturnType<typeof createBspViewport>['selectEntity']>>(null)
let appliedFocus = 0
function syncSelection(): void {
  if (!stats.value || !viewport) return
  located.value = viewport.selectEntity(props.selectedEntity ?? null)
  if (props.focusRequest && props.focusRequest !== appliedFocus) {
    appliedFocus = props.focusRequest
    if (located.value && navigation.value !== 'walk') {
      viewport.focusEntity()
      canvas.value?.focus({ preventScroll:true })
    }
  }
}
const canvas = ref<HTMLCanvasElement | null>(null)
const viewportShell=ref<InstanceType<typeof GoldSrcViewportShell>|null>(null)
const stats = shallowRef<BspViewportStats | null>(null)
const mode = ref<BspViewMode>('textured')
const navigation = ref<BspNavigation>('fly')
const walkHereNotice = ref('')
const perspectiveFov=ref(63)
const orbitTouches=new Map<number,{x:number;y:number}>()
const coords = ref<[number, number, number]>([0, 0, 0])
const selectedSpawn = ref(-1)
const waiting = ref(true)
const contextLost = ref(false)
const error = ref('')
const display = ref<'inline'|'native'|'expanded'>('inline')
const detailsOpen = ref(false)
const skyOverlay = ref(false)
const bakedWorldVisibility=ref(true)
const worldVisibility=shallowRef<WorldVisibility>({mode:'unavailable'})
const stockSky = ref(true)
const skyStatus = shallowRef<MapSkyStatus>(null)
const spawnArrows = ref(true)
const spawnLegendId = 'studio-spawn-legend-'+useId()
const showSpawnLegend = computed(()=>spawnArrows.value&&!!(stats.value?.spawnTeams.ct||stats.value?.spawnTeams.t))
const selectedTeam = computed(()=>bspSpawnTeam(props.selectedEntity?.classname,stats.value?.counterStrike))
const pointIcons = ref(true)
const showBombZones = ref(true)
const bombZones = ref({brush:0,legacy:0})
const bombZoneCount = computed(()=>bombZones.value.brush+bombZones.value.legacy)
const hoveredMarker = shallowRef<{ classname:string; label?:string | null; x:number; y:number } | null>(null)
const staticActorsEnabled=ref(true)
const doorSoundsEnabled=ref(true)
try { doorSoundsEnabled.value=localStorage.getItem('goldsrc-map-door-sounds')!=='off' } catch { /* Optional preference. */ }
function toggleDoorSounds():void {
  viewport?.setDoorSoundsEnabled(doorSoundsEnabled.value)
  if(doorSoundsEnabled.value)viewport?.unlockDoorAudio()
  try { localStorage.setItem('goldsrc-map-door-sounds',doorSoundsEnabled.value?'on':'off') } catch { /* Optional preference. */ }
}
const actorAnimation=ref(typeof matchMedia==='function' && !matchMedia('(prefers-reduced-motion: reduce)').matches)
const shownStaticActors=shallowRef<readonly number[]>([])
let renderedBytes: Uint8Array | null = null
let actorInput: {rows: readonly BspStaticActor[]; read: BspActorAssetReader | undefined; bytes:Uint8Array} | null = null
function syncStaticActors(): void {
  // Props can switch before the post-flush map loader has replaced the old scene.
  if (!stats.value || !viewport || renderedBytes !== props.bytes) return
  const rows = staticActorsEnabled.value ? props.staticActors ?? [] : []
  if (actorInput?.rows === rows && actorInput?.read === props.readActorAsset && actorInput?.bytes === props.bytes) return
  const input={rows,read:props.readActorAsset,bytes:props.bytes}
  actorInput=input
  void viewport.setStaticActors(rows,props.readActorAsset,ids=>{
    if (actorInput !== input) return
    shownStaticActors.value=ids
    syncMarkers()
  })
}
const ambientOcclusion = ref(false)
const depthOfField = ref(false)
const bokehShape=ref<MapBokehShape>('round')
const focusOffset = ref(0), focusDistance = ref(256), focusRange = ref(48), focusStrength = ref(10)
const focusPicking = ref(false), focusMessage = ref('')
const depthAvailable = computed(() => !!stats.value)
const focusValue = computed({
  get: () => navigation.value === 'orbit' ? focusOffset.value : focusDistance.value,
  set: (value: number) => {
    if (navigation.value === 'orbit') focusOffset.value = value
    else focusDistance.value = value
  },
})
let focusPointer: { id: number; x: number; y: number } | null = null
function armFocus() {
  focusPicking.value = !focusPicking.value
  focusMessage.value = focusPicking.value ? 'Click or tap a map surface to focus. Escape cancels.' : ''
  if (focusPicking.value) {
    detailsOpen.value = false
    canvas.value?.focus({ preventScroll: true })
  }
}
function syncDepthOfField(){
  viewport?.setDepthOfField(depthOfField.value, focusValue.value, focusRange.value, focusStrength.value, bokehShape.value)
}
watch([depthOfField, focusValue, focusRange, focusStrength,bokehShape],syncDepthOfField)
watch(depthAvailable, available => {
  if (!available) { focusPicking.value = false; focusPointer = null; focusMessage.value = '' }
})
const ambientWorking = ref(false)
const captureMarkers = ref(false)
const photoMode=ref(false), photoPanel=ref(false), photoClean=ref(true), photoGrid=ref(true), photoFreeze=ref(true)
const photoRoll=ref(0), photoFisheye=ref(0), photoChromatic=ref(0), photoGlow=ref(0), photoEffects=ref(true)
const photoCenter=ref(false), photoAspect=ref('Viewport'), photoScale=ref(1)
const photoGrade=ref<PhotoGrade>({...neutralPhotoGrade})
const photoPreset=ref('Neutral'), photoIntensity=ref(100), photoTab=ref<'camera'|'looks'|'export'>('looks')
const photoTabs=[['camera','Camera'],['looks','Looks'],['export','Export']] as const
const savedLooks=ref<SavedPhotoLook[]>([]), lookName=ref(''), lookNotice=ref('')
const lookStorage='hlds.studio.map-photo-looks.v1'
try { savedLooks.value=readPhotoLooks(localStorage.getItem(lookStorage)) } catch { /* Optional local storage. */ }
const lookSwatches:Record<string,string>={
  Neutral:'#9ba6ad',Cinematic:'#517c84',Golden:'#d2a15f',Noir:'#555962',Vintage:'#b99878',
  'Cool Steel':'#7088ad',Sepia:'#ba9066','Soft Matte':'#c3b9ab',Vivid:'#69a477','Dark Drama':'#303e59',Bleach:'#aaa99d',
}
const lensPresets=[['Wide',90],['Standard',63],['Detail',35],['Tele',25]] as const
function saveUserLook() {
  const name=lookName.value.trim()
  if(!name||name.length>32){lookNotice.value='Enter a name (1–32 characters).';return}
  if(Object.hasOwn(photoPresets,name)||name==='Custom'||savedLooks.value.some(look=>look.name===name)){lookNotice.value='Choose a unique name.';return}
  if(savedLooks.value.length>=16){lookNotice.value='Remove a saved look before adding another.';return}
  savedLooks.value=[...savedLooks.value,{name,grade:{...photoGrade.value}}]
  photoPreset.value='saved:'+name;photoIntensity.value=100
  lookName.value='';persistLooks()
}
function persistLooks() {
  try { localStorage.setItem(lookStorage,JSON.stringify(savedLooks.value));lookNotice.value='Saved on this device.' }
  catch { lookNotice.value='Available for this session; browser storage is unavailable.' }
}
function deleteUserLook() {
  if(!photoPreset.value.startsWith('saved:'))return
  savedLooks.value=savedLooks.value.filter(look=>'saved:'+look.name!==photoPreset.value)
  photoPreset.value='Custom';persistLooks()
}
function selectedPhotoGrade():PhotoGrade|null {
  return photoPreset.value.startsWith('saved:') ? savedLooks.value.find(look=>'saved:'+look.name===photoPreset.value)?.grade??null
    : photoPresets[photoPreset.value]??null
}
function updatePhotoIntensity() {
  const grade=selectedPhotoGrade()
  if(grade)photoGrade.value=blendPhotoGrade(grade,photoIntensity.value/100)
}
function focusStyle(style:'deep'|'soft'|'miniature') {
  depthOfField.value=style!=='deep'
  if(style==='soft'){focusRange.value=64;focusStrength.value=6}
  if(style==='miniature'){focusRange.value=24;focusStrength.value=15}
}

const photoCanvasSize=ref({width:1,height:1})
const photoFrame=computed(()=>{
  const {width,height}=photoCanvasSize.value
  const crop=photoCrop(width,height,photoAspects[photoAspect.value]??0)
  return {left:100*crop.x/width+'%',top:100*crop.y/height+'%',width:100*crop.width/width+'%',height:100*crop.height/height+'%'}
})
const photoSliders = [
  ['exposure','Exposure (EV)',-2,2,.05], ['contrast','Contrast',.5,1.5,.05],
  ['saturation','Saturation',0,2,.05], ['warmth','Warmth',-1,1,.05], ['tint','Tint',-1,1,.05],
  ['vignette','Vignette',0,.85,.05], ['grain','Film grain',0,1,.05],
] as const
function syncPhoto() {
  viewport?.setPhotoMode({enabled:photoMode.value,clean:photoClean.value,freeze:photoFreeze.value,roll:photoRoll.value,fisheye:photoEffects.value?photoFisheye.value/100:0,chromatic:photoEffects.value?photoChromatic.value/100:0,glow:photoEffects.value?photoGlow.value/100:0,aspect:photoAspects[photoAspect.value]??0,grade:photoEffects.value?photoGrade.value:neutralPhotoGrade})
}
function togglePhoto() {
  if(!stats.value||contextLost.value)return
  photoMode.value=!photoMode.value
  photoPanel.value=photoMode.value
  if(!matchMedia('(any-pointer:coarse)').matches)canvas.value?.focus({preventScroll:true})
  detailsOpen.value=false
  hoveredMarker.value=null
}
function applyPhotoPreset(name:string) {
  photoPreset.value=name;photoIntensity.value=100;lookNotice.value=''
  updatePhotoIntensity()
}
function resetPhoto() {
  applyPhotoPreset('Neutral')
  photoRoll.value=0;photoFisheye.value=0;photoChromatic.value=0;photoGlow.value=0;photoEffects.value=true;photoCenter.value=false;photoAspect.value='Viewport';photoScale.value=1
  photoClean.value=true;photoGrid.value=true;photoFreeze.value=true
  bokehShape.value='round'
}
watch([photoMode,photoClean,photoFreeze,photoRoll,photoFisheye,photoChromatic,photoGlow,photoEffects,photoAspect,photoGrade],syncPhoto,{deep:true})
watch(photoPanel,open=>{if(open)detailsOpen.value=false})
watch(detailsOpen,open=>{if(open)photoPanel.value=false})
let photoObserver:ResizeObserver|null=null
const exportNotice = ref('')
const photoShortcutNotice=ref('')
let photoShortcutTimer:number|undefined
function photoFeedback(message:string) {
  photoShortcutNotice.value=message
  window.clearTimeout(photoShortcutTimer)
  photoShortcutTimer=window.setTimeout(()=>photoShortcutNotice.value='',1500)
}
async function togglePhotoFullscreen() {
  await viewportShell.value?.toggleFullscreen()
  if(!matchMedia('(any-pointer:coarse)').matches)canvas.value?.focus({preventScroll:true})
}
const photoShortcutHelp=[
  ['P','Toggle Photo Mode'],['H','Show / hide photo controls'],['G','Toggle rule-of-thirds grid'],['M','Toggle center mark'],
  ['F','Pick focus'],['K','Capture PNG'],['Shift + F','Toggle full screen'],['V','Compare lens and color effects'],
  ['[ / ]','Exposure − / + ¼ EV'],[', / .','Roll − / + 1°'],['R','Level horizon'],
] as const
const photoToggleCodes=new Set(['KeyP','KeyH','KeyG','KeyM','KeyF','KeyK','KeyV','KeyR'])
const photoAdjustCodes=new Set(['BracketLeft','BracketRight','Comma','Period'])
function photoKeyDown(event:KeyboardEvent) {
  if(event.defaultPrevented||event.isComposing||event.ctrlKey||event.metaKey||event.altKey||!contextEnabled())return
  // Buttons may retain focus after changing settings. Leave editable controls
  // and ordinary keyboard activation/navigation alone.
  const target=event.target
  if(target instanceof HTMLElement && (target.matches('input,textarea,select')||target.isContentEditable||target.closest('[role="menu"]')))return
  if(event.shiftKey && event.code!=='KeyF')return
  if(!photoMode.value && (event.code!=='KeyP'||event.shiftKey))return
  if(!photoToggleCodes.has(event.code)&&!photoAdjustCodes.has(event.code))return
  event.preventDefault()
  if(event.repeat && !photoAdjustCodes.has(event.code))return
  switch(event.code) {
    case 'KeyP':togglePhoto();break
    case 'KeyH':
      photoPanel.value=!photoPanel.value
      if(!photoPanel.value)canvas.value?.focus({preventScroll:true})
      photoFeedback(photoPanel.value?'Photo controls shown':'Photo controls hidden');break
    case 'KeyG':photoGrid.value=!photoGrid.value;photoFeedback(photoGrid.value?'Grid on':'Grid off');break
    case 'KeyM':photoCenter.value=!photoCenter.value;photoFeedback(photoCenter.value?'Center mark on':'Center mark off');break
    case 'KeyF':
      if(event.shiftKey)void togglePhotoFullscreen()
      else {depthOfField.value=true;photoPanel.value=false;armFocus()}
      break
    case 'KeyK':void saveMapPng();break
    case 'KeyV':photoEffects.value=!photoEffects.value;photoFeedback(photoEffects.value?'Lens & color effects on':'Lens & color effects off');break
    case 'BracketLeft':case 'BracketRight':
      photoGrade.value.exposure=Math.max(-2,Math.min(2,Math.round((photoGrade.value.exposure+(event.code==='BracketRight'?.25:-.25))*100)/100))
      photoPreset.value='Custom'
      photoFeedback('Exposure '+photoGrade.value.exposure.toFixed(2)+' EV');break
    case 'Comma':case 'Period':
      photoRoll.value=Math.max(-180,Math.min(180,photoRoll.value+(event.code==='Period'?1:-1)))
      photoFeedback('Roll '+photoRoll.value+'°');break
    case 'KeyR':photoRoll.value=0;photoFeedback('Horizon level');break
  }
}
async function switchAmbient(enabled: boolean): Promise<void> {
  const view = viewport
  if (!view || ambientWorking.value) return
  ambientWorking.value = true
  const loaded = await view.setAmbientOcclusion(enabled)
  if (viewport === view) {
    ambientOcclusion.value = loaded
    exportNotice.value = enabled && !loaded ? 'Ambient occlusion is unavailable in this browser.' : ''
  }
  ambientWorking.value = false
}
async function saveMapPng(): Promise<void> {
  const view = viewport
  if (!view || !stats.value || ambientWorking.value) return
  const filename = safeMapPngName(props.filename)
  exportNotice.value = ''
  try {
    const blob = await view.captureMapPng({includeMarkers:photoMode.value ? !photoClean.value : captureMarkers.value,scale:photoMode.value ? photoScale.value : 1})
    const link=document.createElement('a')
    const url=URL.createObjectURL(blob)
    link.href=url
    link.download=filename
    link.click()
    window.setTimeout(()=>URL.revokeObjectURL(url),1500)
    exportNotice.value = 'Saved ' + filename
  } catch (reason) { exportNotice.value = reason instanceof Error ? reason.message : String(reason) }
}

const toggleTouchCrouch = ref(true)
function setTouchAxis(x: number,y: number): void { viewport?.setTouchAxis(x,y) }
function setTouchAction(name: 'jump' | 'crouch',pressed: boolean): void { viewport?.setTouchAction(name,pressed) }
function resetTouch(): void { viewport?.resetTouch() }
function syncMarkers(): void {
  hoveredMarker.value = null
  if (!stats.value || !viewport) return
  const modelIds=new Set(shownStaticActors.value)
  const rows=pointIcons.value ? (props.pointMarkers ?? []).filter(row=>row.entityIndex===undefined || !modelIds.has(row.entityIndex)) : []
  void viewport.setPointMarkers(rows, pointIcons.value ? props.markerSprites ?? [] : [])
}
const defaultFlySpeed = 250
const speedStorage = 'hlds.studio.map-fly-speed.v1'
const flySpeed = ref(defaultFlySpeed)
const defaultLighting = Object.freeze({ gamma: 2, brightness: 1, smooth: true })
const lightingProfile = ref<'reference' | 'studio'>('reference')
const gamma = ref(defaultLighting.gamma)
const brightness = ref(defaultLighting.brightness)
const textureSmoothing = ref(defaultLighting.smooth)
const antialias=ref<MapAntialias>('auto')
watch(antialias,value=>viewport?.setAntialias(value))
const lighting = ref<'baked' | 'unlit' | 'lightmap'>('baked')
function applyAppearance(): void {
  viewport?.setAppearance(gamma.value, brightness.value, textureSmoothing.value, lighting.value, lightingProfile.value)
}
function resetAppearance(): void {
  depthOfField.value = false
  focusOffset.value = 0
  focusDistance.value = 256
  focusRange.value = 48
  focusStrength.value = 10
  bokehShape.value='round'
  focusPicking.value = false
  focusMessage.value = ''
  gamma.value = defaultLighting.gamma
  brightness.value = defaultLighting.brightness
  textureSmoothing.value = defaultLighting.smooth
  antialias.value='auto'
  lighting.value = 'baked'
  lightingProfile.value = 'reference'
  void switchAmbient(false)
}

const instructions = computed(() => navigation.value === 'orbit'
  ? 'Drag to orbit. Shift-drag or use two fingers to pan. Scroll or pinch to zoom. WASD pans and Q/E zooms.'
  : navigation.value === 'walk'
  ? 'Drag to look. Focus the view: WASD to run, Shift to walk, Space to jump, C to crouch, N to fly. Walk into touch-activated doors.'
    + (stats.value?.hasDoorUseTargets ? ' Press E to use a nearby button or use-only door.' : '')
  : 'Drag to look. Focus the view: WASD to fly, Q/E to change height, Shift for speed, N to walk here. Fly ignores collision.')
function changeDisplay(next: typeof display.value): void {
  display.value = next
  detailsOpen.value = false
  contextMenu.value?.close()
}
const textureSummary = computed(() => {
  const data = stats.value
  if (!data) return ''
  return data.triangles.toLocaleString() + ' triangles · ' + data.embedded + ' embedded · ' + data.external + ' from WAD' + (data.missing.length ? ' · ' + data.missing.length + ' missing' : '')
})
const textureWarning = computed(() => {
  const missing = stats.value?.missing ?? []
  if (!missing.length) return ''
  return 'Checkerboard marks unavailable textures: ' + missing.slice(0,8).join(', ') + (missing.length>8 ? ' and ' + (missing.length-8) + ' more' : '') + '. Open the matching WAD files to display them.'
})
const instructionId = useId()
const contextMenu = ref<InstanceType<typeof GoldSrcViewerContextMenu> | null>(null)
const contextEnabled = () => !!stats.value && !contextLost.value && !error.value && !waiting.value
const contextGesture = createViewerContextGesture((event: MouseEvent | KeyboardEvent) => {
  detailsOpen.value = false
  contextMenu.value?.openEvent(event)
}, contextEnabled)
const contextGroups = computed(() => [
  { id: 'camera', label: 'Camera', items: [
    { id: 'photo', label: 'Photo Mode', icon: 'photo', role:'menuitemcheckbox' as const,checked:photoMode.value },
    { id: 'home', label: navigation.value === 'walk' ? 'Restart walk' : 'Fit 3D map', icon: 'fit' },
    { id: 'capture', label: 'Save map PNG', icon: 'capture' },
    { id: 'spawn', label: 'Player spawn', icon: 'spawn', disabled: !stats.value?.spawnCount || navigation.value==='orbit' },
    { id: 'fly', label: 'Fly', role: 'menuitemradio' as const, checked: navigation.value === 'fly' },
    { id: 'orbit', label: 'Orthographic Orbit', role: 'menuitemradio' as const, checked: navigation.value === 'orbit' },
    { id: 'walk-here', label: 'Walk here (N)', disabled: navigation.value !== 'fly' || !stats.value?.walkAvailable },
    { id: 'walk', label: 'Walk from spawn', role: 'menuitemradio' as const, checked: navigation.value === 'walk', disabled: !stats.value?.walkAvailable },
  ] },
  { id: 'render', label: 'Render mode', items: modes.map(([id, label]) => ({
    id, label, role: 'menuitemradio' as const, checked: mode.value === id,
  })) },
  { id: 'layers', label: 'Layers', items: [
    { id: 'world-vis', label: 'Use baked world visibility', role: 'menuitemcheckbox' as const, checked: bakedWorldVisibility.value, disabled: !stats.value?.worldVisibilityAvailable },
    { id: 'sky', label: 'Show sky surfaces', role: 'menuitemcheckbox' as const, checked: skyOverlay.value },
    { id: 'starts', label: 'Show spawn directions', role: 'menuitemcheckbox' as const, checked: spawnArrows.value },
    { id: 'bomb-zones', label: 'Show bomb-site zones', role: 'menuitemcheckbox' as const, checked: showBombZones.value, disabled: !bombZoneCount.value },
    { id: 'point-icons', label: 'Show entity icons', role: 'menuitemcheckbox' as const, checked: pointIcons.value },
    { id: 'ao', label: 'Ambient occlusion', role: 'menuitemcheckbox' as const, checked: ambientOcclusion.value, disabled: mode.value==='wireframe' || ambientWorking.value },
  ] },
])
const dockedPanel=computed(()=>props.inspectorTarget&&display.value==='inline' ? (photoMode.value&&photoPanel.value?'photo':detailsOpen.value?'view':'') : '')
watch(dockedPanel,kind=>emit('panel-change',kind||''))
function openInspector(kind:string){
  if(kind==='photo'){
    if(!photoMode.value)togglePhoto()
    else photoPanel.value=true
  }else if(kind==='view'){detailsOpen.value=true;photoPanel.value=false}
  else {detailsOpen.value=false;photoPanel.value=false}
}
function studioCommands(){
  const commands=fromContextGroups(contextGroups.value,selectContext,'map-view')
  return [...commands.map(c=>c.id==='map-view:photo'?{...c,stage:'photo',shortcut:'P',run:()=>openInspector('photo')}:c.id==='map-view:capture'?{...c,stage:'export',group:'Export',shortcut:'K'}:c),
    {id:'map-view:settings',label:'Map viewport settings',group:'View',icon:'settings',run:()=>openInspector('view')},
    {id:'map-view:fullscreen',label:'Full screen',group:'View',icon:'fullscreen',run:()=>viewportShell.value?.toggleFullscreen()},
  ]
}
function openStudioMenu(event:MouseEvent){if(!contextEnabled())return false;void contextMenu.value?.openEvent(event);return true}
function studioInspect(){if(photoMode.value)togglePhoto();openInspector('entity')}
defineExpose({studioCommands,openStudioMenu,openInspector,studioInspect,isPhoto:()=>photoMode.value})
watch(()=>props.active,active=>{if(active===false){resetWindowInput();contextMenu.value?.close()}})
function selectContext(id: string): void {
  if (!contextEnabled()) return
  if (id === 'photo') togglePhoto()
  else if (id === 'home') home()
  else if (id === 'spawn') spawn()
  else if (id === 'walk-here') resumeWalkHere()
  else if (id === 'fly' || id === 'walk' || id === 'orbit') chooseNavigation(id)
  else if (id === 'textured' || id === 'solid' || id === 'wireframe') choose(id)
  else if (id === 'world-vis') bakedWorldVisibility.value = !bakedWorldVisibility.value
  else if (id === 'sky') skyOverlay.value = !skyOverlay.value
  else if (id === 'starts') spawnArrows.value = !spawnArrows.value
  else if (id === 'bomb-zones') showBombZones.value = !showBombZones.value
  else if (id === 'point-icons') pointIcons.value = !pointIcons.value
  else if (id === 'capture') void saveMapPng()
  else if (id === 'ao') void switchAmbient(!ambientOcclusion.value)
}
const modes = [['textured', 'Textured'], ['solid', 'Solid'], ['wireframe', 'Wireframe']] as const
const keymap = new Map<string, BspMove>([
  ['KeyW', 'forward'], ['ArrowUp', 'forward'], ['KeyS', 'back'], ['ArrowDown', 'back'],
  ['KeyA', 'left'], ['ArrowLeft', 'left'], ['KeyD', 'right'], ['ArrowRight', 'right'],
  ['KeyQ', 'down'], ['KeyE', 'up'], ['Space', 'up'], ['KeyC', 'down'],
])
const pressed = new Set<string>()
let pointer: { id: number; x: number; y: number } | null = null
let markerTap: { id: number; x: number; y: number; distance: number } | null = null
const canInspectMarker = () => contextEnabled() && pointIcons.value && !props.placeSpawn
  && !focusPicking.value && !(photoMode.value && photoClean.value) && navigation.value !== 'walk' && display.value === 'inline'
  && document.pointerLockElement !== canvas.value
function trackMarkerTap(event: PointerEvent): void {
  if (markerTap?.id !== event.pointerId) return
  const dx = event.clientX - markerTap.x, dy = event.clientY - markerTap.y
  markerTap.x = event.clientX
  markerTap.y = event.clientY
  markerTap.distance += Math.hypot(dx, dy)
  if (markerTap.distance > 6) markerTap = null
}
let open: AbortController | null = null
let viewport: ReturnType<typeof createBspViewport> | null = null
let disposed = false
let lastBytes: Uint8Array | null = null

async function load(): Promise<void> {
  const target = canvas.value
  if (!target || disposed) return
  open?.abort()
  const controller = new AbortController()
  open = controller
  const bytes = props.bytes
  renderedBytes = null
  actorInput = null
  shownStaticActors.value = []
  walkHereNotice.value = ''
  waiting.value = true
  error.value = ''
  stats.value = null
  emit('textures', null)
  if (lastBytes !== bytes) {
    selectedSpawn.value = -1
    navigation.value = 'fly'
    viewport?.setNavigation('fly')
  }
  lastBytes = bytes
  try {
    if (!viewport) {
      const { createBspViewport } = await import('../lib/goldsrc-assets/bsp-viewport.ts')
      if (disposed || controller.signal.aborted) return
      try {
        viewport = createBspViewport(target, {
          worldVisibilityChanged: value => { worldVisibility.value = value },
          position: value => { coords.value = value },
          contextChanged: lost => { contextLost.value = lost },
          skyChanged: value => { skyStatus.value = value },
        })
      } catch {
        throw new Error('3D needs WebGL 2. Use the orthographic outline in this browser.')
      }
    }
    viewport.setStockSky(stockSky.value)
    viewport.setDoorSoundReader(props.readDoorSound)
    viewport.setDoorSoundsEnabled(doorSoundsEnabled.value)
    const result = await viewport.load(bytes, props.filename, props.wads, controller.signal, props.stockWad, props.localSky)
    if (disposed || controller.signal.aborted) return
    renderedBytes = bytes
    stats.value = result
    bombZones.value = viewport.bombZoneCounts()
    viewport.setBombZones(showBombZones.value)
    emit('textures', result)
    viewport.setMode(mode.value)
    viewport.setSkyOverlay(skyOverlay.value)
    viewport.setBakedWorldVisibility(bakedWorldVisibility.value)
    viewport.setSpawnArrows(spawnArrows.value)
    viewport.setDraftSpawns(props.draftSpawns??null)
    viewport.setFlySpeed(flySpeed.value)
    viewport.setFov(perspectiveFov.value)
    applyAppearance()
    viewport.setAntialias(antialias.value)
    syncPhoto()
    syncDepthOfField()
    viewport.setActorAnimation(actorAnimation.value)
    syncStaticActors()
    syncMarkers()
    if (!result.walkAvailable && navigation.value === 'walk') chooseNavigation('fly')
    syncSelection()
  } catch (reason) {
    if (!disposed && !controller.signal.aborted)
      error.value = reason instanceof Error ? reason.message : String(reason)
  } finally {
    if (open === controller) waiting.value = false
  }
}

function choose(next: BspViewMode): void {
  mode.value = next
  viewport?.setMode(next)
}
function chooseNavigation(next: BspNavigation): void {
  if (next === navigation.value || !stats.value || !viewport) return
  resetKeys()
  if (!viewport.setNavigation(next)) return
  orbitTouches.clear()
  markerTap = null
  walkHereNotice.value = ''
  navigation.value = next
  if(next==='walk')viewport.unlockDoorAudio()
  selectedSpawn.value = -1
  if (!matchMedia('(any-pointer:coarse)').matches) canvas.value?.focus({ preventScroll: true })
}
function resumeWalkHere(): void {
  if (!viewport || waiting.value || contextLost.value || error.value) return
  const result = viewport.walkHere()
  if (result !== 'ready') {
    walkHereNotice.value = result === 'blocked'
      ? 'No room to stand here. Move away from the floor or wall and try again.'
      : 'Walking is unavailable for this map.'
    return
  }
  pressed.clear()
  orbitTouches.clear()
  selectedSpawn.value = -1
  walkHereNotice.value = ''
  navigation.value = 'walk'
  viewport.unlockDoorAudio()
  if (!matchMedia('(any-pointer:coarse)').matches) canvas.value?.focus({ preventScroll: true })
}
function home(): void {
  selectedSpawn.value = -1
  viewport?.home()
}
function spawn(): void {
  selectedSpawn.value = viewport?.jumpToSpawn() ?? -1
}
function resetKeys(): void {
  pressed.clear()
  viewport?.releaseKeys()
}
function resetWindowInput(): void {
  orbitTouches.clear()
  markerTap = null
  resetKeys()
  resetTouch()
  const id = pointer?.id
  pointer = null
  if (id !== undefined && canvas.value?.hasPointerCapture(id)) canvas.value.releasePointerCapture(id)
}
function keyDown(event: KeyboardEvent): void {
  if (event.key === 'Escape' && focusPicking.value) {
    event.preventDefault()
    focusPicking.value = false
    focusPointer = null
    focusMessage.value = ''
    return
  }
  contextGesture.key(event)
  if (event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey) return
  // Photo actions remain local to the viewport, including its non-editable
  // controls. Movement still belongs only to the focused canvas.
  photoKeyDown(event)
  if(event.defaultPrevented)return
  if (event.code === 'KeyN' && !event.shiftKey && navigation.value !== 'orbit') {
    event.preventDefault()
    if (!event.repeat) {
      if (navigation.value === 'fly') resumeWalkHere()
      else chooseNavigation('fly')
    }
    return
  }
  if (event.code === 'Home') {
    event.preventDefault()
    home()
    return
  }
  if (event.key === 'Shift') {
    viewport?.setBoost(true)
    return
  }
  if (navigation.value==='walk' && event.code==='KeyE') {
    event.preventDefault()
    if (!event.repeat&&!contextLost.value&&stats.value?.hasDoorUseTargets) { viewport?.unlockDoorAudio(); viewport?.useDoor() }
    return
  }
  const move = keymap.get(event.code)
  if (!move || (navigation.value === 'walk' && ['KeyQ','KeyE'].includes(event.code)) || (navigation.value === 'fly' && event.code === 'KeyC')) return
  event.preventDefault()
  if (!stats.value || error.value || contextLost.value) return
  viewport?.setBoost(event.shiftKey)
  pressed.add(event.code)
  viewport?.setMove(move, true)
}
function keyUp(event: KeyboardEvent): void {
  if (event.key === 'Shift') viewport?.setBoost(false)
  if (!pressed.delete(event.code)) return
  const move = keymap.get(event.code)
  if (move && ![...pressed].some(code => keymap.get(code) === move)) viewport?.setMove(move, false)
}
function lockedLook(event: MouseEvent): void {
  if (document.pointerLockElement === canvas.value) viewport?.look(event.movementX, event.movementY)
}
function startLook(event: PointerEvent): void {
  markerTap = null
  if (focusPicking.value && depthAvailable.value && event.button === 0) {
    event.preventDefault()
    if (event.isPrimary) {
      focusPointer = { id: event.pointerId, x: event.clientX, y: event.clientY }
      ;(event.currentTarget as HTMLCanvasElement).setPointerCapture?.(event.pointerId)
    }
    return
  }
  if (props.placeSpawn && event.button===0) {
    event.preventDefault()
    emit('place-spawn',viewport?.pickSpawnFloor(event.clientX,event.clientY)??null)
    return
  }
  if (document.pointerLockElement === canvas.value) return
  hoveredMarker.value = null
  detailsOpen.value = false
  contextGesture.down(event)
  if (event.button === 0 && event.isPrimary && !pointer && orbitTouches.size === 0
    && !event.shiftKey && !event.ctrlKey && !event.altKey && !event.metaKey && canInspectMarker()) {
    markerTap = { id: event.pointerId, x: event.clientX, y: event.clientY, distance: 0 }
  }
  if (navigation.value==='orbit' && event.pointerType==='touch') {
    orbitTouches.set(event.pointerId,{x:event.clientX,y:event.clientY})
    ;(event.currentTarget as HTMLCanvasElement).setPointerCapture?.(event.pointerId)
    return
  }
  if (event.button !== 0 || pointer || (!event.isPrimary && event.pointerType !== 'touch')) return
  const target = event.currentTarget as HTMLCanvasElement
  if (event.pointerType !== 'touch') target.focus({ preventScroll: true })
  pointer = { id: event.pointerId, x: event.clientX, y: event.clientY }
  target.setPointerCapture?.(event.pointerId)
}
function changeLook(event: PointerEvent): void {
  if (document.pointerLockElement === canvas.value) return
  contextGesture.move(event)
  trackMarkerTap(event)
  const previous = orbitTouches.get(event.pointerId)
  if(previous && navigation.value==='orbit'){
    const other=[...orbitTouches].find(([id])=>id!==event.pointerId)?.[1]
    orbitTouches.set(event.pointerId,{x:event.clientX,y:event.clientY})
    if(other){
      const oldLength=Math.hypot(previous.x-other.x,previous.y-other.y)
      const newLength=Math.hypot(event.clientX-other.x,event.clientY-other.y)
      if(oldLength>4 && newLength>4) viewport?.scaleOrbit(oldLength/newLength)
      viewport?.panOrbit((event.clientX-previous.x)/2,(event.clientY-previous.y)/2)
    } else viewport?.look(event.clientX-previous.x,event.clientY-previous.y)
    return
  }
  if (pointer?.id !== event.pointerId) {
    if (event.pointerType !== 'mouse' || event.buttons || !canInspectMarker()) return
    const marker=viewport?.pickMarker(event.clientX,event.clientY)
    if (!marker) { hoveredMarker.value=null; return }
    const rect=(event.currentTarget as HTMLCanvasElement).getBoundingClientRect()
    hoveredMarker.value={classname:marker.classname,label:marker.label,x:event.clientX-rect.left,y:event.clientY-rect.top}
    return
  }
  if(navigation.value==='orbit' && event.shiftKey) viewport?.panOrbit(event.clientX-pointer.x,event.clientY-pointer.y)
  else viewport?.look(event.clientX - pointer.x, event.clientY - pointer.y)
  pointer.x = event.clientX
  pointer.y = event.clientY
}
function leaveMap(event: PointerEvent): void {
  hoveredMarker.value = null
  contextGesture.cancel(event)
}
function endLook(event: PointerEvent): void {
  if (focusPointer?.id === event.pointerId) {
    const start = focusPointer
    focusPointer = null
    if (event.type === 'pointerup' && Math.hypot(event.clientX - start.x, event.clientY - start.y) <= 6) {
      const offset = viewport?.pickFocus(event.clientX, event.clientY)
      if (offset != null) {
        focusValue.value = Math.max(navigation.value === 'orbit' ? -65536 : 1, Math.min(65536, offset))
        focusPicking.value = false
        focusMessage.value = 'Focus set.'
      } else focusMessage.value = 'No map surface here. Choose another point, or press Escape.'
    }
    return
  }
  orbitTouches.delete(event.pointerId)
  if (event.type === 'pointerup') contextGesture.up(event)
  else contextGesture.cancel(event)
  if (event.pointerId === pointer?.id) pointer = null
  trackMarkerTap(event)
  if (markerTap?.id !== event.pointerId) return
  markerTap = null
  if (event.type !== 'pointerup' || event.button !== 0 || !canInspectMarker()) return
  const marker = viewport?.pickMarker(event.clientX, event.clientY)
  if (marker?.entityIndex !== undefined) emit('inspect-entity', marker.entityIndex)
}
function wheelPixels(event:WheelEvent):number {
  const delta=event.deltaY*(event.deltaMode===1?16:event.deltaMode===2?160:1)
  return Math.max(-180,Math.min(180,delta))
}
function dolly(event: WheelEvent): void {
  if(navigation.value==='orbit' && stats.value && event.deltaY){
    event.preventDefault()
    viewport?.scaleOrbit(Math.exp(wheelPixels(event)*.0015))
    return
  }
  if (navigation.value === 'walk' || document.activeElement !== canvas.value || !event.deltaY) return
  event.preventDefault()
  viewport?.step(event.deltaY < 0 ? 'forward' : 'back', 0.6)
}

onMounted(() => {
  try {
    const saved=Number(window.localStorage.getItem(speedStorage))
    if (saved>=40 && saved<=1200) flySpeed.value=saved
  } catch { /* local preferences may be unavailable */ }
  if(canvas.value){
    photoObserver=new ResizeObserver(()=>{
      if(canvas.value)photoCanvasSize.value={width:Math.max(1,canvas.value.clientWidth),height:Math.max(1,canvas.value.clientHeight)}
    })
    photoObserver.observe(canvas.value)
  }
  window.addEventListener('keyup', keyUp)
  window.addEventListener('blur', resetWindowInput)
  void load()
})
watch(perspectiveFov,value=>viewport?.setFov(value))
watch(skyOverlay,visible=>viewport?.setSkyOverlay(visible))
watch(bakedWorldVisibility,enabled=>viewport?.setBakedWorldVisibility(enabled))
watch(stockSky,enabled=>viewport?.setStockSky(enabled))
watch(spawnArrows,visible=>viewport?.setSpawnArrows(visible))
watch(()=>props.draftSpawns,rows=>viewport?.setDraftSpawns(rows??null),{flush:'post'})
watch(showBombZones,visible=>viewport?.setBombZones(visible))
watch([pointIcons,()=>props.pointMarkers,()=>props.markerSprites],syncMarkers)
watch([staticActorsEnabled,()=>props.staticActors,()=>props.readActorAsset],syncStaticActors)
watch(actorAnimation,enabled=>viewport?.setActorAnimation(enabled))
watch(()=>props.readDoorSound,value=>viewport?.setDoorSoundReader(value))
watch([gamma,brightness,textureSmoothing,lighting,lightingProfile],applyAppearance)
watch(flySpeed,value=>{
  viewport?.setFlySpeed(value)
  try { window.localStorage.setItem(speedStorage,String(value)) } catch { /* optional preference */ }
})
watch(() => [props.selectedEntity, props.focusRequest],syncSelection,{ flush: 'post' })
watch(() => [props.bytes, props.wads, props.stockWad, props.localSky], () => { void load() }, { flush: 'post' })
onBeforeUnmount(() => {
  disposed = true
  photoObserver?.disconnect()
  window.clearTimeout(photoShortcutTimer)
  open?.abort()
  window.removeEventListener('keyup', keyUp)
  window.removeEventListener('blur', resetWindowInput)
  viewport?.dispose()
  viewport = null
})
</script>

<template>
  <GoldSrcViewportShell ref="viewportShell" :active="props.active!==false" label="Map 3D viewport" mobile-immersive :play-target="stats && !waiting && !contextLost ? canvas : null" @display-change="changeDisplay">
    <template #toolbar>
      <div class="bsp-modes" role="group" aria-label="Map render mode">
        <button v-for="[id, label] in modes" :key="id" type="button" class="bsp-view-button"
          :aria-pressed="mode === id" @click="choose(id)">{{ label }}</button>
      </div>
      <label class="bsp-compact-mode">Mode
        <select aria-label="Map render mode" :value="mode" @change="choose(($event.target as HTMLSelectElement).value as BspViewMode)">
          <option v-for="[id, label] in modes" :key="id" :value="id">{{ label }}</option>
        </select>
      </label>
      <div class="bsp-navigation" role="group" aria-label="Map navigation">
        <button type="button" class="bsp-view-button" :aria-pressed="navigation === 'fly'" :disabled="!stats" @click="chooseNavigation('fly')">Fly</button>
        <button type="button" class="bsp-view-button" :aria-pressed="navigation === 'walk'" :disabled="!stats?.walkAvailable"
          :title="stats && !stats.walkAvailable ? 'Walk needs standing and crouching hulls and a safe spawn.' : 'Walk from a player spawn'" @click="chooseNavigation('walk')">Walk</button>
        <button v-if="navigation==='fly'" type="button" class="bsp-view-button" :disabled="!stats?.walkAvailable"
          title="Start walking at the current position (N)" aria-keyshortcuts="N" @click="resumeWalkHere">Walk here</button>
        <button type="button" class="bsp-view-button" aria-label="Orthographic Orbit" title="Orthographic Orbit" :aria-pressed="navigation === 'orbit'" :disabled="!stats" @click="chooseNavigation('orbit')">Orbit</button>
      </div>
      <div class="bsp-editor-actions" :data-display="display">
      <GoldSrcStudioIconButton icon="photo" label="Photo Mode" aria-keyshortcuts="P" :aria-pressed="photoMode" :accent="photoMode" :disabled="!stats || contextLost" @click="togglePhoto" />
      <GoldSrcStudioIconButton icon="capture" label="Save map PNG" :aria-keyshortcuts="photoMode ? 'K' : undefined" :disabled="!stats || contextLost || ambientWorking" @click="saveMapPng" />
      <GoldSrcStudioIconButton icon="fit" :label="navigation === 'walk' ? 'Restart walk' : 'Fit 3D map'" :disabled="!stats" @click="home" />
      <GoldSrcStudioIconButton icon="spawn" label="Player spawn" :disabled="!stats?.spawnCount || navigation==='orbit'" @click="spawn" />
      </div>
    </template>
    <div class="bsp-3d-surface" data-viewport-surface :data-map-display="display" :data-map-mode="mode" :data-map-navigation="navigation" :data-map-ready="stats !== null" :data-photo-mode="photoMode" :data-photo-clean="photoMode && photoClean" @keydown="photoKeyDown"
      :data-map-ambient-state="ambientWorking ? 'loading' : ambientOcclusion ? 'enabled' : 'off'" :data-world-visibility="stats ? worldVisibility.mode : null"
      :data-world-leaf="stats ? worldVisibility.leaf : null" :data-world-visible-faces="stats ? worldVisibility.visibleFaces : null">
      <canvas ref="canvas" :class="{ 'bsp-focus-pick': focusPicking, 'bsp-marker-hover': hoveredMarker && canInspectMarker() }" tabindex="0" :aria-haspopup="contextEnabled() ? 'menu' : undefined" aria-label="Interactive GoldSrc map" :aria-describedby="showSpawnLegend ? instructionId+' '+spawnLegendId : instructionId"
        @mousemove="lockedLook" @pointerdown="startLook" @pointermove="changeLook" @pointerup="endLook" @pointercancel="endLook"
        @lostpointercapture="endLook" @pointerleave="leaveMap" @contextmenu="contextGesture.native" @keydown="keyDown" @blur="resetKeys" @wheel="dolly">
        Map geometry and entities are also available in the orthographic outline.
      </canvas>
      <div v-if="photoMode" class="bsp-photo-composition" aria-hidden="true">
        <div class="bsp-photo-frame" :style="photoFrame" :class="{'bsp-photo-grid':photoGrid,'bsp-photo-center':photoCenter}"></div>
      </div>
      <p v-if="photoMode && photoShortcutNotice" class="bsp-photo-toast" role="status">{{photoShortcutNotice}}</p>
      <span class="bsp-focus-status" v-if="focusMessage" role="status">{{ focusMessage }}</span>
      <GoldSrcMapTouchControls v-if="navigation!=='orbit'" :navigation="navigation" :disabled="!stats || waiting || !!error || contextLost"
        :crouch-mode="toggleTouchCrouch ? 'toggle' : 'hold'" :show-use="!!stats?.hasDoorUseTargets"
        @axis="setTouchAxis" @action="setTouchAction" @reset="resetTouch" @use="viewport?.unlockDoorAudio(); viewport?.useDoor()" />
      <GoldSrcViewerContextMenu ref="contextMenu" label="Map 3D viewport settings" :groups="contextGroups" @select="selectContext" />
      <span :id="instructionId" class="sr-only">{{ instructions }} <template v-if="navigation !== 'walk'">Click or tap an entity icon to inspect it. </template>Right-click or press Shift+F10 for viewport settings. Press P for Photo Mode. <template v-if="photoMode">H toggles controls; G toggles guides; M toggles the center mark; F picks focus; Shift+F toggles full screen; K captures; V compares effects; brackets adjust exposure; comma and period adjust roll; R levels the horizon.</template></span>
      <div v-if="waiting" class="bsp-overlay"><GoldSrcStudioProgress label="Preparing map geometry and textures…" /></div>
      <p v-else-if="error" class="bsp-overlay" role="alert">{{ error }}</p>
      <p v-else-if="contextLost" class="bsp-overlay" role="status">The browser paused 3D rendering. Try the orthographic outline if it does not recover.</p>
      <p v-if="walkHereNotice" class="bsp-walk-notice" role="status">{{ walkHereNotice }}</p>
      <GoldSrcBspSpawnLegend v-if="showSpawnLegend && stats && !(photoMode && photoClean)" :id="spawnLegendId" :counts="stats.spawnTeams" overlay class="bsp-view-spawn-legend"
        :class="{'bsp-view-spawn-legend--below':selectedEntity && located}" />
      <p v-if="placeSpawn" class="bsp-place-indicator" role="status">Click a walkable floor from inside the map to move the spawn.</p>
      <div v-if="hoveredMarker && !waiting && !contextLost" class="bsp-marker-tip" role="tooltip"
        :style="{left:'clamp(.4rem, '+(hoveredMarker.x+12)+'px, 100% - min(15rem, 55%))', top:'min('+(hoveredMarker.y+14)+'px, 100% - 3.2rem)'}">
        <strong>{{ hoveredMarker.classname }}</strong><span v-if="hoveredMarker.label">{{ hoveredMarker.label }}</span>
      </div>
      <output v-if="stats && bombZoneCount" class="sr-only" aria-label="Bomb-site zones"
        :data-bomb-zone-count="bombZones.brush" :data-legacy-zone-count="bombZones.legacy" :data-bomb-zones-visible="showBombZones">{{ bombZones.brush }} brush zones · {{ bombZones.legacy }} legacy ranges</output>
      <div v-if="stats && selectedEntity && located && !(photoMode && photoClean)" class="bsp-selected" role="status">
        <span>{{ selectedEntity.classname }} · {{ located.kind === 'brush' ? 'Brush' : 'Point' }}
          <template v-if="selectedTeam!=='neutral'"> · {{ BSP_SPAWN_STYLES[selectedTeam].short }}</template>
        </span>
        <button type="button" class="bsp-view-button" :disabled="navigation === 'walk'" @click="viewport?.focusEntity()">Frame entity</button>
      </div>
      <output v-if="shownStaticActors.length" class="sr-only" aria-label="Rendered static entities" data-map-static-actors
        :data-actor-indices="shownStaticActors.join(',')">{{ shownStaticActors.length }} static entity models rendered</output>
      <output v-if="stats && !(photoMode && photoClean)"  class="bsp-coordinates" aria-label="Camera position in GoldSrc units" aria-live="off">
        X {{ coords[0] }} · Y {{ coords[1] }} · Z {{ coords[2] }}
        <template v-if="selectedSpawn >= 0"> · Spawn {{ selectedSpawn + 1 }}/{{ stats.spawnCount }}</template>
      </output>
      <GoldSrcViewportPopover v-if="photoMode" class="bsp-inview-settings bsp-photo-popover" v-model:open="photoPanel" :dock-target="display==='inline'?props.inspectorTarget:undefined" icon="sliders" label="Photo controls" >
        <div class="bsp-photo-tabs" role="group" aria-label="Photo sections">
          <button v-for="[id,label] in photoTabs" :key="id" class="bsp-view-button" type="button" :aria-pressed="photoTab===id" @click="photoTab=id">{{label}}</button>
        </div>
        <div class="bsp-photo-scroll" @keydown="photoKeyDown">
        <label class="bsp-layer bsp-photo-compare" title="Compare with the lens and color effects bypassed. Frame, roll, lighting and depth of field are unchanged."><input v-model="photoEffects" type="checkbox" aria-keyshortcuts="V" /> Lens &amp; color effects (V)</label>
        <fieldset v-if="photoTab==='camera'" class="bsp-appearance">
          <legend>Composition</legend>
          <label class="bsp-lighting">Frame
            <select v-model="photoAspect" aria-label="Photo aspect ratio"><option v-for="(_,name) in photoAspects" :key="name">{{name}}</option></select>
          </label>
          <label class="bsp-tuning"><span>Camera roll</span><input v-model.number="photoRoll" type="range" min="-180" max="180" step="1" /><output>{{photoRoll}}°</output></label>
          <button type="button" class="bsp-view-button" aria-keyshortcuts="R" @click="photoRoll=0">Level horizon (R)</button>
          <label class="bsp-layer"><input v-model="photoGrid" type="checkbox" aria-keyshortcuts="G" /> Rule of thirds</label>
          <label class="bsp-layer"><input v-model="photoCenter" type="checkbox" aria-keyshortcuts="M" /> Center mark</label>
          <label class="bsp-layer"><input v-model="photoClean" type="checkbox" /> Hide editor overlays</label>
          <label class="bsp-layer"><input v-model="photoFreeze" type="checkbox" /> Pause water and model animation</label>
          <div class="bsp-photo-label">Lens</div>
          <div v-if="navigation!=='orbit'" class="bsp-photo-choices" role="group" aria-label="Lens presets">
            <button v-for="[name,degrees] in lensPresets" :key="name" type="button" class="bsp-view-button" :aria-pressed="perspectiveFov===degrees" @click="perspectiveFov=degrees">{{name}} <small>{{degrees}}°</small></button>
          </div>
          <div v-else class="bsp-photo-choices" role="group" aria-label="Orbit zoom">
            <button type="button" class="bsp-view-button" @click="viewport?.scaleOrbit(1.25)">Zoom out</button>
            <button type="button" class="bsp-view-button" @click="viewport?.scaleOrbit(.8)">Zoom in</button>
            <button type="button" class="bsp-view-button" @click="home">Fit</button>
          </div>
          <label class="bsp-tuning bsp-photo-slider" title="Curves the image like a fisheye lens; 0% keeps straight lines."><span>Fisheye</span><input v-model.number="photoFisheye" type="range" min="0" max="100" step="1" /><output>{{photoFisheye}}%</output></label>
          <label class="bsp-tuning bsp-photo-slider" title="Radial separation of red and blue at the edges."><span>Chromatic aberration</span><input v-model.number="photoChromatic" aria-label="Chromatic aberration" type="range" min="0" max="100" step="1" /><output>{{photoChromatic}}%</output></label>
          <label class="bsp-tuning bsp-photo-slider" title="Soft diffusion around bright areas."><span>Highlight glow</span><input v-model.number="photoGlow" aria-label="Highlight glow" type="range" min="0" max="100" step="1" /><output>{{photoGlow}}%</output></label>
          <div class="bsp-photo-label">Focus</div>
          <div class="bsp-photo-choices" role="group" aria-label="Focus presets">
            <button type="button" class="bsp-view-button" @click="focusStyle('deep')">Deep focus</button>
            <button type="button" class="bsp-view-button" @click="focusStyle('soft')">Soft background</button>
            <button type="button" class="bsp-view-button" @click="focusStyle('miniature')">Miniature</button>
          </div>
          <label class="bsp-lighting" title="Shape of the out-of-focus aperture. Bright blurred details take this shape.">Bokeh shape
            <select v-model="bokehShape" aria-label="Bokeh shape" @change="depthOfField=true">
              <option v-for="[value,name] in mapBokehShapes" :key="value" :value="value">{{name}}</option>
            </select>
          </label>
          <button type="button" class="bsp-view-button" @click="depthOfField=true;photoPanel=false;armFocus()">Pick focus (F)</button>
          <button type="button" class="bsp-view-button" @click="photoPanel=false;detailsOpen=true">Lens, focus and lighting</button>
        </fieldset>
        <fieldset v-if="photoTab==='looks'" class="bsp-appearance">
          <legend>Color grade</legend>
          <div class="bsp-photo-looks" role="group" aria-label="Photo looks">
            <button v-for="(_,name) in photoPresets" :key="name" type="button" class="bsp-photo-look" :aria-pressed="photoPreset===name" @click="applyPhotoPreset(name)">
              <span class="bsp-look-swatch" :style="{background: 'linear-gradient(135deg,#19202a,'+lookSwatches[name]+',#e6d5bd)'}" aria-hidden="true"></span><span>{{name}}</span>
            </button>
            <button v-for="look in savedLooks" :key="'saved:'+look.name" type="button" class="bsp-photo-look" :aria-pressed="photoPreset==='saved:'+look.name" @click="applyPhotoPreset('saved:'+look.name)">
              <span class="bsp-look-swatch" aria-hidden="true"></span><span>{{look.name}}</span>
            </button>
          </div>
          <label v-if="photoPreset!=='Custom'" class="bsp-tuning bsp-photo-slider"><span>Look intensity</span><input v-model.number="photoIntensity" type="range" min="0" max="100" step="1" @input="updatePhotoIntensity" /><output>{{photoIntensity}}%</output></label>
          <label v-for="[key,label,min,max,step] in photoSliders" :key="key" class="bsp-tuning bsp-photo-slider">
            <span>{{label}}</span><input v-model.number="photoGrade[key]" type="range" :min="min" :max="max" :step="step" @input="photoPreset='Custom'" /><output>{{photoGrade[key].toFixed(2)}}</output>
          </label>
          <div class="bsp-photo-save-look">
            <input v-model="lookName" maxlength="32" aria-label="Custom look name" placeholder="Name your look" @keydown.enter.prevent="saveUserLook" />
            <button type="button" class="bsp-view-button" @click="saveUserLook">Save look</button>
            <button v-if="photoPreset.startsWith('saved:')" type="button" class="bsp-view-button" @click="deleteUserLook">Remove saved look</button>
          </div>
          <p v-if="lookNotice" role="status">{{lookNotice}}</p>
        </fieldset>
        <fieldset v-if="photoTab==='export'" class="bsp-appearance">
          <legend>Export</legend>
          <label class="bsp-lighting">Resolution
            <select v-model.number="photoScale" aria-label="Photo resolution"><option :value="1">Viewport</option><option :value="2">2× resolution</option><option :value="3">3× (up to 8 MP)</option></select>
          </label>
          <p>PNG includes the selected crop and effects, without guides. Large captures are capped to the browser GPU limit and 8 MP.</p>

        </fieldset>
        <details class="bsp-photo-shortcuts">
          <summary>Keyboard shortcuts</summary>
          <p>Click the map or a photo button. Shortcuts use physical keys, independent of the keyboard layout.</p>
          <dl><template v-for="[key,action] in photoShortcutHelp" :key="key"><dt><kbd>{{key}}</kbd></dt><dd>{{action}}</dd></template></dl>
        </details>
        </div>
        <div class="bsp-photo-footer">
          <button type="button" class="bsp-view-button bsp-photo-shutter" aria-keyshortcuts="K" :disabled="ambientWorking || !stats || contextLost" @click="saveMapPng">Capture photo</button>
          <button type="button" class="bsp-view-button" aria-label="Reset photo" @click="resetPhoto">Reset</button>
          <button v-if="display==='inline'" type="button" class="bsp-view-button bsp-photo-fullscreen" aria-label="Full screen photo" aria-keyshortcuts="Shift+F" @click="togglePhotoFullscreen">Full screen</button>
          <button v-else type="button" class="bsp-view-button" aria-label="Compose without photo controls" @click="photoPanel=false">Compose</button>
          <button type="button" class="bsp-view-button" aria-label="Exit Photo Mode" @click="togglePhoto">Exit</button>
        </div>
      </GoldSrcViewportPopover>
      <GoldSrcViewportPopover class="bsp-inview-settings" v-model:open="detailsOpen" :dock-target="display==='inline'?props.inspectorTarget:undefined" icon="settings" label="Map viewport settings" >
        <fieldset class="bsp-appearance">
          <legend>Camera</legend>
          <label v-if="navigation!=='orbit'" class="bsp-tuning"><span>Field of view</span>
            <input v-model.number="perspectiveFov" type="range" min="25" max="100" step="1" /><output>{{ perspectiveFov }}°</output>
          </label>
          <div v-else class="bsp-navigation">
            <button type="button" class="bsp-view-button" @click="viewport?.scaleOrbit(1.25)">Zoom out</button>
            <button type="button" class="bsp-view-button" @click="viewport?.scaleOrbit(.8)">Zoom in</button>
            <button type="button" class="bsp-view-button" @click="home">Fit</button>
          </div>
          <p v-if="navigation==='orbit'">Orthographic projection uses zoom, not field of view.</p>
        </fieldset>
        <fieldset class="bsp-appearance">
          <legend>World appearance</legend>
          <label class="bsp-lighting">Profile
            <select v-model="lightingProfile">
              <option value="reference">Classic (reference)</option>
              <option value="studio">Studio (brighter)</option>
            </select>
          </label>
          <label class="bsp-lighting">Lighting
            <select v-model="lighting">
              <option value="baked">Baked light + textures</option>
              <option value="unlit">Textures without light</option>
              <option value="lightmap">Baked light only</option>
            </select>
          </label>
          <label class="bsp-tuning"><span>Gamma</span><input v-model.number="gamma" type="range" min="0.60" max="2.20" step="0.05" /><output>{{ gamma.toFixed(2) }}</output></label>
          <label class="bsp-tuning"><span>Brightness</span><input v-model.number="brightness" type="range" min="0.55" max="1.75" step="0.05" /><output>{{ brightness.toFixed(2) }}×</output></label>
          <label class="bsp-layer"><input v-model="textureSmoothing" type="checkbox" /> Smooth textures</label>
          <label class="bsp-lighting">Edge smoothing
            <select v-model="antialias" aria-label="Edge smoothing">
              <option value="auto">Auto (recommended)</option>
              <option value="fxaa">FXAA (all shaded views)</option>
              <option value="native">Native MSAA only</option>
            </select>
          </label>
          <p>Auto preserves hardware antialiasing and smooths edges after depth of field. FXAA also smooths shaded views without depth of field; wireframe remains precise.</p>
          <label class="bsp-layer"><input type="checkbox" :checked="ambientOcclusion" :disabled="mode==='wireframe' || ambientWorking || !stats"
            @change="switchAmbient(($event.target as HTMLInputElement).checked)" /> Ambient occlusion</label>
          <template v-if="depthAvailable">
            <label class="bsp-layer"><input v-model="depthOfField" type="checkbox" /> Depth of field</label>
            <template v-if="depthOfField">
              <label class="bsp-lighting" title="Shape of the out-of-focus aperture. Bright blurred details take this shape.">Bokeh shape
                <select v-model="bokehShape" aria-label="Bokeh shape">
                  <option v-for="[value,name] in mapBokehShapes" :key="value" :value="value">{{name}}</option>
                </select>
              </label>
              <button type="button" class="bsp-view-button" @click="armFocus">Pick focus on map</button>
              <label class="bsp-tuning"><span>{{ navigation === 'orbit' ? 'Focus offset (units)' : 'Focus distance (units)' }}</span><input v-model.number="focusValue" type="number" :min="navigation === 'orbit' ? -65536 : 1" max="65536" step="1" /></label>
              <label class="bsp-tuning"><span>Sharp range</span><input v-model.number="focusRange" type="range" min="1" max="512" step="1" /><output>{{ focusRange }}</output></label>
              <label class="bsp-tuning"><span>Blur strength</span><input v-model.number="focusStrength" type="range" min="0" max="18" step="1" /><output>{{ focusStrength }}</output></label>
            </template>
          </template>
          <label class="bsp-layer"><input v-model="captureMarkers" type="checkbox" /> Include overlays in PNG</label>
          <button type="button" class="bsp-view-button" @click="resetAppearance">Reset appearance</button>
          <p>Classic follows a compatible static renderer. Gamma is a viewport adjustment, not the game client’s gamma command. No changes are written to the BSP or WAD files.</p>
        </fieldset>
        <label class="bsp-layer"><input v-model="stockSky" type="checkbox" /> Load stock skybox</label>
        <p v-if="skyStatus" data-map-sky-status :data-state="skyStatus.state" role="status">
          <template v-if="skyStatus.state==='loading'">Loading {{ skyStatus.source==='local' ? 'archive' : 'stock' }} sky: {{ skyStatus.sky }}</template>
          <template v-else-if="skyStatus.state==='loaded'">{{ skyStatus.source==='local' ? 'Archive' : 'Stock' }} sky: {{ skyStatus.sky }}</template>
          <template v-else>{{ skyStatus.source==='local' ? 'Archive' : 'Stock' }} sky unavailable: {{ skyStatus.sky }}</template>
        </p>
        <label v-if="stats?.worldVisibilityAvailable" class="bsp-layer"><input v-model="bakedWorldVisibility" type="checkbox" /> Use baked world visibility</label>
        <p v-if="stats?.worldVisibilityAvailable">Uses the BSP visibility data inside the map. Outside the map, the full world is shown. Brush entities and collision are unchanged.</p>
        <label class="bsp-layer"><input v-model="skyOverlay" type="checkbox" /> Show sky surfaces</label>
        <label class="bsp-layer"><input v-model="spawnArrows" type="checkbox" /> Show spawn directions</label>
        <label v-if="staticActors?.length" class="bsp-layer"><input v-model="staticActorsEnabled" type="checkbox" /> Static entity models</label>
        <label v-if="staticActors?.length && staticActorsEnabled" class="bsp-layer"><input v-model="actorAnimation" type="checkbox" /> Animate entity models</label>
        <p v-if="staticActors?.length" class="bsp-textures">{{ shownStaticActors.length }} of {{ staticActors.length }} entity previews. Model animations only; no NPC AI.</p>
        <label v-if="bombZoneCount" class="bsp-layer"><input v-model="showBombZones" type="checkbox" /> Show bomb-site zones ({{ bombZoneCount }})</label>
        <label class="bsp-layer"><input v-model="pointIcons" type="checkbox" /> Show entity icons</label>
        <fieldset class="bsp-appearance">
          <legend>Navigation</legend>
          <label v-if="stats?.hasDoorSounds && readDoorSound" class="bsp-layer"><input v-model="doorSoundsEnabled" type="checkbox" @change="toggleDoorSounds" /> Door sounds in Walk</label>
          <label class="bsp-layer"><input v-model="toggleTouchCrouch" type="checkbox" /> Tap to toggle crouch on touch screens</label>
          <label class="bsp-tuning bsp-speed"><span>Fly speed</span><input v-model.number="flySpeed" type="range" min="40" max="1200" step="10" /><output>{{ flySpeed }} u/s</output></label>
          <button type="button" class="bsp-view-button" @click="flySpeed=defaultFlySpeed">Reset fly speed</button>
          <p>{{ instructions }}</p>
        </fieldset>
        <p v-if="display!=='inline' && textureSummary" class="bsp-textures">{{ textureSummary }}</p>
        <p v-if="display!=='inline' && textureWarning" class="bsp-missing">{{ textureWarning }}</p>
      </GoldSrcViewportPopover>
      <p v-if="display!=='inline' && exportNotice" class="bsp-capture-notice bsp-capture-toast" role="status">{{ exportNotice }}</p>
    </div>
    <template v-if="display==='inline'" #footer>
      <div class="bsp-view-footer">
        <p v-if="exportNotice" class="bsp-capture-notice" role="status">{{ exportNotice }}</p>
        <p>{{ instructions }}</p>
        <p v-if="textureSummary" class="bsp-textures">{{ textureSummary }}</p>
        <p v-if="textureWarning" class="bsp-missing" role="status">{{ textureWarning }}</p>
      </div>
    </template>
  </GoldSrcViewportShell>
</template>

<style scoped>
.bsp-walk-notice{position:absolute;z-index:5;inset:auto .6rem max(1rem,env(safe-area-inset-bottom)) ;margin:0 auto;width:max-content;max-width:calc(100% - 1.2rem);padding:.35rem .55rem;border-radius:.35rem;background:#101b28ed;color:#eff8ff;font-size:.82rem;pointer-events:none}
.bsp-modes,.bsp-navigation,.bsp-editor-actions{display:flex;flex-wrap:wrap;gap:.3rem;align-items:center}
.bsp-3d-surface{
  --bsp-gear-size:2.75rem;
  --bsp-gear-top:.55rem;
  --bsp-gear-edge:max(.55rem,env(safe-area-inset-right,0px));
  --bsp-settings-left:max(.55rem,env(safe-area-inset-left,0px));
  --bsp-settings-bottom:max(.45rem,env(safe-area-inset-bottom,0px));
  position:relative;min-width:0;background:#121c27;
}
.bsp-3d-surface .sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap;border:0}
.bsp-3d-surface canvas{display:block;width:100%;height:clamp(16rem,54vh,37rem);touch-action:none;cursor:grab}
.bsp-3d-surface canvas:active{cursor:grabbing}
.bsp-3d-surface canvas:focus-visible{outline:2px solid var(--sl-color-text-accent);outline-offset:-3px}
.bsp-place-indicator{position:absolute;inset:auto .7rem .7rem;z-index:8;pointer-events:none;padding:.35rem .55rem;background:#101b28ec;color:#eef6ff;border-radius:.35rem;font-size:.8rem;margin:0}
.bsp-marker-tip{position:absolute;z-index:8;pointer-events:none;max-width:min(14rem,50%);background:#101b28f7;color:#f2f7fc;padding:.35rem .55rem;border:1px solid #53677e;border-radius:.35rem;font-size:.8rem;overflow-wrap:anywhere;line-height:1.25}
.bsp-marker-tip span{display:block;color:#cad9e9;font-size:.75rem}
.bsp-selected{position:absolute;inset:.6rem auto auto .6rem;max-width:calc(100% - 1.2rem);display:flex;align-items:center;gap:.45rem;background:#101b28ec;color:#f2f7fc;padding:.25rem .4rem;border-radius:.32rem;font-size:.8rem;overflow-wrap:anywhere}
.bsp-3d-surface canvas.bsp-marker-hover{cursor:pointer}
.bsp-3d-surface canvas.bsp-focus-pick{cursor:crosshair}
.bsp-focus-status{position:absolute;inset:auto .6rem 3.4rem;pointer-events:none;color:white;text-shadow:0 1px 3px black;text-align:center}
.bsp-view-spawn-legend{position:absolute;inset:.6rem auto auto var(--bsp-settings-left);max-width:calc(100% - 1.2rem)}
.bsp-view-spawn-legend--below{top:3.25rem}
.bsp-overlay{position:absolute;inset:auto 1rem 1rem;padding:.45rem .7rem;border-radius:.35rem;background:#1a2938;color:#edf6fb}
.bsp-coordinates{position:absolute;bottom:.6rem;right:.7rem;max-width:calc(100% - 1.4rem);padding:.25rem .55rem;border-radius:.34rem;background:#101b28e8;color:#f2f7fc;font-family:var(--sl-font-mono,monospace);font-size:.76rem;overflow-wrap:anywhere;pointer-events:none}
.bsp-view-footer{position:relative;padding:.45rem .65rem;color:var(--sl-color-gray-2);font-size:.8rem}
.bsp-view-footer p{margin:.35rem 0 0}
.bsp-view-footer .bsp-missing{color:var(--sl-color-text)}
.bsp-view-button{font:inherit;font-size:.81rem;min-height:2rem;color:var(--sl-color-text);background:var(--sl-color-bg-nav);border:1px solid var(--sl-color-gray-5);padding:.32rem .55rem;border-radius:.35rem}
.bsp-view-button:not(:disabled){cursor:pointer}.bsp-view-button[aria-pressed=true]{border-color:var(--sl-color-accent);color:var(--sl-color-text-accent)}
.bsp-view-button:focus-visible{outline:2px solid var(--sl-color-text-accent);outline-offset:2px}
@media (any-pointer:coarse) {
  .bsp-3d-surface{--bsp-settings-bottom:calc(4.5rem + env(safe-area-inset-bottom,0px))}
  .bsp-3d-surface .bsp-coordinates {
    inset:calc(var(--bsp-gear-top) + .4rem) calc(var(--bsp-gear-edge) + var(--bsp-gear-size) + .35rem) auto auto;
    max-width:calc(100% - var(--bsp-gear-size) - 1.65rem);
  }
  .bsp-selected{inset:calc(var(--bsp-gear-top) + var(--bsp-gear-size) + .35rem) auto auto .6rem}
  .bsp-3d-surface canvas.bsp-focus-pick{cursor:crosshair}
.bsp-focus-status{position:absolute;inset:auto .6rem 3.4rem;pointer-events:none;color:white;text-shadow:0 1px 3px black;text-align:center}
.bsp-view-spawn-legend{top:calc(var(--bsp-gear-top) + var(--bsp-gear-size) + .35rem)}
  .bsp-view-spawn-legend--below{top:calc(var(--bsp-gear-top) + var(--bsp-gear-size) + 2.85rem)}
}
:global([data-viewport-play="true"]) .bsp-inview-settings{display:none}
.bsp-inview-settings :deep(.studio-dock-pop-toggle) {
  --studio-control-size:var(--bsp-gear-size);
  position:absolute;z-index:9;inset:var(--bsp-gear-top) var(--bsp-gear-edge) auto auto;
  color:var(--sl-color-text);box-shadow:0 .15rem .65rem #0005;
}
.bsp-inview-settings :deep(.studio-dock-pop-body) {
  box-sizing:border-box;touch-action:pan-y;
  inset:calc(var(--bsp-gear-top) + var(--bsp-gear-size) + .35rem) var(--bsp-gear-edge) auto auto;
  inline-size:min(24rem,calc(100% - var(--bsp-gear-edge) - var(--bsp-settings-left)));
  max-block-size:min(29rem,calc(100% - var(--bsp-gear-top) - var(--bsp-gear-size) - .55rem - var(--bsp-settings-bottom)));
}
.bsp-photo-composition{position:absolute;inset:0;overflow:hidden;pointer-events:none;z-index:3}
.bsp-photo-frame{position:absolute;box-sizing:border-box;border:1px solid #fff9;box-shadow:0 0 0 9999px #0008}
.bsp-photo-grid{background-image:linear-gradient(to right,transparent calc(33.333% - .5px),#fff8 calc(33.333% - .5px),#fff8 calc(33.333% + .5px),transparent calc(33.333% + .5px),transparent calc(66.667% - .5px),#fff8 calc(66.667% - .5px),#fff8 calc(66.667% + .5px),transparent calc(66.667% + .5px)),linear-gradient(to bottom,transparent calc(33.333% - .5px),#fff8 calc(33.333% - .5px),#fff8 calc(33.333% + .5px),transparent calc(33.333% + .5px),transparent calc(66.667% - .5px),#fff8 calc(66.667% - .5px),#fff8 calc(66.667% + .5px),transparent calc(66.667% + .5px))}
.bsp-photo-center::after{content:"";position:absolute;inset:50% auto auto 50%;width:13px;height:13px;transform:translate(-50%,-50%);background:linear-gradient(#fff9,#fff9) center/1px 13px no-repeat,linear-gradient(#fff9,#fff9) center/13px 1px no-repeat;filter:drop-shadow(0 1px 1px #000b)}
.bsp-photo-toast{position:absolute;z-index:7;inset:.6rem auto auto 50%;transform:translateX(-50%);margin:0;padding:.3rem .6rem;border-radius:.35rem;background:#101b28ed;color:#f2f7fc;pointer-events:none;white-space:nowrap;font-size:.8rem}
.bsp-photo-compare{margin:.25rem 0 .45rem}
.bsp-photo-popover :deep(.studio-dock-pop-toggle){right:calc(var(--bsp-gear-edge) + var(--bsp-gear-size) + .4rem)}
.bsp-photo-popover :deep(.studio-dock-pop-body){display:flex;flex-direction:column;overflow:hidden}
.bsp-photo-popover :deep(.studio-dock-pop-body)>strong{flex:none}
.bsp-photo-scroll{overflow:auto;overscroll-behavior:contain;touch-action:pan-y;min-height:0;padding:0 .15rem;scrollbar-width:thin}
.bsp-photo-tabs,.bsp-photo-footer{display:flex;gap:.3rem;flex:none;background:var(--sl-color-bg-nav)}
.bsp-photo-tabs{padding:.3rem 0}.bsp-photo-footer{padding:.45rem 0 0;flex-wrap:wrap}
.bsp-photo-tabs button{flex:1}
.bsp-photo-footer button{flex:1;white-space:nowrap}
.bsp-photo-footer .bsp-photo-shutter{border-color:var(--sl-color-accent);background:var(--sl-color-accent-low);color:var(--sl-color-text-accent)}
.bsp-photo-looks,.bsp-photo-choices{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:.35rem;margin:.35rem 0}
.bsp-photo-look{display:flex;flex-direction:column;align-items:stretch;gap:.18rem;min-width:0;padding:.24rem;border:1px solid var(--sl-color-gray-5);border-radius:.35rem;background:var(--sl-color-bg);color:var(--sl-color-text);font:inherit;font-size:.73rem;cursor:pointer;overflow-wrap:anywhere}
.bsp-photo-look[aria-pressed=true]{border-color:var(--sl-color-accent);box-shadow:0 0 0 1px var(--sl-color-accent);color:var(--sl-color-text-accent)}
.bsp-look-swatch{display:block;height:1.45rem;border-radius:.2rem;background:linear-gradient(135deg,#26394a,#8493a3,#d6c6b5)}
.bsp-photo-label{font-size:.8rem;color:var(--sl-color-gray-2);margin-top:.4rem}
.bsp-photo-choices small{display:block;font-size:.65rem;opacity:.8}
.bsp-photo-save-look{display:flex;gap:.3rem;flex-wrap:wrap;margin-top:.4rem}
.bsp-photo-save-look input{min-width:0;flex:1 1 7rem;padding:.35rem;border-radius:.3rem;border:1px solid var(--sl-color-gray-5);background:var(--sl-color-bg);color:var(--sl-color-text)}
.bsp-photo-shortcuts{font-size:.75rem;margin:.5rem 0}
.bsp-photo-shortcuts summary{cursor:pointer;padding:.35rem 0;color:var(--sl-color-text-accent)}
.bsp-photo-shortcuts dl{display:grid;grid-template-columns:max-content minmax(0,1fr);gap:.25rem .7rem;margin:.4rem 0}
.bsp-photo-shortcuts dd,.bsp-photo-shortcuts dt{margin:0}
.bsp-photo-shortcuts kbd{font-size:.72rem}
@media(any-pointer:coarse){
  .bsp-photo-look,.bsp-photo-tabs button,.bsp-photo-footer button,.bsp-photo-choices button{min-height:44px}
  .bsp-photo-look{font-size:.8rem}
  .bsp-photo-footer .bsp-photo-shutter{flex-basis:100%}
  .bsp-3d-surface[data-map-display]:not([data-map-display="inline"]) .bsp-photo-popover :deep(.studio-dock-pop-body){
    inset:auto var(--bsp-gear-edge) var(--bsp-settings-bottom) auto;
    max-block-size:min(48dvh,calc(100% - var(--bsp-settings-bottom) - 3.2rem));
  }
}
.bsp-photo-slider{grid-template-columns:6.2rem minmax(0,1fr) 3rem}
.bsp-capture-toast{position:absolute;z-index:7;inset:auto auto max(.5rem,env(safe-area-inset-bottom)) 50%;transform:translateX(-50%);padding:.35rem .65rem;margin:0;border-radius:.4rem;background:#101b28ec;color:#f2f7fc;pointer-events:none}
@media (any-pointer:coarse){.bsp-capture-toast{bottom:calc(4.5rem + env(safe-area-inset-bottom,0px))}}
.bsp-compact-mode{display:none;font-size:.73rem}
.bsp-compact-mode select{background:var(--sl-color-bg);color:var(--sl-color-text);border:1px solid var(--sl-color-gray-5);border-radius:.35rem;font:inherit;padding:.27rem;min-height:2.35rem}
@media (max-width:42rem){
  .bsp-modes{display:none}
  .bsp-compact-mode{display:inline-flex;align-items:center;gap:.22rem}
  .bsp-view-button{min-height:2.35rem}
}
.bsp-appearance{margin:.4rem 0;padding:.4rem .55rem .6rem;border:1px solid var(--sl-color-gray-5);border-radius:.45rem;min-inline-size:0}
.bsp-appearance legend{font-weight:600}
.bsp-lighting{display:grid;grid-template-columns:5rem minmax(0,1fr);align-items:center;gap:.45rem}
.bsp-lighting select{min-width:0;min-height:2.1rem;background:var(--sl-color-bg);color:var(--sl-color-text);border:1px solid var(--sl-color-gray-5);border-radius:.35rem;font:inherit;padding:.27rem;}
.bsp-tuning{display:grid;grid-template-columns:5rem minmax(0,1fr) 3.2rem;align-items:center;gap:.45rem;padding:.24rem 0;min-block-size:2rem}
.bsp-tuning input{width:100%;margin:0;accent-color:var(--sl-color-text-accent)}
.bsp-speed{grid-template-columns:5rem minmax(0,1fr) 4.7rem}
.bsp-tuning output{text-align:end;font-variant-numeric:tabular-nums}
.bsp-layer{display:flex;align-items:center;gap:.45rem;min-height:2rem;color:var(--sl-color-text)}
@media (max-width:700px), (max-height:480px) and (any-pointer:coarse) {
  .bsp-editor-actions[data-display]:not([data-display="inline"]) { display:none; }
  .bsp-3d-surface[data-map-display]:not([data-map-display="inline"]) {
    --bsp-gear-top:calc(3.2rem + env(safe-area-inset-top,0px));
  }
}
</style>
