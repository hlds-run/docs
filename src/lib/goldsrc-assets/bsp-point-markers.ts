import * as THREE from 'three'
import { quakeToVector } from '../../vendor/cs-viewer/render/coords.ts'
import { isBspPlayerSpawn } from './studio-bsp.mjs'
import { parseStudioSprite, spriteFrameRgba } from './studio-sprite.mjs'
import { BSP_SPAWN_STYLES } from './studio-bsp-spawn-teams.mjs'

export type BspPointMarker = {
  entityIndex?: number
  origin: readonly number[]
  classname: string
  label?: string | null
  sprite?: string | null
  spawnTeam?: 'ct' | 't'
}

type Glyph = 'light' | 'spawn' | 'spawn-ct' | 'spawn-t' | 'ambient' | 'point'
const MAX_ROWS = 192
const MAX_FILE_INDEX = 128
const MAX_UNIQUE_SPRITES = 16
const MAX_FILE_BYTES = 2 * 1024 * 1024
const MAX_TOTAL_READ_BYTES = 12 * 1024 * 1024
const MAX_SPRITE_EDGE = 256
const SIZE = 24
const rgb=(hex:string)=>hex.slice(1).match(/.{2}/g)!.map(value=>Number.parseInt(value,16))
const accents = {
  light: [255, 215, 106], spawn: [111, 240, 218],
  ambient: [230, 169, 253], point: [155, 201, 255],
  'spawn-ct':rgb(BSP_SPAWN_STYLES.ct.color),'spawn-t':rgb(BSP_SPAWN_STYLES.t.color)
}

/** Asset hints are relative local names, never URLs, decoding or traversal. */
export function safePointSpritePath(value: string): string | null {
  if (typeof value !== 'string' || value.length > 240) return null
  const path = value.trim().replace(/\\/g, '/').toLowerCase()
  if (!path.endsWith('.spr')) return null
  const parts = path.split('/')
  if (!parts.every(part => /^[a-z0-9_][a-z0-9_. +~-]{0,80}$/.test(part))) return null
  return path
}

export type BspPointSpriteSelection = File | { file: File; path: string }
export function createLocalPointSpriteResolver(files: readonly BspPointSpriteSelection[]): (hint: string) => File | null {
  const byRelative = new Map<string, Set<File>>()
  const byName = new Map<string, Set<File>>()
  function index(map: Map<string, Set<File>>, key: string, file: File): void {
    let list = map.get(key)
    if (!list) map.set(key, list = new Set())
    list.add(file)
  }
  for (const selection of files.slice(0, MAX_FILE_INDEX)) {
    const file = 'file' in selection ? selection.file : selection
    if (file.size < 42 || file.size > MAX_FILE_BYTES) continue
    const name = safePointSpritePath(file.name)
    if (!name || name.includes('/')) continue
    const raw = 'file' in selection ? selection.path : file.webkitRelativePath
    const path = raw ? safePointSpritePath(raw) : null
    if (!path) {
      index(byName, name, file)
      continue
    }
    index(byRelative, path, file)
    const parts = path.split('/')
    const spriteDir = parts.lastIndexOf('sprites')
    if (spriteDir >= 0) index(byRelative, parts.slice(spriteDir).join('/'), file)
  }
  return (value: string): File | null => {
    const hint = safePointSpritePath(value)
    if (!hint) return null
    const matches = byRelative.get(hint) ?? byName.get(hint.split('/').at(-1)!)
    return matches?.size === 1 ? matches.values().next().value ?? null : null
  }
}

function glyphClass(value: string): Glyph {
  const classname = value.toLowerCase()
  if (isBspPlayerSpawn(classname)) return 'spawn'
  if (classname === 'light' || classname.startsWith('light_')) return 'light'
  if (classname.startsWith('ambient_') || classname === 'env_sound' || classname === 'speaker') return 'ambient'
  return 'point'
}

