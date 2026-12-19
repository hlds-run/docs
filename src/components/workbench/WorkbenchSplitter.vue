<script setup lang="ts">
import { computed, onBeforeUnmount } from 'vue';

const props = withDefaults(defineProps<{
  modelValue: number;
  min: number;
  max: number;
  defaultSize: number;
  label: string;
  controls: string;
  orientation: 'horizontal' | 'vertical';
  /** Which side of the separator grows as the value increases. */
  anchor?: 'start' | 'end';
  unitLabel?: string;
}>(), { anchor: 'start', unitLabel: 'px' });
const emit = defineEmits<{ 'update:modelValue': [value: number] }>();
const minimum = computed(() => Math.round(props.min));
const maximum = computed(() => Math.max(minimum.value, Math.round(props.max)));
const clamp = (value: number) => Math.min(maximum.value, Math.max(minimum.value, Math.round(value)));
const value = computed(() => clamp(props.modelValue));
const disabled = computed(() => minimum.value === maximum.value);
const direction = () => props.anchor === 'end' ? -1 : 1;
const coordinate = (event: PointerEvent) => props.orientation === 'vertical' ? event.clientX : event.clientY;
let drag: { pointerId: number; origin: number; size: number; axis: string; direction: number } | undefined;
let frame: number | undefined;
let pending: number | undefined;

function update(next: number) {
  const size = clamp(next);
  if (size !== value.value) emit('update:modelValue', size);
}
function cancelFrame() {
  if (frame !== undefined) cancelAnimationFrame(frame);
  frame = undefined;
  pending = undefined;
}
function start(event: PointerEvent) {
  if (disabled.value || drag || event.button !== 0 || !event.isPrimary) return;
  const handle = event.currentTarget as HTMLElement;
  handle.setPointerCapture(event.pointerId);
  handle.focus({ preventScroll: true });
  event.preventDefault();
  drag = { pointerId: event.pointerId, origin: coordinate(event), size: value.value, axis: props.orientation, direction: direction() };
}
function dragValue(event: PointerEvent) {
  if (!drag || drag.pointerId !== event.pointerId || drag.axis !== props.orientation || drag.direction !== direction()) return;
  return drag.size + (coordinate(event) - drag.origin) * drag.direction;
}
function move(event: PointerEvent) {
  const next = dragValue(event);
  if (next === undefined) return;
  pending = next;
  if (frame === undefined) frame = requestAnimationFrame(() => {
    frame = undefined;
    if (pending !== undefined) update(pending);
    pending = undefined;
  });
}
function finish(event: PointerEvent) {
  if (drag?.pointerId !== event.pointerId) return;
  const next = event.type === 'pointerup' ? dragValue(event) : undefined;
  drag = undefined;
  cancelFrame();
  if (next !== undefined) update(next);
}
function reset() {
  if (!disabled.value) update(props.defaultSize);
}
function key(event: KeyboardEvent) {
  if (disabled.value || event.altKey || event.ctrlKey || event.metaKey) return;
  let next: number;
  const step = event.shiftKey ? 40 : 8;
  const increase = props.orientation === 'vertical' ? 'ArrowRight' : 'ArrowDown';
  const decrease = props.orientation === 'vertical' ? 'ArrowLeft' : 'ArrowUp';
  if (event.key === increase) next = value.value + step * direction();
  else if (event.key === decrease) next = value.value - step * direction();
  else if (event.key === 'Home') next = minimum.value;
  else if (event.key === 'End') next = maximum.value;
  else if (event.key === 'Enter') next = props.defaultSize;
  else return;
  event.preventDefault();
  event.stopPropagation();
  update(next);
}
onBeforeUnmount(cancelFrame);
</script>

<template>
  <div class="wb-splitter" role="separator" :aria-label="label" :aria-orientation="orientation"
    :aria-controls="controls" :aria-disabled="disabled || undefined" :tabindex="disabled ? -1 : 0"
    :aria-valuemin="minimum" :aria-valuemax="maximum" :aria-valuenow="value"
    :aria-valuetext="`${value} ${unitLabel}`" :title="label"
    @pointerdown="start" @pointermove="move" @pointerup="finish" @pointercancel="finish"
    @lostpointercapture="finish" @keydown="key" @dblclick.prevent="reset" />
</template>

<style scoped>
.wb-splitter {
  position: relative;
  z-index: 1;
  box-sizing: border-box;
  flex: 0 0 var(--wb-splitter-size, .75rem);
  align-self: stretch;
  min-inline-size: 0;
  min-block-size: 0;
  touch-action: none;
  user-select: none;
}
.wb-splitter[aria-orientation="vertical"] { inline-size: var(--wb-splitter-size, .75rem); cursor: col-resize; }
.wb-splitter[aria-orientation="horizontal"] { block-size: var(--wb-splitter-size, .75rem); cursor: row-resize; }
.wb-splitter::after {
  content: '';
  position: absolute;
  inset: var(--wb-splitter-mark-top, 50%) auto auto 50%;
  translate: -50% -50%;
  inline-size: 2rem;
  block-size: 2px;
  max-inline-size: 80%;
  border-radius: 1rem;
  background: var(--sl-color-gray-3, #8793a7);
  pointer-events: none;
}
.wb-splitter[aria-orientation="vertical"]::after { inline-size: 2px; block-size: 2rem; max-block-size: 80%; }
.wb-splitter:focus-visible { outline: 2px solid var(--sl-color-text-accent, #73aaff); outline-offset: -2px; }
.wb-splitter:not([aria-disabled="true"]):is(:hover, :focus-visible)::after { background: var(--sl-color-text-accent, #73aaff); }
.wb-splitter[aria-disabled="true"] { cursor: default; opacity: .5; touch-action: auto; }
@media (pointer: coarse) { .wb-splitter { --wb-splitter-size: 1.25rem; } }
</style>
