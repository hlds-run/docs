<script setup>
import { computed, ref } from 'vue';
import { hudTimelinePhases, previewEnd } from '../lib/hud-generator.mjs';
import { hudMotions, minMotionTime, maxMotionTime, normalizeMotionTime, normalizeMotionFadeIn } from '../lib/hud-motion.mjs';

const props = defineProps({
  playhead: { type: Number, default: 0 },
  projectDuration: { type: Number, default: 0 },
  layers: { type: Array, default: () => [] },
  selectedId: { type: Number, default: null },
  canDuplicate: { type: Boolean, default: true },
  overlapLabels: { type: Object, default: () => ({}) },
});
const emit = defineEmits(['seek', 'select-layer', 'change-phase', 'change-phases', 'duplicate-layer', 'remove-layer']);
const gesture = ref(null);
const selectedKey = ref('fadeIn');
const icons = {
  sunrise: 'M3 16h18M6 13a6 6 0 0 1 12 0M12 2v3M5 6l2 2m12-2-2 2',
  sunset: 'M3 14h18M6 11a6 6 0 0 1 12 0M12 17v4m-2-2 2 2 2-2',
  stop: 'M5 5h14v14H5z',
  type: 'M4 20 9 4l5 16m-8-6h6m5 1h4m-2-2v4',
  move: 'M4 17h4l6-10h6m-4-4 4 4-4 4',
  blend: 'M4 6h16M4 12h16M4 18h16M7 4v4m5 2v4m5 2v4',
};
const tracks = computed(() => props.layers.map((item, index) => ({
  item, index, parts: hudTimelinePhases(item),
})));
const phases = computed(() => props.layers.find(layer => layer.id === props.selectedId));
const motion = computed(() => phases.value?.motion && phases.value.motion !== 'none' ? phases.value.motion : null);
const mode = computed(() => motion.value ? hudMotions.find(([key]) => key === motion.value)?.[1]
  : ['Fade', 'Flicker', 'Typewriter'][Number(phases.value?.effect)] ?? '');