function glyphImage(glyph: Glyph): Uint8Array {
  const rgba = new Uint8Array(SIZE * SIZE * 4)
  const color = accents[glyph]
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const dx = x - 11.5, dy = y - 11.5, ax = Math.abs(dx), ay = Math.abs(dy)
    const distance = Math.hypot(dx, dy)
    const shell = glyph==='spawn-ct' ? Math.max(ax,ay)*1.2 : glyph==='spawn-t' ? (ax+ay)*.97 : distance
    if (shell > 11.25) continue
    let visible: boolean
    if (glyph === 'light') {
      visible = distance <= 3.4 || (distance >= 5 && distance <= 7.5 && (Math.min(ax, ay) < 1 || Math.abs(ax - ay) < 1))
    } else if (glyph === 'spawn' || glyph === 'spawn-ct' || glyph === 'spawn-t') {
      visible = (dy >= -6 && dy < 2 && ax <= 1 + (dy + 6) * 0.67) || (dy >= 2 && dy < 6.5 && ax < 2.2)
    } else if (glyph === 'ambient') {
      visible = (dx >= -6 && dx <= -2 && ay < 2.8) || (dx > -2 && dx < 1 && ay < 5 - ax * 0.7)
        || (dx > 1 && ay <= 6 && (Math.abs(Math.hypot(dx, dy) - 4.5) <= 0.8 || Math.abs(Math.hypot(dx, dy) - 7) <= 0.8))
    } else {
      visible = ax + ay <= 6.5 && (ax + ay >= 4.3 || distance < 1.4)
    }
    const offset = (y * SIZE + x) * 4
    rgba.set(visible || shell > 9.65 ? color : [18, 30, 45], offset)
    rgba[offset + 3] = 255
  }
  return rgba
}

function markerTexture(rgba: Uint8Array | Uint8ClampedArray, width: number, height: number): THREE.DataTexture {
  // DataTexture defaults to bottom-up upload; SPR decoder and glyphs are top-first.
  const texture = new THREE.DataTexture(rgba, width, height, THREE.RGBAFormat)
  texture.flipY = true
  texture.colorSpace = THREE.SRGBColorSpace
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearFilter
  texture.needsUpdate = true
  return texture
}

function markerMaterial(texture: THREE.Texture, additive = false): THREE.SpriteMaterial {
  return new THREE.SpriteMaterial({
    map: texture, transparent: true, depthTest: true, depthWrite: false,
    alphaTest: 0.06, toneMapped: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending
  })
}

