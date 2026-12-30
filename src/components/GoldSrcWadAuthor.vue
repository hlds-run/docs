<script setup>
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
import { parseStudioWad, parseWadPalette, WAD_LIMITS } from '../lib/goldsrc-assets/studio-wad.mjs';
import {
  copyWadTexture, createWadTexture, defaultWadTextureName, inspectWadPng, previewWadTexture,
  renameWadTexture, WAD_AUTHOR_LIMITS, writeStudioWad,
} from '../lib/goldsrc-assets/studio-wad-write.mjs';

const pngPicker = ref(null);
const wadPicker = ref(null);
const palettePicker = ref(null);
const canvas = ref(null);
const entries = shallowRef([]);
const activeId = ref(-1);
const nameDraft = ref('');
const packName = ref('goldsrc-textures');
const mode = ref('auto');
const threshold = ref(128);
const level = ref(0);
const importing = ref(false);
const localPalette = shallowRef(null);
const paletteName = ref('');
const error = ref('');
const status = ref('Add a PNG or try the sample to build a texture pack.');
const renderError = ref('');
let nextId = 0;
let job = 0;

const selected = computed(() => entries.value.find(entry => entry.id === activeId.value));
const basePixels = computed(() => entries.value.reduce((sum, { texture }) => sum + texture.width * texture.height, 0));
const transparencyName = { mask: 'Masked', gradient: 'Gradient', opaque: 'Opaque' };

