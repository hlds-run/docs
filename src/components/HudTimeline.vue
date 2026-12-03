<script setup>
import { computed, ref } from 'vue';
import { hudTimelinePhases } from '../lib/hud-generator.mjs';

const props = defineProps({
  playhead: { type: Number, default: 0 },
  projectDuration: { type: Number, default: 0 },
  layers: { type: Array, default: () => [] },
  selectedId: { type: Number, default: null },
  canDuplicate: { type: Boolean, default: true },
  overlapLabels: { type: Object, default: () => ({}) },
});
const emit = defineEmits(['seek', 'select-layer', 'change-phase', 'duplicate-layer', 'remove-layer']);
const gesture = ref(null);
const selectedKey = ref('fadeIn');
const icons = {
  sunrise: 'M3 16h18M6 13a6 6 0 0 1 12 0M12 2v3M5 6l2 2m12-2-2 2',
  sunset: 'M3 14h18M6 11a6 6 0 0 1 12 0M12 17v4m-2-2 2 2 2-2',
  stop: 'M5 5h14v14H5z',
  type: 'M4 20 9 4l5 16m-8-6h6m5 1h4m-2-2v4',
  blend: 'M4 6h16M4 12h16M4 18h16M7 4v4m5 2v4m5 2v4',
};
const tracks = computed(() => props.layers.map((item, index) => ({
  item, index, parts: hudTimelinePhases(item),
})));
const phases = computed(() => props.layers.find(layer => layer.id === props.selectedId));
const mode = computed(() => ['Fade', 'Flicker', 'Typewriter'][Number(phases.value?.effect)] ?? '');
const effectNote = computed(() => {
  if (mode.value === 'Flicker') return phases.value?.type === 'dhud'
    ? 'Flicker uses the same timing as Fade. DHUD carries only one color.'
    : 'Flicker can flash the second color while the message is drawn. It has no separate timed key.';
  if (mode.value === 'Typewriter') return phases.value?.type === 'dhud'
    ? 'Reveal time is per character. DHUD carries a single color.'
    : 'Reveal time is per character. The blend key sets the first character’s color transition; later characters repeat it. Fade out takes priority.';
  return '';
});
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
function number(value, min = 0, max = 120) {
  const n = Number(value);
  return Number.isFinite(n) ? clamp(n, min, max) : min;
}
const segments = computed(() => hudTimelinePhases(phases.value));
const selectedPart = computed(() => segments.value.find(part => part.key === selectedKey.value) ?? segments.value[0]);
const extent = computed(() => Math.max(4, number(props.projectDuration, 0, 1_000_000) + 2));
const scale = computed(() => gesture.value?.scale ?? extent.value);
const axisEnd = computed(() => scale.value);
const percent = value => clamp(value / scale.value * 100, 0, 100);
const size = value => `${percent(value)}%`;
const length = part => `${Math.max(0, percent(part.end) - percent(part.start))}%`;
const isInView = value => value >= -1e-8 && value <= axisEnd.value + 1e-8;
const cursor = computed(() => number(props.playhead, 0, 1_000_000));
const formatted = value => Number(value.toFixed(3)).toString();
const seconds = value => `${formatted(value)} s`;
const ticks = computed(() => {
  const ideal = scale.value / 4, magnitude = 10 ** Math.floor(Math.log10(ideal));
  const step = ([1, 2, 2.5, 5, 10].find(candidate => candidate * magnitude >= ideal) ?? 10) * magnitude;
  const labels = [0];
  for (let t = step; t <= scale.value - step * .45; t += step) labels.push(t);
  return [...labels, scale.value];
});
const maxKey = part => part.start + part.multiplier * 120;
function change(layerId, part, value) {
  if (!part.multiplier) return;
  const duration = clamp((value - part.start) / part.multiplier, 0, 120);
  emit('change-phase', layerId, part.key, Math.round(duration * 1000) / 1000);
}
function fieldName(part) {
  if (part.key === 'fadeIn') return mode.value === 'Typewriter' ? 'Per letter (s)' : 'Fade in (s)';
  return { hold: 'Hold (s)', fadeOut: 'Fade out (s)', fx: 'Color blend (s)' }[part.key];
}
function editDuration(event, part) {
  const field = event.currentTarget;
  const raw = field.valueAsNumber;
  const duration = Number.isFinite(raw) ? Math.round(number(raw) * 1000) / 1000 : number(phases.value?.[part.key]);
  field.value = String(duration);
  if (phases.value) emit('change-phase', phases.value.id, part.key, duration);
}
function editTime(event, part) {
  const field = event.currentTarget;
  const raw = field.valueAsNumber;
  const value = Number.isFinite(raw) ? clamp(raw, part.start, part.start + part.multiplier * 120) : part.end;
  field.value = formatted(value);
  if (phases.value) change(phases.value.id, part, value);
}
function chooseKey(layerId, part) {
  selectedKey.value = part.key;
  if (layerId !== props.selectedId) emit('select-layer', layerId);
}
function onKey(event, layerId, part) {
  const increments = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -10, PageUp: 10 };
  if (event.key !== 'Home' && event.key !== 'End' && !Object.hasOwn(increments, event.key)) return;
  event.preventDefault();
  chooseKey(layerId, part);
  const target = event.key === 'Home' ? part.start : event.key === 'End' ? Math.min(axisEnd.value, maxKey(part))
    : clamp(part.end + increments[event.key] * (event.altKey ? .001 : event.shiftKey ? .1 : .01) * part.multiplier, part.start, maxKey(part));
  change(layerId, part, target);
}
function startDrag(event, layerId, part) {
  if (event.button !== 0 || !part.multiplier || gesture.value) return;
  chooseKey(layerId, part);
  const width = event.currentTarget.parentElement.getBoundingClientRect().width;
  if (!width) return;
  gesture.value = { id: event.pointerId, layerId, key: part.key, width, scale: scale.value,
    downX: event.clientX, original: part.end };
  event.currentTarget.setPointerCapture(event.pointerId);
}
function moveDrag(event, layerId, part) {
  const drag = gesture.value;
  if (!drag || drag.id !== event.pointerId || drag.layerId !== layerId || drag.key !== part.key) return;
  change(layerId, part, clamp(drag.original + (event.clientX - drag.downX) / drag.width * drag.scale, part.start, Math.min(axisEnd.value, maxKey(part))));
}
function seekTrack(event) {
  if (event.target !== event.currentTarget) return;
  const {left, width} = event.currentTarget.getBoundingClientRect();
  if (width) emit('seek', clamp((event.clientX - left) / width, 0, 1) * scale.value);
}
function endDrag(event) {
  if (gesture.value?.id === event.pointerId) gesture.value = null;
}
</script>

