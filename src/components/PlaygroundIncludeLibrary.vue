<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { clampPaneSize, includeLibraryBounds, playgroundLayoutDefaults } from '../lib/playground-layout.mjs';
import PlaygroundIcon from './PlaygroundIcon.vue';

type Sdk = { id: string; title: string; version: string; entryFile: string; files: string[]; runtimeNote: string };
type Header = { name: string; source: string };
const props = defineProps<{ base: string; disabled: boolean; projectNames: string[]; height: number; availableHeight: number }>();
const emit = defineEmits<{
  add: [files: Header[], title: string];
  insert: [name: string];
  'update:height': [height: number];
}>();
const shown = ref(true);
const details = ref<HTMLDetailsElement>();
const bounds = computed(() => includeLibraryBounds(props.availableHeight));
const height = computed(() => clampPaneSize(props.height, bounds.value.min, bounds.value.max));
let resizeStart: { pointerId: number; y: number; size: number } | undefined;

function setHeight(value: number) {
  emit('update:height', clampPaneSize(value, bounds.value.min, bounds.value.max));
}
function startResize(event: PointerEvent) {
  if (!event.isPrimary || event.button !== 0 || !details.value) return;
  const handle = event.currentTarget as HTMLElement;
  resizeStart = { pointerId: event.pointerId, y: event.clientY, size: details.value.getBoundingClientRect().height };
  handle.setPointerCapture(event.pointerId);
  handle.focus({ preventScroll: true });
  event.preventDefault();
}
function resize(event: PointerEvent) {
  const start = resizeStart;
  if (start?.pointerId === event.pointerId) setHeight(start.size + start.y - event.clientY);
}
function stopResize(event: PointerEvent) {
  if (resizeStart?.pointerId === event.pointerId) resizeStart = undefined;
}
function resizeWithKeys(event: KeyboardEvent) {
  const step = event.shiftKey ? 48 : 16;
  const sizes: Record<string, number> = {
    ArrowUp: height.value + step, ArrowDown: height.value - step,
    Home: bounds.value.min, End: bounds.value.max,
  };
  if (!Object.hasOwn(sizes, event.key)) return;
  event.preventDefault();
  setHeight(sizes[event.key]);
}
const packages = ref<Sdk[]>([]);
const pending = ref(false);
const importing = ref(false);
const error = ref('');
const selected = ref('');
const search = ref('');
const entries = computed(() => {
  const filter = search.value.trim().toLowerCase();
  return packages.value.filter(item => !filter || [item.title, item.id, ...item.files].some(value => value.toLowerCase().includes(filter)));
});
const active = computed(() => packages.value.find(item => item.id === selected.value));
const loaded = computed(() => active.value?.files.every(name => props.projectNames.includes(name)) ?? false);
const slug = /^[a-z0-9][a-z0-9-]{0,40}$/;
const filename = /^[a-z0-9_][a-z0-9_.-]{0,80}\.inc$/i;
const validName = (name: unknown): name is string => typeof name === 'string' && filename.test(name) && !name.includes('..');

async function loadCatalog() {
  if (pending.value || packages.value.length) return;
  pending.value = true;
  error.value = '';
  try {
    const response = await fetch(`${props.base}/playground-includes/catalog.json`);
    if (!response.ok) throw new Error();
    const data = await response.json();
    if (!Array.isArray(data.packages) || !data.packages.every((item: Sdk) =>
      item && slug.test(item.id) && typeof item.title === 'string' && typeof item.version === 'string' &&
      typeof item.runtimeNote === 'string' && validName(item.entryFile) &&
      Array.isArray(item.files) && item.files.length <= 24 && item.files.every(validName) && item.files.includes(item.entryFile))) throw new Error();
    packages.value = data.packages;
    const preset = new URLSearchParams(location.search).get('include');
    if (!selected.value && preset && slug.test(preset) && packages.value.some(item => item.id === preset)) selected.value = preset;
  } catch {
    error.value = 'Could not load the include library. Try again.';
  } finally { pending.value = false; }
}

function toggle(event: Event) {
  shown.value = (event.target as HTMLDetailsElement).open;
  if (shown.value) void loadCatalog();
}
onMounted(() => { if (shown.value) void loadCatalog(); });

async function addSelected() {
  const item = active.value;
  if (!item || importing.value || props.disabled || loaded.value) return;
  importing.value = true;
  error.value = '';
  try {
    const response = await fetch(`${props.base}/playground-includes/${item.id}.json`);
    if (!response.ok) throw new Error();
    const data = await response.json();
    if (data.id !== item.id || data.version !== item.version || !Array.isArray(data.files) ||
      data.files.length !== item.files.length ||
      !data.files.every((file: Header, index: number) => file && file.name === item.files[index] &&
        typeof file.source === 'string' && !file.source.includes('\0'))) throw new Error();
    emit('add', data.files.map(({ name, source }: Header) => ({ name, source })), item.title);
  } catch {
    error.value = 'Could not fetch these pinned headers. Try again.';
  } finally { importing.value = false; }
}
</script>

