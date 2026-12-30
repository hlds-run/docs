<script setup>
import { fromContextGroups } from "../lib/goldsrc-assets/studio-command-registry.mjs";
import GoldSrcStudioProgress from './GoldSrcStudioProgress.vue';
import GoldSrcViewerContextMenu from './GoldSrcViewerContextMenu.vue';
import GoldSrcStudioIconButton from './GoldSrcStudioIconButton.vue';
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
import {
  createSpriteTimeline, createStudioSpriteDemo, parseStudioSprite,
  sampleSpriteTimeline, SPRITE_LIMITS, spriteFrameRgba,
} from '../lib/goldsrc-assets/studio-sprite.mjs';

const props = defineProps({ active: { type: Boolean, default: true } });
const asset = shallowRef(null);
const picker = ref(null);
const preview = ref(null);
const filename = ref('');
const busy = ref(false);
const error = ref('');
const slotIndex = ref(0);
const frameIndex = ref(0);
const angle = ref(0);
const frameRate = ref(10);
const playbackScope = ref('all');
const cursor = ref(0);
const playing = ref(false);
const looping = ref(true);
const background = ref('checker');
const showOrigin = ref(true);

const slot = computed(() => asset.value?.slots[slotIndex.value]);
const image = computed(() => slot.value?.frames[slot.value.kind === 'angled' ? angle.value : frameIndex.value]);
const timeline = computed(() => asset.value ? createSpriteTimeline(asset.value, {
  frameRate: Number(frameRate.value), angle: angle.value,
  selectedSlot: playbackScope.value === 'slot' ? slotIndex.value : null,
}) : { entries: [], duration: 0 });
const modeNote = computed(() => ['', 'Preview uses additive blending. PNG export keeps the source RGB, not the current background.',
  'Pixel indices are opacity values; palette entry 255 supplies the color.',
  'Palette index 255 is transparent.'][asset.value?.textureFormat ?? 0]);
const hasAngles = computed(() => asset.value?.slots.some(item => item.kind === 'angled'));
const elapsedText = computed(() => cursor.value.toFixed(3) + ' / ' + timeline.value.duration.toFixed(3) + ' s');
const paletteSwatches = computed(() => {
  const sprite = asset.value;
  return Array.from({ length: sprite?.paletteCount ?? 0 }, (_, i) => {
    const channels = sprite.palette.subarray(i * 3, i * 3 + 3);
    return '#' + Array.from(channels, n => n.toString(16).padStart(2, '0')).join('');
  });
});

let raf = 0;
let lastTimestamp = null;
let loadId = 0;
let sourceCanvas;
let cachedImage;

function pause() {
  playing.value = false;
  lastTimestamp = null;
  if (raf) cancelAnimationFrame(raf);
  raf = 0;
}

function applyCursor(value) {
  const total = timeline.value.duration;
  if (!total) return;
  const time = Math.min(total, Math.max(0, Number(value) || 0));
  const entry = sampleSpriteTimeline(timeline.value, time, { loop: false });
  if (!entry) return;
  cursor.value = time;
  slotIndex.value = entry.slot;
  frameIndex.value = entry.index;
}

function animate(timestamp) {
  if (!playing.value) return;
  const elapsed = lastTimestamp === null ? 0 : (timestamp - lastTimestamp) / 1000;
  lastTimestamp = timestamp;
  const total = timeline.value.duration;
  const next = cursor.value + elapsed;
  if (!total || (!looping.value && next >= total)) {
    applyCursor(total);
    pause();
    return;
  }
  applyCursor(looping.value ? next % total : next);
  raf = requestAnimationFrame(animate);
}

function togglePlayback() {
  if (playing.value) { pause(); return; }
  if (timeline.value.entries.length < 2) return;
  if (cursor.value >= timeline.value.duration) applyCursor(0);
  playing.value = true;
  raf = requestAnimationFrame(animate);
}

function seek(value) {
  pause();
  applyCursor(value);
}

function syncCursor() {
  const selected = slot.value?.kind === 'angled' ? angle.value : frameIndex.value;
  const entry = timeline.value.entries.find(item => item.slot === slotIndex.value && item.index === selected);
  cursor.value = entry?.begin ?? 0;
}

