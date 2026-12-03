<script setup>
import { computed, ref } from 'vue';

const props = defineProps({
  playhead: { type: Number, default: 0 },
  projectDuration: { type: Number, default: 0 },
  phases: { type: Object, default: null },
  fadeInSteps: { type: Number, default: 1 },
});
const emit = defineEmits(['seek', 'change-phase']);
const gesture = ref(null);
const plot = ref(null);
const names = { fadeIn: 'Fade in ends', hold: 'Fade out starts', fadeOut: 'Message ends' };
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
function number(value, min = 0, max = 120) {
  const n = Number(value);
  return Number.isFinite(n) ? clamp(n, min, max) : min;
}
const segments = computed(() => {
  let end = 0;
  return Object.keys(names).map(key => {
    const multiplier = key === 'fadeIn' ? Math.floor(number(props.fadeInSteps, 0, 1200)) : 1;
    const start = end;
    end += number(props.phases?.[key]) * multiplier;
    return { key, name: key === 'fadeIn' && multiplier !== 1 ? 'Reveal ends' : names[key], start, end, multiplier };
  });
});
const scale = computed(() => {
  if (gesture.value) return gesture.value.scale;
  const duration = Math.max(1, number(props.projectDuration, 0, 1_000_000), segments.value.at(-1).end);
  const rough = duration * 1.15 / 4;
  const unit = 10 ** Math.floor(Math.log10(rough));
  return (([1, 2, 2.5, 5, 10].find(candidate => candidate * unit >= rough) ?? 10) * unit) * 4;
});
const size = value => `${clamp(value / scale.value * 100, 0, 100)}%`;
const cursor = computed(() => number(props.playhead, 0, scale.value));
const formatted = value => Number(value.toFixed(2)).toString();
const seconds = value => `${formatted(value)} s`;
const ticks = computed(() => [0, 1, 2, 3, 4].map(tick => tick * scale.value / 4));
const maxKey = part => Math.max(part.start, Math.min(scale.value, part.start + part.multiplier * 120));
function change(part, value) {
  if (!props.phases || part.multiplier === 0) return;
  const duration = clamp((value - part.start) / part.multiplier, 0, 120);
  emit('change-phase', part.key, Math.round(duration * 100) / 100);
}
function onKey(event, part) {
  const increments = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -10, PageUp: 10 };
  if (event.key !== 'Home' && event.key !== 'End' && !Object.hasOwn(increments, event.key)) return;
  event.preventDefault();
  const target = event.key === 'Home' ? part.start : event.key === 'End' ? maxKey(part)
    : clamp(part.end + increments[event.key] * (event.shiftKey ? 1 : .1) * part.multiplier, part.start, maxKey(part));
  change(part, target);
}
function startDrag(event, part) {
  if (event.button !== 0 || !props.phases || !part.multiplier || !plot.value || gesture.value) return;
  const width = plot.value.getBoundingClientRect().width;
  if (!width) return;
  gesture.value = { id: event.pointerId, key: part.key, width, scale: scale.value,
    downX: event.clientX, original: part.end };
  event.currentTarget.setPointerCapture(event.pointerId);
}
function moveDrag(event, part) {
  const drag = gesture.value;
  if (!drag || drag.id !== event.pointerId || drag.key !== part.key) return;
  change(part, clamp(drag.original + (event.clientX - drag.downX) / drag.width * drag.scale, part.start, maxKey(part)));
}
function endDrag(event) {
  if (gesture.value?.id === event.pointerId) gesture.value = null;
}
</script>

