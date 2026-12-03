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
const selectedKey = ref('fadeIn');
const zoomSeconds = ref(0);
const panSeconds = ref(0);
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
const selectedPart = computed(() => segments.value.find(part => part.key === selectedKey.value) ?? segments.value[0]);
const extent = computed(() => {
  const duration = Math.max(.22, number(props.projectDuration, 0, 1_000_000), ...segments.value.map(part => part.end));
  const rough = duration * 1.1 / 4;
  const unit = 10 ** Math.floor(Math.log10(rough));
  return (([1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find(candidate => candidate * unit >= rough) ?? 10) * unit) * 4;
});
const scale = computed(() => gesture.value?.scale ?? (zoomSeconds.value || extent.value));
const panLimit = computed(() => Math.max(0, extent.value - scale.value));
const axisStart = computed(() => gesture.value?.start ?? clamp(panSeconds.value, 0, panLimit.value));
const axisEnd = computed(() => axisStart.value + scale.value);
const percent = value => clamp((value - axisStart.value) / scale.value * 100, 0, 100);
const size = value => `${percent(value)}%`;
const length = part => `${Math.max(0, percent(part.end) - percent(part.start))}%`;
const isInView = value => value >= axisStart.value - 1e-8 && value <= axisEnd.value + 1e-8;
const cursor = computed(() => number(props.playhead, 0, 1_000_000));
const formatted = value => Number(value.toFixed(3)).toString();
const seconds = value => `${formatted(value)} s`;
const ticks = computed(() => [0, 1, 2, 3, 4].map(tick => axisStart.value + tick * scale.value / 4));
const maxKey = part => part.start + part.multiplier * 120;
function revealTime(value) {
  if (zoomSeconds.value && !isInView(value)) panSeconds.value = clamp(value - scale.value / 2, 0, panLimit.value);
}
function changeZoom(event) {
  zoomSeconds.value = Number(event.currentTarget.value);
  const target = selectedPart.value?.end ?? cursor.value;
  panSeconds.value = clamp(target - scale.value / 2, 0, panLimit.value);
}
function change(part, value) {
  if (!props.phases || part.multiplier === 0) return;
  const duration = clamp((value - part.start) / part.multiplier, 0, 120);
  emit('change-phase', part.key, Math.round(duration * 1000) / 1000);
}
function fieldName(part) {
  if (part.key === 'fadeIn') return mode.value === 'Typewriter' ? 'Per letter (s)' : 'Fade in (s)';
  return { hold: 'Hold (s)', fadeOut: 'Fade out (s)', fx: 'Color blend (s)' }[part.key];
}
function editDuration(event, part) {
  const field = event.currentTarget;
  const raw = field.valueAsNumber;
  const duration = Number.isFinite(raw) ? Math.round(number(raw) * 1000) / 1000 : number(props.phases?.[part.key]);
  field.value = String(duration);
  emit('change-phase', part.key, duration);
}
function editTime(event, part) {
  const field = event.currentTarget;
  const raw = field.valueAsNumber;
  const value = Number.isFinite(raw) ? clamp(raw, part.start, part.start + part.multiplier * 120) : part.end;
  field.value = formatted(value);
  change(part, value);
  revealTime(value);
}
function chooseKey(part) {
  selectedKey.value = part.key;
  revealTime(part.end);
}
function onKey(event, part) {
  const increments = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -10, PageUp: 10 };
  if (event.key !== 'Home' && event.key !== 'End' && !Object.hasOwn(increments, event.key)) return;
  event.preventDefault();
  chooseKey(part);
  const target = event.key === 'Home' ? part.start : event.key === 'End' ? Math.min(axisEnd.value, maxKey(part))
    : clamp(part.end + increments[event.key] * (event.altKey ? .001 : event.shiftKey ? .1 : .01) * part.multiplier, part.start, maxKey(part));
  change(part, target);
  revealTime(target);
}
function startDrag(event, part) {
  if (event.button !== 0 || !props.phases || !part.multiplier || !plot.value || gesture.value) return;
  chooseKey(part);
  const width = plot.value.getBoundingClientRect().width;
  if (!width) return;
  gesture.value = { id: event.pointerId, key: part.key, width, scale: scale.value, start: axisStart.value,
    downX: event.clientX, original: part.end };
  event.currentTarget.setPointerCapture(event.pointerId);
}
function moveDrag(event, part) {
  const drag = gesture.value;
  if (!drag || drag.id !== event.pointerId || drag.key !== part.key) return;
  change(part, clamp(drag.original + (event.clientX - drag.downX) / drag.width * drag.scale, part.start, Math.min(axisEnd.value, maxKey(part))));
}
function endDrag(event) {
  if (gesture.value?.id === event.pointerId) gesture.value = null;
}
</script>

