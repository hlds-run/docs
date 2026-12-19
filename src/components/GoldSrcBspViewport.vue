<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, useId, watch } from 'vue'
import GoldSrcViewportShell from './GoldSrcViewportShell.vue'
import GoldSrcStudioIconButton from './GoldSrcStudioIconButton.vue'
import GoldSrcViewportPopover from './GoldSrcViewportPopover.vue'
import type { BspMove, BspViewMode, BspViewportStats, createBspViewport } from '../lib/goldsrc-assets/bsp-viewport.ts'

const props = defineProps<{ bytes: Uint8Array; filename: string; wads: readonly File[] }>()
const canvas = ref<HTMLCanvasElement | null>(null)
const stats = shallowRef<BspViewportStats | null>(null)
const mode = ref<BspViewMode>('textured')
const coords = ref<[number, number, number]>([0, 0, 0])
const selectedSpawn = ref(-1)
const waiting = ref(true)
const contextLost = ref(false)
const error = ref('')
const display = ref<'inline'|'native'|'expanded'>('inline')
const detailsOpen = ref(false)
const instructions = 'Drag to look. Focus the view and use WASD or arrows to fly, Q/E to descend or rise, and Shift for speed. The camera can pass through geometry.'
function changeDisplay(next: typeof display.value): void {
  display.value = next
  detailsOpen.value = false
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
const modes = [['textured', 'Textured'], ['solid', 'Solid'], ['wireframe', 'Wireframe']] as const
const pad: readonly (readonly [BspMove, string, string])[] = [
  ['left', '←', 'Move left'], ['forward', '↑', 'Move forward'],
  ['back', '↓', 'Move backward'], ['right', '→', 'Move right'],
  ['down', '−', 'Move down'], ['up', '+', 'Move up'],
]
const keymap = new Map<string, BspMove>([
  ['KeyW', 'forward'], ['ArrowUp', 'forward'], ['KeyS', 'back'], ['ArrowDown', 'back'],
  ['KeyA', 'left'], ['ArrowLeft', 'left'], ['KeyD', 'right'], ['ArrowRight', 'right'],
  ['KeyQ', 'down'], ['KeyE', 'up'], ['Space', 'up'],
])
const pressed = new Set<string>()
let pointer: { id: number; x: number; y: number } | null = null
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
  waiting.value = true
  error.value = ''
  stats.value = null
  if (lastBytes !== props.bytes) selectedSpawn.value = -1
  lastBytes = props.bytes
  try {
    if (!viewport) {
      const { createBspViewport } = await import('../lib/goldsrc-assets/bsp-viewport.ts')
      if (disposed || controller.signal.aborted) return
      try {
        viewport = createBspViewport(target, {
          position: value => { coords.value = value },
          contextChanged: lost => { contextLost.value = lost },
        })
      } catch {
        throw new Error('3D needs WebGL 2. Use the orthographic outline in this browser.')
      }
    }
    const result = await viewport.load(props.bytes, props.filename, props.wads, controller.signal)
    if (disposed || controller.signal.aborted) return
    stats.value = result
    viewport.setMode(mode.value)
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
function keyDown(event: KeyboardEvent): void {
  if (event.ctrlKey || event.altKey || event.metaKey) return
  if (event.code === 'Home') {
    event.preventDefault()
    home()
    return
  }
  if (event.key === 'Shift') {
    viewport?.setBoost(true)
    return
  }
  const move = keymap.get(event.code)
  if (!move) return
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
function startLook(event: PointerEvent): void {
  if (event.button !== 0 || !event.isPrimary) return
  const target = event.currentTarget as HTMLCanvasElement
  target.focus({ preventScroll: true })
  pointer = { id: event.pointerId, x: event.clientX, y: event.clientY }
  target.setPointerCapture?.(event.pointerId)
}
function changeLook(event: PointerEvent): void {
  if (pointer?.id !== event.pointerId) return
  viewport?.look(event.clientX - pointer.x, event.clientY - pointer.y)
  pointer.x = event.clientX
  pointer.y = event.clientY
}
function endLook(event: PointerEvent): void {
  if (event.pointerId === pointer?.id) pointer = null
}
function dolly(event: WheelEvent): void {
  if (document.activeElement !== canvas.value || !event.deltaY) return
  event.preventDefault()
  viewport?.step(event.deltaY < 0 ? 'forward' : 'back', 0.6)
}

onMounted(() => {
  window.addEventListener('keyup', keyUp)
  window.addEventListener('blur', resetKeys)
  void load()
})
watch(() => [props.bytes, props.wads], () => { void load() }, { flush: 'post' })
onBeforeUnmount(() => {
  disposed = true
  open?.abort()
  window.removeEventListener('keyup', keyUp)
  window.removeEventListener('blur', resetKeys)
  viewport?.dispose()
  viewport = null
})
</script>

<template>
  <GoldSrcViewportShell label="Map 3D viewport" @display-change="changeDisplay">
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
      <GoldSrcStudioIconButton icon="fit" label="Fit 3D map" :disabled="!stats" @click="home" />
      <GoldSrcStudioIconButton icon="spawn" label="Player spawn" :disabled="!stats?.spawnCount" @click="spawn" />
    </template>
    <div class="bsp-3d-surface" data-viewport-surface :data-map-mode="mode" :data-map-ready="stats !== null">
      <canvas ref="canvas" tabindex="0" aria-label="Interactive GoldSrc map" :aria-describedby="instructionId"
        @pointerdown="startLook" @pointermove="changeLook" @pointerup="endLook" @pointercancel="endLook"
        @lostpointercapture="endLook" @keydown="keyDown" @blur="resetKeys" @wheel="dolly">
        Map geometry and entities are also available in the orthographic outline.
      </canvas>
      <span :id="instructionId" class="sr-only">{{ instructions }}</span>
      <p v-if="waiting" class="bsp-overlay" role="status">Preparing map geometry and textures…</p>
      <p v-else-if="error" class="bsp-overlay" role="alert">{{ error }}</p>
      <p v-else-if="contextLost" class="bsp-overlay" role="status">The browser paused 3D rendering. Try the orthographic outline if it does not recover.</p>
      <output v-else-if="stats" class="bsp-coordinates" aria-label="Camera position in GoldSrc units" aria-live="off">
        X {{ coords[0] }} · Y {{ coords[1] }} · Z {{ coords[2] }}
        <template v-if="selectedSpawn >= 0"> · Spawn {{ selectedSpawn + 1 }}/{{ stats.spawnCount }}</template>
      </output>
    </div>
    <template #footer>
      <div class="bsp-view-footer" :class="{ 'bsp-docked':display!=='inline' }">
        <div class="bsp-movement-dock">
          <div class="bsp-controls" role="group" aria-label="Map movement">
            <button v-for="[id, arrow, label] in pad" :key="id" type="button" class="bsp-view-button"
              :aria-label="label" :title="label" :disabled="!stats || contextLost" @click="viewport?.step(id)"><span aria-hidden="true">{{ arrow }}</span></button>
          </div>
          <div v-if="display!=='inline'" class="bsp-info-toggle">
            <span v-if="stats?.missing.length" class="bsp-missing-count">{{ stats.missing.length }} missing</span>
            <GoldSrcViewportPopover v-model:open="detailsOpen" icon="info" label="Map controls and textures">
              <p>{{ instructions }}</p>
              <p v-if="textureSummary" class="bsp-textures">{{ textureSummary }}</p>
              <p v-if="textureWarning" class="bsp-missing">{{ textureWarning }}</p>
            </GoldSrcViewportPopover>
          </div>
        </div>
        <template v-if="display==='inline'">
          <p>{{ instructions }}</p>
          <p v-if="textureSummary" class="bsp-textures">{{ textureSummary }}</p>
          <p v-if="textureWarning" class="bsp-missing" role="status">{{ textureWarning }}</p>
        </template>
      </div>
    </template>
  </GoldSrcViewportShell>
</template>

<style scoped>
.bsp-modes,.bsp-controls{display:flex;flex-wrap:wrap;gap:.3rem;align-items:center}
.bsp-3d-surface{position:relative;min-width:0;background:#121c27}
.bsp-3d-surface canvas{display:block;width:100%;height:clamp(16rem,54vh,37rem);touch-action:none;cursor:grab}
.bsp-3d-surface canvas:active{cursor:grabbing}
.bsp-3d-surface canvas:focus-visible{outline:2px solid var(--sl-color-text-accent);outline-offset:-3px}
.bsp-overlay{position:absolute;inset:auto 1rem 1rem;padding:.45rem .7rem;border-radius:.35rem;background:#1a2938;color:#edf6fb}
.bsp-coordinates{position:absolute;bottom:.6rem;right:.7rem;max-width:calc(100% - 1.4rem);padding:.25rem .55rem;border-radius:.34rem;background:#101b28e8;color:#f2f7fc;font-family:var(--sl-font-mono,monospace);font-size:.76rem;overflow-wrap:anywhere;pointer-events:none}
.bsp-view-footer{position:relative;padding:.45rem .65rem;color:var(--sl-color-gray-2);font-size:.8rem}
.bsp-view-footer p{margin:.35rem 0 0}
.bsp-view-footer .bsp-missing{color:var(--sl-color-text)}
.bsp-view-button{font:inherit;font-size:.81rem;min-height:2rem;color:var(--sl-color-text);background:var(--sl-color-bg-nav);border:1px solid var(--sl-color-gray-5);padding:.32rem .55rem;border-radius:.35rem}
.bsp-view-button:not(:disabled){cursor:pointer}.bsp-view-button[aria-pressed=true]{border-color:var(--sl-color-accent);color:var(--sl-color-text-accent)}
.bsp-view-button:focus-visible{outline:2px solid var(--sl-color-text-accent);outline-offset:2px}
.bsp-controls .bsp-view-button{min-width:2.55rem;min-height:2.35rem;touch-action:manipulation}
.bsp-compact-mode{display:none;font-size:.73rem}
.bsp-compact-mode select{background:var(--sl-color-bg);color:var(--sl-color-text);border:1px solid var(--sl-color-gray-5);border-radius:.35rem;font:inherit;padding:.27rem;min-height:2.35rem}
@media (max-width:42rem){
  .bsp-modes{display:none}
  .bsp-compact-mode{display:inline-flex;align-items:center;gap:.22rem}
  .bsp-view-button{min-height:2.35rem}
}
.bsp-movement-dock{display:flex;align-items:center;justify-content:space-between;gap:.22rem}
.bsp-docked{border-block-start:1px solid var(--sl-color-gray-5);padding:.32rem .42rem}
.bsp-docked .bsp-controls{display:grid;grid-template-columns:repeat(6,minmax(0,2.28rem));gap:.19rem}
.bsp-docked .bsp-controls button{min-width:0;padding-inline:.15rem}
.bsp-info-toggle{display:flex;align-items:center;gap:.34rem;flex:none}
.bsp-missing-count{font-size:.76rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
@media (max-width:23rem){.bsp-missing-count{display:none}}
</style>
