<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import GoldSrcStudioIcon from './GoldSrcStudioIcon.vue'

interface Item {
  id: string
  label: string
  role?: 'menuitemradio' | 'menuitemcheckbox'
  checked?: boolean
  disabled?: boolean
  icon?: string
  reason?: string
}
interface Group { id: string; label: string; items: readonly Item[] }
const props = defineProps<{ label: string; groups: readonly Group[] }>()
const emit = defineEmits<{ select: [id: string] }>()
const menu = ref<HTMLElement | null>(null)
const target = shallowRef<HTMLElement | null>(null)
const point = ref<{ x: number; y: number } | null>(null)
let opener: HTMLElement | null = null
let generation = 0

const buttons = () => [...(menu.value?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])]
function close(restore = false): void {
  generation++
  if (!point.value) return
  point.value = null
  const previous = opener
  opener = null
  if (restore && previous?.isConnected) previous.focus({ preventScroll: true })
}
async function openEvent(event: MouseEvent | KeyboardEvent): Promise<void> {
  const trigger = event.currentTarget
  if (!(trigger instanceof HTMLElement) || !props.groups.some(group => group.items.length)) return
  if (event instanceof KeyboardEvent && !(event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10'))) return
  event.preventDefault()
  event.stopPropagation()
  const token = ++generation
  const rect = trigger.getBoundingClientRect()
  const fromPointer = !(event instanceof KeyboardEvent) && (event.clientX !== 0 || event.clientY !== 0)
  const x = fromPointer ? event.clientX : rect.left + Math.min(rect.width / 2, 36)
  const y = fromPointer ? event.clientY : rect.top + Math.min(rect.height / 2, 36)
  const fullscreen = document.fullscreenElement
  const expanded = trigger.closest<HTMLElement>('[data-viewport-display="expanded"]')
  opener = trigger
  target.value = fullscreen instanceof HTMLElement && fullscreen.contains(trigger) ? fullscreen : expanded ?? trigger.closest<HTMLElement>('.studio-redesign') ?? document.body
  point.value = { x, y }
  await nextTick()
  if (token !== generation || !menu.value) return
  const { offsetWidth, offsetHeight } = menu.value
  point.value = {
    x: Math.max(8, Math.min(x, window.innerWidth - offsetWidth - 8)),
    y: Math.max(8, Math.min(y, window.innerHeight - offsetHeight - 8)),
  }
  ;(menu.value.querySelector<HTMLButtonElement>('button[aria-checked="true"]:not(:disabled)') ?? buttons()[0])
    ?.focus({ preventScroll: true })
}
function choose(item: Item): void {
  if (item.disabled) return
  emit('select',item.id)
  close(true)
}
function key(event: KeyboardEvent): void {
  if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    close(true)
    return
  }
  if (event.key === 'Tab') {
    close(true)
    return
  }
  if (!['ArrowDown','ArrowUp','Home','End'].includes(event.key)) return
  event.preventDefault()
  const items = buttons()
  if (!items.length) return
  const index = items.indexOf(document.activeElement as HTMLButtonElement)
  const next = event.key==='Home' ? 0 : event.key==='End' ? items.length - 1
    : event.key==='ArrowDown' ? (index + 1) % items.length : (index <= 0 ? items.length - 1 : index - 1)
  items[next].focus()
}
function outside(event: Event): void {
  if (!(event.target instanceof Node)) return
  if (point.value && menu.value && !menu.value.contains(event.target)) {
    close(event.type === 'pointerdown' && menu.value.contains(document.activeElement))
  }
}
function resize(): void { close(true) }
onMounted(()=>{
  document.addEventListener('pointerdown',outside,true)
  document.addEventListener('focusin',outside)
  document.addEventListener('fullscreenchange',resize)
  window.addEventListener('resize',resize)
})
onBeforeUnmount(()=>{
  document.removeEventListener('pointerdown',outside,true)
  document.removeEventListener('focusin',outside)
  document.removeEventListener('fullscreenchange',resize)
  window.removeEventListener('resize',resize)
})
defineExpose({ openEvent, close })
</script>

<template>
  <Teleport v-if="point && target" :to="target">
    <div ref="menu" class="studio-viewer-context" role="menu" :aria-label="label"
      :style="{ left: point.x + 'px', top: point.y + 'px' }" @keydown="key" @contextmenu.prevent>
      <template v-for="(group,index) in groups.filter(group=>group.items.length)" :key="group.id">
        <div v-if="index>0" role="separator" />
        <div role="group" :aria-label="group.label">
          <span class="studio-viewer-context__label" aria-hidden="true">{{ group.label }}</span>
          <button v-for="item in group.items" :key="item.id" type="button" tabindex="-1"
            :role="item.role ?? 'menuitem'" :aria-checked="item.role ? (item.checked ?? false) : undefined"
            :disabled="item.disabled" :title="item.disabled ? item.reason || 'Not available in this context.' : undefined" @click="choose(item)" >
            <GoldSrcStudioIcon v-if="item.icon" :name="item.icon" />
            <span v-else class="studio-viewer-context__mark" aria-hidden="true">{{ item.role === 'menuitemradio' ? (item.checked ? '●' : '○') : item.checked ? '✓' : '' }}</span>
            <span>{{ item.label }}</span>
          </button>
        </div>
      </template>
    </div>
  </Teleport>
</template>

<style scoped>
.studio-viewer-context{position:fixed;z-index:1001;width:min(17rem,calc(100vw - 1rem));max-height:calc(100dvh - 1rem);overflow:auto;overscroll-behavior:contain;padding:.32rem;background:var(--sl-color-bg-nav);color:var(--sl-color-text);border:1px solid var(--sl-color-gray-4);border-radius:.5rem;box-shadow:0 .45rem 1.65rem #0005;font:normal .85rem/1.3 var(--sl-font,system-ui)}
.studio-viewer-context button{display:flex;align-items:center;gap:.55rem;width:100%;min-height:2.1rem;padding:.28rem .4rem;border:0;border-radius:.28rem;background:none;color:inherit;font:inherit;text-align:start;cursor:pointer}
.studio-viewer-context button:not(:disabled):is(:hover,:focus-visible){background:var(--sl-color-gray-6);outline:1px solid var(--sl-color-text-accent);outline-offset:-1px}
.studio-viewer-context button:disabled{opacity:.45;cursor:default}
.studio-viewer-context [role="separator"]{margin:.25rem;border-top:1px solid var(--sl-color-gray-5)}
.studio-viewer-context__label{display:block;padding:.26rem .4rem;color:var(--sl-color-gray-2);font-size:.72rem;font-weight:650}
.studio-viewer-context__mark,.studio-viewer-context svg{flex:none;width:1rem;height:1rem;text-align:center}
</style>