<template>
  <section class="hud-timeline" aria-label="Animation timeline">
    <div class="hud-time-heading"><h3>Timeline <span v-if="mode" class="hud-time-mode">{{ mode }}</span></h3><output>{{ seconds(cursor) }}</output></div>
    <slot name="layers" />
    <div class="hud-scrub">
      <slot />
      <input aria-label="Playhead" type="range" min="0" :max="axisEnd" step="0.001" :value="clamp(cursor, 0, axisEnd)"
        :aria-valuetext="seconds(cursor)" :disabled="!projectDuration && !phases"
        @input="emit('seek', Number($event.currentTarget.value))" />
    </div>
    <div v-if="tracks.length" class="hud-time-chart">
      <div class="hud-tracks">
        <span aria-hidden="true"></span>
        <div class="hud-ticks" aria-hidden="true">
        <span v-for="(tick, idx) in ticks" :key="idx" :style="{left: size(tick)}">{{ formatted(tick) }}</span>
      </div>
        <template v-for="{item, index, parts} in tracks" :key="item.id">
          <div class="hud-track-header">
          <button type="button" class="hud-track-name" :aria-pressed="item.id === selectedId"
            :title="item.text.trim()" @click="emit('select-layer', item.id)">
            <strong>{{ index + 1 }} · {{ item.type.toUpperCase() }}</strong>
            <span class="hud-track-text">{{ item.text.replace(/\s+/g,' ').trim() || 'Untitled' }}</span>
            <span v-if="overlapLabels[item.id]" class="hud-track-warning" :title="overlapLabels[item.id]"
              :aria-label="overlapLabels[item.id]">⚠</span>
          </button>
            <div class="hud-track-actions">
              <button type="button" :disabled="!canDuplicate" :aria-label="`Duplicate message ${index + 1}`" title="Duplicate"
                @click="emit('duplicate-layer', item)">
                <svg viewBox="0 0 16 16" aria-hidden="true"><rect x="5" y="5" width="8" height="8" rx="1"/><path d="M3 9V3h6"/></svg>
              </button>
              <button type="button" class="hud-track-delete" :aria-label="`Remove message ${index + 1}`" title="Remove"
                @click="emit('remove-layer', {id:item.id, index:index + 1, event:$event})">
                <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 4 8 8m0-8-8 8"/></svg>
              </button>
            </div>
          </div>
          <div class="hud-time-rail" :class="{ 'is-current-track': item.id === selectedId }" @click="seekTrack">
            <span v-for="part in parts.filter(part => part.key !== 'fx')" :key="part.key" class="hud-time-segment"
              :class="part.key" aria-hidden="true" :style="{left: size(part.start), width: length(part)}"></span>
            <span v-if="isInView(cursor)" class="hud-time-cursor" aria-hidden="true" :style="{left: size(cursor)}"></span>
            <span v-if="item.id === selectedId && selectedPart && isInView(selectedPart.end)" class="hud-key-time" aria-hidden="true"
              :style="{'--label-position': size(selectedPart.end)}">{{ selectedPart.name }} · {{ seconds(selectedPart.end) }}</span>
            <button v-for="part in parts" v-show="isInView(part.end)" :key="part.key" type="button" class="hud-time-key" role="slider"
              :class="[part.key, { 'is-active': item.id === selectedId && part.key === selectedPart?.key }]"
              :aria-label="`Message ${index + 1}: ${part.name}`"
              :aria-valuemin="formatted(part.start)" :aria-valuemax="formatted(maxKey(part))"
              :aria-valuenow="formatted(part.end)" :aria-valuetext="seconds(part.end)"
              :style="{left: size(part.end)}" :disabled="!part.multiplier"
              :title="`${part.name}: ${seconds(part.end)}`" @focus="chooseKey(item.id, part)" @click="chooseKey(item.id, part)"
              @keydown="onKey($event, item.id, part)" @pointerdown="startDrag($event, item.id, part)"
              @pointermove="moveDrag($event, item.id, part)" @pointerup="endDrag" @pointercancel="endDrag"
              @lostpointercapture="endDrag"><span aria-hidden="true"></span></button>
          </div>
        </template>
      </div>
      <div class="hud-key-legend" role="group" aria-label="Timing keys">
        <button v-for="part in segments" :key="part.key" type="button" class="hud-time-label" :class="part.key"
          :aria-pressed="part.key === selectedPart?.key" @click="chooseKey(phases.id, part)">
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"
            stroke-linecap="round" stroke-linejoin="round"><path :d="icons[part.icon]" /></svg>
          <span>{{ part.name }}</span>
        </button>
      </div>
      <div v-if="selectedPart" class="hud-key-fields" role="group" :aria-label="`Edit ${selectedPart.name}`">
        <p class="hud-selected-key">Message {{ tracks.find(track => track.item.id === selectedId).index + 1 }} · {{ selectedPart.name }} · {{ seconds(selectedPart.end) }}</p>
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
    <p v-if="phases">All messages share one playhead. Drag any key or enter its time to 0.001 s. Classic HUD can quantize timings in game.</p>
  </section>
