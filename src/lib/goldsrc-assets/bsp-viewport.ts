import { createMapAntialias, type MapAntialias } from './map-antialias.ts'
import { createMapDepthOfField } from './map-depth-of-field.ts'
import type { MapBokehShape } from './map-bokeh.ts'
import { createBombOutline, createBombOutlineMaterials } from './map-bomb-lines.ts'
import * as THREE from 'three'
import { parseBsp, type Bsp } from '../../vendor/cs-viewer/bsp/parser.ts'
import { buildMapScene, type BuiltMap, type MapLightingProfile, type MapLightingView } from '../../vendor/cs-viewer/bsp/scene.ts'
import { fillExternalMapTextures } from '../../vendor/cs-viewer/local-assets/map-textures.ts'
import { LocalAssetSource, type AssetSource } from '../../vendor/cs-viewer/local-assets/source.ts'
import { anglesToForward, PLAYER_VIEW_HEIGHT, quakeToVector, threeToQuake } from '../../vendor/cs-viewer/render/coords.ts'
import { isBspPlayerSpawn } from './studio-bsp.mjs'
import { bspBombZoneOutlines, bspLegacyBombSiteCircles, bspSpawnArrowLines, locateBspEntity, readBspSpawnAngles } from './studio-bsp-entity.mjs'
import { BSP_SPAWN_STYLES, bspSpawnTeam, bspSpawnTeamLines, isCounterStrikeBsp } from './studio-bsp-spawn-teams.mjs'
import type { MapAmbientOcclusion } from './map-ambient-occlusion.ts'
import { captureRenderedMapPng } from './map-preview-export.ts'
import { createPhotoGrade } from './map-photo.ts'
import { neutralPhotoGrade, photoCrop, photoGradeActive, clampFisheye, photoLensUv } from './map-photo-settings.ts'
import { createBspPointMarkerLayer, type BspPointMarker, type BspPointSpriteSelection } from './bsp-point-markers.ts'
import { createBspStaticActorLayer, type BspActorAssetReader, type BspStaticActor } from './bsp-static-actors.ts'
import { bspWalkOriginAtEye, createBspWalker, parseBspWalkCollision } from './studio-bsp-walk.mjs'
import type { Skybox } from '../../vendor/cs-viewer/render/skybox.ts'
import { MAP_SKY_MASK, loadMapStockSky, mapSkyHasLocal, mapSkyName, type BspLocalSky } from './map-stock-sky.ts'
import { createBspMovementEnvironment } from './studio-bsp-movement-env.mjs'
import { createStudioWorldPvs } from './studio-bsp-pvs.mjs'
import { createBspDoorAudio } from './bsp-door-audio.ts'
import { createStudioBspDoors, rotateStudioDoorVector } from './studio-bsp-doors.mjs'
import { createStudioBspTravel } from './studio-bsp-travel.mjs'

export type BspViewMode = 'textured' | 'solid' | 'wireframe'
export type BspNavigation = 'fly' | 'walk' | 'orbit'
export type BspMove = 'forward' | 'back' | 'left' | 'right' | 'up' | 'down'
export type BspStockWadSource = (path: string, signal: AbortSignal) => Promise<Uint8Array | null>
export interface BspViewportStats {
  hasDoorUseTargets: boolean
  hasDoorSounds: boolean
  meshes: number
  triangles: number
  embedded: number
  external: number
  stock: number
  stockWadStatus: 'not-needed' | 'loaded' | 'unavailable'
  missing: string[]
  spawnCount: number
  spawnTeams: Record<SpawnTeam,number>
  counterStrike: boolean
  worldVisibilityAvailable: boolean
  walkAvailable: boolean
}

type QuakePoint = [number, number, number]
export type BspEntityRef = { index?: number; classname: string; origin: readonly number[] | null; fields: readonly (readonly string[])[] }
export type BspEntityLocation =
  | { kind: 'point'; center: QuakePoint }
  | { kind: 'brush'; center: QuakePoint; min: QuakePoint; max: QuakePoint }
type EntityShape = BspEntityLocation | (BspEntityLocation & { outline?: Float32Array | null })
type SpawnTeam = ReturnType<typeof bspSpawnTeam>
type Spawn = { origin: QuakePoint; angles: ReturnType<typeof readBspSpawnAngles>; position: THREE.Vector3; direction: THREE.Vector3; team: SpawnTeam; floor?: QuakePoint }
export type MapSkyStatus = { sky: string; source?: 'local' | 'stock'; state: 'loading' | 'loaded' | 'unavailable' } | null
type PvsView = NonNullable<ReturnType<NonNullable<ReturnType<typeof createStudioWorldPvs>>['from']>>
export type WorldVisibility = {mode:'baked'|'overview'|'unavailable'|'disabled';leaf?:number;visibleFaces?:number;worldFaces?:number}
type ViewportOptions = {
  worldVisibilityChanged?(status: WorldVisibility): void
  skyChanged?(status: MapSkyStatus): void
  position(coords: [number, number, number]): void
  contextChanged(lost: boolean): void
}
const UP = new THREE.Vector3(0, 1, 0)
const HOME_DIRECTION = new THREE.Vector3(-0.74, 0.87, 1.24).normalize()
const CHECKER_EDGE = 64
const MAX_DRAW_VERTICES = 1_800_000
const PI_LIMIT = Math.PI / 2 - 0.025
const MAX_MAP_BYTES = 128 * 1024 * 1024

const checkerboard = new Uint8Array(CHECKER_EDGE * CHECKER_EDGE * 4)
for (let y = 0; y < CHECKER_EDGE; y++) {
  for (let x = 0; x < CHECKER_EDGE; x++) {
    const bright = ((x >> 4) + (y >> 4)) % 2 === 0
    checkerboard.set(bright ? [177, 52, 124, 255] : [46, 34, 49, 255], (y * CHECKER_EDGE + x) * 4)
  }
}

function isCancelled(signal: AbortSignal): void {
  if (signal.aborted) throw new DOMException('The map view changed.', 'AbortError')
}

function spawnRecord(origin: QuakePoint, classname: string, angles: ReturnType<typeof readBspSpawnAngles>, counterStrike: boolean): Spawn {
  const [x,y,z]=origin
  return { origin,angles,team:bspSpawnTeam(classname,counterStrike),position:quakeToVector(x,y,z+PLAYER_VIEW_HEIGHT),
    direction:anglesToForward(THREE.MathUtils.clamp(angles.pitch,-89,89),angles.yaw) }
}
function readSpawns(bsp: Bsp, counterStrike: boolean): Spawn[] {
  const spawns: Spawn[] = []
  for (const entity of bsp.entities) {
    if (!isBspPlayerSpawn(entity.classname ?? '')) continue
    const origin = entity.origin?.trim().split(/\s+/).map(Number) ?? []
    if (origin.length !== 3 || !origin.every(n => Number.isFinite(n) && Math.abs(n) <= 1e8)) continue
    spawns.push(spawnRecord(origin as QuakePoint,entity.classname,readBspSpawnAngles(entity.angles,entity.angle),counterStrike))
  }
  return spawns
}

function checkRenderBudget(bsp: Bsp): void {
  // The orthographic parser checks each lump; this also caps total work when
  // a non-standard BSP reuses face ranges across multiple brush models.
  let faceVisits = 0
  let vertices = 0
  for (const { firstFace, faceCount } of bsp.models) {
    faceVisits += faceCount
    if (firstFace < 0 || faceCount < 0 || firstFace > bsp.faces.length - faceCount || faceVisits > 160_000)
      throw new Error('BSP: brush model ranges exceed the 3D view budget.')
    for (let i = firstFace; i < firstFace + faceCount; i++) {
      const face = bsp.faces[i]
      vertices += face.edgeCount
      if (vertices > MAX_DRAW_VERTICES) throw new Error('BSP: too many face edges for the 3D view.')
    }
  }
  for (const mapping of bsp.texInfo) {
    if (![...mapping.s, ...mapping.t, mapping.sShift, mapping.tShift].every(n => Number.isFinite(n) && Math.abs(n) <= 1e9))
      throw new Error('BSP: the 3D view cannot draw a non-finite or oversized texture mapping.')
  }
}

