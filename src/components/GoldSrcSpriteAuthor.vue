<script setup>
import { computed, onBeforeUnmount, reactive, ref, shallowRef, watch } from 'vue';
import {
  authoredSpriteOrigin, inspectSpritePng, SPRITE_AUTHOR_LIMITS,
} from '../lib/goldsrc-assets/studio-sprite-author.mjs';

const props = defineProps({ allowPreview: { type: Boolean, default: false } });
const emit = defineEmits(['preview']);
const picker = ref(null);
const frames = shallowRef([]);
const result = shallowRef(null);
const error = ref('');
const status = ref('Add one or more local PNG images.');
const loading = ref(false);
const building = ref(false);
const filename = ref('sprite.spr');
const originPreset = ref('center');
const defaultDuration = ref(100);
const settings = reactive({
  layout: 'group', orientation: 2, textureFormat: 3, syncType: 0,
  alphaThreshold: 128, matte: '#000000', tint: '#ffffff', indexAlphaSource: 'alpha',
});
const orientations = ['View-parallel upright', 'Facing upright', 'View-parallel', 'Oriented', 'View-parallel oriented'];
const modes = ['Normal', 'Additive', 'Index alpha', 'Alpha test'];
const allocatedPixels = computed(() => frames.value.reduce((sum, item) => sum + item.width * item.height, 0));
const safeFilename = computed(() => {
  const clean = filename.value.trim().replace(/\.spr$/i, '')
    .replace(/[^\p{L}\p{N}._-]+/gu, '-').replace(/^\.+/, '').slice(0, 100);
  return (clean || 'sprite') + '.spr';
});
const animation = computed(() => settings.layout === 'group' && frames.value.length > 1);
const resultSummary = computed(() => {
  const compiled = result.value;
  if (!compiled) return '';
  const count = compiled.frameCount + (compiled.frameCount === 1 ? ' image' : ' images');
  const duration = compiled.durationSeconds == null ? 'independent slots'
    : compiled.durationSeconds.toFixed(3) + ' s timed group';
  return count + ' · ' + compiled.width + ' × ' + compiled.height + ' header bounds · ' + duration;
});

let worker;
let readId = 0;
let imageId = 0;
let disposed = false;

function cancelBuild() {
  worker?.terminate();
  worker = null;
  building.value = false;
}

function invalidate() {
  const hadOutput = Boolean(result.value) || building.value;
  cancelBuild();
  result.value = null;
  if (hadOutput) status.value = 'Settings changed. Build the sprite again to export.';
}
watch(settings, invalidate, { deep: true, flush: 'sync' });

function validateDuration(value) {
  return typeof value === 'number' && Number.isFinite(value)
    && value >= 1 && value <= SPRITE_AUTHOR_LIMITS.durationMs;
}

async function decodeToRgba(file, expected, url) {
  const canvas = document.createElement('canvas');
  canvas.width = expected.width;
  canvas.height = expected.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Canvas 2D is not available in this browser.');
  let bitmap;
  try {
    if (typeof createImageBitmap === 'function') {
      try { bitmap = await createImageBitmap(file, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }); }
      catch { /* Older browsers use their native image element instead. */ }
    }
    const source = bitmap ?? await new Promise((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error('Browser could not decode this PNG.'));
      element.src = url;
    });
    const w = bitmap ? source.width : source.naturalWidth;
    const h = bitmap ? source.height : source.naturalHeight;
    if (w !== expected.width || h !== expected.height) throw new Error('Decoded image dimensions do not match the PNG header.');
    ctx.drawImage(source, 0, 0);
    return ctx.getImageData(0, 0, w, h).data;
  } finally { bitmap?.close(); }
}