<template>
  <section class="hud-timeline" aria-label="Animation timeline">
    <div class="hud-time-heading"><h3>Timeline <span v-if="mode" class="hud-time-mode">{{ mode }}</span></h3><output>{{ seconds(cursor) }}</output></div>
    <div v-if="segments.length" class="hud-scale-tools">
      <label>Timeline scale
        <select :value="zoomSeconds" @change="changeZoom">
          <option value="0">Auto</option>
          <option v-for="span in [.25,.5,1,2,3,5,8,15,30]" :key="span" :value="span">{{ span }} s</option>
        </select>
      </label>
      <label v-if="panLimit > 0">Visible window starts at {{ seconds(axisStart) }}
        <input aria-label="Timeline window position" type="range" min="0" :max="panLimit" step=".001" :value="axisStart"
          @input="panSeconds = Number($event.currentTarget.value)" />
      </label>
    </div>
    <div class="hud-scrub">
      <slot />
      <input aria-label="Playhead" type="range" :min="axisStart" :max="axisEnd" step="0.001" :value="clamp(cursor, axisStart, axisEnd)"
        :aria-valuetext="seconds(cursor)" :disabled="!projectDuration && !phases"
        @input="emit('seek', Number($event.currentTarget.value))" />
    </div>
    <div v-if="segments.length" class="hud-time-chart">
      <div class="hud-ticks" aria-hidden="true">
        <span v-for="(tick, idx) in ticks" :key="idx" :style="{left: size(tick)}">{{ formatted(tick) }}</span>
      </div>
      <div ref="plot" class="hud-time-rail">
        <span v-for="part in segments.filter(part => part.key !== 'fx')" :key="part.key" class="hud-time-segment"
          :class="part.key" aria-hidden="true" :style="{left: size(part.start), width: length(part)}"></span>
        <span v-if="isInView(cursor)" class="hud-time-cursor" aria-hidden="true" :style="{left: size(cursor)}"></span>
        <span v-if="selectedPart && isInView(selectedPart.end)" class="hud-key-time" aria-hidden="true" :style="{'--label-position': size(selectedPart.end)}">{{ selectedPart.name }} · {{ seconds(selectedPart.end) }}</span>
        <button v-for="part in segments" v-show="isInView(part.end)" :key="part.key" type="button" class="hud-time-key" role="slider"
          :class="[part.key, { 'is-active': part.key === selectedPart?.key }]" :aria-label="part.name"
          :aria-valuemin="formatted(part.start)" :aria-valuemax="formatted(maxKey(part))"
          :aria-valuenow="formatted(part.end)" :aria-valuetext="seconds(part.end)"
          :style="{left: size(part.end)}" :disabled="!part.multiplier"
          :title="`${part.name}: ${seconds(part.end)}`" @focus="chooseKey(part)" @click="chooseKey(part)"
          @keydown="onKey($event, part)" @pointerdown="startDrag($event, part)" @pointermove="moveDrag($event, part)"
          @pointerup="endDrag" @pointercancel="endDrag" @lostpointercapture="endDrag"><span aria-hidden="true"></span></button>
      </div>
      <div class="hud-key-legend" role="group" aria-label="Timing keys">
        <button v-for="part in segments" :key="part.key" type="button" class="hud-time-label" :class="part.key"
          :aria-pressed="part.key === selectedPart?.key" @click="chooseKey(part)">
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"
            stroke-linecap="round" stroke-linejoin="round"><path :d="icons[part.icon]" /></svg>
          <span>{{ part.name }}</span>
        </button>
      </div>
      <div v-if="selectedPart" class="hud-key-fields" role="group" :aria-label="`Edit ${selectedPart.name}`">
        <p class="hud-selected-key">{{ selectedPart.name }} · {{ seconds(selectedPart.end) }}</p>
        <label>Key time (s)
          <input :key="selectedPart.key" type="number" step="0.001" inputmode="decimal"
            :value="formatted(selectedPart.end)" :min="selectedPart.start" :max="selectedPart.start + selectedPart.multiplier * 120"
            :disabled="!selectedPart.multiplier" @change="editTime($event, selectedPart)" />
        </label>
        <label>{{ fieldName(selectedPart) }}
          <input :key="selectedPart.key" type="number" min="0" max="120" step="0.001" inputmode="decimal"
            :value="number(phases[selectedPart.key])" :disabled="!selectedPart.multiplier" @change="editDuration($event, selectedPart)" />
        </label>
      </div>
    </div>
    <p v-if="effectNote" class="hud-time-note">{{ effectNote }}</p>
    <p v-if="phases">Select or drag a key, or type the key time or phase duration to 0.001 s. Classic HUD can quantize timings in game.</p>
  </section>
</template>

