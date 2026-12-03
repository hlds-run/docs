<script setup>
import { computed, ref } from 'vue';
import { hudTimelinePhases } from '../lib/hud-generator.mjs';

const props = defineProps({
  playhead: { type: Number, default: 0 },
  projectDuration: { type: Number, default: 0 },
  phases: { type: Object, default: null },
});
const emit = defineEmits(['seek', 'change-phase']);
const gesture = ref(null);
const plot = ref(null);
const icons = {
  sunrise: 'M3 16h18M6 13a6 6 0 0 1 12 0M12 2v3M5 6l2 2m12-2-2 2',
  sunset: 'M3 14h18M6 11a6 6 0 0 1 12 0M12 17v4m-2-2 2 2 2-2',
  stop: 'M5 5h14v14H5z',
  type: 'M4 20 9 4l5 16m-8-6h6m5 1h4m-2-2v4',
  blend: 'M4 6h16M4 12h16M4 18h16M7 4v4m5 2v4m5 2v4',
};
const mode = computed(() => ['Fade', 'Flicker', 'Typewriter'][Number(props.phases?.effect)] ?? '');
const effectNote = computed(() => {
  if (mode.value === 'Flicker') return props.phases?.type === 'dhud'
    ? 'Flicker uses the same timing as Fade. DHUD carries only one color.'
    : 'Flicker can flash the second color while the message is drawn. It has no separate timed key.';
  if (mode.value === 'Typewriter') return props.phases?.type === 'dhud'
    ? 'Reveal time is per character. DHUD carries a single color.'
    : 'Reveal time is per character. The blend key sets the first character’s color transition; later characters repeat it. Fade out takes priority.';
  return '';
});
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
function number(value, min = 0, max = 120) {
  const n = Number(value);
  return Number.isFinite(n) ? clamp(n, min, max) : min;
}
const segments = computed(() => hudTimelinePhases(props.phases));
const scale = computed(() => {
  if (gesture.value) return gesture.value.scale;
  const duration = Math.max(1, number(props.projectDuration, 0, 1_000_000), ...segments.value.map(part => part.end));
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
function fieldName(part) {
  if (part.key === 'fadeIn') return mode.value === 'Typewriter' ? 'Per letter (s)' : 'Fade in (s)';
  return { hold: 'Hold (s)', fadeOut: 'Fade out (s)', fx: 'Color blend (s)' }[part.key];
}
function editDuration(event, part) {
  const field = event.currentTarget;
  const raw = field.valueAsNumber;
  const duration = Number.isFinite(raw) ? Math.min(120, Math.max(0, raw)) : number(props.phases?.[part.key]);
  field.value = String(duration);
  emit('change-phase', part.key, duration);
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
    <div class="hud-time-heading"><h3>Timeline <span v-if="mode" class="hud-time-mode">{{ mode }}</span></h3><output>{{ seconds(cursor) }}</output></div>
    <slot />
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
      <span class="hud-time-unit" aria-hidden="true">{{ phases ? 'Duration (s)' : '' }}</span>
      <template v-if="phases">
        <template v-for="part in segments" :key="part.key">
          <span class="hud-time-label">
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"
              stroke-linecap="round" stroke-linejoin="round"><path :d="icons[part.icon]" /></svg>
            <span>{{ part.name }}</span>
          </span>
          <div class="hud-time-rail">
            <span class="hud-time-segment" :class="part.key" aria-hidden="true"
              :style="{left: size(part.start), width: size(part.end - part.start)}"></span>
            <span v-if="part.visibleEnd != null && part.end > part.visibleEnd" aria-hidden="true"
              class="hud-time-cutoff" :style="{left: size(part.visibleEnd)}"></span>
            <span class="hud-time-cursor" aria-hidden="true" :style="{left: size(cursor)}"></span>
            <button type="button" class="hud-time-key" role="slider" :aria-label="part.name"
              :aria-valuemin="formatted(part.start)" :aria-valuemax="formatted(maxKey(part))"
              :aria-valuenow="formatted(part.end)" :aria-valuetext="seconds(part.end)"
              :style="{left: size(part.end)}" :disabled="!part.multiplier" :title="seconds(part.end)"
              @keydown="onKey($event, part)" @pointerdown="startDrag($event, part)"
              @pointermove="moveDrag($event, part)" @pointerup="endDrag"
              @pointercancel="endDrag" @lostpointercapture="endDrag"><span aria-hidden="true"></span></button>
          </div>
          <input class="hud-time-value" type="number" min="0" max="120" step="0.01"
            inputmode="decimal" :value="number(phases[part.key])" :aria-label="fieldName(part)" :title="fieldName(part)"
            :disabled="!part.multiplier" @change="editDuration($event, part)" />
        </template>
      </template>
    </div>
    <p v-if="effectNote" class="hud-time-note">{{ effectNote }}</p>
    <p v-if="phases">Drag the keys or type exact durations in seconds for the selected message.</p>
  </section>
</template>

<style scoped>
.hud-timeline { display:grid; gap:.45rem; padding:.65rem 1rem .75rem; border-block-start:1px solid var(--sl-color-gray-5); min-width:0; }
.hud-time-heading,.hud-scrub { display:grid; grid-template-columns:minmax(0,1fr) auto; align-items:center; gap:.6rem; }
.hud-timeline h3 { margin:0; font-size:.92rem; color:var(--sl-color-white); }
.hud-time-mode { color:var(--sl-color-gray-3); font-weight:500; margin-inline-start:.35rem; font-size:.72rem; }
.hud-timeline output { font:.78rem var(--sl-font-mono); color:var(--sl-color-white); }
.hud-scrub { grid-template-columns:7rem minmax(0,1fr) 4.25rem; font-size:.8rem; color:var(--sl-color-gray-2); }
.hud-timeline .hud-scrub input[type="range"] { display:block; width:100%; margin:0; border:0; padding:0; background:transparent; accent-color:var(--sl-color-text-accent); min-height:1.7rem; }
.hud-time-chart { display:grid; grid-template-columns:7rem minmax(0,1fr) 4.25rem; align-items:center; column-gap:.6rem; }
.hud-ticks { position:relative; margin-inline:.5rem; height:1.15rem; color:var(--sl-color-gray-3); font:.65rem var(--sl-font-mono); }
.hud-ticks span { position:absolute; transform:translateX(-50%); }
.hud-ticks span:first-child { transform:none; }
.hud-ticks span:last-child { transform:translateX(-100%); }
.hud-time-label { display:flex; align-items:center; gap:.3rem; font-size:.75rem; line-height:1.2; color:var(--sl-color-gray-2); }
.hud-time-unit { font-size:.65rem; color:var(--sl-color-gray-3); text-align:center; }
.hud-time-value { width:100%; min-width:0; text-align:end; font-size:.8rem; }
.hud-time-label svg { width:.95rem; height:.95rem; flex:none; color:var(--sl-color-text-accent); }
.hud-time-rail { position:relative; margin-inline:.5rem; height:1.9rem; isolation:isolate; }
.hud-time-rail::before,.hud-time-segment { position:absolute; top:calc(50% - .125rem); height:.25rem; border-radius:.2rem; }
.hud-time-rail::before { content:''; inset-inline:0; background:var(--sl-color-gray-5); }
.hud-time-segment { background:var(--sl-color-gray-3); }
.hud-time-segment.hold { background:var(--sl-color-accent-high); }
.hud-time-segment.fx { background:var(--sl-color-orange-high); }
.hud-time-cutoff { position:absolute; inset-block:15%; border-inline-start:1px dashed var(--sl-color-gray-2); }
.hud-time-cursor { position:absolute; top:0; bottom:0; border-inline-start:1px solid var(--sl-color-text-accent); pointer-events:none; }
.hud-timeline button.hud-time-key { position:absolute; display:grid; place-items:center; top:50%; width:1.5rem; height:1.9rem; min-block-size:0; padding:0; border:0; background:transparent; transform:translate(-50%,-50%); touch-action:none; cursor:ew-resize; }
.hud-time-key span { width:.68rem; height:.68rem; border:1px solid var(--sl-color-bg); border-radius:.125rem; background:var(--sl-color-white); transform:rotate(45deg); }
.hud-time-key:focus-visible,.hud-time-key:hover { z-index:1; }
.hud-time-key:disabled { cursor:default; opacity:.4; }
.hud-timeline p { margin:0; color:var(--sl-color-gray-2); font-size:.75rem; }
@media(max-width:31rem) {
  .hud-timeline { padding-inline:.65rem; }
  .hud-scrub,.hud-time-chart { grid-template-columns:5.6rem minmax(0,1fr) 3.65rem; column-gap:.3rem; }
  .hud-time-rail,.hud-timeline button.hud-time-key { height:2.5rem; }
  .hud-timeline button.hud-time-key { width:2rem; }
}
</style>