function checkCapacity(width, height) {
  if (entries.value.length >= WAD_AUTHOR_LIMITS.textures || basePixels.value + width * height > WAD_AUTHOR_LIMITS.packPixels) {
    throw new Error('The pack is full. Remove one or more textures first (128 textures or 16,777,216 base pixels).');
  }
}
function select(id) {
  activeId.value = id;
  nameDraft.value = selected.value?.texture.name ?? '';
  level.value = 0;
}
function uniqueName(name) {
  const keys = new Set(entries.value.map(({ texture }) => texture.name.toLowerCase()));
  if (!keys.has(name.toLowerCase())) return name;
  for (let count = 2; count <= WAD_AUTHOR_LIMITS.textures + 1; count++) {
    const suffix = '_' + count;
    const candidate = name.slice(0, 15 - suffix.length) + suffix;
    if (!keys.has(candidate.toLowerCase())) return candidate;
  }
  throw new Error('No unused texture name was available.');
}
function append(texture, source) {
  checkCapacity(texture.width, texture.height);
  const title = uniqueName(texture.name);
  const entry = { id: nextId++, texture: title === texture.name ? texture : renameWadTexture(texture, title), source };
  entries.value = [...entries.value, entry];
  select(entry.id);
}
function remove() {
  const index = entries.value.findIndex(entry => entry.id === activeId.value);
  if (index < 0) return;
  entries.value = entries.value.filter(entry => entry.id !== activeId.value);
  select(entries.value[Math.min(index, entries.value.length - 1)]?.id ?? -1);
  status.value = 'Texture removed from the pack.';
  error.value = '';
}
function move(delta) {
  const from = entries.value.findIndex(entry => entry.id === activeId.value);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= entries.value.length) return;
  const updated = [...entries.value];
  [updated[from], updated[to]] = [updated[to], updated[from]];
  entries.value = updated;
}
function saveName() {
  const entry = selected.value;
  if (!entry) return;
  error.value = '';
  try {
    const next = renameWadTexture(entry.texture, nameDraft.value);
    if (entries.value.some(item => item.id !== entry.id && item.texture.name.toLowerCase() === next.name.toLowerCase())) {
      throw new Error('Another texture already has this name.');
    }
    entries.value = entries.value.map(item => item.id === entry.id ? { ...item, texture: next } : item);
    status.value = 'Renamed texture to ' + next.name + '.';
  } catch (reason) { error.value = reason.message; }
}
async function decodePng(file, dimensions) {
  let image;
  let href;
  try {
    if (typeof globalThis.createImageBitmap === 'function') {
      try {
        image = await createImageBitmap(file, {
          imageOrientation: 'none', colorSpaceConversion: 'none', premultiplyAlpha: 'none',
        });
      } catch {
        // Older engines may support decoding but not these bitmap options.
      }
    }
    if (!image) {
      href = URL.createObjectURL(file);
      image = await new Promise((resolve, reject) => {
        const screenshot = new Image();
        screenshot.onload = () => resolve(screenshot);
        screenshot.onerror = () => reject(new Error('The browser could not decode this PNG.'));
        screenshot.src = href;
      });
    }
    if (image.width !== dimensions.width || image.height !== dimensions.height) {
      throw new Error('Decoded image dimensions do not match its PNG header.');
    }
    const scratch = document.createElement('canvas');
    scratch.width = dimensions.width;
    scratch.height = dimensions.height;
    const ctx = scratch.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Canvas 2D is not available in this browser.');
    ctx.drawImage(image, 0, 0);
    return ctx.getImageData(0, 0, scratch.width, scratch.height).data;
  } finally {
    if (typeof image?.close === 'function') image.close();
    if (href) URL.revokeObjectURL(href);
  }
}
async function importPngFiles(files) {
  if (importing.value) return;
  const ticket = ++job;
  const incoming = Array.from(files ?? []);
  if (!incoming.length) return;
  if (incoming.length > 16) { error.value = 'Import up to 16 PNGs at a time.'; return; }
  importing.value = true;
  error.value = '';
  const importedMode = mode.value;
  const importedThreshold = threshold.value;
  const failures = [];
  let count = 0;
  try {
    for (const file of incoming) {
      try {
        if (file.size > WAD_AUTHOR_LIMITS.pngBytes) throw new Error('PNG file exceeds 16 MiB.');
        const layout = inspectWadPng(await file.slice(0, 33).arrayBuffer());
        if (ticket !== job) return;
        checkCapacity(layout.width, layout.height);
        const rgba = await decodePng(file, layout);
        if (ticket !== job) return;
        let name = defaultWadTextureName(file.name);
        if (importedMode === 'opaque') name = name.replace(/^\{+/, '') || 'texture';
        append(createWadTexture({ name, ...layout, rgba, alphaMode: importedMode, alphaThreshold: importedThreshold }), file.name);
        count++;
        await new Promise(resolve => setTimeout(resolve, 0));
      } catch (reason) { failures.push(file.name + ': ' + reason.message); }
    }
    if (ticket !== job) return;
    if (count) status.value = 'Imported ' + count + (count === 1 ? ' PNG texture.' : ' PNG textures.');
    error.value = failures.join(' · ');
  } finally { if (ticket === job) importing.value = false; }
}
function pickPng(event) {
  const files = Array.from(event.target.files ?? []);
  event.target.value = '';
  void importPngFiles(files);
}

/** Let the archive browser hand its selected texture to this pack. */
function addWadEntry(archive, index, palette) {
  if (importing.value) return false;
  error.value = '';
  try {
    const texture = copyWadTexture(archive, index, { externalPalette: palette ?? localPalette.value });
    append(texture, archive.format + ' · ' + archive.entries[index].label);
    status.value = 'Copied ' + texture.name + ' to the pack.';
    return true;
  } catch (reason) { error.value = reason.message; return false; }
}
function studioDocument(){return {name:packName.value+'.wad',stage:'edit'}}
function studioCommands(){return [{id:'GoldSrcWadAuthor:export',label:'Download WAD',group:'Export',stage:'export',disabled:!!(!entries.value.length),run:download}]}
defineExpose({ addWadEntry, importPngFiles ,studioDocument,studioCommands});

async function pickArchive(event) {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file || importing.value) return;
  const ticket = ++job;
  importing.value = true;
  error.value = '';
  try {
    if (file.size > WAD_LIMITS.fileBytes) throw new Error('The source WAD exceeds 128 MiB.');
    const archive = parseStudioWad(await file.arrayBuffer());
    if (ticket !== job) return;
    const candidates = archive.entries.filter(entry => entry.previewable && (entry.kind === 'miptex' || entry.kind === 'decal'));
    if (!candidates.length) throw new Error('No supported, uncompressed mip textures or gradient decals were found.');
    const attempts = candidates.slice(0, WAD_AUTHOR_LIMITS.textures);
    const failures = [];
    let added = 0;
    for (const entry of attempts) {
      if (entries.value.length >= WAD_AUTHOR_LIMITS.textures) break;
      try {
        const texture = copyWadTexture(archive, entry.index, { externalPalette: localPalette.value });
        append(texture, file.name + ' · ' + entry.label);
        added++;
      } catch (reason) {
        if (failures.length < 3) failures.push(entry.label + ': ' + reason.message);
      }
    }
    status.value = 'Copied ' + added + ' of ' + candidates.length + ' compatible entries from ' + file.name + '.';
    error.value = failures.join(' · ');
  } catch (reason) { if (ticket === job) error.value = reason.message; }
  finally { if (ticket === job) importing.value = false; }
}
async function pickPalette(event) {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file || importing.value) return;
  try {
    if (file.size !== 768) throw new Error('A WAD2 palette must be a raw 768-byte RGB file.');
    localPalette.value = parseWadPalette(await file.arrayBuffer());
    paletteName.value = file.name;
    status.value = 'Loaded palette: ' + file.name + '.';
    error.value = '';
  } catch (reason) { error.value = reason.message; }
}
function addSample() {
  try {
    const width = 64, height = 64;
    const rgba = new Uint8Array(width * height * 4);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const ring = Math.abs(Math.hypot(x - 31.5, y - 31.5) - 23) < 3;
      const lines = x > 14 && x < 49 && Math.abs(y - (0.7 * x + 12)) < 3;
      const at = (y * width + x) * 4;
      if (ring || lines) rgba.set(ring ? [109, 207, 183, 255] : [238, 164, 94, 255], at);
    }
    append(createWadTexture({ name: 'signal_mark', width, height, rgba }), 'Original masked sample');
    status.value = 'Added the original signal decal sample.';
    error.value = '';
  } catch (reason) { error.value = reason.message; }
}
function paint() {
  renderError.value = '';
  if (!canvas.value || !selected.value) return;
  try {
    const picture = previewWadTexture(selected.value.texture, level.value);
    const target = canvas.value;
    target.width = picture.width;
    target.height = picture.height;
    const ctx = target.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D is not available in this browser.');
    ctx.putImageData(new ImageData(picture.rgba, picture.width, picture.height), 0, 0);
  } catch (reason) { renderError.value = reason.message; }
}
watch([selected, level, canvas], paint, { flush: 'post', immediate: true });
onBeforeUnmount(() => { job++; });
function download() {
  try {
    const output = writeStudioWad(entries.value.map(entry => entry.texture));
    const base = packName.value.trim().replace(/\.wad$/i, '').replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 56) || 'goldsrc-textures';
    const name = base + '.wad';
    const href = URL.createObjectURL(new Blob([output], { type: 'application/octet-stream' }));
    const link = document.createElement('a');
    link.href = href; link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(href), 1000);
    status.value = 'Exported ' + entries.value.length + ' textures to ' + name + '.';
    error.value = '';
  } catch (reason) { error.value = reason.message; }
}
</script>