async function openFiles(files) {
  if (loading.value || building.value) return false;
  const incoming = Array.from(files ?? []);
  error.value = '';
  if (!incoming.length) return false;
  if (incoming.length > SPRITE_AUTHOR_LIMITS.inputFrames) {
    error.value = 'Add up to ' + SPRITE_AUTHOR_LIMITS.inputFrames + ' PNG images per sprite.';
    return false;
  }
  loading.value = true;
  const load = ++readId;
  let budget = allocatedPixels.value;
  const loaded = [];
  const rejected = [];
  try {
    for (const file of incoming) {
      if (load !== readId || disposed) break;
      if (frames.value.length + loaded.length >= SPRITE_AUTHOR_LIMITS.inputFrames) {
        rejected.push('The frame limit has been reached.');
        break;
      }
      let url;
      try {
        if (file.size > SPRITE_AUTHOR_LIMITS.pngBytes) throw new Error('PNG exceeds 24 MiB.');
        const info = inspectSpritePng(await file.arrayBuffer());
        if (budget + info.pixels > SPRITE_AUTHOR_LIMITS.sourcePixels) throw new Error('Combined image pixel limit would be exceeded.');
        url = URL.createObjectURL(file);
        const rgba = await decodeToRgba(file, info, url);
        if (load !== readId || disposed) { URL.revokeObjectURL(url); break; }
        budget += info.pixels;
        const origin = authoredSpriteOrigin(info.width, info.height, originPreset.value);
        loaded.push({ key: ++imageId, url, name: file.name, rgba, width: info.width, height: info.height,
          ...origin, durationMs: validateDuration(defaultDuration.value) ? defaultDuration.value : 100 });
      } catch (reason) {
        if (url) URL.revokeObjectURL(url);
        rejected.push(file.name + ': ' + (reason?.message ?? String(reason)));
      }
    }
    if (load !== readId || disposed) {
      for (const image of loaded) URL.revokeObjectURL(image.url);
      return false;
    }
    if (loaded.length) {
      invalidate();
      frames.value = [...frames.value, ...loaded];
      status.value = frames.value.length + (frames.value.length === 1 ? ' PNG image ready.' : ' PNG images ready.');
    }
    if (rejected.length) {
      error.value = rejected.slice(0, 4).join(' · ')
        + (rejected.length > 4 ? ' · ' + (rejected.length - 4) + ' more rejected.' : '');
    }
    return loaded.length > 0;
  } finally {
    if (load === readId) loading.value = false;
  }
}

function handlePicker(event) {
  void openFiles(event.target.files);
  event.target.value = '';
}

function patchFrame(index, patch) {
  const next = [...frames.value];
  next[index] = { ...next[index], ...patch };
  invalidate();
  frames.value = next;
}

function reorder(index, step) {
  const next = [...frames.value];
  const target = index + step;
  if (!next[target]) return;
  [next[index], next[target]] = [next[target], next[index]];
  invalidate();
  frames.value = next;
}

function removeFrame(index) {
  invalidate();
  URL.revokeObjectURL(frames.value[index].url);
  frames.value = frames.value.filter((unused, i) => i !== index);
  status.value = frames.value.length + (frames.value.length === 1 ? ' PNG image ready.' : ' PNG images ready.');
}

function applyOriginToAll() {
  try {
    const next = frames.value.map(image => ({ ...image,
      ...authoredSpriteOrigin(image.width, image.height, originPreset.value) }));
    invalidate();
    frames.value = next;
    error.value = '';
  } catch (reason) { error.value = reason?.message ?? String(reason); }
}

function applyDurationToAll() {
  if (!validateDuration(defaultDuration.value)) {
    error.value = 'Set a duration between 1 and 600000 ms.';
    return;
  }
  invalidate();
  error.value = '';
  frames.value = frames.value.map(frame => ({ ...frame, durationMs: defaultDuration.value }));
}

function numeric(value) { return value === '' ? null : Number(value); }

function rgb(hex) {
  return [1, 3, 5].map(offset => Number.parseInt(hex.slice(offset, offset + 2), 16));
}

