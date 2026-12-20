<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'

type Action = 'jump' | 'crouch'
const props = withDefaults(defineProps<{ disabled?: boolean; navigation?: 'fly' | 'walk'; crouchMode?: 'hold' | 'toggle'; showUse?: boolean }>(), { disabled: false, navigation: 'walk', crouchMode: 'hold', showUse:false })
const emit = defineEmits<{ axis:[x:number,y:number]; action:[name:Action,pressed:boolean]; reset:[]; use:[] }>()
const pad = ref<HTMLElement | null>(null)
const position = ref<[number,number]>([0,0])
const jumpActive = ref(false)
const crouchActive = ref(false)
const hint = useId()
const pressedDirections = new Set<string>()
const actionPointers = new Map<Action, { id:number; control:HTMLElement }>()
const actionKeys = new Set<Action>()
let axisPointer: number | null = null
const actionPulses = new Map<Action, ReturnType<typeof setTimeout>>()
let lastX = 0, lastY = 0

const directions: Record<string, readonly [number,number]> = {
  ArrowUp:[0,1], ArrowDown:[0,-1], ArrowLeft:[-1,0], ArrowRight:[1,0],
  KeyW:[0,1], KeyS:[0,-1], KeyA:[-1,0], KeyD:[1,0],
}
const activeFor = (action: Action) => action === 'jump' ? jumpActive : crouchActive
function sendAxis(x:number, y:number): void {
  if (x === lastX && y === lastY) return
  lastX = x
  lastY = y
  emit('axis', x, y)
}
function moveByKeys(): void {
  if (axisPointer !== null) return
  let x = 0, y = 0
  for (const key of pressedDirections) { x += directions[key][0]; y += directions[key][1] }
  x = Math.sign(x); y = Math.sign(y)
  const length = Math.max(1, Math.hypot(x, y))
  position.value = [x / length, y / length]
  sendAxis(...position.value)
}
function capture(control: HTMLElement, id: number): void {
  try { control.setPointerCapture(id) } catch { /* the pointer is already gone */ }
}
function release(control: HTMLElement | null, id: number): void {
  if (control?.hasPointerCapture(id)) {
    try { control.releasePointerCapture(id) } catch { /* already released */ }
  }
}
function axisMove(event: PointerEvent): void {
  if (axisPointer !== event.pointerId || !pad.value) return
  event.preventDefault()
  const bounds = pad.value.getBoundingClientRect()
  const radius = Math.max(1, Math.min(bounds.width, bounds.height) * .35)
  const dx = (event.clientX - bounds.left - bounds.width / 2) / radius
  const dy = (bounds.top + bounds.height / 2 - event.clientY) / radius
  const travel = Math.hypot(dx, dy), nearest = Math.max(1, travel)
  position.value = [dx / nearest, dy / nearest]
  const deadZone = .12
  const strength = travel <= deadZone ? 0 : (Math.min(1,travel) - deadZone) / (1 - deadZone)
  if (strength) sendAxis(dx / travel * strength, dy / travel * strength)
  else sendAxis(0,0)
}
function axisDown(event: PointerEvent): void {
  if (props.disabled || axisPointer !== null || event.button !== 0 || !pad.value) return
  axisPointer = event.pointerId
  capture(pad.value, event.pointerId)
  axisMove(event)
}
function axisEnd(event: PointerEvent): void {
  if (event.pointerId !== axisPointer) return
  axisPointer = null
  release(pad.value, event.pointerId)
  moveByKeys()
}
function axisKey(event: KeyboardEvent, down: boolean): void {
  if (!Object.hasOwn(directions,event.code) || props.disabled || event.altKey || event.ctrlKey || event.metaKey) return
  event.preventDefault()
  event.stopPropagation()
  if (down) pressedDirections.add(event.code)
  else pressedDirections.delete(event.code)
  moveByKeys()
}
function axisBlur(): void {
  pressedDirections.clear()
  moveByKeys()
}
function setAction(action: Action, state: boolean): void {
  const active = activeFor(action)
  if (active.value === state) return
  active.value = state
  emit('action', action, state)
}
function isToggle(action:Action): boolean { return props.navigation === 'walk' && action === 'crouch' && props.crouchMode === 'toggle' }
function beginAction(event:PointerEvent, action:Action): void {
  if (props.disabled || event.button !== 0 || actionPointers.has(action)) return
  event.preventDefault()
  const control = event.currentTarget as HTMLElement
  actionPointers.set(action,{id:event.pointerId,control})
  capture(control,event.pointerId)
  if (!isToggle(action)) setAction(action,true)
}
function endAction(event: PointerEvent, action: Action): void {
  const pointer = actionPointers.get(action)
  if (pointer?.id !== event.pointerId) return
  actionPointers.delete(action)
  release(pointer.control,pointer.id)
  if (isToggle(action)) {
    if (event.type !== 'pointerup') return
    const box = pointer.control.getBoundingClientRect()
    if (event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom)
      setAction(action,!activeFor(action).value)
  } else if (!actionKeys.has(action)) setAction(action,false)
}
function actionKey(event: KeyboardEvent, action:Action, down:boolean): void {
  if (props.disabled || ![' ', 'Enter'].includes(event.key)) return
  event.preventDefault()
  event.stopPropagation()
  if (event.repeat) return
  if (down) {
    actionKeys.add(action)
    if (isToggle(action)) setAction(action,!activeFor(action).value)
    else setAction(action,true)
  } else if (actionKeys.delete(action) && !isToggle(action) && !actionPointers.has(action)) setAction(action,false)
}
function actionBlur(action:Action): void {
  if (actionKeys.delete(action) && !isToggle(action) && !actionPointers.has(action)) setAction(action,false)
}
function activate(event:MouseEvent, action:Action): void {
  // Assistive-technology click: pointer/keyboard activations are already handled above.
  if (event.detail !== 0 || props.disabled || actionPointers.has(action) || actionKeys.has(action)) return
  if (isToggle(action)) { setAction(action,!activeFor(action).value); return }
  setAction(action,true)
  if (action === 'jump' || props.navigation === 'fly') {
    const pulse = actionPulses.get(action)
    if (pulse) clearTimeout(pulse)
    actionPulses.set(action,setTimeout(() => {
      actionPulses.delete(action)
      if (!actionPointers.has(action) && !actionKeys.has(action)) setAction(action,false)
    },180))
  } else {
    // Assistive technology without keyup can latch/unlatch crouch with successive clicks.
    actionKeys.add(action)
  }
}
function activateCrouch(event:MouseEvent): void {
  if (event.detail === 0 && props.navigation === 'walk' && props.crouchMode === 'hold' && actionKeys.has('crouch')) {
    actionKeys.delete('crouch')
    setAction('crouch',false)
    return
  }
  activate(event,'crouch')
}
function resetInput(): void {
  const id = axisPointer
  axisPointer = null
  if (id !== null) release(pad.value,id)
  const contacts = [...actionPointers.values()]
  actionPointers.clear()
  for (const contact of contacts) release(contact.control,contact.id)
  pressedDirections.clear()
  actionKeys.clear()
  for (const pulse of actionPulses.values()) clearTimeout(pulse)
  actionPulses.clear()
  position.value = [0,0]
  sendAxis(0,0)
  setAction('jump',false)
  setAction('crouch',false)
  emit('reset')
}
function visibility(): void { if (document.hidden) resetInput() }
onMounted(() => {
  window.addEventListener('blur',resetInput)
  document.addEventListener('visibilitychange',visibility)
})
onBeforeUnmount(() => {
  window.removeEventListener('blur',resetInput)
  document.removeEventListener('visibilitychange',visibility)
  resetInput()
})
watch(() => [props.disabled,props.navigation,props.crouchMode],resetInput)
defineExpose({ resetInput })
</script>