<style scoped>
.hud-timeline { display:grid; gap:.45rem; padding:.65rem 1rem .75rem; border-block-start:1px solid var(--sl-color-gray-5); min-width:0; }
.hud-time-heading,.hud-scale-tools { display:flex; flex-wrap:wrap; gap:.3rem .6rem; align-items:end; }
.hud-scale-tools select { min-width:5.25rem; }
.hud-scale-tools input[type="range"] { width:min(14rem,50vw); accent-color:var(--sl-color-text-accent); }
.hud-scrub { display:flex; flex-wrap:wrap; align-items:center; gap:.35rem .65rem; font-size:.8rem; color:var(--sl-color-gray-2); }
.hud-timeline .hud-scrub > input[type="range"] { display:block; flex:1 1 8rem; min-width:0; width:auto; margin:0; border:0; padding:0; background:transparent; accent-color:var(--sl-color-text-accent); min-height:1.7rem; }
.hud-time-chart { display:grid; gap:.3rem; padding-inline:.65rem; }
.hud-ticks { position:relative; height:1rem; color:var(--sl-color-gray-3); font:.68rem var(--sl-font-mono); }
.hud-ticks span { position:absolute; transform:translateX(-50%); }
.hud-ticks span:first-child { transform:none; }
.hud-ticks span:last-child { transform:translateX(-100%); }
.hud-time-rail { --track-y:1.55rem; position:relative; height:3rem; isolation:isolate; }
.hud-time-rail::before,.hud-time-segment { position:absolute; top:calc(var(--track-y) - .125rem); height:.25rem; border-radius:.25rem; }
.hud-time-rail::before { content:''; inset-inline:0; background:var(--sl-color-gray-5); }
.hud-time-segment { background:var(--sl-color-gray-3); }
.hud-time-segment.hold { background:var(--sl-color-accent-high); opacity:.75; }
.hud-time-cursor { position:absolute; inset-block:calc(var(--track-y) - .45rem) 0; border-inline-start:1px solid var(--sl-color-text-accent); pointer-events:none; }
.hud-key-time { position:absolute; bottom:calc(100% - var(--track-y) + .52rem); left:clamp(min(7.1rem, 50%), var(--label-position), max(calc(100% - 7.1rem), 50%)); transform:translateX(-50%); color:var(--sl-color-white); background:var(--sl-color-bg-nav);
  border-radius:.2rem; padding:0 .2rem; font:.68rem/1.15 var(--sl-font-mono); z-index:2; white-space:nowrap; pointer-events:none; }
.hud-timeline button.hud-time-key { position:absolute; display:grid; place-items:center; top:var(--track-y);
  width:1.8rem; height:1.8rem; min-block-size:0; padding:0; border:0; background:transparent; transform:translate(-50%,-50%); touch-action:none; cursor:ew-resize; }
.hud-time-key.fadeIn,.hud-time-label.fadeIn { --phase-color: light-dark(#087680,#79e6eb); }
.hud-time-key.hold,.hud-time-label.hold { --phase-color: light-dark(#855310,#ffd17c); }
.hud-time-key.fadeOut,.hud-time-label.fadeOut { --phase-color: light-dark(#a53852,#ff9cb2); }
.hud-time-key.fx,.hud-time-label.fx { --phase-color: light-dark(#6941aa,#cba8fb); }
.hud-time-key span { width:.68rem; height:.68rem; border:1px solid var(--sl-color-bg); border-radius:.095rem; background:var(--phase-color); transform:rotate(45deg); }
.hud-time-key.is-active { z-index:2; }
.hud-time-key.is-active span { outline:1px solid var(--sl-color-text-accent); outline-offset:2px; }
.hud-time-key:focus-visible,.hud-time-key:hover { z-index:1; }
.hud-time-key:disabled { cursor:default; opacity:.4; }
.hud-key-legend,.hud-key-fields { display:flex; flex-wrap:wrap; gap:.3rem .55rem; }
.hud-timeline button.hud-time-label { display:inline-flex; align-items:center; gap:.3rem; min-height:1.85rem; padding:.22rem .45rem; font-size:.75rem; }
.hud-timeline button.hud-time-label[aria-pressed="true"] { border-color:var(--sl-color-text-accent); }
.hud-time-label svg { width:.9rem; height:.9rem; flex:none; color:var(--phase-color); }
.hud-selected-key { flex-basis:100%; }
.hud-key-fields label { min-width:0; }
.hud-key-fields input { width:7.3rem; max-width:100%; }
.hud-timeline p { margin:0; color:var(--sl-color-gray-2); font-size:.75rem; }
@media(max-width:31rem) { .hud-timeline { padding-inline:.65rem; } .hud-key-fields input { width:6.25rem; } }
</style>