function buildSprite() {
  if (!frames.value.length || loading.value || building.value) return;
  error.value = '';
  result.value = null;
  building.value = true;
  status.value = 'Building the palette and writing SPR…';
  let job;
  function failed(reason) {
    if (worker !== job) return;
    cancelBuild();
    status.value = 'No sprite was built.';
    error.value = reason;
  }
  try {
    job = new Worker(new URL('../lib/goldsrc-assets/studio-sprite-author.worker.mjs', import.meta.url), { type: 'module' });
    worker = job;
    job.addEventListener('message', ({ data }) => {
      if (worker !== job) return;
      if (data.error) { failed(data.error); return; }
      cancelBuild();
      if (!data.result?.bytes) { status.value = 'No sprite was built.'; error.value = 'No SPR data returned.'; return; }
      result.value = data.result;
      status.value = 'SPR ready to download.';
    }, { once: true });
    job.addEventListener('error', () => failed('This browser could not start the sprite encoder.'), { once: true });
    const payload = frames.value.map(({ rgba, width, height, originX, originY, durationMs }) =>
      ({ rgba, width, height, originX, originY, durationMs }));
    job.postMessage({ frames: payload, options: {
      ...settings, matte: rgb(settings.matte), tint: rgb(settings.tint),
      alphaThreshold: settings.textureFormat === 3 ? settings.alphaThreshold : 128,
    }});
  } catch (reason) {
    if (worker === job || !job) {
      cancelBuild();
      status.value = 'No sprite was built.';
      error.value = reason?.message ?? 'Could not start the sprite encoder.';
    }
  }
}