interface PreparedMap {
  built: BuiltMap
  surfaceMaterials: Map<THREE.Mesh, THREE.Material | THREE.Material[]>
  bsp: Bsp
  pvs: ReturnType<typeof createStudioWorldPvs>
  bytes: Uint8Array
  stats: BspViewportStats
  spawns: Spawn[]
  collision: ReturnType<typeof parseBspWalkCollision> | null
  doors: ReturnType<typeof createStudioBspDoors>
  travel: ReturnType<typeof createStudioBspTravel>
  pointContents: ReturnType<typeof createBspMovementEnvironment>['pointContents'] | null
  tracePoint: ReturnType<typeof createBspMovementEnvironment>['tracePoint'] | null
  tracePickupPoint: ReturnType<typeof createBspMovementEnvironment>['tracePoint'] | null
}

/** Reuse the same local-only BSP/WAD decode and lightmapped geometry as 3D replay. */
async function prepareMap(bytes: Uint8Array, name: string, wads: readonly File[], signal: AbortSignal, stockWad?: BspStockWadSource,
  existingDoors?: PreparedMap['doors'], existingTravel?: PreparedMap['travel']): Promise<PreparedMap> {
  isCancelled(signal)
  if (bytes.byteLength > MAX_MAP_BYTES) throw new Error('BSP: the map exceeds 128 MiB.')
  const bsp = parseBsp(bytes)
  checkRenderBudget(bsp)
  const embedded = bsp.textures.map(texture => !!texture.pixels)
  const selected = new LocalAssetSource(wads)
  const source: AssetSource = {
    wadPaths: () => selected.wadPaths(),
    async read(path) {
      isCancelled(signal)
      const data = await selected.read(path)
      isCancelled(signal)
      return data
    }
  }
  const mapStem = name.replace(/\.bsp$/i, '')
  const remaining = await fillExternalMapTextures(bsp, mapStem, source)
  isCancelled(signal)
  const beforeStock = bsp.textures.map(texture => !!texture.pixels)
  let stockWadStatus: BspViewportStats['stockWadStatus'] = 'not-needed'
  if (remaining.length && stockWad) {
    try {
      // Honor explicitly supplied archives, even if a same-named stock WAD differs.
      const localPaths = new Set(selected.wadPaths())
      const afterStock = await fillExternalMapTextures(bsp, mapStem, {
        read: async path => {
          isCancelled(signal)
          if (localPaths.has(path) || (path.startsWith('maps/') && localPaths.has('wads/' + path.slice(5)))) return null
          return stockWad(path,signal)
        },
      }, true)
      isCancelled(signal)
      stockWadStatus = afterStock.length < remaining.length ? 'loaded' : 'unavailable'
    } catch {
      isCancelled(signal)
      stockWadStatus = 'unavailable'
    }
  }
  isCancelled(signal)

  // An absent WAD is not absent geometry. Keep each texture's original name
  // so the shared renderer still omits invisible tool materials and sky faces.
  const names = new Map<string, { kind: 'embedded' | 'external' | 'missing'; label: string; stock?: boolean }>()
  for (const [index, texture] of bsp.textures.entries()) {
    const label = texture.name || 'Texture slot #' + index
    const kind = embedded[index] ? 'embedded' : texture.pixels ? 'external' : 'missing'
    names.set(label.toLowerCase(), { kind, label, stock: !beforeStock[index] && kind === 'external' })
    if (!texture.pixels) bsp.textures[index] = {
      name: label, width: CHECKER_EDGE, height: CHECKER_EDGE, pixels: checkerboard
    }
  }
  let missingSlot = -1
  for (const mapping of bsp.texInfo) {
    if (mapping.textureIndex < 0 || mapping.textureIndex >= bsp.textures.length || mapping.textureIndex === missingSlot) {
      if (missingSlot === -1) {
        missingSlot = bsp.textures.push({ name: 'Unassigned texture', width: CHECKER_EDGE, height: CHECKER_EDGE, pixels: checkerboard }) - 1
        names.set('unassigned texture', { kind: 'missing', label: 'Unassigned texture' })
      }
      mapping.textureIndex = missingSlot
    }
  }

  const doors=existingDoors??createStudioBspDoors(bytes,bsp.entities)
  const travel=existingTravel??createStudioBspTravel(bsp.entities)
  const movingBrushes=new Set([...(doors?.models.keys()??[]),...(travel?.pressure.keys()??[])])
  const pvs = createStudioWorldPvs(bytes)
  const built = buildMapScene(bsp, { skyOverlay: true, lightingProfile: 'reference', movingBrushes, worldVisibility: !!pvs })
  if (doors) for (const [index,door] of doors.models) built.setMovingBrushPose(index,door.pose.position,door.pose.matrix)
  if(travel)for(const model of travel.pressure.values())if(model.broken)built.setMovingBrushVisible(model.model,false)
  const meshes = built.root.children.filter(object => object instanceof THREE.Mesh)
  if (built.bounds.isEmpty() || meshes.length === 0) {
    built.dispose()
    throw new Error('No visible 3D faces were found in this map. The orthographic outline may still be useful.')
  }
  const counterStrike=isCounterStrikeBsp(name,bsp.entities)
  const spawns = readSpawns(bsp,counterStrike)
  const spawnTeams={ct:0,t:0,neutral:0}
  for(const spawn of spawns.slice(0,512))spawnTeams[spawn.team]++
  let collision: PreparedMap['collision'] = null
  let environment: ReturnType<typeof createBspMovementEnvironment> | null = null
  try { environment = createBspMovementEnvironment(bytes) }
  catch { /* The unexpanded point hull is optional, even in Fly. */ }
  try {
    collision = parseBspWalkCollision(bytes,bsp.entities,doors,travel,counterStrike)
    if (environment) Object.assign(collision,environment)
    for (const spawn of spawns.slice(0, 256)) {
      const floor = collision.spawnPoint(spawn.origin)
      if (floor) spawn.floor = floor as QuakePoint
    }
  } catch {
    // Collision is optional; unsupported hulls must not block Fly or the layout.
    collision = null
  }
  const stats: BspViewportStats = {
    hasDoorUseTargets: Boolean(doors?.hasUseTargets),
    hasDoorSounds: Boolean(doors && [...doors.models.values()].some(d=>d.sounds.move || d.sounds.stop)),
    meshes: meshes.length, triangles: 0, embedded: 0, external: 0, stock: 0, stockWadStatus, missing: [], spawnCount: spawns.length,
    spawnTeams,counterStrike,
    worldVisibilityAvailable: !!pvs,
    walkAvailable: !!collision && spawns.some(spawn => !!spawn.floor)
  }
  const counted = new Set<string>()
  for (const mesh of meshes) {
    stats.triangles += Math.floor((mesh.geometry.index?.count ?? 0) / 3)
    const name = mesh.name.toLowerCase()
    const texture = names.get(name)
    if (!texture || counted.has(name)) continue
    counted.add(name)
    if (texture.kind === 'missing') stats.missing.push(texture.label)
    else {
      stats[texture.kind]++
      if (texture.stock) stats.stock++
    }
  }
  const tracePickupPoint=environment&&collision
    ? (start:QuakePoint,end:QuakePoint)=>collision.tracePickupPoint(start,end,environment.tracePoint,environment.traceModelPoint)
    : environment?.tracePoint??null
  return { built, surfaceMaterials: new Map(meshes.map(mesh=>[mesh,mesh.material])), bsp, pvs, bytes, stats, spawns, collision, doors, travel, pointContents: environment?.pointContents ?? null, tracePoint: environment?.tracePoint ?? null,tracePickupPoint }
}