function selectSlot(value) {
  if (!asset.value) return;
  pause();
  slotIndex.value = Math.max(0, Math.min(asset.value.slotCount - 1, Number(value)));
  frameIndex.value = 0;
  syncCursor();
}

function selectFrame(value) {
  if (!slot.value) return;
  pause();
  if (slot.value.kind === 'angled') angle.value = Math.max(0, Math.min(7, Number(value)));
  else frameIndex.value = Math.max(0, Math.min(slot.value.frames.length - 1, Number(value)));
  syncCursor();
}

function changePlaybackOptions() {
  pause();
  syncCursor();
}

function installSprite(bytes, name) {
  const parsed = parseStudioSprite(bytes);
  pause();
  cachedImage = null;
  slotIndex.value = 0;
  frameIndex.value = 0;
  angle.value = 0;
  cursor.value = 0;
  filename.value = name;
  asset.value = parsed;
}

async function openFiles(files) {
  const request = ++loadId;
  const selected = Array.from(files ?? []).find(file => /\.spr$/i.test(file.name));
  busy.value = true;
  error.value = '';
  try {
    if (!selected) throw new Error('Choose a GoldSrc .spr file.');
    if (selected.size > SPRITE_LIMITS.fileBytes) throw new Error('Sprites must be 64 MiB or smaller.');
    const bytes = await selected.arrayBuffer();
    if (request !== loadId) return false;
    installSprite(bytes, selected.name);
    return true;
  } catch (reason) {
    if (request === loadId) error.value = reason?.message ?? String(reason);
    return false;
  } finally {
    if (request === loadId) busy.value = false;
  }
}

function openExample() {
  loadId++;
  busy.value = false;
  error.value = '';
  try { installSprite(createStudioSpriteDemo(), 'signal-beacon.spr'); }
  catch (reason) { error.value = reason?.message ?? String(reason); }
}

function handlePicker(event) {
  void openFiles(event.target.files);
  event.target.value = '';
}

function frameCanvas() {
  if (!asset.value || !image.value) return null;
  if (cachedImage === image.value && sourceCanvas) return sourceCanvas;
  sourceCanvas ??= document.createElement('canvas');
  sourceCanvas.width = image.value.width;
  sourceCanvas.height = image.value.height;
  const ctx = sourceCanvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D is not available in this browser.');
  ctx.putImageData(new ImageData(spriteFrameRgba(asset.value, image.value), image.value.width, image.value.height), 0, 0);
  cachedImage = image.value;
  return sourceCanvas;
}

function draw() {
  const sprite = asset.value;
  const frame = image.value;
  const canvas = preview.value;
  if (!sprite || !frame || !canvas) return;
  try {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D is not available in this browser.');
    const bounds = sprite.bounds;
    const w = Math.max(1, bounds.right - bounds.left);
    const h = Math.max(1, bounds.bottom - bounds.top);
    const scale = Math.min(20, 600 / Math.max(w, h));
    const padding = 22;
    const cw = Math.ceil(w * scale) + 2 * padding;
    const ch = Math.ceil(h * scale) + 2 * padding;
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }
    const bg = background.value;
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = bg === 'light' ? '#bfc6cc' : bg === 'checker' ? '#25313f' : '#0a1018';
    ctx.fillRect(0, 0, cw, ch);
    if (bg === 'checker') {
      ctx.fillStyle = '#303d4b';
      for (let y = 0; y < ch; y += 12) {
        for (let x = (y % 24 === 0 ? 0 : 12); x < cw; x += 24) ctx.fillRect(x, y, 12, 12);
      }
    }

    const input = frameCanvas();
    ctx.imageSmoothingEnabled = false;
    if (sprite.textureFormat === 1) ctx.globalCompositeOperation = 'lighter';
    ctx.drawImage(input, padding + (frame.left - bounds.left) * scale, padding + (frame.top - bounds.top) * scale,
      frame.width * scale, frame.height * scale);
    ctx.globalCompositeOperation = 'source-over';

    if (showOrigin.value) {
      const px = padding - bounds.left * scale;
      const py = padding - bounds.top * scale;
      ctx.beginPath();
      ctx.moveTo(px - 8, py); ctx.lineTo(px + 8, py);
      ctx.moveTo(px, py - 8); ctx.lineTo(px, py + 8);
      ctx.strokeStyle = '#0a1018'; ctx.lineWidth = 3.5; ctx.stroke();
      ctx.strokeStyle = '#f9e77c'; ctx.lineWidth = 1.5; ctx.stroke();
    }
  } catch (reason) {
    pause();
    error.value = reason?.message ?? String(reason);
  }
}

