<script setup>
import { computed, shallowRef, watch } from 'vue';
import { HANDLE_AXES, hitboxValueFromDrag } from '../lib/model-viewer/studio-hitbox-drag.mjs';

const props = defineProps({ handles:{type:Array, required:true}, selected:{type:Number, default:null} });
const emit = defineEmits(['start', 'bound-change']);
const drag = shallowRef(null);
const shown = computed(() => {
  const active = drag.value?.handle;
  return active && !props.handles.some(handle => handle.key === active.key) ? [...props.handles, active] : props.handles;
});
watch(() => props.selected, () => { drag.value = null; });
function label(handle) {
  return `${handle.side === 'min' ? 'Minimum' : 'Maximum'} ${HANDLE_AXES[handle.axis]}`;
}
function set(handle, value) {
  if (handle.index !== props.selected) return;
  emit('bound-change', handle.index, handle.side, handle.axis, value);
}
function start(event, handle) {
  if (event.button !== 0 || drag.value || handle.index !== props.selected) return;
  event.currentTarget.focus({ preventScroll:true });
  event.currentTarget.setPointerCapture(event.pointerId);
  drag.value = { pointer:event.pointerId, handle, x:event.clientX, y:event.clientY };
  emit('start');
}
function move(event) {
  const current = drag.value;
  if (!current || event.pointerId !== current.pointer) return;
  const dx = event.clientX - current.x, dy = event.clientY - current.y;
  set(current.handle, hitboxValueFromDrag(current.handle, dx, dy));
}
function end(event, cancelled = false) {
  const current = drag.value;
  if (!current || event.pointerId !== current.pointer) return;
  drag.value = null;
  if (cancelled) set(current.handle, current.handle.value);
}
function key(event, handle) {
  if (event.key === 'Escape' && drag.value) {
    event.preventDefault();
    event.stopPropagation();
    const current = drag.value;
    drag.value = null;
    set(current.handle, current.handle.value);
    return;
  }
  const direction = { ArrowRight:1, ArrowUp:1, ArrowLeft:-1, ArrowDown:-1 }[event.key];
  if (!direction) return;
  event.preventDefault();
  event.stopPropagation();
  emit('start');
  const step = event.shiftKey ? 1 : .1;
  set(handle, Math.min(handle.high, Math.max(handle.low, handle.value + step * direction)));
}
</script>

<template>
  <div v-if="shown.length" class="studio-handle-layer" role="group" aria-label="Hitbox resize handles">
    <button v-for="handle in shown" :key="handle.key" type="button" class="studio-handle"
      :class="{ 'is-dragging': drag?.handle.key === handle.key }"
      :style="{ left: `${handle.x}px`, top: `${handle.y}px` }"
      :aria-label="`Resize ${label(handle)}`" :title="`${label(handle)} · drag or use arrow keys`"
      @contextmenu.prevent.stop @pointerdown.stop.prevent="start($event,handle)" @pointermove.stop="move"
      @pointerup.stop="end($event)" @pointercancel.stop="end($event,true)" @lostpointercapture="end($event,true)"
      @keydown="key($event,handle)">
      <span>{{ HANDLE_AXES[handle.axis] }}{{ handle.side === 'min' ? '−' : '+' }}</span>
    </button>
  </div>
</template>
<style scoped>
.studio-handle-layer { position:absolute; inset:0; pointer-events:none; }
.studio-handle { position:absolute; transform:translate(-50%,-50%); pointer-events:auto; touch-action:none;
  display:grid; place-items:center; width:27px; height:27px; padding:0; border-radius:.32rem;
  background:#262212; color:#ffe987; border:1px solid #d6bd50; font:700 .65rem/1 var(--sl-font-mono); cursor:grab; }
.studio-handle:is(:hover,:focus-visible,.is-dragging) { color:#262212; background:#ffe987; outline:2px solid #141c2c; z-index:1; }
.studio-handle.is-dragging { cursor:grabbing; }
</style>
