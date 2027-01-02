<script setup>
import { fromContextGroups } from "../lib/goldsrc-assets/studio-command-registry.mjs";
import { computed, onBeforeUnmount, ref, shallowRef, useId, watch } from 'vue';
import GoldSrcViewerContextMenu from './GoldSrcViewerContextMenu.vue';
import GoldSrcStudioProgress from './GoldSrcStudioProgress.vue';
import {MAP_ARCHIVE_ACCEPT,isMapArchive} from '../lib/goldsrc-assets/map-package-resources.ts';
import {createOperationProgress} from '../lib/goldsrc-assets/studio-operation-progress.mjs';
import { createViewerContextGesture } from '../lib/goldsrc-assets/viewer-context-gesture.mjs';
import {
  DEM_LIMITS, DEM_TYPES, findStudioDemoRecord, inspectStudioDemo, readStudioDemoRecord, studioDemoRecord,
} from '../lib/goldsrc-assets/studio-dem.mjs';

const fileInput = ref(null);
const id = useId();
const demo = shallowRef(null);
const loading = ref(false);
const progress = ref(null);
const failure = ref('');
const detailFailure = ref('');
const selectedSection = ref(0);
const selectedRecord = ref(0);
const recordDetails = shallowRef(null);
const seekTime = ref('');
let loader = null, details = null;

const section = computed(() => demo.value?.sections[selectedSection.value] ?? null);
const timeline = computed(() => section.value?.timeline ?? null);
const record = computed(() => studioDemoRecord(section.value, selectedRecord.value));
const count = computed(() => timeline.value?.count ?? 0);
const formatNumber = new Intl.NumberFormat('en');
const countText = (n) => n == null ? '—' : formatNumber.format(n);
const secondText = (n) => Number.isFinite(n) ? n.toFixed(3) + ' s' : '—';
const hex = (n) => n == null ? '—' : '0x' + n.toString(16).padStart(8, '0');
const typeText = (n) => n === 0 ? 'Loading' : n === 1 ? 'Playback' : n == null ? 'Recovered' : 'Type ' + n;

function bytes(n) {
  if (!Number.isFinite(n)) return '—';
  if (n < 1024) return countText(n) + ' B';
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KiB';
  return (n / (1024 * 1024)).toFixed(2) + ' MiB';
}
function describeField(key, value) {
  if (Array.isArray(value)) return value.map((v) => Number.isFinite(v) ? v.toFixed(3) : '—').join(', ');
  if (key === 'weaponBits' || key === 'flags') return Number.isInteger(value) ? hex(value >>> 0) : '—';
  if (key.endsWith('Bytes')) return bytes(value);
  if (key === 'timestamp' || key === 'delay') return secondText(value);
  if (value == null || value === '') return '—';
  return String(value);
}
const fieldNames = {
  timestamp: 'Packet state time', cameraOrigin: 'Recorded camera origin', cameraAngles: 'Recorded view angles',
  simulatedOrigin: 'Simulated origin', recordedView: 'Recorded view position', viewModel: 'View model index',
  incomingSequence: 'Incoming sequence', outgoingSequence: 'Outgoing sequence', messageBytes: 'Network payload',
  commandText: 'Command text (not executed)', clientOrigin: 'Client origin', weaponBits: 'Weapon bitmask',
  fieldOfView: 'Field of view', eventIndex: 'Event index', entityIndex: 'Entity index', eventOrigin: 'Event origin',
  sampleBytes: 'Sample name length', bufferBytes: 'Buffer size',
};