const effectNote = computed(() => {
  if (motion.value) return 'Travel is shown in 0.1-second steps. Text fades only while stationary, before travel and after the hold.';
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
const durationMax = part => part.key === 'motionTime' ? maxMotionTime : 120;
const durationMin = part => part.key === 'motionTime' ? minMotionTime : 0;
const timeStep = part => part.key === 'motionTime' || part.key === 'motionFadeIn' ? .1 : .001;
const normalizeDuration = (part, value) => part.key === 'motionTime' ? normalizeMotionTime(value)
  : part.key === 'motionFadeIn' ? normalizeMotionFadeIn(value) : Math.round(number(value) * 1000) / 1000;
const maxKey = part => part.start + part.multiplier * durationMax(part);
const minimumKeyGap = .001;
function minKey(layerId, part) {
  if (part.key !== 'fadeOut' && part.key !== 'motionFadeOut') return part.start + durationMin(part);
  const hold = tracks.value.find(track => track.item.id === layerId)?.parts.find(phase => phase.key === 'hold');
  return hold ? hold.start + minimumKeyGap : part.start;
}
function change(layerId, part, value, originalStart = part.start) {
  if (!part.multiplier) return;
  if (part.key === 'fadeOut' || part.key === 'motionFadeOut') {
    const minEnd = minKey(layerId, part);
    const newEnd = Math.max(value, minEnd);
    const newStart = Math.min(originalStart, newEnd - minimumKeyGap);
    const roundMs = time => Math.round(time * 1000) / 1000;
    emit('change-phases', layerId, {
      hold: Math.max(0, roundMs(newStart - (minEnd - minimumKeyGap))),
      [part.key]: Math.min(120, Math.max(minimumKeyGap, roundMs(newEnd - newStart))),
    });
    return;
  }
  const duration = clamp((value - part.start) / part.multiplier, durationMin(part), durationMax(part));
  emit('change-phase', layerId, part.key, normalizeDuration(part, duration));
}
function fieldName(part) {
  if (part.key === 'fadeIn') return mode.value === 'Typewriter' ? 'Per letter (s)' : 'Fade in (s)';
  return { motionTime: 'Travel (s)', motionFadeIn: 'Initial fade in (s)', hold: 'Hold (s)', fadeOut: 'Fade out (s)', motionFadeOut: 'Final fade out (s)', fx: 'Color blend (s)' }[part.key];
}
function editDuration(event, part) {
  const field = event.currentTarget;
  const raw = field.valueAsNumber;
  const value = Number.isFinite(raw) ? raw : phases.value?.[part.key];
  const duration = normalizeDuration(part, value);
  field.value = String(duration);
  if (phases.value) emit('change-phase', phases.value.id, part.key, duration);
}
function editTime(event, part) {
  const field = event.currentTarget;
  const raw = field.valueAsNumber;
  const value = Number.isFinite(raw) ? clamp(raw, minKey(phases.value.id, part), maxKey(part)) : part.end;
  const time = timeStep(part) === .1 ? part.start + normalizeDuration(part, value - part.start) : value;
  field.value = formatted(time);
  if (phases.value) change(phases.value.id, part, time);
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
  const target = event.key === 'Home' ? minKey(layerId, part) : event.key === 'End' ? Math.min(axisEnd.value, maxKey(part))
    : clamp(part.end + increments[event.key] * Math.max(timeStep(part), event.altKey ? .001 : event.shiftKey ? .1 : .01) * part.multiplier, minKey(layerId, part), maxKey(part));
  change(layerId, part, target);
}
function startDrag(event, layerId, part) {
  if (event.button !== 0 || !part.multiplier || gesture.value) return;
  chooseKey(layerId, part);
  const width = event.currentTarget.parentElement.getBoundingClientRect().width;
  if (!width) return;
  gesture.value = { id: event.pointerId, layerId, key: part.key, width, scale: scale.value,
    downX: event.clientX, original: part.end, originalStart: part.start };
  event.currentTarget.setPointerCapture(event.pointerId);
}
function moveDrag(event, layerId, part) {
  const drag = gesture.value;
  if (!drag || drag.id !== event.pointerId || drag.layerId !== layerId || drag.key !== part.key) return;
  change(layerId, part, clamp(drag.original + (event.clientX - drag.downX) / drag.width * drag.scale, minKey(layerId, part), Math.min(axisEnd.value, drag.originalStart + part.multiplier * durationMax(part))), drag.originalStart);
}
function shiftLayer(layer, value) {
  emit('select-layer', layer.id);
  emit('change-phase', layer.id, 'delay', Math.round(number(value) * 1000) / 1000);
}
function startLayerDrag(event, layer) {
  if (event.button !== 0 || gesture.value) return;
  const width = event.currentTarget.parentElement.getBoundingClientRect().width;
  if (!width) return;
  emit('select-layer', layer.id);
  gesture.value = { id: event.pointerId, layerId: layer.id, key: 'delay', width,
    scale: scale.value, downX: event.clientX, original: layer.delay };
  event.currentTarget.setPointerCapture(event.pointerId);
}
function moveLayerDrag(event, layer) {
  const drag = gesture.value;
  if (!drag || drag.id !== event.pointerId || drag.layerId !== layer.id || drag.key !== 'delay') return;
  shiftLayer(layer, drag.original + (event.clientX - drag.downX) / drag.width * drag.scale);
}
function layerKey(event, layer) {
  const steps = { ArrowLeft:-1, ArrowDown:-1, ArrowRight:1, ArrowUp:1, PageUp:10, PageDown:-10 };
  if (!Object.hasOwn(steps, event.key) && event.key !== 'Home' && event.key !== 'End') return;
  event.preventDefault();
  const amount = event.altKey ? .001 : event.shiftKey ? .1 : .01;
  shiftLayer(layer, event.key === 'Home' ? 0 : event.key === 'End' ? Math.min(120, axisEnd.value) : layer.delay + steps[event.key] * amount);
}
function editDelay(event) {
  const field = event.currentTarget;
  const value = Number.isFinite(field.valueAsNumber) ? field.valueAsNumber : phases.value.delay;
  field.value = formatted(Math.round(number(value) * 1000) / 1000);
  shiftLayer(phases.value, value);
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
          <div class="hud-track-header" :class="{ 'is-selected': item.id === selectedId }">
          <button type="button" class="hud-track-name" :aria-pressed="item.id === selectedId"
            :title="item.text.trim()" @click="emit('select-layer', item.id)">
            <strong>{{ index + 1 }} · {{ item.type.toUpperCase() }}</strong>
            <span class="hud-track-text">{{ item.text.replace(/\s+/g,' ').trim() || 'Untitled' }}</span>
            <span v-if="overlapLabels[item.id]" class="hud-track-warning" :title="overlapLabels[item.id]"
              :aria-label="overlapLabels[item.id]">⚠</span>
          </button>
            <div class="hud-track-actions">
              <button type="button" class="hud-track-action" :disabled="!canDuplicate" :aria-label="`Duplicate message ${index + 1}`" title="Duplicate"
                @click="emit('duplicate-layer', item)">
                <svg viewBox="0 0 16 16" aria-hidden="true"><rect x="5" y="5" width="8" height="8" rx="1"/><path d="M3 9V3h6"/></svg>
              </button>
              <button type="button" class="hud-track-action hud-track-delete" :aria-label="`Remove message ${index + 1}`" title="Remove"
                @click="emit('remove-layer', {id:item.id, index:index + 1, event:$event})">
                <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 4 8 8m0-8-8 8"/></svg>
              </button>
            </div>
            <svg v-if="item.id === selectedId" class="hud-track-outline" aria-hidden="true" focusable="false">
              <rect />
            </svg>
          </div>
          <div class="hud-time-rail" :class="{ 'is-current-track': item.id === selectedId }" @click="seekTrack">
            <span v-for="part in parts.filter(part => part.key !== 'fx')" :key="part.key" class="hud-time-segment"
              :class="part.key" aria-hidden="true" :style="{left: size(part.start), width: length(part)}"></span>
            <button type="button" class="hud-time-key hud-track-handle" role="slider"
              :aria-label="`Message ${index + 1}: Start time`" aria-valuemin="0" aria-valuemax="120"
              :aria-valuenow="formatted(item.delay)" :aria-valuetext="seconds(item.delay)"
              :title="`Move message ${index + 1} · Starts at ${seconds(item.delay)}`"
              :style="{left: size(item.delay), width: length({start:item.delay, end:previewEnd(item)})}"
              @click="emit('select-layer', item.id)" @keydown="layerKey($event, item)"
              @pointerdown="startLayerDrag($event, item)" @pointermove="moveLayerDrag($event, item)"
              @pointerup="endDrag" @pointercancel="endDrag" @lostpointercapture="endDrag"></button>
            <span v-if="isInView(cursor)" class="hud-time-cursor" aria-hidden="true" :style="{left: size(cursor)}"></span>
            <span v-if="item.id === selectedId && selectedPart && isInView(selectedPart.end)" class="hud-key-time" aria-hidden="true"
              :style="{'--label-position': size(selectedPart.end)}">{{ selectedPart.name }} · {{ seconds(selectedPart.end) }}</span>
            <button v-for="part in parts" v-show="isInView(part.end)" :key="part.key" type="button" class="hud-time-key" role="slider"
              :class="[part.key, { 'is-active': item.id === selectedId && part.key === selectedPart?.key }]"
              :aria-label="`Message ${index + 1}: ${part.name}`"
              :aria-valuemin="formatted(Math.min(part.end, minKey(item.id, part)))" :aria-valuemax="formatted(maxKey(part))"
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
        <label>Start time (s)
          <input type="number" step="0.001" min="0" max="120" inputmode="decimal"
            :value="formatted(phases.delay)" @change="editDelay" />
        </label>
        <label>Key time (s)
          <input :key="selectedPart.key" type="number" :step="timeStep(selectedPart)" inputmode="decimal"
            :value="formatted(selectedPart.end)" :min="Math.min(selectedPart.end, minKey(phases.id, selectedPart))" :max="maxKey(selectedPart)"
            :disabled="!selectedPart.multiplier" @change="editTime($event, selectedPart)" />
        </label>
        <label>{{ fieldName(selectedPart) }}
          <input :key="selectedPart.key" type="number" :min="durationMin(selectedPart)" :max="durationMax(selectedPart)" :step="timeStep(selectedPart)" inputmode="decimal"
            :value="number(phases[selectedPart.key])" :disabled="!selectedPart.multiplier" @change="editDuration($event, selectedPart)" />
        </label>
      </div>
    </div>
    <p v-if="effectNote" class="hud-time-note">{{ effectNote }}</p>
    <p v-if="phases">Drag the bar to move the whole message. Drag a key to edit one phase. All messages share one playhead. Classic HUD can quantize timings in game.</p>
  </section>
</template>

<style scoped>
.hud-timeline { display:grid; gap:.45rem; padding:.65rem 1rem .75rem; border-block-start:1px solid var(--sl-color-gray-5); min-width:0; }
.hud-time-heading { display:flex; flex-wrap:wrap; gap:.3rem .6rem; align-items:end; }
.hud-scrub { display:flex; flex-wrap:wrap; align-items:center; gap:.35rem .65rem; font-size:.8rem; color:var(--sl-color-gray-2); }
.hud-timeline .hud-scrub > input[type="range"] { display:block; flex:1 1 8rem; min-width:0; width:auto; margin:0; border:0; padding:0; background:transparent; accent-color:var(--sl-color-text-accent); min-height:1.7rem; }
.hud-time-chart { display:grid; gap:.5rem; padding-inline:.3rem .65rem; min-width:0; }
.hud-tracks { display:grid; grid-template-columns: minmax(7.5rem, min(35%, 14rem)) minmax(0, 1fr); align-items:center; column-gap:.65rem; }
.hud-track-header { position:relative; display:flex; align-items:stretch; min-width:0; border:1px solid var(--sl-color-gray-5); border-radius:.34rem; background:var(--sl-color-bg-nav); }
.hud-track-header.is-selected { border-color:transparent; background:var(--sl-color-accent-low); }
.hud-track-outline { position:absolute; inset:-1px; width:calc(100% + 2px); height:calc(100% + 2px); pointer-events:none; }
.hud-track-outline rect { x:1px; y:1px; width:calc(100% - 2px); height:calc(100% - 2px); rx:4px;
  fill:none; stroke:var(--sl-color-text-accent); stroke-width:1.5; stroke-dasharray:4 3;
  animation:hud-active-track-dash .65s linear infinite; }
@keyframes hud-active-track-dash { to { stroke-dashoffset:-7; } }
@media (prefers-reduced-motion: reduce) { .hud-track-outline rect { animation:none; } }
.hud-track-actions { display:flex; flex:none; align-items:stretch; border-inline-start:1px solid var(--sl-color-gray-5); }
.hud-timeline .hud-track-actions .hud-track-action { min-block-size:2rem; flex:0 0 1.75rem; inline-size:1.75rem; min-inline-size:0; padding:0; display:grid;
  place-items:center; border:0; border-radius:0; background:transparent; color:var(--sl-color-text); }
.hud-timeline .hud-track-actions .hud-track-action:last-child { border-start-end-radius:.28rem; border-end-end-radius:.28rem; }
.hud-timeline .hud-track-actions .hud-track-action:not(:disabled):hover { background:var(--sl-color-gray-6); }
.hud-track-actions svg { width:.85rem; height:.85rem; fill:none; stroke:currentColor; stroke-width:1.4; pointer-events:none; }
.hud-timeline .hud-track-actions .hud-track-delete { color:light-dark(#9e333c,#ff939d); }
.hud-timeline button.hud-track-name { display:flex; flex:1 1 0; align-items:center; gap:.3rem; min-width:0;
  min-block-size:2rem; border:0; border-radius:.28rem 0 0 .28rem; background:transparent; color:var(--sl-color-text);
  font-size:.72rem; text-align:start; line-height:1.2; padding:.2rem .35rem; }
.hud-track-name strong { white-space:nowrap; }
.hud-track-header button:focus-visible { z-index:1; outline:2px solid var(--sl-color-text-accent); outline-offset:-2px; }
.hud-track-text { min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; flex:1 1 4rem; }
.hud-track-warning { color:light-dark(#8f3e00,#ffae73); }
.hud-ticks { position:relative; height:1rem; color:var(--sl-color-gray-3); font:.68rem var(--sl-font-mono); }
.hud-ticks span { position:absolute; transform:translateX(-50%); }
.hud-ticks span:first-child { transform:none; }
.hud-ticks span:last-child { transform:translateX(-100%); }
.hud-time-rail { --track-y:1.55rem; position:relative; height:3.1rem; isolation:isolate; cursor:crosshair; }
.hud-time-rail::before,.hud-time-segment { position:absolute; top:calc(var(--track-y) - .125rem); height:.25rem; border-radius:.25rem; pointer-events:none; }
.hud-time-rail.is-current-track::before { background:var(--sl-color-gray-4); }
.hud-time-rail::before { content:''; inset-inline:0; background:var(--sl-color-gray-5); }
.hud-time-segment { background:var(--sl-color-gray-3); }
.hud-time-segment.motionTime { background: light-dark(#155ca1,#86c6ff); opacity:.8; }
.hud-time-segment.motionFadeIn { background: light-dark(#087680,#79e6eb); opacity:.8; }
.hud-time-segment.hold { background:var(--sl-color-accent-high); opacity:.75; }
.hud-time-cursor { position:absolute; inset-block:0; border-inline-start:1px solid var(--sl-color-text-accent); pointer-events:none; z-index:1; }
.hud-key-time { position:absolute; bottom:calc(100% - var(--track-y) + .52rem); left:clamp(min(7.1rem, 50%), var(--label-position), max(calc(100% - 7.1rem), 50%)); transform:translateX(-50%); color:var(--sl-color-white); background:var(--sl-color-bg-nav);
  border-radius:.2rem; padding:0 .2rem; font:.68rem/1.15 var(--sl-font-mono); z-index:2; white-space:nowrap; pointer-events:none; }
.hud-timeline button.hud-time-key { position:absolute; display:grid; place-items:center; top:var(--track-y);
  width:1.8rem; height:1.8rem; min-block-size:0; padding:0; border:0; background:transparent; transform:translate(-50%,-50%); touch-action:none; cursor:ew-resize; }
.hud-timeline button.hud-track-handle { top:2.52rem; height:.82rem; min-inline-size:.85rem; border-radius:.2rem;
  transform:translateY(-28%); cursor:grab; background:var(--sl-color-gray-5); }
.hud-timeline button.hud-track-handle::after { content:''; width:min(1rem, 55%); border-block:1px solid var(--sl-color-gray-2); height:.23rem; }
.hud-timeline .is-current-track button.hud-track-handle { background:var(--sl-color-accent-low); }
.hud-timeline button.hud-track-handle:active { cursor:grabbing; }
.hud-time-key.motionTime,.hud-time-label.motionTime { --phase-color: light-dark(#155ca1,#86c6ff); }
.hud-time-key:is(.fadeIn,.motionFadeIn),.hud-time-label:is(.fadeIn,.motionFadeIn) { --phase-color: light-dark(#087680,#79e6eb); }
.hud-time-key.hold,.hud-time-label.hold { --phase-color: light-dark(#855310,#ffd17c); }
.hud-time-key:is(.fadeOut,.motionFadeOut),.hud-time-label:is(.fadeOut,.motionFadeOut) { --phase-color: light-dark(#a53852,#ff9cb2); }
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