</template>

<style scoped>
.hud-timeline { display:grid; gap:.45rem; padding:.65rem 1rem .75rem; border-block-start:1px solid var(--sl-color-gray-5); min-width:0; }
.hud-time-heading { display:flex; flex-wrap:wrap; gap:.3rem .6rem; align-items:end; }
.hud-scrub { display:flex; flex-wrap:wrap; align-items:center; gap:.35rem .65rem; font-size:.8rem; color:var(--sl-color-gray-2); }
.hud-timeline .hud-scrub > input[type="range"] { display:block; flex:1 1 8rem; min-width:0; width:auto; margin:0; border:0; padding:0; background:transparent; accent-color:var(--sl-color-text-accent); min-height:1.7rem; }
.hud-time-chart { display:grid; gap:.5rem; padding-inline:.3rem .65rem; min-width:0; }
.hud-tracks { display:grid; grid-template-columns: minmax(7.5rem, min(35%, 14rem)) minmax(0, 1fr); align-items:center; column-gap:.65rem; }
.hud-track-header { display:flex; align-items:center; gap:.25rem; min-width:0; }
.hud-track-actions { display:flex; gap:.16rem; flex:none; }
.hud-timeline .hud-track-actions button { min-block-size:1.75rem; width:1.5rem; padding:.15rem; display:grid; place-items:center; }
.hud-track-actions svg { width:.85rem; height:.85rem; fill:none; stroke:currentColor; stroke-width:1.4; }
.hud-timeline .hud-track-actions .hud-track-delete { color:light-dark(#9e333c,#ff939d); }
.hud-timeline button.hud-track-name { display:flex; flex-wrap:wrap; align-items:center; gap:.15rem .4rem; width:100%; min-width:0;
  min-height:2rem; font-size:.72rem; text-align:start; line-height:1.2; padding:.2rem .35rem; }
.hud-track-name[aria-pressed="true"] { border-color:var(--sl-color-text-accent); }
.hud-track-text { min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; flex:1 1 4rem; }
.hud-track-warning { color:light-dark(#8f3e00,#ffae73); }
.hud-ticks { position:relative; height:1rem; color:var(--sl-color-gray-3); font:.68rem var(--sl-font-mono); }
.hud-ticks span { position:absolute; transform:translateX(-50%); }
.hud-ticks span:first-child { transform:none; }
.hud-ticks span:last-child { transform:translateX(-100%); }
.hud-time-rail { --track-y:1.55rem; position:relative; height:2.55rem; isolation:isolate; cursor:crosshair; }
.hud-time-rail::before,.hud-time-segment { position:absolute; top:calc(var(--track-y) - .125rem); height:.25rem; border-radius:.25rem; pointer-events:none; }
.hud-time-rail.is-current-track::before { background:var(--sl-color-gray-4); }
.hud-time-rail::before { content:''; inset-inline:0; background:var(--sl-color-gray-5); }
.hud-time-segment { background:var(--sl-color-gray-3); }
.hud-time-segment.hold { background:var(--sl-color-accent-high); opacity:.75; }
.hud-time-cursor { position:absolute; inset-block:0; border-inline-start:1px solid var(--sl-color-text-accent); pointer-events:none; z-index:1; }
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
@media(max-width:31rem) { .hud-timeline { padding-inline:.65rem; } .hud-key-fields input { width:6.25rem; } .hud-track-text { display:none; } }
</style>