const rows = computed(() => {
  const size = count.value;
  const start = Math.max(0, Math.min(size - 9, selectedRecord.value - 4));
  return Array.from({ length: Math.min(9, size) }, (_, i) => studioDemoRecord(section.value, start + i));
});
const recordTypes = computed(() => (timeline.value?.histogram ?? []).flatMap((n, kind) => n ? [{ n, kind }] : []));
const density = computed(() => {
  const t = timeline.value;
  if (!t || t.count < 2 || t.maxTime <= t.minTime) return [];
  const bins = new Uint32Array(40);
  const scale = bins.length / (t.maxTime - t.minTime);
  for (const n of t.times) bins[Math.min(bins.length - 1, Math.max(0, Math.floor((n - t.minTime) * scale)))]++;
  const peak = Math.max(...bins);
  return Array.from(bins, (n, index) => ({
    n, at: t.minTime + (index + 0.5) / bins.length * (t.maxTime - t.minTime),
    height: n ? Math.round(14 + 86 * Math.sqrt(n / peak)) + '%' : '6%',
  }));
});
const timelineMenu = ref(null);
const clickedTime = ref(null);
const timelineGesture = createViewerContextGesture((event) => {
  const box = event.currentTarget.getBoundingClientRect();
  const fraction = Math.max(0, Math.min(1, (event.clientX - box.left) / Math.max(1, box.width)));
  clickedTime.value = event.type === 'pointerup' ? timeline.value.minTime + fraction * (timeline.value.maxTime - timeline.value.minTime) : null;
  void timelineMenu.value?.openEvent(event);
}, () => density.value.length > 0);
const timelineGroups = computed(() => [{
  id: 'navigate', label: 'Navigate recording', items: [
    ...(clickedTime.value === null ? [] : [{ id: 'jump', label: 'Jump to ' + secondText(clickedTime.value) }]),
    { id: 'first', label: 'First record', icon: 'restart', disabled: selectedRecord.value === 0 },
    { id: 'previous', label: 'Previous record', icon: 'previous', disabled: selectedRecord.value === 0 },
    { id: 'next', label: 'Next record', icon: 'next', disabled: selectedRecord.value >= count.value - 1 },
    { id: 'last', label: 'Last record', disabled: selectedRecord.value >= count.value - 1 },
  ],
}]);
function chooseTimelineContext(id) {
  if (id === 'jump' && clickedTime.value !== null) jumpTime(clickedTime.value);
  else if (id === 'first') changeRecord(0);
  else if (id === 'previous') changeRecord(selectedRecord.value - 1);
  else if (id === 'next') changeRecord(selectedRecord.value + 1);
  else if (id === 'last') changeRecord(count.value - 1);
}
watch([demo, selectedSection], () => timelineMenu.value?.close());
const progressLabel=computed(()=>progress.value?.label??'Reading local recording…');

function changeSection(index) {
  selectedSection.value = Math.max(0, Math.min((demo.value?.sections.length ?? 1) - 1, index));
  selectedRecord.value = 0;
  seekTime.value = '';
}
function changeRecord(index) {
  selectedRecord.value = Math.max(0, Math.min(count.value - 1, Math.round(index)));
}
function jumpTime(time) {
  if (time === '' || !Number.isFinite(Number(time))) return;
  const index = findStudioDemoRecord(section.value, Number(time));
  if (index >= 0) changeRecord(index);
}

const emit = defineEmits(['opened','open-archive']);
async function openFiles(files) {
  const incoming = Array.from(files ?? []);
  const file = incoming.find((item) => /\.dem$/i.test(item.name));
  if (!file) {
    failure.value = 'Choose a local GoldSrc .dem recording or archive.';
    return false;
  }
  loader?.abort();
  const request = new AbortController();
  loader = request;
  details?.abort();
  demo.value = null;
  recordDetails.value = null;
  failure.value = '';
  loading.value = true;
  progress.value = null;
  const measure=createOperationProgress();
  try {
    const next = await inspectStudioDemo(file, {
      signal: request.signal,
      onProgress: (nextProgress) => { if (!request.signal.aborted) progress.value = measure({phase:'index',bytes:nextProgress.offset,total:nextProgress.byteLength},'Indexing demo · '+countText(nextProgress.indexedRecords)+' records'); },
    });
    if (request.signal.aborted) return false;
    demo.value = next;
    emit('opened', file);
    const playback = next.sections.findIndex((item) => item.type === 1 && item.timeline.count > 0);
    changeSection(playback < 0 ? Math.max(0, next.sections.findIndex((item) => item.timeline.count > 0)) : playback);
    return true;
  } catch (reason) {
    if (!request.signal.aborted) failure.value = reason?.message ?? String(reason);
    return false;
  } finally {
    if (loader === request) {
      loading.value = false;
      progress.value = null;
      loader = null;
    }
  }
}