<template>
  <div v-if="!disabled" class="map-touch-controls" data-map-touch-controls :data-map-touch-navigation="navigation" role="group" aria-label="Touch movement controls"
    @keydown.esc.stop.prevent="resetInput">
    <div ref="pad" class="map-touch-stick" data-map-touch-stick tabindex="0" role="group" aria-label="Movement joystick" :aria-describedby="hint"
      @contextmenu.prevent.stop @pointerdown.stop="axisDown" @pointermove.stop="axisMove" @pointerup.stop="axisEnd"
      @pointercancel.stop="axisEnd" @lostpointercapture.stop="axisEnd"
      @keydown="axisKey($event,true)" @keyup="axisKey($event,false)" @blur="axisBlur">
      <span class="map-touch-stick-cross" aria-hidden="true">+</span>
      <span class="map-touch-stick-thumb" aria-hidden="true"
        :style="{ '--move-x': position[0], '--move-y': -position[1] }" />
    </div>
    <p :id="hint" class="map-touch-hint">Drag the joystick to move, or use arrow keys when it is focused. Swipe the view with your other thumb to look. {{ navigation === 'fly' ? 'Hold Up or Down to change altitude.' : 'Use Jump or Crouch as needed.' }}</p>
    <div class="map-touch-actions">
      <button v-if="navigation==='walk' && showUse" type="button" class="map-touch-action map-touch-use" aria-label="Use door or button"
        @contextmenu.prevent.stop @pointerdown.stop @click.stop="emit('use')">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h16M6 20V4h10v16M11 12h2" /></svg>
        <span aria-hidden="true">Use</span>
      </button>
      <button type="button" class="map-touch-action" data-map-touch-jump :class="{ 'is-engaged':jumpActive }" :aria-label="navigation==='fly' ? 'Fly up' : 'Jump'"
        @contextmenu.prevent.stop @pointerdown.stop="beginAction($event,'jump')" @pointerup.stop="endAction($event,'jump')"
        @pointercancel.stop="endAction($event,'jump')" @lostpointercapture.stop="endAction($event,'jump')"
        @keydown="actionKey($event,'jump',true)" @keyup="actionKey($event,'jump',false)"
        @blur="actionBlur('jump')" @click.stop="activate($event,'jump')">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M12 17V4M6.5 9.5 12 4l5.5 5.5M5 20h14" /></svg>
        <span aria-hidden="true">{{ navigation==='fly' ? 'Up' : 'Jump' }}</span>
      </button>
      <button type="button" class="map-touch-action" data-map-touch-crouch :class="{ 'is-engaged':crouchActive }"
        :aria-label="navigation==='fly' ? 'Fly down' : crouchMode==='toggle' ? 'Toggle crouch' : 'Crouch'" :aria-pressed="navigation==='walk' && crouchMode==='toggle' ? crouchActive : undefined"
        @contextmenu.prevent.stop @pointerdown.stop="beginAction($event,'crouch')" @pointerup.stop="endAction($event,'crouch')"
        @pointercancel.stop="endAction($event,'crouch')" @lostpointercapture.stop="endAction($event,'crouch')"
        @keydown="actionKey($event,'crouch',true)" @keyup="actionKey($event,'crouch',false)"
        @blur="actionBlur('crouch')" @click.stop="activateCrouch">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M12 4v13m-5.5-5.5L12 17l5.5-5.5M5 20h14" /></svg>
        <span aria-hidden="true">{{ navigation==='fly' ? 'Down' : 'Crouch' }}</span>
      </button>
    </div>
  </div>
