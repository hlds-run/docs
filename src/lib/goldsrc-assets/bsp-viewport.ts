import * as THREE from 'three'
import { parseBsp, type Bsp } from '../../vendor/cs-viewer/bsp/parser.ts'
import { buildMapScene, type BuiltMap } from '../../vendor/cs-viewer/bsp/scene.ts'
import { fillExternalMapTextures } from '../../vendor/cs-viewer/local-assets/map-textures.ts'
import { LocalAssetSource, type AssetSource } from '../../vendor/cs-viewer/local-assets/source.ts'
import { anglesToForward, PLAYER_VIEW_HEIGHT, quakeToVector, threeToQuake } from '../../vendor/cs-viewer/render/coords.ts'
import { isBspPlayerSpawn } from './studio-bsp.mjs'

export type BspViewMode = 'textured' | 'solid' | 'wireframe'
export type BspMove = 'forward' | 'back' | 'left' | 'right' | 'up' | 'down'
export interface BspViewportStats {
  meshes: number
  triangles: number
  embedded: number
  external: number
  missing: string[]
  spawnCount: number
}

type Spawn = { position: THREE.Vector3; direction: THREE.Vector3 }
type ViewportOptions = {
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

function readSpawns(bsp: Bsp): Spawn[] {
  const spawns: Spawn[] = []
  for (const entity of bsp.entities) {
    if (!isBspPlayerSpawn(entity.classname ?? '')) continue
    const origin = entity.origin?.trim().split(/\s+/).map(Number) ?? []
    if (origin.length !== 3 || !origin.every(n => Number.isFinite(n) && Math.abs(n) <= 1e8)) continue
    const angles = entity.angles?.trim().split(/\s+/).map(Number)
    let pitch = 0
    let yaw = 0
    if (angles?.length === 3 && angles.every(Number.isFinite)) {
      ;[pitch, yaw] = angles
    } else {
      const angle = Number(entity.angle)
      if (angle === -1) pitch = -89
      else if (angle === -2) pitch = 89
      else if (Number.isFinite(angle)) yaw = angle
    }
    const [x, y, z] = origin
    spawns.push({
      position: quakeToVector(x, y, z + PLAYER_VIEW_HEIGHT),
      direction: anglesToForward(THREE.MathUtils.clamp(pitch, -89, 89), yaw % 360)
    })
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
  stats: BspViewportStats
  spawns: Spawn[]
}

/** Reuse the same local-only BSP/WAD decode and lightmapped geometry as 3D replay. */
async function prepareMap(bytes: Uint8Array, name: string, wads: readonly File[], signal: AbortSignal): Promise<PreparedMap> {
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
  await fillExternalMapTextures(bsp, name.replace(/\.bsp$/i, ''), source)
  isCancelled(signal)

  // An absent WAD is not absent geometry. Keep each texture's original name
  // so the shared renderer still omits invisible tool materials and sky faces.
  const names = new Map<string, { kind: 'embedded' | 'external' | 'missing'; label: string }>()
  for (const [index, texture] of bsp.textures.entries()) {
    const label = texture.name || 'Texture slot #' + index
    const kind = embedded[index] ? 'embedded' : texture.pixels ? 'external' : 'missing'
    names.set(label.toLowerCase(), { kind, label })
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

  const built = buildMapScene(bsp)
  const meshes = built.root.children.filter(object => object instanceof THREE.Mesh)
  if (built.bounds.isEmpty() || meshes.length === 0) {
    built.dispose()
    throw new Error('No visible 3D faces were found in this map. The orthographic outline may still be useful.')
  }
  const spawns = readSpawns(bsp)
  const stats: BspViewportStats = {
    meshes: meshes.length, triangles: 0, embedded: 0, external: 0, missing: [], spawnCount: spawns.length
  }
  const counted = new Set<string>()
  for (const mesh of meshes) {
    stats.triangles += Math.floor((mesh.geometry.index?.count ?? 0) / 3)
    const name = mesh.name.toLowerCase()
    const texture = names.get(name)
    if (!texture || counted.has(name)) continue
    counted.add(name)
    if (texture.kind === 'missing') stats.missing.push(texture.label)
    else stats[texture.kind]++
  }
  return { built, stats, spawns }
}

export function createBspViewport(canvas: HTMLCanvasElement, callbacks: ViewportOptions) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false })
  renderer.setClearColor(0x121c27, 1)
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(63, 1, 0.25, 16_000)
  camera.rotation.order = 'YXZ'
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
  const lookAt = new THREE.Vector3()
  const moves = new Set<BspMove>()
  let prepared: PreparedMap | null = null
  let previousBytes: Uint8Array | null = null
  let mode: BspViewMode = 'textured'
  let spawnIndex = -1
  let raf = 0
  let lastFrame = 0
  let lastSize = ''
  let lastPosition = ''
  let boost = false
  let lost = false
  let disposed = false

  function resize(): void {
    const width = canvas.clientWidth
    const height = canvas.clientHeight
    if (!width || !height) return
    const density = Math.min(window.devicePixelRatio || 1, 2, 2560 / width, 1600 / height)
    const size = [width, height, density].join(':')
    if (lastSize === size) return
    lastSize = size
    camera.aspect = width / height
    camera.updateProjectionMatrix()
    renderer.setPixelRatio(density)
    renderer.setSize(width, height, false)
  }

  function schedule(): void {
    if (!raf && !disposed && !lost && !document.hidden)
      raf = requestAnimationFrame(draw)
  }

  function positionChanged(): void {
    const at = threeToQuake(camera.position.x, camera.position.y, camera.position.z).map(Math.round) as [number, number, number]
    const label = at.join(',')
    if (label === lastPosition) return
    lastPosition = label
    callbacks.position(at)
  }

  function travel(commands: Set<BspMove>, distance: number): void {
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

  function speed(): number {
    return THREE.MathUtils.clamp(sphere.radius * 1.3, 140, 1100)
  }

  function draw(now: number): void {
    raf = 0
    if (disposed || lost || !prepared || !canvas.clientWidth || !canvas.clientHeight) {
      lastFrame = 0
      return
    }
    resize()
    if (moves.size) {
      const dt = lastFrame ? Math.min((now - lastFrame) / 1000, 0.06) : 1 / 60
      travel(moves, dt * speed() * (boost ? 3 : 1))
      lastFrame = now
    } else lastFrame = 0
    positionChanged()
    renderer.render(scene, camera)
    if (moves.size) schedule()
  }

  function releaseKeys(): void {
    moves.clear()
    boost = false
    lastFrame = 0
  }

  function setMode(next: BspViewMode): void {
    mode = next
    scene.overrideMaterial = next === 'solid' ? solid : next === 'wireframe' ? wireframe : null
    schedule()
  }

  function home(): void {
    if (!prepared) return
    resize()
    releaseKeys()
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
    const spawns = prepared?.spawns
    if (!spawns?.length) return -1
    releaseKeys()
    spawnIndex = (spawnIndex + 1) % spawns.length
    const spawn = spawns[spawnIndex]
    camera.position.copy(spawn.position)
    lookAt.copy(spawn.position).add(spawn.direction)
    camera.lookAt(lookAt)
    positionChanged()
    schedule()
    return spawnIndex
  }

  function setMove(command: BspMove, pressed: boolean): void {
    if (pressed) moves.add(command)
    else moves.delete(command)
    schedule()
  }

  function look(x: number, y: number): void {
    if (!prepared || lost) return
    camera.rotation.y -= x * 0.004
    camera.rotation.x = THREE.MathUtils.clamp(camera.rotation.x - y * 0.004, -PI_LIMIT, PI_LIMIT)
    camera.rotation.z = 0
    schedule()
  }

  function step(command: BspMove, amount = 1): void {
    if (!prepared || lost) return
    travel(new Set([command]), speed() * 0.2 * amount)
    positionChanged()
    schedule()
  }

  function contextLost(event: Event): void {
    event.preventDefault()
    lost = true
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
    if (document.hidden) releaseKeys()
    else schedule()
  }

  const observer = new ResizeObserver(schedule)
  observer.observe(canvas)
  canvas.addEventListener('webglcontextlost', contextLost)
  canvas.addEventListener('webglcontextrestored', contextRestored)
  document.addEventListener('visibilitychange', visibilityChanged)

  return {
    async load(bytes: Uint8Array, filename: string, wads: readonly File[], signal: AbortSignal): Promise<BspViewportStats> {
      const next = await prepareMap(bytes, filename, wads, signal)
      if (disposed || signal.aborted) {
        next.built.dispose()
        throw new DOMException('The map view changed.', 'AbortError')
      }
      if (prepared) {
        scene.remove(prepared.built.root)
        prepared.built.dispose()
      }
      prepared = next
      scene.add(next.built.root)
      next.built.bounds.getBoundingSphere(sphere)
      camera.far = Math.max(2048, sphere.radius * 48)
      camera.updateProjectionMatrix()
      if (previousBytes !== bytes) home()
      previousBytes = bytes
      setMode(mode)
      return next.stats
    },
    setMode,
    setMove,
    setBoost(value: boolean) { boost = value },
    look,
    step,
    home,
    jumpToSpawn,
    releaseKeys,
    dispose(): void {
      disposed = true
      if (raf) cancelAnimationFrame(raf)
      raf = 0
      observer.disconnect()
      document.removeEventListener('visibilitychange', visibilityChanged)
      canvas.removeEventListener('webglcontextlost', contextLost)
      canvas.removeEventListener('webglcontextrestored', contextRestored)
      if (prepared) {
        scene.remove(prepared.built.root)
        prepared.built.dispose()
      }
      prepared = null
      previousBytes = null
      solid.dispose()
      wireframe.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
    }
  }
}