function onFile(event) {
  const selected = Array.from(event.target.files ?? []);
  if (selected.some(file=>isMapArchive(file.name)))emit('open-archive',selected);else if (selected.length) void openFiles(selected);
  event.target.value = '';
}

watch(record, async (next) => {
  details?.abort();
  recordDetails.value = null;
  detailFailure.value = '';
  if (!next || !demo.value) return;
  seekTime.value = String(Number(next.time.toFixed(4)));
  const request = new AbortController();
  details = request;
  try {
    const loaded = await readStudioDemoRecord(demo.value, selectedSection.value, next.index, { signal: request.signal });
    if (!request.signal.aborted) recordDetails.value = loaded;
  } catch (reason) {
    if (!request.signal.aborted) detailFailure.value = reason?.message ?? String(reason);
  }
}, { immediate: true });

onBeforeUnmount(() => { loader?.abort(); details?.abort(); });
function studioDocument(){return demo.value?{name:demo.value.name}:null}
function studioCommands(){if(!(demo.value))return [];return [...fromContextGroups(timelineGroups.value,chooseTimelineContext,'goldsrcdemoviewer').map(command=>({...command,stage:/export|download|save frame/i.test(command.label)?'export':undefined})),]}
function openStudioMenu(event){if(!(demo.value)||!timelineMenu.value)return false;void timelineMenu.value.openEvent(event);return true}
defineExpose({openFiles,studioDocument,studioCommands,openStudioMenu});
</script>