/** Includes a self-authored fallback; only file-backed hints can replace it. */
export function createBspPointMarkerLayer(onChange: () => void) {
  const group = new THREE.Group()
  group.name = 'Point entities'
  const fallback = new Map<Glyph, THREE.SpriteMaterial>()
  const localMaterials: THREE.SpriteMaterial[] = []
  const rowsByObject = new Map<THREE.Object3D, BspPointMarker>()
  const aspects = new Map<THREE.Sprite, number>()
  let lastVisibility: ((point:readonly number[])=>boolean)|undefined
  let generation = 0
  let disposed = false

  function clear(): void {
    generation++
    lastVisibility=undefined
    group.clear()
    aspects.clear()
    rowsByObject.clear()
    for (const material of localMaterials.splice(0)) {
      material.map?.dispose()
      material.dispose()
    }
  }

  async function setRows(rows: readonly BspPointMarker[], localSprites: readonly BspPointSpriteSelection[] = []): Promise<void> {
    if (disposed) return
    clear()
    const token = generation
    const resolve = createLocalPointSpriteResolver(localSprites)
    const pending = new Map<File, THREE.Sprite[]>()
    let bytes = 0
    // Also cap scans: incoming BSP metadata can be arbitrarily large.
    for (const row of rows.slice(0, MAX_ROWS * 4)) {
      if (group.children.length >= MAX_ROWS) break
      if (!row?.origin || row.origin.length !== 3 || !row.origin.every(n => Number.isFinite(n) && Math.abs(n) <= 1e8)
        || typeof row.classname !== 'string' || !row.classname.trim() || row.classname.length > 128) continue
      const glyph = row.spawnTeam==='ct' ? 'spawn-ct' : row.spawnTeam==='t' ? 'spawn-t' : glyphClass(row.classname)
      let material = fallback.get(glyph)
      if (!material) {
        material = markerMaterial(markerTexture(glyphImage(glyph), SIZE, SIZE))
        fallback.set(glyph, material)
      }
      const object = new THREE.Sprite(material)
      const [x, y, z] = row.origin
      quakeToVector(x, y, z, object.position)
      object.name = row.classname
      group.add(object)
      aspects.set(object, 1)
      rowsByObject.set(object,row)
      const file = row.sprite && resolve(row.sprite)
      if (!file) continue
      const existing = pending.get(file)
      if (existing) existing.push(object)
      else if (pending.size < MAX_UNIQUE_SPRITES && bytes + file.size <= MAX_TOTAL_READ_BYTES) {
        bytes += file.size
        pending.set(file, [object])
      }
    }
    onChange()
    for (const [file, objects] of pending) {
      // Read sequentially, and stop stale generations before parsing or
      // uploading a GPU texture after a map/selection change.
      if (disposed || generation !== token) break
      try {
        const data = await file.arrayBuffer()
        if (disposed || generation !== token) break
        if (data.byteLength < 42 || data.byteLength > MAX_FILE_BYTES) continue
        const sprite = parseStudioSprite(data)
        const frame = sprite.slots[0]?.frames[0]
        if (!frame || Math.max(frame.width, frame.height) > MAX_SPRITE_EDGE) continue
        const material = markerMaterial(
          markerTexture(spriteFrameRgba(sprite, frame), frame.width, frame.height), sprite.textureFormat === 1
        )
        localMaterials.push(material)
        for (const object of objects) {
          object.material = material
          aspects.set(object, frame.width / frame.height)
        }
        onChange()
      } catch {
        // Malformed/unsupported local sprites don't erase the point marker.
      }
    }
  }

  function update(camera: THREE.PerspectiveCamera | THREE.OrthographicCamera, viewportHeight: number, visible?: (point:readonly number[])=>boolean): void {
    if (!aspects.size) return
    const orthographic=camera instanceof THREE.OrthographicCamera
    const projection = (orthographic ? (camera.top-camera.bottom)/camera.zoom : 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) / Math.max(100, viewportHeight)
    if(lastVisibility!==visible) {
      lastVisibility=visible
      for(const [object,row] of rowsByObject)object.visible=!visible || visible(row.origin)
    }
    for (const [object, aspect] of aspects) {
      if(!object.visible)continue
      const distance = orthographic ? 1 : Math.max(8, object.position.distanceTo(camera.position))
      const size = THREE.MathUtils.clamp(distance * projection * 24, 0.5, 96)
      object.scale.set(size * Math.min(aspect, 1), size / Math.max(aspect, 1), 1)
    }
  }

  return {
    group, setRows, update,
    pick(ray: THREE.Raycaster, visible: (position: THREE.Vector3) => boolean): BspPointMarker | null {
      if (!group.visible) return null
      group.updateMatrixWorld(true)
      for (const hit of ray.intersectObjects(group.children, false)) {
        const row=rowsByObject.get(hit.object)
        const map=(hit.object as THREE.Sprite).material.map
        const data=map?.image?.data
        if (!hit.object.visible || !row || !map || !hit.uv || !data) continue
        const {width,height}=map.image
        const x=Math.min(width-1,Math.floor(hit.uv.x*width))
        const y=Math.min(height-1,Math.floor((1-hit.uv.y)*height))
        if (data[(y*width+x)*4+3]<16 || !visible(hit.point)) continue
        return row
      }
      return null
    },
    dispose() {
      disposed = true
      clear()
      for (const material of fallback.values()) {
        material.map?.dispose()
        material.dispose()
      }
      fallback.clear()
    }
  }
}