function exportFrame() {
  try {
    const surface = frameCanvas();
    const suffix = slot.value?.kind === 'angled' ? angle.value : frameIndex.value;
    const name = filename.value.replace(/\.spr$/i, '') + '-frame-' + (slotIndex.value + 1) + '-' + (suffix + 1) + '.png';
    surface?.toBlob(blob => {
      if (!blob) { error.value = 'The browser could not encode this frame as PNG.'; return; }
      const link = document.createElement('a');
      const url = URL.createObjectURL(blob);
      link.href = url;
      link.download = name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, 'image/png');
  } catch (reason) { error.value = reason?.message ?? String(reason); }
}

const viewerMenu = ref(null);
function openViewerMenu(event) {
  if (event.type === 'keydown' && !((event.shiftKey && event.key === 'F10') || event.key === 'ContextMenu')) return;
  viewerMenu.value?.openEvent(event);
}
const menuGroups = computed(() => [
  { id: 'background', label: 'Background', items: [
    ['checker', 'Checkerboard'], ['dark', 'Dark'], ['light', 'Light'],
  ].map(([id, label]) => ({ id, label, role: 'menuitemradio', checked: background.value === id })) },
  { id: 'display', label: 'Display', items: [
    { id: 'origin', label: 'Show origin', role: 'menuitemcheckbox', checked: showOrigin.value },
    { id: 'png', label: 'Export frame PNG', disabled: !image.value },
  ] },
]);
function selectViewerOption(id) {
  if (['checker', 'dark', 'light'].includes(id)) background.value = id;
  else if (id === 'origin') showOrigin.value = !showOrigin.value;
  else if (id === 'png') exportFrame();
}

watch([asset, image, preview, background, showOrigin], draw, { flush: 'post' });
watch(() => props.active, value => {
  if (!value) { viewerMenu.value?.close(); pause(); }
  else draw();
}, { flush: 'post' });
onBeforeUnmount(() => { pause(); loadId++; });
function studioDocument(){return asset.value?{name:filename.value}:null}
function studioCommands(){if(!(asset.value))return [];return [...fromContextGroups(menuGroups.value,selectViewerOption,'goldsrcspriteviewer').map(command=>({...command,stage:/export|download|save frame/i.test(command.label)?'export':undefined})),]}
function openStudioMenu(event){if(!(asset.value)||!viewerMenu.value)return false;void viewerMenu.value.openEvent(event);return true}
defineExpose({openFiles,studioDocument,studioCommands,openStudioMenu});
</script>

<template>
  <section class="gs-sprite not-content" aria-label="GoldSrc SPR sprite workspace">
    <div class="sprite-toolbar">
      <button type="button" class="sprite-primary" :disabled="busy" @click="picker.click()">Open SPR file</button>
      <button type="button" :disabled="busy" @click="openExample">Try the sample sprite</button>
      <input ref="picker" hidden type="file" accept=".spr" @change="handlePicker" />
      <span class="sprite-muted">Local files · no upload</span>
    </div>
    <GoldSrcStudioProgress v-if="busy" label="Reading sprite…" />
    <p v-else class="sprite-status" role="status">{{ filename || 'Open a GoldSrc IDSP v2 sprite.' }}</p>
    <p v-if="error" class="sprite-error" role="alert">{{ error }}</p>

    <div class="sprite-layout">
      <div>
        <div class="sprite-stage">
          <canvas v-show="asset" ref="preview" tabindex="0" aria-haspopup="menu" aria-label="Origin-aligned sprite preview"
            @contextmenu="openViewerMenu" @keydown="openViewerMenu" />
          <GoldSrcViewerContextMenu ref="viewerMenu" label="Sprite view settings" :groups="menuGroups" @select="selectViewerOption" />
          <div v-if="!asset" class="sprite-empty"><strong>No sprite open</strong><span>Open a .spr file or try the local sample.</span></div>
        </div>

        <div v-if="asset" class="sprite-panel sprite-controls" aria-label="Sprite playback">
          <div class="sprite-toolbar">
            <GoldSrcStudioIconButton :icon="playing?'pause':'play'" :label="playing?'Pause':'Play'" :disabled="timeline.entries.length<2" accent @click="togglePlayback" />
            <GoldSrcStudioIconButton icon="restart" label="Restart" @click="seek(0)" />
            <label><input v-model="looping" type="checkbox" /> Loop</label>
            <button type="button" @click="exportFrame">Export frame PNG</button>
          </div>
          <label class="sprite-field">Frame slot
            <select aria-label="Frame slot" :value="slotIndex" @change="selectSlot($event.target.value)">
              <option v-for="(entry, i) in asset.slots" :key="i" :value="i">{{ i + 1 }} · {{ entry.kind }}{{ entry.frames.length > 1 ? ' (' + entry.frames.length + ' images)' : '' }}</option>
            </select>
          </label>
          <label v-if="slot?.kind === 'group'" class="sprite-field">Group image
            <input aria-label="Group image" :value="frameIndex" type="range" min="0" :max="slot.frames.length - 1" step="1" @input="selectFrame($event.target.value)" />
            <small>{{ frameIndex + 1 }} / {{ slot.frames.length }} · ends at {{ slot.intervals[frameIndex].toFixed(3) }} s</small>
          </label>
          <label v-if="hasAngles" class="sprite-field">View angle (Xash3D extension)
            <select aria-label="View angle" v-model.number="angle" @change="changePlaybackOptions">
              <option v-for="direction in 8" :key="direction" :value="direction - 1">Angle {{ direction }}</option>
            </select>
          </label>
          <label class="sprite-field">Playback time
            <input aria-label="Playback time" :value="cursor" type="range" min="0" :max="timeline.duration" step="any"
              :disabled="timeline.entries.length < 2" @input="seek($event.target.value)" />
            <output aria-live="off" class="sprite-clock">{{ elapsedText }}</output>
          </label>
          <div class="sprite-options">
            <label class="sprite-field">Playback scope
              <select v-model="playbackScope" @change="changePlaybackOptions"><option value="all">All frame slots</option><option value="slot">Selected slot</option></select>
            </label>
            <label class="sprite-field">Single-frame preview rate
              <select v-model.number="frameRate" @change="changePlaybackOptions"><option v-for="rate in [5, 10, 15, 20, 30, 60]" :key="rate" :value="rate">{{ rate }} fps</option></select>
            </label>
          </div>
          <p class="sprite-muted">Groups use their embedded timing. The game controls the rate of independent frame slots; the rate above is only a preview setting.</p>
        </div>
      </div>

      <aside class="sprite-side" aria-label="Sprite properties">
        <details class="sprite-panel" open>
          <summary>Display</summary>
          <label class="sprite-field">Background
            <select v-model="background"><option value="checker">Checkerboard</option><option value="dark">Dark</option><option value="light">Light</option></select>
          </label>
          <label class="sprite-check"><input v-model="showOrigin" type="checkbox" /> Mark the sprite origin</label>
        </details>

        <template v-if="asset">
          <details class="sprite-panel" open>
            <summary>Sprite information</summary>
            <dl class="sprite-data">
              <dt>Format</dt><dd>IDSP v{{ asset.version }}</dd>
              <dt>Color mode</dt><dd>{{ asset.mode }}</dd>
              <dt>Orientation</dt><dd>{{ asset.orientationLabel }}</dd>
              <dt>Header size</dt><dd>{{ asset.width }} × {{ asset.height }}</dd>
              <dt>Frame slots</dt><dd>{{ asset.slotCount }}</dd>
              <dt>Images</dt><dd>{{ asset.imageCount }}</dd>
              <dt>Sync</dt><dd>{{ asset.syncType === 0 ? 'Synchronous' : 'Randomized' }}</dd>
            </dl>
            <p v-if="modeNote" class="sprite-muted">{{ modeNote }}</p>
            <p v-if="asset.trailingBytes" class="sprite-muted">{{ asset.trailingBytes }} trailing bytes were not used.</p>
          </details>
          <details v-if="image" class="sprite-panel" open>
            <summary>Current image</summary>
            <dl class="sprite-data">
              <dt>Size</dt><dd>{{ image.width }} × {{ image.height }} px</dd>
              <dt>Origin X, Y ↑</dt><dd>{{ image.originX }}, {{ image.originY }}</dd>
            </dl>
            <p class="sprite-muted">The preview keeps this anchor fixed even when image dimensions or offsets change.</p>
          </details>
          <details class="sprite-panel">
            <summary>Palette ({{ asset.paletteCount }})</summary>
            <div class="sprite-swatches" aria-label="Stored palette colors">
              <span v-for="(color, i) in paletteSwatches" :key="i" :style="{ backgroundColor: color }" :title="i + ': ' + color"></span>
            </div>
          </details>
        </template>
      </aside>
    </div>
  </section>
</template>

<style scoped>
.gs-sprite { --spr-border:var(--sl-color-gray-5); --spr-panel:var(--sl-color-bg-nav); color:var(--sl-color-text); }
.gs-sprite * { box-sizing:border-box; }
.sprite-toolbar { display:flex; flex-wrap:wrap; align-items:center; gap:.45rem; }
.sprite-toolbar button, .sprite-panel select {
  max-width:100%; min-width:0; font:inherit; font-size:.84rem; color:inherit;
  background:var(--spr-panel); border:1px solid var(--spr-border); border-radius:.4rem; padding:.32rem .62rem;
}
.sprite-toolbar button { cursor:pointer; }
.sprite-toolbar button:hover:not(:disabled) { border-color:var(--sl-color-text-accent); }
.sprite-toolbar button:disabled { opacity:.5; cursor:default; }
.sprite-toolbar button.sprite-primary {
  background:var(--sl-color-accent-low); border-color:var(--sl-color-accent);
  color:var(--sl-color-accent-high); font-weight:650;
}
.sprite-muted,.sprite-status,.sprite-field small { color:var(--sl-color-gray-2); font-size:.82rem; }
.sprite-status,.sprite-error { margin:.45rem 0; overflow-wrap:anywhere; }
.sprite-error { padding:.5rem .65rem; border:1px solid var(--sl-color-red-high,#f08794); border-radius:.4rem; }
.sprite-layout { display:grid; grid-template-columns:minmax(0,1fr) minmax(13rem,18rem); gap:.7rem; }
.sprite-stage {
  display:grid; place-items:center; min-height:16rem; padding:.6rem;
  background:#101822; border:1px solid var(--spr-border); border-radius:.55rem; overflow:hidden;
}
.sprite-stage canvas { max-width:100%; max-height:55vh; object-fit:contain; height:auto; image-rendering:pixelated; }
.sprite-empty { display:grid; gap:.25rem; text-align:center; color:#dce7f1; }
.sprite-empty span { font-size:.86rem; }
.sprite-panel { margin:0 0 .6rem; padding:.58rem .7rem; border:1px solid var(--spr-border); border-radius:.5rem; background:var(--spr-panel); overflow-wrap:anywhere; }
.sprite-controls { margin-top:.6rem; }
.sprite-panel summary { cursor:pointer; font-weight:650; }
.sprite-panel p { margin:.4rem 0 0; }
.sprite-field { display:grid; gap:.2rem; margin:.42rem 0; }
.sprite-field,.sprite-check,.sprite-toolbar label { font-size:.85rem; }
.sprite-field input[type=range] { width:100%; min-width:0; accent-color:var(--sl-color-text-accent); }
.sprite-clock { color:var(--sl-color-gray-2); font-size:.82rem; font-variant-numeric:tabular-nums; }
.sprite-options { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:.45rem; }
.sprite-data { display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1fr); gap:.15rem .4rem; margin:.4rem 0 0; font-size:.82rem; }
.sprite-data dd { margin:0; text-align:right; font-variant-numeric:tabular-nums; }
.sprite-swatches { display:grid; grid-template-columns:repeat(16,minmax(0,1fr)); gap:1px; margin-top:.4rem; }
.sprite-swatches span { display:block; aspect-ratio:1; border:1px solid var(--spr-border); }
@media (max-width:760px) { .sprite-layout { grid-template-columns:1fr; } }
</style>