</template>

<style scoped>
.map-touch-controls {
  position:absolute;
  z-index:3;
  inset:0;
  display:none;
  pointer-events:none;
  user-select:none;
  -webkit-user-select:none;
  color:#f1f8ff;
}
@media (any-pointer:coarse) {
  .map-touch-controls { display:block; }
}
.map-touch-stick,.map-touch-actions {
  position:absolute;
  inset-block-end:max(.55rem,env(safe-area-inset-bottom));
}
.map-touch-stick {
  inset-inline-start:max(.55rem,env(safe-area-inset-left));
  inline-size:clamp(4.5rem,24dvh,6.6rem);
  aspect-ratio:1;
  display:grid;
  place-items:center;
  border-radius:50%;
  border:1px solid #d5ecff80;
  background:#101a28a0;
  pointer-events:auto;
  touch-action:none;
}
.map-touch-stick-cross {
  font:500 1.65rem/1 system-ui,sans-serif;
  color:#ddf0ff90;
}
.map-touch-stick-thumb {
  position:absolute;
  inline-size:40%;
  aspect-ratio:1;
  border-radius:50%;
  border:1px solid #e8f4ffe0;
  background:#83a6cbdb;
  transform:translate(calc(var(--move-x) * 86%),calc(var(--move-y) * 86%));
  pointer-events:none;
}
.map-touch-actions {
  inset-inline-end:max(.55rem,env(safe-area-inset-right));
  display:flex;
  align-items:end;
  gap:.35rem;
}
.map-touch-use { position:absolute; inset-inline-end:0; bottom:calc(100% + .35rem); }
.map-touch-action {
  pointer-events:auto;
  touch-action:none;
  display:grid;
  place-items:center;
  align-content:center;
  gap:.08rem;
  appearance:none;
  color:inherit;
  inline-size:clamp(2.85rem,17dvh,3.8rem);
  block-size:clamp(2.85rem,17dvh,3.8rem);
  padding:.2rem;
  background:#101a28d7;
  border:1px solid #d5ecff85;
  border-radius:.72rem;
  font:650 .61rem/1.1 system-ui,sans-serif;
}
.map-touch-action.is-engaged { background:#294965; border-color:#eff9ff; }
.map-touch-action svg { inline-size:1.15rem; block-size:1.15rem; }
.map-touch-stick:focus-visible,.map-touch-action:focus-visible { outline:2px solid #abd7ff; outline-offset:2px; }
.map-touch-hint { position:absolute; inline-size:1px; block-size:1px; overflow:hidden; clip-path:inset(50%); white-space:nowrap; }
</style>