<template>
  <section class="wap not-content" aria-labelledby="wap-heading">
    <h3 id="wap-heading">Build a WAD3 texture pack</h3>
    <p class="wap-soft">Import PNGs or copy from a WAD, check the indexed colours and mip levels, then download a new archive. Nothing is sent to a server.</p>
    <div class="wap-tools">
      <button type="button" class="wap-primary" :disabled="importing" @click="pngPicker.click()">Import PNG textures</button>
      <button type="button" :disabled="importing" @click="wadPicker.click()">Copy textures from WAD</button>
      <button type="button" :disabled="importing" @click="addSample">Add sample texture</button>
      <input ref="pngPicker" type="file" accept=".png,image/png" multiple hidden @change="pickPng" />
      <input ref="wadPicker" type="file" accept=".wad" hidden @change="pickArchive" />
    </div>
    <details class="wap-settings">
      <summary>Import options and limits</summary>
      <div class="wap-tools">
        <label>PNG transparency
          <select v-model="mode" aria-label="PNG transparency"><option value="auto">Auto</option><option value="mask">Masked</option><option value="opaque">Opaque on black</option></select>
        </label>
        <label v-if="mode !== 'opaque'">Alpha threshold
          <input v-model.number="threshold" aria-label="Alpha threshold" type="number" step="1" min="1" max="255" />
        </label>
        <button type="button" :disabled="importing" @click="palettePicker.click()">Load WAD2 palette</button>
        <input ref="palettePicker" type="file" accept=".lmp,.pal" hidden @change="pickPalette" />
        <span v-if="paletteName" class="wap-soft">Palette: {{ paletteName }}</span>
      </div>
      <p class="wap-soft">Each side must be a multiple of 16. Up to 2048 pixels per side, 1,048,576 pixels per texture and 128 textures per pack. Older compilers or clients can impose lower limits.</p>
      <p class="wap-soft">Masked textures start with <code>{</code>. Pixels below the alpha threshold use index 255; other pixels are opaque. The pack always contains four mip levels.</p>
    </details>
    <p class="wap-soft" role="status">{{ importing ? 'Preparing local textures…' : status }}</p>
    <p v-if="error" class="wap-error" role="alert">{{ error }}</p>

    <div v-if="selected" class="wap-grid">
      <div class="wap-part">
        <h4>Pack contents ({{ entries.length }})</h4>
        <ul class="wap-list" aria-label="Textures in pack">
          <li v-for="entry in entries" :key="entry.id">
            <button type="button" :aria-pressed="entry.id === activeId" @click="select(entry.id)">
              {{ entry.texture.name }} <small>{{ entry.texture.width }} × {{ entry.texture.height }}</small>
            </button>
          </li>
        </ul>
        <div class="wap-tools">
          <button type="button" :disabled="entries[0].id === activeId" @click="move(-1)">Move up</button>
          <button type="button" :disabled="entries.at(-1).id === activeId" @click="move(1)">Move down</button>
          <button type="button" @click="remove">Remove texture</button>
        </div>
      </div>
      <div class="wap-part">
        <h4>{{ selected.texture.name }}</h4>
        <p class="wap-soft">{{ selected.source }} · {{ transparencyName[selected.texture.alphaMode] }}</p>
        <form class="wap-tools" @submit.prevent="saveName">
          <label>Texture name <input v-model="nameDraft" aria-label="Texture name" maxlength="15" spellcheck="false" /></label>
          <button type="submit">Rename texture</button>
        </form>
        <label class="wap-level">Preview mip level
          <select v-model.number="level" aria-label="Preview mip level">
            <option v-for="mip in [0,1,2,3]" :key="mip" :value="mip">{{ mip }} · {{ selected.texture.width >> mip }} × {{ selected.texture.height >> mip }}</option>
          </select>
        </label>
        <p v-if="renderError" class="wap-soft" role="status">{{ renderError }}</p>
        <div class="wap-preview">
          <canvas ref="canvas" :style="{ width: Math.min(256, (selected.texture.width >> level) * 3) + 'px' }" role="img"
            :aria-label="selected.texture.name + ' indexed preview, mip level ' + level" />
        </div>
      </div>
    </div>

    <form class="wap-tools wap-export" @submit.prevent="download">
      <label>Archive name <input v-model="packName" aria-label="Archive name" maxlength="56" spellcheck="false" /></label>
      <button class="wap-primary" type="submit" :disabled="!entries.length || importing">Export texture pack (.wad)</button>
    </form>
  </section>
</template>

<style scoped>
.wap { --wap-border:var(--sl-color-gray-5); --wap-bg:var(--sl-color-bg-nav); margin-block:1rem; min-width:0; color:var(--sl-color-text); }
.wap * { box-sizing:border-box; }
.wap h3,.wap h4 { margin:.25rem 0 .45rem; }
.wap-tools { display:flex; flex-wrap:wrap; align-items:center; gap:.45rem; min-width:0; }
.wap label { max-width:100%; min-width:0; font-size:.84rem; }
.wap button,.wap input,.wap select { color:inherit; font:inherit; font-size:.83rem; max-width:100%; min-width:0; background:var(--wap-bg); border:1px solid var(--wap-border); border-radius:.4rem; padding:.32rem .55rem; }
.wap input[type=number] { width:5.25rem; }
.wap button { cursor:pointer; }
.wap button:disabled { opacity:.5; cursor:default; }
.wap button:not(:disabled):hover,.wap button[aria-pressed=true] { border-color:var(--sl-color-text-accent); }
.wap button.wap-primary { color:var(--sl-color-accent-high); background:var(--sl-color-accent-low); border-color:var(--sl-color-accent); font-weight:650; }
.wap-soft,.wap-error { font-size:.83rem; margin:.42rem 0; overflow-wrap:anywhere; }
.wap-soft { color:var(--sl-color-gray-2); }
.wap-error { border:1px solid var(--sl-color-red-high,#db5c70); border-radius:.4rem; padding:.4rem .55rem; }
.wap-grid { display:grid; grid-template-columns:minmax(0,.84fr) minmax(0,1.16fr); gap:.7rem; }
.wap-part,.wap-settings { min-width:0; border:1px solid var(--wap-border); background:var(--wap-bg); border-radius:.5rem; padding:.6rem; }
.wap-settings { margin-top:.6rem; font-size:.84rem; }
.wap-settings summary { cursor:pointer; margin-bottom:.35rem; }
.wap-list { list-style:none; margin:.4rem 0; padding:0; max-height:16rem; overflow:auto; display:grid; gap:.25rem; }
.wap-list button { width:100%; text-align:left; overflow-wrap:anywhere; }
.wap-list small { color:var(--sl-color-gray-2); padding-left:.3rem; }
.wap-preview { overflow:auto; margin-top:.4rem; padding:.55rem; border:1px solid var(--wap-border); border-radius:.35rem; background:repeating-conic-gradient(#4a505b 0% 25%,#343944 0% 50%) 0 / 20px 20px; }
.wap-preview canvas { display:block; height:auto; max-width:100%; max-height:28rem; object-fit:contain; object-position:top left; image-rendering:pixelated; }
.wap-level { display:block; margin-top:.45rem; }
.wap-export { margin-top:.55rem; }
@media (max-width:760px) { .wap-grid { grid-template-columns:1fr; } }
</style>