<template>
  <section class="dem not-content" :aria-labelledby="id + '-title'">
    <div class="dem-intro">
      <div>
        <span class="dem-kicker">GOLDSRC · DEM PROTOCOL 5</span>
        <h2 :id="id + '-title'">Demo Inspector</h2>
        <p>Inspect a local recording’s map, sections and frame metadata. Nothing is uploaded.</p>
      </div>
      <input ref="fileInput" type="file" :accept="'.dem,'+MAP_ARCHIVE_ACCEPT" hidden @change="onFile" />
      <button type="button" class="dem-open" @click="fileInput?.click()">Open DEM / archive</button>
    </div>

    <p v-if="failure" class="dem-notice dem-error" role="alert">{{ failure }}</p>
    <div v-if="loading" class="dem-notice"><GoldSrcStudioProgress :label="progressLabel" :value="progress?.value"/><button type="button" @click="loader?.abort()">Cancel inspection</button></div>
    <div v-if="!demo && !loading && !failure" class="dem-empty">
      <strong>Choose a GoldSrc recording to inspect</strong>
      <p>Works with Half-Life, Counter-Strike 1.6 and other games that record GoldSrc demo protocol 5. Source and Source 2 demos use different formats.</p>
    </div>

    <div v-if="demo" class="dem-content">
      <div class="dem-file">
        <strong>{{ demo.name }}</strong>
        <span>{{ bytes(demo.header.byteLength) }} · {{ countText(demo.sections.length) }} sections · {{ countText(demo.indexedRecords) }} indexed records</span>
      </div>
      <ul v-if="demo.issues.length || demo.limited" class="dem-notice">
        <li v-for="issue in demo.issues" :key="issue">{{ issue }}</li>
        <li v-if="demo.limited">Only the first {{ countText(DEM_LIMITS.indexedRecords) }} records are indexed.</li>
      </ul>
      <dl class="dem-card dem-summary">
        <div><dt>Map</dt><dd>{{ demo.header.mapName || '—' }}</dd></div>
        <div><dt>Game directory</dt><dd>{{ demo.header.gameDirectory || '—' }}</dd></div>
        <div><dt>Demo / network protocol</dt><dd>{{ demo.header.demoProtocol }} / {{ demo.header.networkProtocol }}</dd></div>
        <div><dt>Recorded map checksum</dt><dd><code>{{ hex(demo.header.mapChecksum) }}</code></dd></div>
      </dl>

      <div v-if="section" class="dem-card dem-section">
        <label :for="id + '-section'">Recording section</label>
        <select :id="id + '-section'" :value="selectedSection" @change="changeSection(Number($event.target.value))">
          <option v-for="(item, idx) in demo.sections" :key="idx" :value="idx">{{ idx + 1 }} · {{ item.description || typeText(item.type) }}</option>
        </select>
        <dl class="dem-summary dem-section-info">
          <div><dt>Section type</dt><dd>{{ typeText(section.type) }}</dd></div>
          <div><dt>Directory duration</dt><dd>{{ secondText(section.duration) }}</dd></div>
          <div><dt>Recorded frame count</dt><dd>{{ countText(section.recordedFrames) }}</dd></div>
          <div><dt>Indexed records</dt><dd>{{ countText(count) }}</dd></div>
          <div><dt>Byte offset</dt><dd>{{ countText(section.offset) }}</dd></div>
          <div><dt>Data size</dt><dd>{{ bytes(section.byteLength) }}</dd></div>
          <div v-if="section.declaredByteLength != null && section.declaredByteLength !== section.byteLength"><dt>Declared data size</dt><dd>{{ bytes(section.declaredByteLength) }}</dd></div>
          <div><dt>Flags</dt><dd>{{ hex(section.flags) }}</dd></div>
          <div><dt>CD track</dt><dd>{{ countText(section.cdTrack) }}</dd></div>
        </dl>
        <ul v-if="section.issues.length" class="dem-notice">
          <li v-for="issue in section.issues" :key="issue">{{ issue }}</li>
        </ul>
      </div>

      <div v-if="record" class="dem-card dem-timeline">
        <div class="dem-timeline-header">
          <div><h3>Recorded timeline</h3><span>{{ secondText(timeline.minTime) }} to {{ secondText(timeline.maxTime) }}</span></div>
          <form class="dem-seek" @submit.prevent="jumpTime(seekTime)">
            <label :for="id + '-time'">Jump to time (s)</label>
            <div><input :id="id + '-time'" v-model="seekTime" type="number" step="any" inputmode="decimal" /><button type="submit">Go</button></div>
          </form>
        </div>
        <div v-if="density.length" class="dem-density" role="img" tabindex="0" aria-haspopup="menu"
          aria-label="Density of indexed records over time. Right-click or press Shift+F10 for timeline actions."
          @pointerdown="timelineGesture.down" @pointermove="timelineGesture.move" @pointerup="timelineGesture.up"
          @pointercancel="timelineGesture.cancel" @pointerleave="timelineGesture.cancel" @contextmenu="timelineGesture.native" @keydown="timelineGesture.key">
          <span v-for="(bin, i) in density" :key="i" :style="{ height: bin.height }" :class="{ 'dem-bin-active': Math.abs(bin.at - record.time) <= (timeline.maxTime - timeline.minTime) / density.length / 2 }"></span>
        </div>
        <GoldSrcViewerContextMenu ref="timelineMenu" label="Demo timeline actions" :groups="timelineGroups" @select="chooseTimelineContext" />
        <div class="dem-transport">
          <button type="button" aria-label="Previous record" :disabled="selectedRecord <= 0" @click="changeRecord(selectedRecord - 1)">‹</button>
          <input type="range" aria-label="Select record by position" :aria-valuetext="countText(selectedRecord + 1) + ' of ' + countText(count) + ', ' + secondText(record.time)"
            min="0" :max="count - 1" :value="selectedRecord" @input="changeRecord(Number($event.target.value))" />
          <button type="button" aria-label="Next record" :disabled="selectedRecord + 1 >= count" @click="changeRecord(selectedRecord + 1)">›</button>
          <output>{{ countText(selectedRecord + 1) }} / {{ countText(count) }}</output>
        </div>
        <div v-if="recordTypes.length" class="dem-kinds" aria-label="Record types in this section">
          <span v-for="item in recordTypes" :key="item.kind">{{ DEM_TYPES[item.kind] }} <b>{{ countText(item.n) }}</b></span>
        </div>
        <div class="dem-timeline-split">
          <div class="dem-record-list">
            <table>
              <caption class="dem-reader-only">Records near the current selection</caption>
              <thead><tr><th scope="col">Record</th><th scope="col">Time</th><th scope="col">Type</th></tr></thead>
              <tbody>
                <tr v-for="item in rows" :key="item.index" :class="{ 'dem-selected': item.index === selectedRecord }">
                  <td><button type="button" :aria-current="item.index === selectedRecord ? 'true' : null" @click="changeRecord(item.index)">{{ countText(item.index + 1) }}</button></td>
                  <td>{{ secondText(item.time) }}</td><td>{{ DEM_TYPES[item.kind] }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <div class="dem-frame">
            <h4>{{ DEM_TYPES[record.kind] }}</h4>
            <dl class="dem-summary">
              <div><dt>Recorded frame</dt><dd>{{ countText(record.frame) }}</dd></div>
              <div><dt>Byte offset</dt><dd>{{ countText(record.offset) }}</dd></div>
              <div><dt>Record size</dt><dd>{{ bytes(record.byteLength) }}</dd></div>
              <div v-for="(value, key) in recordDetails?.fields ?? {}" :key="key">
                <dt>{{ fieldNames[key] || key.replace(/([A-Z])/g, ' $1') }}</dt>
                <dd><code>{{ describeField(key, value) }}</code></dd>
              </div>
            </dl>
            <p v-if="detailFailure" class="dem-notice dem-error">{{ detailFailure }}</p>
          </div>
        </div>
      </div>
    </div>
    <p class="dem-note"><strong>Inspecting is not replaying.</strong> The timeline reads recorded metadata. Rendering a demo requires a compatible game engine and the matching map, models, textures and sounds.</p>
  </section>
</template>

<style scoped>
.dem {
  --dem-border: var(--sl-color-gray-5, #334155);
  --dem-panel: var(--sl-color-bg-sidebar, #121b2c);
  --dem-text: var(--sl-color-white, #eef2ff);
  --dem-muted: var(--sl-color-gray-3, #a4b3cc);
  --dem-accent: var(--sl-color-accent-high, #8ee8ea);
  display: grid;
  gap: 1rem;
  color: var(--dem-text);
  min-width: 0;
}
.dem button, .dem select, .dem input[type='number'] {
  border-radius: .45rem;
  border: 1px solid var(--dem-border);
  background: var(--sl-color-bg, #152238);
  color: inherit;
  font: inherit;
  padding: .38rem .62rem;
}
.dem button { cursor: pointer; font-weight: 560; }
.dem button:hover:not(:disabled) { border-color: var(--dem-accent); }
.dem button:disabled { opacity: .48; cursor: default; }
.dem :is(button,input,select):focus-visible { outline: 2px solid var(--dem-accent); outline-offset: 2px; }
.dem button.dem-open {
  background: var(--sl-color-accent, #346d7e);
  color: var(--sl-color-text-invert, #091323);
  padding: .57rem .88rem;
  white-space: nowrap;
}
.dem-intro { display: flex; justify-content: space-between; align-items: flex-start; gap: .75rem; }
.dem-intro :is(h2,p), .dem-empty p, .dem-note { margin: 0; }
.dem-intro p, .dem-empty p, .dem-note, .dem-file span, .dem-timeline-header span { color: var(--dem-muted); }
.dem-kicker { color: var(--dem-accent); font: 650 .71rem var(--sl-font-mono,monospace); letter-spacing: .12em; }
.dem-content { display: grid; gap: .8rem; }
.dem-file { display: flex; justify-content: space-between; gap: .4rem .8rem; flex-wrap: wrap; overflow-wrap: anywhere; }
.dem-file span { font-size: .86rem; }
.dem-card, .dem-empty, .dem-notice {
  border: 1px solid var(--dem-border);
  border-radius: .65rem;
  background: var(--dem-panel);
  padding: .8rem .95rem;
  margin: 0;
  min-width: 0;
}
.dem-empty { padding-block: 1.35rem; }
.dem-empty p { margin-top: .2rem; }
.dem-notice { font-size: .88rem; }
.dem ul.dem-notice { padding-inline-start: 1.8rem; }
.dem-error { border-color: #df696c; }
.dem-summary {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 9.5rem), 1fr));
  gap: .5rem .85rem;
  margin: 0;
}
.dem-summary dt { color: var(--dem-muted); font-size: .75rem; }
.dem-summary dd { margin: 0; font-size: .92rem; overflow-wrap: anywhere; }
.dem-section { display: grid; gap: .55rem; }
.dem-section > label, .dem-seek label { color: var(--dem-muted); font-size: .77rem; }
.dem-section select { width: 100%; }
.dem-timeline { display: grid; gap: .72rem; }
.dem-timeline-header { display: flex; justify-content: space-between; align-items: flex-end; gap: .7rem; flex-wrap: wrap; }
.dem-timeline-header h3, .dem-frame h4 { margin: 0; }
.dem-timeline-header span { font-size: .79rem; }
.dem-seek { display: grid; gap: .18rem; }
.dem-seek > div { display: flex; gap: .35rem; align-items: end; }
.dem-seek input { width: 8rem; }
.dem-density { height: 2.45rem; display: flex; align-items: end; gap: 2px; }
.dem-density span { flex: 1 1 0; border-radius: 2px 2px 0 0; background: var(--sl-color-gray-4, #506284); }
.dem-density span.dem-bin-active { background: var(--dem-accent); }
.dem-density:focus-visible { outline:2px solid var(--sl-color-text-accent); outline-offset:3px; }
.dem-transport { display: flex; align-items: center; gap: .48rem; }
.dem-transport input { flex: 1; min-width: 0; accent-color: var(--dem-accent); }
.dem-transport output, .dem code, .dem-record-list td:first-child {
  font: .8rem var(--sl-font-mono,monospace);
  font-variant-numeric: tabular-nums;
}
.dem-kinds { display: flex; flex-wrap: wrap; gap: .33rem; }
.dem-kinds span { border: 1px solid var(--dem-border); border-radius: 999px; padding: .15rem .4rem; color: var(--dem-muted); font-size: .72rem; }
.dem-timeline-split { display: grid; grid-template-columns: 1fr 1fr; gap: .8rem; min-width: 0; }
.dem-record-list { overflow-x: auto; min-width: 0; }
.dem-record-list table { width: 100%; border-collapse: collapse; font-size: .79rem; }
.dem-record-list :is(td,th) { text-align: left; padding: .23rem .34rem; border-bottom: 1px solid var(--dem-border); }
.dem-record-list th { color: var(--dem-muted); font-weight: 550; white-space: nowrap; }
.dem-record-list button { background: transparent; padding: .08rem .36rem; }
.dem-selected { background: var(--sl-color-accent-low, #254254); }
.dem-frame { min-width: 0; display: grid; gap: .55rem; align-content: start; }
.dem-frame .dem-summary { grid-template-columns: repeat(auto-fit, minmax(min(100%, 8.5rem), 1fr)); }
.dem-note { font-size: .83rem; }
.dem-reader-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0,0,0,0); white-space: nowrap; }
@media (max-width: 45rem) {
  .dem-timeline-split { grid-template-columns: 1fr; }
  .dem-card { padding: .65rem .7rem; }
}
</style>