<template>
  <section class="hud-timeline" aria-label="Animation timeline">
    <div class="hud-time-heading"><h3>Timeline</h3><output>{{ seconds(cursor) }}</output></div>
    <label class="hud-scrub"><span>Playhead</span>
      <input type="range" min="0" :max="scale" step="0.01" :value="cursor"
        :aria-valuetext="seconds(cursor)" :disabled="!projectDuration && !phases"
        @input="emit('seek', Number($event.currentTarget.value))" />
    </label>
    <div class="hud-time-chart">
      <div aria-hidden="true"></div>
      <div ref="plot" class="hud-ticks" aria-hidden="true">
        <span v-for="(tick, idx) in ticks" :key="idx" :style="{left: size(tick)}">{{ formatted(tick) }}</span>
      </div>
      <template v-if="phases">
        <template v-for="part in segments" :key="part.key">
          <span class="hud-time-label">{{ part.name }}</span>
          <div class="hud-time-rail">
            <span class="hud-time-segment" :class="part.key" aria-hidden="true"
              :style="{left: size(part.start), width: size(part.end - part.start)}"></span>
            <span class="hud-time-cursor" aria-hidden="true" :style="{left: size(cursor)}"></span>
            <button type="button" class="hud-time-key" role="slider" :aria-label="part.name"
              :aria-valuemin="formatted(part.start)" :aria-valuemax="formatted(maxKey(part))"
              :aria-valuenow="formatted(part.end)" :aria-valuetext="seconds(part.end)"
              :style="{left: size(part.end)}" :disabled="!part.multiplier" :title="seconds(part.end)"
              @keydown="onKey($event, part)" @pointerdown="startDrag($event, part)"
              @pointermove="moveDrag($event, part)" @pointerup="endDrag"
              @pointercancel="endDrag" @lostpointercapture="endDrag"><span aria-hidden="true"></span></button>
          </div>
        </template>
      </template>
    </div>
    <p v-if="phases">Scrub all layers with the playhead. Drag or use arrow keys to change timing for the selected layer.</p>
  </section>
</template>

<style scoped>
.hud-timeline { display:grid; gap:.45rem; padding:.65rem 1rem .75rem; border-block-start:1px solid var(--sl-color-gray-5); min-width:0; }
.hud-time-heading,.hud-scrub { display:grid; grid-template-columns:minmax(0,1fr) auto; align-items:center; gap:.6rem; }
.hud-timeline h3 { margin:0; font-size:.92rem; color:var(--sl-color-white); }
.hud-timeline output { font:.78rem var(--sl-font-mono); color:var(--sl-color-white); }
.hud-scrub { grid-template-columns:6rem minmax(0,1fr); font-size:.8rem; color:var(--sl-color-gray-2); }
.hud-timeline .hud-scrub input[type="range"] { display:block; width:100%; margin:0; border:0; padding:0; background:transparent; accent-color:var(--sl-color-text-accent); min-height:1.7rem; }
.hud-time-chart { display:grid; grid-template-columns:6rem minmax(0,1fr); align-items:center; column-gap:.6rem; }
.hud-ticks { position:relative; margin-inline:.5rem; height:1.15rem; color:var(--sl-color-gray-3); font:.65rem var(--sl-font-mono); }
.hud-ticks span { position:absolute; transform:translateX(-50%); }
.hud-ticks span:first-child { transform:none; }
.hud-ticks span:last-child { transform:translateX(-100%); }
.hud-time-label { font-size:.75rem; color:var(--sl-color-gray-2); }
.hud-time-rail { position:relative; margin-inline:.5rem; height:1.9rem; isolation:isolate; }
.hud-time-rail::before,.hud-time-segment { position:absolute; top:calc(50% - .125rem); height:.25rem; border-radius:.2rem; }
.hud-time-rail::before { content:''; inset-inline:0; background:var(--sl-color-gray-5); }
.hud-time-segment { background:var(--sl-color-gray-3); }
.hud-time-segment.hold { background:var(--sl-color-accent-high); }
.hud-time-cursor { position:absolute; top:0; bottom:0; border-inline-start:1px solid var(--sl-color-text-accent); pointer-events:none; }
.hud-timeline button.hud-time-key { position:absolute; display:grid; place-items:center; top:50%; width:1.5rem; height:1.9rem; min-block-size:0; padding:0; border:0; background:transparent; transform:translate(-50%,-50%); touch-action:none; cursor:ew-resize; }
.hud-time-key span { width:.68rem; height:.68rem; border:1px solid var(--sl-color-bg); border-radius:.125rem; background:var(--sl-color-white); transform:rotate(45deg); }
.hud-time-key:focus-visible,.hud-time-key:hover { z-index:1; }
.hud-time-key:disabled { cursor:default; opacity:.4; }
.hud-timeline p { margin:0; color:var(--sl-color-gray-2); font-size:.75rem; }
@media(max-width:31rem) {
  .hud-timeline { padding-inline:.65rem; }
  .hud-scrub,.hud-time-chart { grid-template-columns:5rem minmax(0,1fr); }
  .hud-time-rail,.hud-timeline button.hud-time-key { height:2.5rem; }
  .hud-timeline button.hud-time-key { width:2rem; }
}
</style>