export function createBspViewport(canvas: HTMLCanvasElement, callbacks: ViewportOptions) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, stencil: true })
  renderer.setClearColor(0x121c27, 1)
  const scene = new THREE.Scene()
  const pointMarkers = createBspPointMarkerLayer(schedule)
  let onStaticActorsChanged: ((ids: readonly number[]) => void) | undefined
  const staticActors = createBspStaticActorLayer(ids=>{ onStaticActorsChanged?.(ids); schedule() })
  scene.add(staticActors.group)
  scene.add(pointMarkers.group)
  const entityScene = new THREE.Scene()
  const entityGroup = new THREE.Group()
  const spawnGroup = new THREE.Group()
  const bombGroup = new THREE.Group()
  const bombMaterials = createBombOutlineMaterials()
  const bombLegacyMaterial = new THREE.LineDashedMaterial({
    color:0xff9f3a, opacity:0.60, transparent:true, depthTest:true, depthWrite:false,
    dashSize:14, gapSize:7,
  })
  let bombLegacyGeometry: THREE.BufferGeometry | null = null
  let bombLegacyCount = 0
  let bombGeometry: ReturnType<typeof createBombOutline> | null = null
  let bombCount = 0
  const picker = new THREE.Raycaster()
  entityScene.add(entityGroup, spawnGroup, bombGroup)
  const spawnSides=['ct','t','neutral'] as const
  const spawnAppearance = Object.fromEntries(spawnSides.map(side => {
    const color=BSP_SPAWN_STYLES[side].color
    return [side,{
      visible:new THREE.LineBasicMaterial({color,depthWrite:false}),
      occluded:new THREE.LineBasicMaterial({color,opacity:.19,transparent:true,depthTest:false,depthWrite:false})
    }]
  })) as Record<SpawnTeam,{visible:THREE.LineBasicMaterial;occluded:THREE.LineBasicMaterial}>
  let spawnArrows = false
  let draftSpawns: Spawn[] | null = null
  let bakedWorldVisibility = true
  let activePvs:PvsView|null = null
  let visibilityMode:WorldVisibility['mode']|null = null
  const entityVisible = new THREE.LineBasicMaterial({ color:0xffe083, depthWrite:false })
  const entityOccluded = new THREE.LineBasicMaterial({
    color:0xffaa57, opacity:0.36, transparent:true, depthTest:false, depthWrite:false
  })
  let entityGeometry: THREE.BufferGeometry | null = null
  let entityLocation: BspEntityLocation | null = null
  let entityRef: BspEntityRef | null = null
  const camera = new THREE.PerspectiveCamera(63, 1, 0.25, 16_000)
  camera.rotation.order = 'YXZ'
  const orbitCamera = new THREE.OrthographicCamera(-1,1,1,-1,.25,16000)
  const orbitTarget = new THREE.Vector3()
  const orbitOffset = new THREE.Vector3()
  const orbitAngles = new THREE.Spherical()
  let orbitHeight = 96
  let orbitFitted = false
  const photoOrientation=new THREE.Quaternion()
  let photoProcessor: ReturnType<typeof createPhotoGrade> | null = null
  let photo = { enabled:false, clean:true, roll:0, aspect:0, fisheye:0, chromatic:0, glow:0, grade:neutralPhotoGrade, freeze:false }
  let photoTime=0
  let edgePass: ReturnType<typeof createMapAntialias> | null = null
  let antialias:MapAntialias = 'auto'
  let depthOfField: ReturnType<typeof createMapDepthOfField> | null = null
  let depthSettings = { enabled: false, offset: 0, range: 48, strength: 10, shape:'round' as MapBokehShape }
  const focusPoint = new THREE.Vector3()

  function viewDepth(view: THREE.Camera, point: THREE.Vector3) {
    return -focusPoint.copy(point).applyMatrix4(view.matrixWorldInverse).z
  }

  // The lens affects only the final image. Invert its lookup before casting
  // a focus or editor ray so the visible pixel and underlying world agree.
  function setPhotoPickRay(x:number,y:number,view:THREE.PerspectiveCamera|THREE.OrthographicCamera) {
    if(photo.enabled && photo.fisheye>0)
      [x,y]=photoLensUv(x,y,canvas.width,canvas.height,photo.fisheye)
    view.updateMatrixWorld(true)
    if(!photo.enabled || !photo.roll){
      picker.setFromCamera({x:x*2-1,y:1-y*2},view)
      return
    }
    const q=view.quaternion.clone()
    try {
      view.rotateZ(THREE.MathUtils.degToRad(photo.roll))
      view.updateMatrixWorld(true)
      picker.setFromCamera({x:x*2-1,y:1-y*2},view)
    } finally {view.quaternion.copy(q);view.updateMatrixWorld(true)}
  }

  function pickFocus(clientX: number, clientY: number): number | null {
    if (!prepared || lost || disposed) return null
    const rect = canvas.getBoundingClientRect()
    if (!rect.width || !rect.height) return null
    const x = (clientX - rect.left) / rect.width, y = (clientY - rect.top) / rect.height
    if (x < 0 || x > 1 || y < 0 || y > 1) return null
    const view = activeCamera()
    setPhotoPickRay(x,y,view)
    const hit = picker.intersectObject(prepared.built.root, true).find(({ object, point }) => {
      const distance = viewDepth(view, point)
      return object.visible && distance >= view.near && distance <= view.far
    })
    if (!hit) return null
    return Math.round(viewDepth(view, hit.point) - (view === orbitCamera ? viewDepth(view, orbitTarget) : 0))
  }
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
  scene.add(new THREE.HemisphereLight(0xdbf2ff, 0x9b8270, 2))
  const keyLight = new THREE.DirectionalLight(0xf4f8ff, 1.7)
  keyLight.position.set(-4, 8, 3)
  scene.add(keyLight)
  const solid = new THREE.MeshStandardMaterial({ color: 0x92a6b0, roughness: 0.84, flatShading: true, side: THREE.DoubleSide })
  const wireframe = new THREE.MeshBasicMaterial({ color: 0x83d7ea, wireframe: true, side: THREE.DoubleSide })
  const sphere = new THREE.Sphere(new THREE.Vector3(), 96)
  const direction = new THREE.Vector3()
  const right = new THREE.Vector3()
  const velocity = new THREE.Vector3()
  const touchFlyVelocity = new THREE.Vector3()
  const touchFlyTarget = new THREE.Vector3()
  const lookAt = new THREE.Vector3()
  const moves = new Set<BspMove>()
  let prepared: PreparedMap | null = null
  let previousBytes: Uint8Array | null = null
  let mode: BspViewMode = 'textured'
  let skyOverlay = false
  let stockSkyEnabled = true
  let localSky: BspLocalSky | undefined
  let activeMapSignal: AbortSignal | undefined
  let skyRequest: AbortController | null = null
  let sky: Skybox | null = null
  let spawnIndex = -1
  let navigation: BspNavigation = 'fly'
  let walker: ReturnType<typeof createBspWalker> | null = null
  let raf = 0
  let actorTimer = 0
  let actorOnScreen = true
  let lastFrame = 0
  let lastSize = ''
  let lastPosition = ''
  let boost = false
  let touchX = 0
  let touchY = 0
  let touchJump = false
  let touchJumpQueued = false
  let touchCrouch = false
  let flySpeed = 250
  let lost = false
  let disposed = false
  let ambient: MapAmbientOcclusion | null = null
  let ambientGeneration = 0

  function clearSky() {
    skyRequest?.abort()
    skyRequest = null
    if (sky) {
      scene.remove(sky.mesh)
      sky.dispose()
      sky = null
    }
    prepared?.built.setSkyMask(null)
    callbacks.skyChanged?.(null)
  }

  async function updateSky() {
    clearSky()
    const activeMap = prepared
    const parentSignal = activeMapSignal
    if (disposed || !activeMap?.built.hasSkySurfaces || !parentSignal || parentSignal.aborted ||
        !renderer.getContext().getContextAttributes()?.stencil) {
      schedule()
      return
    }
    const name = mapSkyName(activeMap.bsp.entities)
    if (!name) { schedule(); return }
    const source = mapSkyHasLocal(name,localSky) ? 'local' : 'stock'
    if (source==='stock' && !stockSkyEnabled) { schedule(); return }
    const request = new AbortController()
    skyRequest = request
    const signal = request.signal
    const cancelMap = () => request.abort()
    parentSignal.addEventListener('abort',cancelMap,{once:true})
    callbacks.skyChanged?.({sky:name,source,state:'loading'})
    try {
      const loaded = await loadMapStockSky(name,signal,localSky,stockSkyEnabled)
      if (disposed || signal.aborted || skyRequest !== request || prepared !== activeMap) {
        loaded?.dispose()
        return
      }
      if (!loaded) { callbacks.skyChanged?.({sky:name,source,state:'unavailable'}); return }
      sky = loaded
      sky.mesh.userData.mapBackground = true
      scene.add(sky.mesh)
      activeMap.built.setSkyMask(MAP_SKY_MASK)
      callbacks.skyChanged?.({sky:name,source,state:'loaded'})
      schedule()
    } catch {
      if (!disposed && !signal.aborted && skyRequest === request) callbacks.skyChanged?.({sky:name,source,state:'unavailable'})
    } finally { parentSignal.removeEventListener('abort',cancelMap) }
  }

  function activeCamera() { return navigation === 'orbit' ? orbitCamera : camera }

  function updateOrbitProjection(): void {
    const half = orbitHeight / 2
    orbitCamera.left = -half * camera.aspect
    orbitCamera.right = half * camera.aspect
    orbitCamera.top = half
    orbitCamera.bottom = -half
    orbitCamera.far = camera.far
    orbitCamera.updateProjectionMatrix()
  }

  function updateOrbitPose(): void {
    orbitCamera.position.copy(orbitTarget).add(orbitOffset.setFromSpherical(orbitAngles))
    orbitCamera.lookAt(orbitTarget)
  }

  function fitOrbit(center = sphere.center, radius = sphere.radius, resetAngle = true): void {
    orbitTarget.copy(center)
    if (resetAngle) orbitAngles.setFromVector3(HOME_DIRECTION)
    orbitAngles.radius = Math.max(sphere.radius,4) * 3
    orbitHeight = Math.max(radius,4) * 2.2 / Math.min(1,camera.aspect)
    orbitFitted = true
    updateOrbitProjection()
    updateOrbitPose()
  }

  function scaleOrbit(ratio: number): void {
    if (navigation !== 'orbit' || !Number.isFinite(ratio) || ratio <= 0) return
    orbitHeight = THREE.MathUtils.clamp(orbitHeight * ratio,4,Math.max(32,sphere.radius*16))
    updateOrbitProjection()
    schedule()
  }

  function panOrbit(x: number,y: number): void {
    if (navigation !== 'orbit' || !Number.isFinite(x) || !Number.isFinite(y)) return
    const worldPerPixel = orbitHeight / Math.max(1,canvas.clientHeight)
    right.set(1,0,0).applyQuaternion(orbitCamera.quaternion)
    direction.set(0,1,0).applyQuaternion(orbitCamera.quaternion)
    orbitTarget.addScaledVector(right,-x*worldPerPixel).addScaledVector(direction,y*worldPerPixel)
    updateOrbitPose()
    schedule()
  }

  function resize(): void {
    const width = canvas.clientWidth
    const height = canvas.clientHeight
    if (!width || !height) return
    const density = Math.min(window.devicePixelRatio || 1, 2, 2560 / width, 1600 / height)
    const size = [width, height, density].join(':')
    if (lastSize === size) return
    lastSize = size
    const oldAspect = camera.aspect
    camera.aspect = width / height
    camera.updateProjectionMatrix()
    orbitHeight *= Math.min(1,oldAspect) / Math.min(1,camera.aspect)
    updateOrbitProjection()
    renderer.setPixelRatio(density)
    renderer.setSize(width, height, false)
  }

  function schedule(): void {
    if (!raf && !disposed && !lost && !document.hidden)
      raf = requestAnimationFrame(draw)
  }

  function positionChanged(): void {
    const {position} = activeCamera()
    const at = threeToQuake(position.x, position.y, position.z).map(Math.round) as [number, number, number]
    const label = at.join(',')
    if (label === lastPosition) return
    lastPosition = label
    callbacks.position(at)
  }

  function travel(commands: Set<BspMove>, distance: number): void {
    if (navigation === 'orbit') {
      const x=Number(commands.has('left'))-Number(commands.has('right'))
      const y=Number(commands.has('forward'))-Number(commands.has('back'))
      if(x||y) panOrbit(x*distance,y*distance)
      if(commands.has('up')) scaleOrbit(Math.exp(-distance/140))
      if(commands.has('down')) scaleOrbit(Math.exp(distance/140))
      return
    }
    camera.getWorldDirection(direction)
    right.crossVectors(direction, UP).normalize()
    velocity.set(0, 0, 0)
    if (commands.has('forward')) velocity.add(direction)
    if (commands.has('back')) velocity.sub(direction)
    if (commands.has('left')) velocity.sub(right)
    if (commands.has('right')) velocity.add(right)
    if (commands.has('up')) velocity.add(UP)
    if (commands.has('down')) velocity.sub(UP)
    camera.position.addScaledVector(velocity.normalize(), distance)
  }

  function tickTouchFly(dt: number): void {
    camera.getWorldDirection(direction)
    right.crossVectors(direction, UP).normalize()
    touchFlyTarget.copy(direction).multiplyScalar(touchY)
      .addScaledVector(right,touchX)
      .addScaledVector(UP,Number(touchJump)-Number(touchCrouch))
    touchFlyTarget.clampLength(0,1).multiplyScalar(flySpeed)
    // Keep keyboard fly and GoldSrc walk physics unchanged. Ease only the
    // virtual stick toward its target speed and stop more quickly on release.
    const delta = velocity.copy(touchFlyTarget).sub(touchFlyVelocity)
    const maxDelta = dt * flySpeed / (touchFlyTarget.lengthSq() ? .35 : .18)
    touchFlyVelocity.add(delta.clampLength(0,maxDelta))
    camera.position.addScaledVector(touchFlyVelocity,dt)
  }

  function touchFlyActive(): boolean {
    return !!(touchX || touchY || touchJump || touchCrouch || touchFlyVelocity.lengthSq() > .001)
  }

  const doorAudio=createBspDoorAudio()
  function doorAudioPosition(index:number): number[] | null {
    const door=prepared?.doors?.models.get(index)
    if(!door)return null
    const center=rotateStudioDoorVector(door.pose.matrix,door.min.map((x:number,i:number)=>(x+door.max[i])/2))
    const [x,y,z]=door.pose.position.map((x:number,i:number)=>x+center[i])
    return [x,z,-y]
  }
  function unlockDoorAudio():void {
    if(navigation!=='walk'||document.hidden||!prepared?.stats.hasDoorSounds)return
    doorAudio.unlock([...prepared.doors!.models.values()].flatMap(d=>[d.sounds.move,d.sounds.stop]))
  }
  function tickWalk(dt: number): void {
    if (!walker || !prepared) return
    camera.getWorldDirection(direction)
    const [x, y, z] = threeToQuake(direction.x, direction.y, direction.z)
    const forward = THREE.MathUtils.clamp(Number(moves.has('forward')) - Number(moves.has('back')) + touchY,-1,1)
    const strafe = THREE.MathUtils.clamp(Number(moves.has('right')) - Number(moves.has('left')) + touchX,-1,1)
    walker.tick({
      yaw: Math.atan2(y, x),
      pitch: Math.atan2(-z, Math.hypot(x,y)),
      forward,
      strafe,
      jump: moves.has('up') || touchJump || touchJumpQueued,
      crouch: moves.has('down') || touchCrouch,
      run: !boost,
    }, dt)
    if(prepared.travel)for(const model of prepared.travel.takeHidden())prepared.built.setMovingBrushVisible(model,false)
    if (prepared.doors&&prepared.collision) {
      const { doors,collision,built }=prepared
      if (doors.advance(dt,walker.origin,walker.crouched,collision.touchDoors(walker.origin,walker.crouched),collision.doorBlocked,collision.triggerTouch))
        for (const [index,door] of doors.models) built.setMovingBrushPose(index,door.pose.position,door.pose.matrix)
    }
    touchJumpQueued = false
    const eye = walker.eye as QuakePoint
    const renderPosition = quakeToVector(...eye)
    if (renderPosition.y < prepared.built.bounds.min.y - 512) {
      // Unsealed scenes may have an open edge; don't leave the user falling forever.
      spawnIndex = -1
      jumpToSpawn()
      return
    }
    camera.position.copy(renderPosition)
    doorAudio.spatial(camera.position.toArray(),direction.toArray())
    const soundEvents=prepared.doors?.takeSoundEvents()??[]
    if(!document.hidden && canvas.clientWidth && canvas.clientHeight && actorOnScreen) {
      for(const event of soundEvents)doorAudio.event(event,()=>doorAudioPosition(event.index))
      doorAudio.update(doorAudioPosition)
    }
    const teleportedView=walker.takeTeleportView()
    if(teleportedView)camera.lookAt(lookAt.copy(renderPosition).add(anglesToForward(teleportedView[0],teleportedView[1])))
  }

  function cancelActorTimer(): void {
    if(actorTimer) window.clearTimeout(actorTimer)
    actorTimer=0
  }

  function draw(now: number): void {
    raf = 0
    cancelActorTimer()
    if (disposed || lost || !prepared || !canvas.clientWidth || !canvas.clientHeight) {
      lastFrame = 0
      return
    }
    resize()
    if (walker || moves.size || touchFlyActive()) {
      const dt = lastFrame ? Math.min((now - lastFrame) / 1000, 0.06) : 1 / 60
      if (walker) tickWalk(dt)
      else {
        if (moves.size) travel(moves, dt * flySpeed * (boost ? 3 : 1))
        if (touchFlyActive()) tickTouchFly(dt)
      }
      lastFrame = now
    } else lastFrame = 0
    positionChanged()
    const actorMotion=(!photo.enabled || !photo.freeze) && actorOnScreen && staticActors.advance(now,activeCamera())
    renderMapFrame(!photo.enabled || !photo.clean)
    const walkingInput = touchX || touchY || touchJumpQueued ||
      moves.has('forward') || moves.has('back') || moves.has('left') || moves.has('right')
    if ((walker ? walker.active || walkingInput || prepared.doors?.active() : moves.size || touchFlyActive()) ||
        (mode === 'textured' && prepared.built.hasLiquids && (!photo.enabled || !photo.freeze))) schedule()
    else {
      lastFrame=0
      if(actorMotion)actorTimer=window.setTimeout(schedule,26)
    }
  }

  function renderMapFrame(includeMarkers: boolean, resolutionScale=1): void {
    // GoldSrc positive roll tips its right vector down; Three's local Z
    // rotation has the opposite sign. Keep the movement camera unmodified.
    const view=activeCamera()
    const orientation=photoOrientation.copy(view.quaternion)
    try {
      if (walker && view===camera && !reducedMotion.matches)
        camera.rotation.z -= THREE.MathUtils.degToRad(walker.landingRoll)
      if (photo.enabled && photo.roll) view.rotateZ(THREE.MathUtils.degToRad(photo.roll))
      renderMapFrameWithCamera(includeMarkers,resolutionScale)
      if (photo.enabled && (photo.fisheye>0 || photo.chromatic>0 || photo.glow>0 || photoGradeActive(photo.grade))) {
        photoProcessor ??= createPhotoGrade(renderer)
        photoProcessor.render(photo.grade,photo.aspect,photo.fisheye,photo.chromatic,photo.glow)
      }
    } finally { view.quaternion.copy(orientation);view.updateMatrixWorld(true) }
  }

  function updateWorldVisibility(point:QuakePoint|null):void {
    if(!prepared)return
    const next=bakedWorldVisibility && point ? prepared.pvs?.from(point) ?? null : null
    const mode:WorldVisibility['mode']=!bakedWorldVisibility ? 'disabled' :
      !prepared.pvs ? 'unavailable' : next ? 'baked' : 'overview'
    if(next!==activePvs){
      activePvs=next
      prepared.built.setWorldFaceMask(next?.mask??null)
      rebuildSpawnArrows()
    } else if(mode===visibilityMode)return
    visibilityMode=mode
    callbacks.worldVisibilityChanged?.(next ?
      {mode,leaf:next.leaf,visibleFaces:next.visibleFaces,worldFaces:next.worldFaces} : {mode})
  }

  function renderMapFrameWithCamera(includeMarkers: boolean, resolutionScale:number): void {
    const camera=activeCamera()
    const markerVisibility = pointMarkers.group.visible
    if (!includeMarkers) pointMarkers.group.visible = false
    try {
      const worldPoint=threeToQuake(camera.position.x,camera.position.y,camera.position.z)
      updateWorldVisibility(navigation==='orbit' ? null : worldPoint)
      if (includeMarkers) pointMarkers.update(camera, canvas.clientHeight, activePvs?.contains)
      const contents = prepared?.pointContents?.(worldPoint)
      // Sky is a window for the playable world, not a solid lid for the
      // editor's far overview. The point hull (not a player-sized hull)
      // updates this decision as Fly crosses a wall or the sky shell.
      const canSeeSky = navigation !== 'orbit' && mode === 'textured' && (contents == null
        ? Boolean(prepared?.built.bounds.containsPoint(camera.position))
        : contents === -1 || (contents <= -3 && contents >= -5) || (contents <= -9 && contents >= -15))
      if (sky) {
        sky.mesh.position.copy(camera.position)
        sky.mesh.scale.setScalar(camera.far / 16_000)
        sky.mesh.visible = canSeeSky
      }
      prepared?.built.setSkyMask(sky?.mesh.visible ? MAP_SKY_MASK : null, canSeeSky && !sky)
      prepared?.built.setLiquidTime(photo.enabled && photo.freeze ? photoTime : performance.now() / 1000)
      const draw = (target: THREE.WebGLRenderTarget | null) => {
        if (ambient && mode !== 'wireframe') {
          try {
            ambient.drawBase(camera)
            prepared?.built.setLiquidsVisible(false)
            try { ambient.apply(camera, target) }
            finally { prepared?.built.setLiquidsVisible(true) }
          } catch {
            ambient.dispose()
            ambient = null
            renderer.render(scene, camera)
          }
        } else renderer.render(scene, camera)
      }
      if (depthSettings.enabled && depthSettings.strength > 0) {
        try {
          depthOfField ??= createMapDepthOfField(renderer)
          camera.updateMatrixWorld(true)
          const focus = depthSettings.offset + (camera === orbitCamera ? viewDepth(camera, orbitTarget) : 0)
          depthOfField.render(camera, focus, depthSettings.range, depthSettings.strength*resolutionScale, mode === 'wireframe', draw, Boolean(sky?.mesh.visible), depthSettings.shape)
        } catch {
          depthOfField?.dispose()
          depthOfField = null
          depthSettings.enabled = false
          draw(null)
        }
      } else draw(null)
      // Hardware MSAA only covers the default framebuffer, not the DoF
      // color/depth target. Smooth the final world silhouette before editor
      // outlines and before photo grain, preserving their intended sharpness.
      const postprocess = depthSettings.enabled && depthSettings.strength > 0
      const nativeAA = renderer.getContext().getContextAttributes()?.antialias === true
      const smooth = mode !== 'wireframe' && (antialias === 'fxaa' ||
        (antialias === 'auto' && (postprocess || !nativeAA)))
      if (smooth) {
        edgePass ??= createMapAntialias(renderer)
        edgePass.render()
      } else if(edgePass) { edgePass.dispose(); edgePass=null }
    } finally {
      pointMarkers.group.visible = markerVisibility
    }
    if (!includeMarkers) return
    if (entityGeometry || spawnGroup.children.length || (bombGroup.visible && (bombGeometry || bombLegacyGeometry))) {
      if (entityGeometry && entityLocation?.kind === 'point') {
        // Keep point marks identifiable when inspecting from different scales.
        entityGroup.quaternion.copy(camera.quaternion)
        const distance = Math.max(12, entityGroup.position.distanceTo(camera.position))
        const size = THREE.MathUtils.clamp((navigation === 'orbit' ? orbitHeight : distance) / Math.max(80, canvas.clientHeight) * 17, 0.6, 72)
        entityGroup.scale.setScalar(size)
      }
      renderer.autoClear = false
      renderer.render(entityScene, camera)
      renderer.autoClear = true
    }
  }

  async function setAmbientOcclusion(enabled: boolean): Promise<boolean> {
    const generation = ++ambientGeneration
    if (!enabled) {
      ambient?.dispose()
      ambient = null
      schedule()
      return false
    }
    if (ambient) return true
    try {
      const { createMapAmbientOcclusion } = await import('./map-ambient-occlusion.ts')
      if (disposed || generation !== ambientGeneration) return false
      ambient = createMapAmbientOcclusion(renderer, scene, camera)
      schedule()
      return true
    } catch {
      return false
    }
  }

  function captureMapPng({ includeMarkers = false, scale = 1 } = {}): Promise<Blob> {
    if (!prepared || lost || disposed || !canvas.clientWidth || !canvas.clientHeight)
      return Promise.reject(new Error('Open a visible 3D map to save a PNG.'))
    resize()
    if (photo.enabled && (photo.aspect>0 || scale>1)) {
      // Render at real higher resolution, not an upscaled screenshot. The
      // camera keeps the same projection; the crop matches composition guides.
      const density=renderer.getPixelRatio()
      const width=canvas.clientWidth,height=canvas.clientHeight
      const gl=renderer.getContext()
      const limit=Math.min(4096,gl.getParameter(gl.MAX_RENDERBUFFER_SIZE),gl.getParameter(gl.MAX_TEXTURE_SIZE))
      const nextDensity=Math.min(density*Math.max(1,Math.min(3,scale)),limit/width,limit/height,Math.sqrt(8_000_000/(width*height)))
      const output=document.createElement('canvas')
      try {
        renderer.setPixelRatio(nextDensity)
        renderer.setSize(width,height,false)
        renderMapFrame(includeMarkers,nextDensity/density)
        const crop=photoCrop(canvas.width,canvas.height,photo.aspect)
        output.width=crop.width;output.height=crop.height
        const context=output.getContext('2d')
        if(!context)throw new Error('Photo export needs a 2D canvas.')
        context.drawImage(canvas,crop.x,crop.y,crop.width,crop.height,0,0,crop.width,crop.height)
        return captureRenderedMapPng(output,()=>{})
      } finally {
        renderer.setPixelRatio(density)
        renderer.setSize(width,height,false)
        schedule()
      }
    }
    return captureRenderedMapPng(canvas, () => {
      try { renderMapFrame(includeMarkers) }
      finally { schedule() }
    })
  }

  function releaseKeys(): void {
    moves.clear()
    boost = false
    lastFrame = 0
  }

  function setMode(next: BspViewMode): void {
    mode = next
    staticActors.setMode(next)
    for (const [mesh, material] of prepared?.surfaceMaterials ?? []) {
      mesh.material = next === 'solid' ? solid : next === 'wireframe' ? wireframe : material
    }
    schedule()
  }

  function home(): void {
    if (!prepared) return
    if (navigation === 'walk') {
      spawnIndex = -1
      jumpToSpawn()
      return
    }
    resize()
    releaseKeys()
    resetTouch()
    if (navigation === 'orbit') {
      fitOrbit()
      spawnIndex=-1
      positionChanged()
      schedule()
      return
    }
    const halfY = THREE.MathUtils.degToRad(camera.fov) / 2
    const halfX = Math.atan(Math.tan(halfY) * camera.aspect)
    const distance = Math.max(sphere.radius, 4) * 1.10 / Math.sin(Math.min(halfX, halfY))
    camera.position.copy(sphere.center).addScaledVector(HOME_DIRECTION, distance)
    camera.lookAt(sphere.center)
    spawnIndex = -1
    positionChanged()
    schedule()
  }

  function jumpToSpawn(): number {
    if(navigation==='orbit')return -1
    const spawns = draftSpawns ?? prepared?.spawns
    if (!spawns?.length) return -1
    releaseKeys()
    for (let i = 0; i < spawns.length; i++) {
      spawnIndex = (spawnIndex + 1) % spawns.length
      if (navigation === 'fly' || spawns[spawnIndex].floor) break
    }
    const spawn = spawns[spawnIndex]
    if (navigation === 'walk') {
      if (!prepared?.collision || !spawn.floor) return -1
      prepared.travel?.resituate()
      walker = createBspWalker(prepared.collision, spawn.floor)
      camera.position.copy(quakeToVector(...walker.eye as QuakePoint))
    } else camera.position.copy(spawn.position)
    lookAt.copy(camera.position).add(spawn.direction)
    camera.lookAt(lookAt)
    positionChanged()
    schedule()
    return spawnIndex
  }

  function setEntityGeometry(geometry: THREE.BufferGeometry | null): void {
    entityGroup.clear()
    entityGeometry?.dispose()
    entityGeometry = geometry
    if (!geometry) return
    const ghost = new THREE.LineSegments(geometry, entityOccluded)
    const bright = new THREE.LineSegments(geometry, entityVisible)
    ghost.renderOrder = 0
    bright.renderOrder = 1
    entityGroup.add(ghost, bright)
  }

  function rebuildBombZones(): void {
    bombGroup.clear()
    bombGeometry?.dispose()
    bombLegacyGeometry?.dispose()
    bombLegacyGeometry = null
    bombLegacyCount=0
    bombGeometry = null
    bombCount = 0
    if (!prepared) return
    function edges(segments: number[]) {
      const points = new Float32Array(segments.length)
      for (let i=0;i<points.length;i+=3) {
        points[i]=segments[i]; points[i+1]=segments[i+2]; points[i+2]=-segments[i+1]
      }
      return new THREE.BufferGeometry().setAttribute('position',new THREE.BufferAttribute(points,3))
    }
    const legacy = bspLegacyBombSiteCircles(prepared.bsp)
    bombLegacyCount = legacy.count
    if (legacy.count) {
      bombLegacyGeometry=edges(legacy.segments)
      const circles=new THREE.LineSegments(bombLegacyGeometry,bombLegacyMaterial)
      circles.computeLineDistances()
      circles.renderOrder=-2
      bombGroup.add(circles)
    }
    const {count,segments} = bspBombZoneOutlines(prepared.bsp, prepared.bytes)
    if (!count) return
    bombCount = count
    bombGeometry = createBombOutline(segments, bombMaterials)
    bombGroup.add(...bombGeometry.objects)
  }

  function pickMarker(clientX: number, clientY: number): BspPointMarker | null {
    if (!prepared || lost || disposed) return null
    const rect=canvas.getBoundingClientRect()
    if (!rect.width || !rect.height) return null
    const x=(clientX-rect.left)/rect.width
    const y=(clientY-rect.top)/rect.height
    if (x<0 || x>1 || y<0 || y>1) return null
    const camera=activeCamera()
    setPhotoPickRay(x,y,camera)
    const {origin}=picker.ray
    const start=threeToQuake(origin.x,origin.y,origin.z)
    return pointMarkers.pick(picker,point=>{
      const hit=prepared?.tracePoint?.(start,threeToQuake(point.x,point.y,point.z))
      // Outside the hull (far overview), let markers remain inspectable.
      return !hit || hit.stuck || hit.fraction>=0.997
    })
  }

  function selectEntity(value: BspEntityRef | null): BspEntityLocation | null {
    entityRef = value
    const location = prepared && value
      ? locateBspEntity(prepared.bsp, prepared.bytes, value) as EntityShape | null
      : null
    if (!location) {
      entityLocation = null
      setEntityGeometry(null)
      rebuildSpawnArrows()
      schedule()
      return null
    }

    entityGroup.position.copy(quakeToVector(...location.center))
    entityGroup.scale.setScalar(1)
    entityGroup.quaternion.identity()
    if (location.kind === 'point') {
      // Square with cardinal ticks, distinct from the map's own wireframe.
      const segments = [
        -0.75,-0.75,0, 0.75,-0.75,0, 0.75,-0.75,0, 0.75,0.75,0,
        0.75,0.75,0, -0.75,0.75,0, -0.75,0.75,0, -0.75,-0.75,0,
        -1.2,0,0, -0.75,0,0, 0.75,0,0, 1.2,0,0,
        0,-1.2,0, 0,-0.75,0, 0,0.75,0, 0,1.2,0
      ]
      setEntityGeometry(new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute(segments,3)))
      entityLocation = {kind: 'point', center: location.center}
    } else {
      const outline = 'outline' in location ? location.outline : null
      if (outline) {
        const points = new Float32Array(outline.length)
        const [x,y,z] = location.center
        for (let i=0;i<points.length;i+=3) {
          points[i]=outline[i]-x
          points[i+1]=outline[i+2]-z
          points[i+2]=y-outline[i+1]
        }
        setEntityGeometry(new THREE.BufferGeometry().setAttribute('position',new THREE.BufferAttribute(points,3)))
      } else {
        const size = location.max.map((v,k)=>Math.max(0.25,v-location.min[k]))
        const box = new THREE.BoxGeometry(size[0],size[2],size[1])
        setEntityGeometry(new THREE.EdgesGeometry(box))
        box.dispose()
      }
      entityLocation = {kind: 'brush', center: location.center, min:location.min, max:location.max}
    }
    rebuildSpawnArrows()
    schedule()
    return entityLocation
  }

  function clearSpawnArrows(): void {
    const geometries = new Set<THREE.BufferGeometry>(spawnGroup.children.map((object: THREE.Object3D) => (object as THREE.LineSegments).geometry))
    spawnGroup.clear()
    for (const geometry of geometries) geometry.dispose()
  }

  function rebuildSpawnArrows(): void {
    clearSpawnArrows()
    if (!spawnArrows || !prepared) return
    const ordinary: Record<SpawnTeam,number[]> = {ct:[],t:[],neutral:[]}, selected: number[] = []
    const selectedPoint = entityRef && isBspPlayerSpawn(entityRef.classname) && entityLocation?.kind==='point'
      ? entityLocation.center : null
    function addArrow(out: number[], origin: QuakePoint, angles: ReturnType<typeof readBspSpawnAngles>, length: number,team: SpawnTeam): void {
      const points = [...bspSpawnArrowLines(origin,angles,length),...bspSpawnTeamLines(origin,team)]
      for (let i=0;i<points.length;i+=3) out.push(points[i],points[i+2],-points[i+1])
    }
    for (const spawn of (draftSpawns??prepared.spawns).slice(0,512)) {
      if (selectedPoint?.every((v,k)=>v===spawn.origin[k])) continue
      if(activePvs && !activePvs.contains(spawn.origin))continue
      addArrow(ordinary[spawn.team],spawn.origin,spawn.angles,42,spawn.team)
    }
    if (selectedPoint && entityRef) {
      function property(name: string) {
        return [...(entityRef?.fields??[])].reverse().find(([key])=>key.toLowerCase()===name)?.[1]
      }
      addArrow(selected,selectedPoint,readBspSpawnAngles(property('angles'),property('angle')),54,
        bspSpawnTeam(entityRef.classname,prepared.stats.counterStrike))
    }
    function batch(points: number[], visible: THREE.LineBasicMaterial, occluded: THREE.LineBasicMaterial) {
      if (!points.length) return
      const geometry=new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute(points,3))
      const ghost=new THREE.LineSegments(geometry,occluded)
      const bright=new THREE.LineSegments(geometry,visible)
      ghost.renderOrder=-2
      bright.renderOrder=-1
      spawnGroup.add(ghost,bright)
    }
    for (const side of spawnSides) batch(ordinary[side],spawnAppearance[side].visible,spawnAppearance[side].occluded)
    batch(selected,entityVisible,entityOccluded)
  }

  function setDraftSpawns(rows: readonly BspEntityRef[] | null): void {
    draftSpawns = rows && prepared ? rows.slice(0,512).flatMap(row => {
      if (!row.origin || row.origin.length!==3 || !row.origin.every(n=>Number.isFinite(n)&&Math.abs(n)<=1e8)) return []
      const fields=new Map(row.fields as readonly (readonly [string,string])[])
      const spawn=spawnRecord([...row.origin] as QuakePoint,row.classname,readBspSpawnAngles(fields.get('angles'),fields.get('angle')),
        prepared!.stats.counterStrike)
      const floor=prepared?.collision?.spawnPoint(spawn.origin)
      if (floor) spawn.floor=floor as QuakePoint
      return [spawn]
    }) : null
    spawnIndex=-1
    rebuildSpawnArrows()
    schedule()
  }

  function pickSpawnFloor(clientX: number, clientY: number): QuakePoint | null {
    if (!prepared?.tracePoint || !prepared.collision || lost || disposed) return null
    const rect=canvas.getBoundingClientRect()
    if (!rect.width || !rect.height) return null
    const x=(clientX-rect.left)/rect.width,y=(clientY-rect.top)/rect.height
    if (x<0 || x>1 || y<0 || y>1) return null
    const camera=activeCamera()
    setPhotoPickRay(x,y,camera)
    const {origin,direction}=picker.ray, end=origin.clone().addScaledVector(direction,65536)
    const start=threeToQuake(origin.x,origin.y,origin.z), stop=threeToQuake(end.x,end.y,end.z)
    const hit=prepared.tracePoint(start,stop)
    if (!hit || hit.stuck || !hit.normal || hit.normal[2]<.7 || hit.fraction<0 || hit.fraction>=1) return null
    const point=start.map((value,i)=>value+(stop[i]-value)*hit.fraction) as QuakePoint
    point[2]+=36.5
    const grounded=prepared.collision.spawnPoint(point)
    if (!grounded || Math.abs(grounded[2]-point[2])>12) return null
    return grounded.map(n=>Math.round(n*100)/100) as QuakePoint
  }

  function setSpawnArrows(enabled: boolean): void {
    if (spawnArrows===enabled) return
    spawnArrows=enabled
    rebuildSpawnArrows()
    schedule()
  }

  function focusEntity(): boolean {
    if (!entityLocation || navigation === 'walk' || lost) return false
    releaseKeys()
    resize()
    const actorBounds = entityRef?.index === undefined ? null : staticActors.boundsFor(entityRef.index)
    const actorSphere = actorBounds?.getBoundingSphere(new THREE.Sphere())
    const center = actorSphere?.center ?? quakeToVector(...entityLocation.center)
    const selection = entityLocation
    const radius = actorSphere?.radius ?? (selection.kind==='brush'
      ? Math.hypot(...selection.max.map((v,k)=>v-selection.min[k]))/2
      : 16)
    if(navigation==='orbit'){ fitOrbit(center,radius*1.12,false); schedule(); return true }
    const halfY = THREE.MathUtils.degToRad(camera.fov) / 2
    const halfX = Math.atan(Math.tan(halfY)*camera.aspect)
    const distance = Math.max(radius,8) * 1.22 / Math.sin(Math.min(halfX,halfY))
    const outward = camera.position.clone().sub(center)
    if (outward.lengthSq()<1e-4) outward.copy(HOME_DIRECTION)
    camera.position.copy(center).addScaledVector(outward.normalize(),distance)
    camera.lookAt(center)
    spawnIndex = -1
    positionChanged()
    schedule()
    return true
  }

  function setTouchAxis(x: number, y: number): void {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return
    const scale=Math.max(1,Math.hypot(x,y))
    touchX=x/scale
    touchY=y/scale
    schedule()
  }

  function setTouchAction(name: 'jump' | 'crouch', pressed: boolean): void {
    if (name==='jump') {
      if (navigation === 'walk' && pressed && !touchJump) touchJumpQueued=true
      touchJump=pressed
    } else touchCrouch=pressed
    schedule()
  }

  function resetTouch(): void {
    touchFlyVelocity.set(0,0,0)
    touchX=touchY=0
    touchJump=touchJumpQueued=touchCrouch=false
    schedule()
  }

  function walkHere(): 'ready' | 'blocked' | 'unavailable' {
    if (navigation !== 'fly' || lost || !prepared?.collision || !prepared.stats.walkAvailable) return 'unavailable'
    const eye = threeToQuake(camera.position.x,camera.position.y,camera.position.z)
    const origin = bspWalkOriginAtEye(prepared.collision,eye)
    if (!origin) return 'blocked'

    // No floor trace, entry impulse, lookAt() or spawn cycle. The first
    // normal PM step takes over from this exact eye pose at zero velocity.
    releaseKeys()
    resetTouch()
    prepared.travel?.resituate()
    walker = createBspWalker(prepared.collision,origin)
    navigation = 'walk'
    spawnIndex = -1
    positionChanged()
    schedule()
    return 'ready'
  }

  function setNavigation(value: BspNavigation): boolean {
    if (value === navigation) return true
    if (value === 'walk' && !prepared?.stats.walkAvailable) return false
    releaseKeys()
    navigation = value
    if(value!=='walk')doorAudio.silence()
    resetTouch()
    walker = null
    if (value === 'orbit' && !orbitFitted) { resize(); fitOrbit() }
    if (value === 'walk') {
      spawnIndex = -1
      jumpToSpawn()
    }
    schedule()
    return true
  }

  function setMove(command: BspMove, pressed: boolean): void {
    if (pressed) moves.add(command)
    else moves.delete(command)
    schedule()
  }

  function look(x: number, y: number): void {
    if (!prepared || lost) return
    if (navigation==='orbit') {
      orbitAngles.theta -= x*.006
      orbitAngles.phi = THREE.MathUtils.clamp(orbitAngles.phi - y*.006,.025,Math.PI-.025)
      updateOrbitPose()
      schedule()
      return
    }
    camera.rotation.y -= x * 0.004
    camera.rotation.x = THREE.MathUtils.clamp(camera.rotation.x - y * 0.004, -PI_LIMIT, PI_LIMIT)
    camera.rotation.z = 0
    schedule()
  }

  function step(command: BspMove, amount = 1): void {
    if (!prepared || lost) return
    if (walker) {
      // Preserve button-based navigation on devices without WASD; the keyboard
      // path supports a continuous crouch by holding the Down command.
      const current = new Set(moves)
      moves.add(command)
      tickWalk(0.06)
      moves.clear()
      for (const move of current) moves.add(move)
    } else travel(new Set([command]), flySpeed * 0.12 * amount)
    positionChanged()
    schedule()
  }

  function contextLost(event: Event): void {
    event.preventDefault()
    lost = true
    doorAudio.silence()
    cancelActorTimer()
    staticActors.suspendAnimation()
    releaseKeys()
    if (raf) cancelAnimationFrame(raf)
    raf = 0
    callbacks.contextChanged(true)
  }
  function contextRestored(): void {
    lost = false
    lastSize = ''
    callbacks.contextChanged(false)
    schedule()
  }
  function visibilityChanged(): void {
    if (document.hidden) {
      doorAudio.silence()
      releaseKeys()
      cancelActorTimer()
      staticActors.suspendAnimation()
    } else schedule()
  }

  const actorObserver=typeof IntersectionObserver==='function'
    ? new IntersectionObserver(([entry])=>{
      actorOnScreen=Boolean(entry?.isIntersecting)
      if(actorOnScreen)schedule()
      else { doorAudio.silence(); cancelActorTimer(); staticActors.suspendAnimation() }
    })
    : null
  actorObserver?.observe(canvas)
  const observer = new ResizeObserver(schedule)
  observer.observe(canvas)
  canvas.addEventListener('webglcontextlost', contextLost)
  canvas.addEventListener('webglcontextrestored', contextRestored)
  document.addEventListener('visibilitychange', visibilityChanged)

  return {
    async load(bytes: Uint8Array, filename: string, wads: readonly File[], signal: AbortSignal, stockWad?: BspStockWadSource, selectedSky?:BspLocalSky): Promise<BspViewportStats> {
      clearSky()
      if(previousBytes!==bytes)doorAudio.resetMap()
      const next = await prepareMap(bytes, filename, wads, signal, stockWad, previousBytes===bytes?prepared?.doors:undefined, previousBytes===bytes?prepared?.travel:undefined)
      if (disposed || signal.aborted) {
        next.built.dispose()
        throw new DOMException('The map view changed.', 'AbortError')
      }
      if (prepared) {
        scene.remove(prepared.built.root)
        prepared.built.dispose()
      }
      prepared = next
      activePvs = null
      visibilityMode = null
      if (previousBytes !== bytes) rebuildBombZones()
      localSky = selectedSky
      activeMapSignal = signal
      next.built.setSkyOverlay(skyOverlay)
      selectEntity(previousBytes === bytes ? entityRef : null)
      scene.add(next.built.root)
      next.built.bounds.getBoundingSphere(sphere)
      camera.far = Math.max(2048, sphere.radius * 48)
      camera.updateProjectionMatrix()
      if (previousBytes !== bytes) {
        orbitFitted = false
        if(navigation==='orbit') navigation='fly'
        staticActors.clear()
        void pointMarkers.setRows([])
        releaseKeys()
        walker = null
        if (!next.stats.walkAvailable) navigation = 'fly'
        home()
      }
      previousBytes = bytes
      setMode(mode)
      void updateSky()
      return next.stats
    },
    setMode,
    setStockSky(enabled: boolean) {
      if (stockSkyEnabled === enabled) return
      stockSkyEnabled = enabled
      void updateSky()
    },
    setNavigation,
    unlockDoorAudio,
    setDoorSoundReader:doorAudio.setReader,
    setDoorSoundsEnabled:doorAudio.setEnabled,
    walkHere,
    scaleOrbit, panOrbit,
    setFov(value:number) {
      if(!Number.isFinite(value))return
      camera.fov=THREE.MathUtils.clamp(value,25,100)
      camera.updateProjectionMatrix()
      schedule()
    },
    setAmbientOcclusion,
    setAntialias(value:MapAntialias) {
      antialias=value
      schedule()
    },
    setPhotoMode(settings:typeof photo) {
      if(settings.enabled && settings.freeze && (!photo.enabled || !photo.freeze)) photoTime=performance.now()/1000
      photo={...settings,grade:{...settings.grade},fisheye:clampFisheye(settings.fisheye),chromatic:clampFisheye(settings.chromatic),glow:clampFisheye(settings.glow),roll:THREE.MathUtils.clamp(settings.roll,-180,180)}
      if(!photo.enabled || !(photo.fisheye>0 || photo.chromatic>0 || photo.glow>0 || photoGradeActive(photo.grade))){photoProcessor?.dispose();photoProcessor=null}
      schedule()
    },
    setDepthOfField(enabled: boolean, offset: number, range: number, strength: number, shape:MapBokehShape='round') {
      depthSettings = {
        enabled, shape,
        offset: Number.isFinite(offset) ? THREE.MathUtils.clamp(offset, -65536, 65536) : 0,
        range: Number.isFinite(range) ? THREE.MathUtils.clamp(range, 1, 4096) : 48,
        strength: Number.isFinite(strength) ? THREE.MathUtils.clamp(strength, 0, 18) : 10,
      }
      if (!enabled) { depthOfField?.dispose(); depthOfField = null }
      schedule()
    },
    pickFocus,
    captureMapPng,
    useDoor() {
      if (!walker||!prepared?.doors) return false
      camera.getWorldDirection(direction)
      const visible=(from: number[],to: number[])=>{
        const hit=prepared?.tracePoint?.(from,to)
        return !hit?.stuck&&(hit?.fraction??1)>=.98
      }
      const used=prepared.doors.use(walker.origin,walker.eye,threeToQuake(direction.x,direction.y,direction.z),visible)
      if (used) schedule()
      return used
    },
    setTouchAxis,
    setTouchAction,
    resetTouch,
    selectEntity,
    setSpawnArrows,
    setDraftSpawns,
    pickSpawnFloor,
    setBakedWorldVisibility(enabled:boolean) { bakedWorldVisibility=enabled; schedule() },
    pickMarker,
    bombZoneCounts: () => ({brush:bombCount,legacy:bombLegacyCount}),
    setBombZones(value: boolean) { bombGroup.visible=value; schedule() },
    setActorAnimation(enabled:boolean) { staticActors.setAnimationEnabled(enabled); cancelActorTimer(); schedule() },
    setStaticActors(rows: readonly BspStaticActor[], read: BspActorAssetReader | undefined,
      onChange: (ids: readonly number[]) => void) {
      onStaticActorsChanged = onChange
      return staticActors.setRows(rows, read,{
        tracePoint:prepared?.tracePoint ?? undefined,
        tracePickupPoint:prepared?.tracePickupPoint ?? undefined,
        hostageRestHeight:prepared?.collision?.hostageRestHeight,
        sampleLight:prepared?.built.sampleLight,
      })
    },
    setPointMarkers(rows: readonly BspPointMarker[], localSprites: readonly BspPointSpriteSelection[] = []) {
      return pointMarkers.setRows(rows, localSprites)
    },
    focusEntity,
    setAppearance(gamma: number, brightness: number, smooth: boolean, lighting: MapLightingView, profile: MapLightingProfile) {
      prepared?.built.setLightingProfile(profile)
      prepared?.built.setDisplayGamma(gamma)
      prepared?.built.setBrightness(brightness)
      prepared?.built.setTextureSmoothing(smooth)
      prepared?.built.setLightingView(lighting)
      schedule()
    },
    setSkyOverlay(visible: boolean) {
      skyOverlay = visible
      prepared?.built.setSkyOverlay(visible)
      schedule()
    },
    setMove,
    setBoost(value: boolean) { boost = value },
    setFlySpeed(unitsPerSecond: number) {
      if (Number.isFinite(unitsPerSecond)) flySpeed = THREE.MathUtils.clamp(unitsPerSecond,40,1200)
    },
    look,
    step,
    home,
    jumpToSpawn,
    releaseKeys,
    dispose(): void {
      disposed = true
      depthOfField?.dispose()
      photoProcessor?.dispose()
      edgePass?.dispose()
      doorAudio.dispose()
      cancelActorTimer()
      clearSky()
      activeMapSignal = undefined
      ambientGeneration++
      ambient?.dispose()
      ambient = null
      if (raf) cancelAnimationFrame(raf)
      raf = 0
      observer.disconnect()
      actorObserver?.disconnect()
      document.removeEventListener('visibilitychange', visibilityChanged)
      canvas.removeEventListener('webglcontextlost', contextLost)
      canvas.removeEventListener('webglcontextrestored', contextRestored)
      if (prepared) {
        scene.remove(prepared.built.root)
        prepared.built.dispose()
      }
      prepared = null
      previousBytes = null
      entityRef = null
      entityLocation = null
      setEntityGeometry(null)
      clearSpawnArrows()
      rebuildBombZones()
      bombLegacyMaterial.dispose()
      bombMaterials.dispose()
      onStaticActorsChanged = undefined
      staticActors.dispose()
      pointMarkers.dispose()
      for (const {visible,occluded} of Object.values(spawnAppearance)){visible.dispose();occluded.dispose()}
      entityVisible.dispose()
      entityOccluded.dispose()
      solid.dispose()
      wireframe.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
    }
  }
}