<template>
  <div class="pg-library-dock">
    <div v-if="shown && bounds.max > bounds.min" class="pg-library-splitter" role="separator" aria-label="Resize API include library"
      tabindex="0" aria-orientation="horizontal" aria-controls="pg-include-library"
      :aria-valuemin="bounds.min" :aria-valuemax="bounds.max" :aria-valuenow="height" :aria-valuetext="`${height} pixels`"
      title="Drag to resize · Up/Down keys · Double-click to reset" @pointerdown="startResize" @pointermove="resize"
      @pointerup="stopResize" @pointercancel="stopResize" @lostpointercapture="stopResize" @keydown="resizeWithKeys"
      @dblclick="setHeight(playgroundLayoutDefaults.includeLibraryHeight)"></div>
  <details id="pg-include-library" ref="details" :open="shown" class="pg-library"
    :style="shown ? { '--pg-library-size': height + 'px' } : undefined" @toggle="toggle">
    <summary>API include library</summary>
    <div v-if="shown" class="pg-library-body">
      <small>Add third-party SDK headers. Standard AMX Mod X headers are already included.</small>
      <p v-if="pending" role="status">Loading include packages…</p>
      <label v-else-if="packages.length" for="pg-include-search">Search packages or filenames
        <input id="pg-include-search" v-model="search" type="search" placeholder="ReAPI, easy_http.inc…">
      </label>
      <ul v-if="entries.length" class="pg-library-list" aria-label="Available include packages">
        <li v-for="item in entries" :key="item.id">
          <button type="button" :aria-pressed="selected === item.id" :disabled="importing" @click="selected = item.id; error = ''">
            <span>{{ item.title }}</span><small>{{ item.version }}</small>
          </button>
        </li>
      </ul>
      <small v-else-if="packages.length">No matching packages.</small>
      <div v-if="active" class="pg-library-detail">
        <code>{{ active.entryFile }}</code>
        <small>{{ active.files.length }} {{ active.files.length === 1 ? 'header' : 'headers' }} · {{ active.runtimeNote }}</small>
        <a :href="`${base}/reference/${active.id}/`">API reference</a>
        <button v-if="!loaded" class="pg-library-action" type="button" :disabled="disabled || importing" @click="addSelected"><PlaygroundIcon name="add" />{{ importing ? 'Adding headers…' : 'Add headers' }}</button>
        <button v-else class="pg-library-action" type="button" :disabled="disabled" @click="emit('insert', active.entryFile)">Insert #include in plugin.sma</button>
      </div>
      <small v-if="error" role="status">{{ error }}</small>
      <button v-if="error && !packages.length" type="button" @click="loadCatalog()">Retry</button>
    </div>
  </details>
  </div>
</template>

<style scoped>
.pg-library-dock { min-inline-size: 0; }
.pg-library { box-sizing: border-box; border-block-start: 1px solid var(--pg-border, var(--sl-color-gray-5)); min-inline-size: 0; overflow: hidden; font-size: .83rem; }
.pg-library[open] { block-size: var(--pg-library-size); }
.pg-library summary { box-sizing: border-box; block-size: 2rem; padding: .4rem .6rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; cursor: pointer; font-weight: 650; }
.pg-library-splitter { position: relative; block-size: .65rem; cursor: row-resize; touch-action: none; user-select: none; border-block-start: 1px solid var(--pg-border, var(--sl-color-gray-5)); }
.pg-library-splitter::after { content: ''; position: absolute; inset: 0; margin: auto; inline-size: 2rem; block-size: 2px; background: var(--sl-color-gray-3); border-radius: 1rem; }
.pg-library-splitter:is(:hover, :focus-visible) { background: var(--sl-color-accent-low); }
.pg-library-splitter:focus-visible { outline: 2px solid var(--sl-color-text-accent); outline-offset: -2px; }
@media (pointer: coarse) { .pg-library-splitter { block-size: 1.15rem; } }
.pg-library-body, .pg-library-detail, .pg-library-body label { display: grid; gap: .38rem; min-width: 0; }
.pg-library-body { box-sizing: border-box; max-block-size: calc(var(--pg-library-size) - 2rem - 1px); overflow: auto; overscroll-behavior: contain; padding: 0 .6rem .5rem; }
.pg-library-body p { margin: 0; }
.pg-library-body small { overflow-wrap: anywhere; color: var(--sl-color-gray-2); }
.pg-library-list { display: grid; gap: .23rem; padding: 0; margin: 0; list-style: none; }
.pg-library-body :is(input, button) { font: inherit; background: var(--sl-color-bg); color: var(--sl-color-text); border: 1px solid var(--sl-color-gray-4); border-radius: .35rem; padding: .35rem .5rem; min-height: 2rem; }
.pg-library-body input { width: 100%; min-width: 0; box-sizing: border-box; }
.pg-library-list button { width: 100%; display: flex; justify-content: space-between; gap: .35rem; text-align: left; }
.pg-library-body button { cursor: pointer; }
.pg-library-body button:disabled { opacity: .6; cursor: not-allowed; }
.pg-library-list button[aria-pressed="true"] { border-color: var(--sl-color-accent); background: var(--sl-color-accent-low); color: var(--sl-color-accent-high); }
.pg-library-action { display: inline-flex; gap: .3rem; align-items: center; }
.pg-library-detail { border-inline-start: 2px solid var(--sl-color-gray-5); padding-inline-start: .45rem; }
</style>