function download() {
  if (!result.value) return;
  const blob = new Blob([result.value.bytes], { type: 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = safeFilename.value;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function previewResult() {
  if (result.value) emit('preview', new File([result.value.bytes], safeFilename.value,
    { type: 'application/octet-stream' }));
}

onBeforeUnmount(() => {
  disposed = true;
  readId++;
  cancelBuild();
  for (const frame of frames.value) URL.revokeObjectURL(frame.url);
});
function studioDocument(){return {name:filename.value,stage:'edit'}}
function studioCommands(){return [{id:'GoldSrcSpriteAuthor:export',label:'Download SPR',group:'Export',stage:'export',disabled:!!(!result.value),run:download}]}
defineExpose({ openFiles ,studioDocument,studioCommands});
</script>

<template>
  <section class="gs-sprite-author not-content" aria-label="GoldSrc SPR authoring workspace">
    <div class="author-toolbar">
      <button type="button" class="author-primary" :disabled="loading || building" @click="picker.click()">Add PNG frames</button>
      <input ref="picker" hidden type="file" accept=".png,image/png" multiple @change="handlePicker" />
      <span class="author-muted">Each local PNG becomes one image. Animated PNGs must be split first.</span>
    </div>

    <p class="author-status" role="status">{{ loading ? 'Reading PNG images…' : status }}</p>
    <p v-if="error" class="author-error" role="alert">{{ error }}</p>

    <div class="author-grid">
      <section class="author-panel" aria-label="SPR output settings">
        <h3>Output settings</h3>

        <div class="author-columns">
          <label class="author-field">Color mode
            <select v-model.number="settings.textureFormat" aria-label="Author color mode">
              <option v-for="(mode, i) in modes" :key="i" :value="i">{{ mode }}</option>
            </select>
          </label>
          <label class="author-field">Orientation
            <select v-model.number="settings.orientation" aria-label="Author orientation">
              <option v-for="(mode, i) in orientations" :key="i" :value="i">{{ mode }}</option>
            </select>
          </label>
          <label class="author-field">Frame layout
            <select v-model="settings.layout" aria-label="Frame layout">
              <option value="group">Timed group</option><option value="single">Independent frame slots</option>
            </select>
          </label>
          <label class="author-field">Animation sync
            <select v-model.number="settings.syncType" aria-label="Animation sync">
              <option :value="0">Synchronous</option><option :value="1">Randomized</option>
            </select>
          </label>
        </div>

        <label v-if="settings.textureFormat === 0" class="author-field">Normal matte
          <input v-model="settings.matte" type="color" aria-label="Normal matte" />
        </label>
        <template v-if="settings.textureFormat === 2">
          <div class="author-columns">
            <label class="author-field">Index-alpha tint
              <input v-model="settings.tint" type="color" aria-label="Index-alpha tint" />
            </label>
            <label class="author-field">Opacity source
              <select v-model="settings.indexAlphaSource" aria-label="Index-alpha opacity source">
                <option value="alpha">PNG alpha channel</option>
                <option value="luminance">Luminance × alpha</option>
              </select>
            </label>
          </div>
          <p class="author-muted">Output uses a single tint; each pixel stores its opacity as an index.</p>
        </template>
        <template v-else-if="settings.textureFormat === 3">
          <label class="author-field">Alpha cutoff (1–255)
            <input v-model.number="settings.alphaThreshold" type="number" min="1" max="255" step="1" aria-label="Alpha cutoff" />
          </label>
          <p class="author-muted">Pixels below the cutoff become transparent index 255; at most 255 opaque colors share the palette.</p>
        </template>
        <p v-else-if="settings.textureFormat === 1" class="author-muted">Additive mode converts PNG alpha to RGB intensity over black.</p>
        <p v-else class="author-muted">Normal mode has no transparency. PNG colors are composited onto the selected matte.</p>

        <label class="author-field">Origin for new images
          <select v-model="originPreset" aria-label="Origin preset">
            <option value="center">Center</option><option value="bottom-center">Bottom center</option><option value="top-left">Top left</option>
          </select>
        </label>
        <button type="button" :disabled="!frames.length || loading || building" @click="applyOriginToAll">Apply origin to all images</button>

        <div v-if="settings.layout === 'group'" class="author-duration">
          <label class="author-field">Default duration (ms)
            <input v-model.number="defaultDuration" type="number" min="1" max="600000" step="any" aria-label="Default frame duration" />
          </label>
          <button type="button" :disabled="!frames.length || loading || building" @click="applyDurationToAll">Apply duration to all images</button>
        </div>

        <label class="author-field">Output name
          <input v-model="filename" type="text" spellcheck="false" maxlength="104" aria-label="Sprite file name" />
        </label>
        <div class="author-toolbar">
          <button type="button" class="author-primary" :disabled="!frames.length || loading || building" @click="buildSprite">Build SPR</button>
          <button type="button" :disabled="!result" @click="download">Download SPR</button>
          <button v-if="props.allowPreview" type="button" :disabled="!result" @click="previewResult">Open result in Viewer</button>
        </div>
        <p v-if="result">{{ resultSummary }}</p>
        <p v-if="result" class="author-muted">
          {{ result.visibleColors }} visible palette {{ result.visibleColors === 1 ? 'color' : 'colors' }}<template v-if="result.quantized"> · colors reduced to fit the shared palette</template>
        </p>
      </section>

      <section class="author-panel" aria-label="PNG frame order">
        <h3>Frames ({{ frames.length }})</h3>
        <p v-if="!frames.length" class="author-muted">Add PNG images to arrange their frame order, origins and timing.</p>
        <template v-else>
          <p class="author-muted">Origin is the image’s upper-left in X-right, Y-up coordinates. Frame pixels are not resized. A lone image exports as a single frame.</p>
          <ol class="author-list">
            <li v-for="(frame, i) in frames" :key="frame.key" class="author-frame">
              <div class="author-frame-head">
                <img :src="frame.url" alt="" class="author-thumbnail" />
                <div><strong>{{ i + 1 }} · {{ frame.name }}</strong><br /><small>{{ frame.width }} × {{ frame.height }} px</small></div>
              </div>
              <div class="author-frame-settings">
                <label class="author-field">Origin X
                  <input :value="frame.originX" type="number" step="1" :aria-label="'Origin X, frame ' + (i + 1)"
                    :disabled="building || loading" @input="patchFrame(i,{originX:numeric($event.target.value)})" />
                </label>
                <label class="author-field">Origin Y
                  <input :value="frame.originY" type="number" step="1" :aria-label="'Origin Y, frame ' + (i + 1)"
                    :disabled="building || loading" @input="patchFrame(i,{originY:numeric($event.target.value)})" />
                </label>
                <label v-if="animation" class="author-field">Duration (ms)
                  <input :value="frame.durationMs" type="number" min="1" max="600000" step="any"
                    :aria-label="'Duration, frame ' + (i + 1)" :disabled="building || loading"
                    @input="patchFrame(i,{durationMs:numeric($event.target.value)})" />
                </label>
              </div>
              <div class="author-toolbar">
                <button type="button" :aria-label="'Move frame ' + (i + 1) + ' up'" :disabled="building || loading || i === 0" @click="reorder(i,-1)">↑</button>
                <button type="button" :aria-label="'Move frame ' + (i + 1) + ' down'" :disabled="building || loading || i === frames.length - 1" @click="reorder(i,1)">↓</button>
                <button type="button" :aria-label="'Remove frame ' + (i + 1)" :disabled="building || loading" @click="removeFrame(i)">Remove</button>
              </div>
            </li>
          </ol>
        </template>
      </section>
    </div>
  </section>
</template>

<style scoped>
.gs-sprite-author { --sa-border:var(--sl-color-gray-5); --sa-panel:var(--sl-color-bg-nav); color:var(--sl-color-text); }
.gs-sprite-author * { box-sizing:border-box; }
.author-toolbar { display:flex; flex-wrap:wrap; gap:.45rem; align-items:center; }
.gs-sprite-author button,.author-field input,.author-field select {
  max-width:100%; min-width:0; font:inherit; font-size:.84rem; color:inherit;
  background:var(--sa-panel); border:1px solid var(--sa-border); border-radius:.4rem; padding:.32rem .62rem;
}
.gs-sprite-author button { cursor:pointer; }
.gs-sprite-author button:disabled { opacity:.5; cursor:default; }
.gs-sprite-author button:hover:not(:disabled) { border-color:var(--sl-color-text-accent); }
.gs-sprite-author button.author-primary { background:var(--sl-color-accent-low); border-color:var(--sl-color-accent); color:var(--sl-color-accent-high); font-weight:650; }
.author-muted,.author-status,.author-frame-head small { color:var(--sl-color-gray-2); font-size:.82rem; }
.author-status,.author-error { margin:.45rem 0; overflow-wrap:anywhere; }
.author-error { padding:.5rem .65rem; border:1px solid var(--sl-color-red-high,#f08794); border-radius:.4rem; }
.author-grid { display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1fr); gap:.7rem; }
.author-panel { min-width:0; margin:0 0 .6rem; padding:.58rem .7rem; border:1px solid var(--sa-border); border-radius:.5rem; background:var(--sa-panel); overflow-wrap:anywhere; }
.author-panel h3 { margin:.2rem 0 .45rem; font-size:1.04rem; }
.author-panel p { margin:.45rem 0 .6rem; }
.author-columns { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:.45rem; }
.author-field { display:grid; gap:.2rem; margin:.42rem 0; font-size:.85rem; }
.author-field input[type=color] { inline-size:100%; block-size:2rem; }
.author-duration { display:flex; align-items:end; flex-wrap:wrap; gap:.4rem; margin:.4rem 0; }
.author-duration .author-field { margin:0; }
.author-list { list-style:none; margin:0; padding:0; }
.author-frame { padding:.48rem 0; border-top:1px solid var(--sa-border); }
.author-frame-head { display:flex; align-items:center; gap:.45rem; font-size:.85rem; }
.author-thumbnail { inline-size:2.4rem; block-size:2.4rem; border-radius:.28rem; object-fit:contain; background:#18222c; image-rendering:pixelated; }
.author-frame-settings { display:grid; grid-template-columns:repeat(auto-fit,minmax(4.5rem,1fr)); gap:.35rem; }
@media (max-width:760px) { .author-grid { grid-template-columns:1fr; } }
</style>
