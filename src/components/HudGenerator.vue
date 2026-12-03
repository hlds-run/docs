<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import {
  bounded, byteLength, generatePawn, hudByteLimit, newMessage, normalizeMessage, previewFrame, resolutions,
} from '../lib/hud-generator.mjs';

const props = defineProps({ backdrop: { type: String, required: true } });
const storageKey = 'hlds-run:hud-generator:v1';
const maxLayers = 24;
let nextId = 2;
const messages = ref([newMessage('hud', 1)]);
const selected = ref(1);
const resolution = ref('1024');
const zoom = ref(1);
const showGrid = ref(false);
const fullPlugin = ref(false);
const broadcast = ref(false);
const scope = ref('all');
const preview = ref(null);
const output = ref(null);
const screenshot = ref('');
const status = ref('');
const elapsed = ref(null);
const playing = ref(false);
const stageWidth = ref(680);
const visible = ref(false);
let request = 0;
let watchSize;
let drag;
let initialized = false;

const current = computed(() => messages.value.find(item => item.id === selected.value));
const screen = computed(() => resolutions[resolution.value]);
const stageFont = computed(() => ({
  '--hud-font': `${stageWidth.value * 15 / screen.value.width}px`,
  '--dhud-font': `${stageWidth.value * 27 / 1024}px`,
}));
const rendered = computed(() => messages.value.map(item => {
  const clean = normalizeMessage(item, item.id);
  const renderedItem = { ...clean, frame: previewFrame(clean, elapsed.value) };
  return { ...renderedItem, parts: typewriter(renderedItem) };
}));
const code = computed(() => generatePawn(messages.value, {
  full: fullPlugin.value, broadcast: broadcast.value,
  selectedId: scope.value === 'selected' ? selected.value ?? -1 : undefined,
}));
const warning = computed(() => {
  const items = messages.value.filter(item => item.text.trim());
  const hud = items.filter(item => item.type === 'hud');
  const manual = hud.map(item => item.channel).filter(channel => channel !== -1);
  const warnings = [];
  if (new Set(manual).size < manual.length) warnings.push('HUD messages on the same fixed channel replace each other.');
  if (hud.length > 4) warnings.push('Only four classic HUD channels can be visible together.');
  if (items.length - hud.length > 8) warnings.push('The game only stacks eight DHUD messages at a time.');
  return warnings.join(' ');
});

onMounted(() => {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || 'null');
    if (Array.isArray(saved?.messages)) {
      messages.value = saved.messages.slice(0, maxLayers).map(item => normalizeMessage(item, nextId++));
      selected.value = messages.value[0]?.id ?? null;
      if (Object.hasOwn(resolutions, saved.resolution)) resolution.value = saved.resolution;
      showGrid.value = saved.showGrid === true;
    }
  } catch { /* The editor also works with local storage disabled. */ }
  initialized = true;
  if (typeof ResizeObserver === 'function') {
    watchSize = new ResizeObserver(items => {
      if (items[0]?.contentRect.width > 0) stageWidth.value = items[0].contentRect.width;
    });
    if (preview.value) watchSize.observe(preview.value);
  }
  visible.value = true;
});

watch([messages, resolution, showGrid], () => {
  if (!initialized) return;
  try {
    localStorage.setItem(storageKey, JSON.stringify({
      messages: messages.value, resolution: resolution.value, showGrid: showGrid.value,
    }));
  } catch { /* Best effort only. */ }
}, { deep: true });

watch(messages, () => stop(), { deep: true });
onUnmounted(() => {
  cancelAnimationFrame(request);
  watchSize?.disconnect();
  if (screenshot.value) URL.revokeObjectURL(screenshot.value);
});

function add(type, from) {
  if (messages.value.length >= maxLayers) return;
  const id = nextId++;
  const item = from ? { ...from, id } : newMessage(type, id, messages.value.length);
  if (from && from.type === 'hud') item.channel = -1;
  messages.value.push(item);
  selected.value = id;
}
function remove() {
  const index = messages.value.findIndex(item => item.id === selected.value);
  if (index < 0) return;
  messages.value.splice(index, 1);
  selected.value = messages.value[Math.min(index, messages.value.length - 1)]?.id ?? null;
}
function moveLayer(delta) {
  const index = messages.value.findIndex(item => item.id === selected.value);
  const target = index + delta;
  if (index < 0 || target < 0 || target >= messages.value.length) return;
  const [item] = messages.value.splice(index, 1);
  messages.value.splice(target, 0, item);
}
function stop() {
  cancelAnimationFrame(request);
  elapsed.value = null;
  playing.value = false;
}
function play() {
  if (playing.value) return stop();
  const active = rendered.value.filter(item => item.frame.text.trim());
  if (!active.length) return;
  const duration = Math.max(...active.map(item => Math.min(20, item.hold + item.fadeOut +
    item.fadeIn * (item.effect === 2 ? Array.from(item.frame.text).length : 1))));
  const start = performance.now();
  playing.value = true;
  function tick(now) {
    elapsed.value = (now - start) / 1000;
    if (elapsed.value < duration) request = requestAnimationFrame(tick);
    else stop();
  }
  request = requestAnimationFrame(tick);
}
function startDrag(event, item) {
  if (event.button !== 0 || !preview.value) return;
  selected.value = item.id;
  stop();
  event.currentTarget.setPointerCapture(event.pointerId);
  const rect = preview.value.getBoundingClientRect();
  drag = { id: item.id, pointer: event.pointerId, rect, sx: event.clientX, sy: event.clientY,
    x: item.centerX ? .5 : item.x, y: item.centerY ? .5 : item.y, moved: false };
}
function shiftTo(item, axis, value) {
  item[axis] = Math.round(bounded(value, 0, 1) * 1000) / 1000;
  item[axis === 'x' ? 'centerX' : 'centerY'] = false;
}
function dragMove(event) {
  if (!drag || drag.pointer !== event.pointerId) return;
  const item = messages.value.find(message => message.id === drag.id);
  if (!item) return;
  const dx = event.clientX - drag.sx, dy = event.clientY - drag.sy;
  if (!drag.moved && Math.abs(dx) + Math.abs(dy) < 3) return;
  drag.moved = true;
  if (dx) shiftTo(item, 'x', drag.x + dx / drag.rect.width);
  if (dy) shiftTo(item, 'y', drag.y + dy / drag.rect.height);
}
function nudge(event, id) {
  const match = { ArrowLeft: ['x', -1], ArrowRight: ['x', 1], ArrowUp: ['y', -1], ArrowDown: ['y', 1] }[event.key];
  if (!match) return;
  const item = messages.value.find(message => message.id === id);
  if (!item) return;
  event.preventDefault();
  selected.value = id;
  const [axis, direction] = match;
  const normalized = normalizeMessage(item, item.id);
  const centered = axis === 'x' ? item.centerX : item.centerY;
  shiftTo(item, axis, (centered ? .5 : normalized[axis]) + direction * (event.shiftKey ? .05 : .01));
}

function styleOf(item) {
  return {
    left: `${(item.centerX ? .5 : item.x) * 100}%`,
    top: `${(item.centerY ? .5 : item.y) * 100}%`,
    transform: `translate(${item.centerX ? '-50%' : `min(0px, calc(${stageWidth.value * (1 - item.x)}px - 100%))`}, ${item.centerY ? '-50%' : `min(0px, calc(${stageWidth.value * 9 / 16 * (1 - item.y)}px - 100%))`})`,
    opacity: item.frame.opacity,
    color: item.frame.flicker ? '#fff' : item.color,
    textAlign: item.centerX ? 'center' : 'left',
  };
}
function typewriter(item) {
  const { text, visible, fxActive } = item.frame;
  const chars = Array.from(text);
  if (visible === undefined || visible >= chars.length) return [text, '', ''];
  const accent = fxActive && visible > 0;
  return [chars.slice(0, accent ? visible - 1 : visible).join(''),
    accent ? chars[visible - 1] : '', chars.slice(visible).join('')];
}
function loadScreenshot(event) {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file) return;
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 12 * 1024 * 1024) {
    status.value = 'Use a PNG, JPEG or WebP under 12 MB.';
    return;
  }
  const next = URL.createObjectURL(file);
  const test = new Image();
  test.onload = () => {
    if (screenshot.value) URL.revokeObjectURL(screenshot.value);
    screenshot.value = next;
    status.value = 'Background changed. This image stays in your browser.';
  };
  test.onerror = () => {
    URL.revokeObjectURL(next);
    status.value = 'Could not open this image.';
  };
  test.src = next;
}
function clearScreenshot() {
  if (screenshot.value) URL.revokeObjectURL(screenshot.value);
  screenshot.value = '';
}
async function copyCode() {
  try {
    await navigator.clipboard.writeText(code.value);
    status.value = 'Pawn code copied.';
  } catch {
    output.value?.focus();
    output.value?.select();
    status.value = 'Code selected. Press Ctrl+C or ⌘C to copy.';
  }
}
function download() {
  const url = URL.createObjectURL(new Blob([code.value], { type: 'text/plain;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fullPlugin.value ? 'hud-preview.sma' : 'hud-snippet.txt';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
</script>

<template>
  <div class="hud-tool not-content">
    <noscript>Enable JavaScript to edit HUD messages and generate AMX Mod X code.</noscript>
    <div class="hud-workspace">
      <section class="hud-panel" aria-labelledby="hud-preview-title">
        <header class="hud-panel-head">
          <div><p class="hud-kicker">01 · POSITION</p><h2 id="hud-preview-title">Game preview</h2></div>
          <button type="button" class="hud-primary hud-replay" :disabled="!visible || !code" @click="play">
            <svg aria-hidden="true" viewBox="0 0 16 16" width="12" height="12" fill="currentColor">
              <path :d="playing ? 'M3 3h10v10H3z' : 'M3 2l11 6-11 6z'" />
            </svg> {{ playing ? 'Stop' : 'Play effects' }}
          </button>
        </header>
        <div class="hud-toolbar">
          <label>Resolution
            <select v-model="resolution">
              <option value="1024">1024 × 768 · 4:3 stretched</option>
              <option value="1920">1920 × 1080 · 16:9</option>
              <option value="2560">2560 × 1440 · 16:9</option>
            </select>
          </label>
          <label>Zoom
            <select v-model.number="zoom">
              <option :value="1">Fit</option><option :value="1.5">150%</option><option :value="2">200%</option>
            </select>
          </label>
          <label class="hud-check"><input v-model="showGrid" type="checkbox" /> Grid</label>
        </div>
        <div class="hud-scroll" tabindex="0" aria-label="Scrollable preview">
          <div ref="preview" class="hud-screen" :class="{ 'has-grid': showGrid }" :style="{ width: zoom * 100 + '%', ...stageFont }">
            <img class="hud-backdrop" :src="screenshot || backdrop" alt="" draggable="false" />
            <template v-if="!screenshot">
              <span class="hud-cross" aria-hidden="true"></span>
              <div class="hud-overlay" aria-hidden="true"><span>+ 100 &nbsp; ◈ 100</span><span>◷ 1:55</span><span>$ 800</span></div>
            </template>
            <button v-for="(item, index) in rendered" v-show="item.frame.text.trim() && (item.frame.opacity > 0 || !playing)"
              :key="item.id" type="button" class="hud-marker"
              :class="[item.type, { 'is-selected': item.id === selected && !playing, 'is-stretched': screen.stretched }]"
              :aria-label="`Move ${item.type.toUpperCase()} message ${index + 1}`" :style="styleOf(item)"
              @focus="selected = item.id" @click="selected = item.id" @keydown="nudge($event, item.id)"
              @pointerdown="startDrag($event, item)" @pointermove="dragMove"
              @pointerup="drag = null" @pointercancel="drag = null" @lostpointercapture="drag = null"
            ><span class="hud-marker-text"><span>{{ item.parts[0] }}</span><span :style="{color: item.effectColor}">{{ item.parts[1] }}</span><span class="hud-not-yet">{{ item.parts[2] }}</span></span></button>
          </div>
        </div>
        <div class="hud-preview-foot">
          <p>Drag a message or focus it and use the arrow keys. This is a layout preview, not a pixel match for the game client.</p>
          <div class="hud-buttons">
            <label class="hud-file">Use your screenshot<input type="file" accept="image/png,image/jpeg,image/webp" @change="loadScreenshot" /></label>
            <button v-if="screenshot" type="button" @click="clearScreenshot">Use demo scene</button>
          </div>
        </div>
      </section>

      <section class="hud-panel" aria-labelledby="hud-layers-title">
        <header class="hud-panel-head">
          <div><p class="hud-kicker">02 · EDIT</p><h2 id="hud-layers-title">Messages <span class="hud-count">{{ messages.length }}</span></h2></div>
          <div class="hud-buttons">
            <button type="button" :disabled="!visible || messages.length >= maxLayers" @click="add('hud')">+ HUD</button>
            <button type="button" :disabled="!visible || messages.length >= maxLayers" @click="add('dhud')">+ DHUD</button>
          </div>
        </header>
        <ol v-if="messages.length" class="hud-layers" aria-label="Message layers">
          <li v-for="(item, index) in messages" :key="item.id">
            <button type="button" :aria-pressed="item.id === selected" @click="selected = item.id">
              <span class="hud-dot" :style="{background: item.color}" aria-hidden="true"></span>
              <strong>{{ item.type.toUpperCase() }}</strong>
              <span class="hud-name">{{ item.text.replace(/\s+/g,' ').trim() || 'Untitled ' + (index + 1) }}</span>
            </button>
          </li>
        </ol>
        <div v-if="current" class="hud-form">
          <label>Message text<textarea v-model="current.text" rows="2" maxlength="1200" spellcheck="false"></textarea></label>
          <p class="hud-bytes" :class="{ 'hud-warning': byteLength(current.text) > hudByteLimit(current.type) }">
            {{ byteLength(current.text) }} / {{ hudByteLimit(current.type) }} UTF-8 bytes
            <span v-if="byteLength(current.text) > hudByteLimit(current.type)">· Export trims the excess.</span>
          </p>
          <div class="hud-form-grid">
            <label>Type<select v-model="current.type"><option value="hud">HUD</option><option value="dhud">DHUD</option></select></label>
            <label>Text color <input v-model="current.color" type="color" /></label>
            <div class="hud-axis"><label>X <input v-model.number="current.x" type="number" min="0" max="1" step="0.001" :disabled="current.centerX" /></label><label class="hud-check"><input v-model="current.centerX" type="checkbox" /> Center X</label></div>
            <div class="hud-axis"><label>Y <input v-model.number="current.y" type="number" min="0" max="1" step="0.001" :disabled="current.centerY" /></label><label class="hud-check"><input v-model="current.centerY" type="checkbox" /> Center Y</label></div>
            <label>Effect<select v-model.number="current.effect"><option :value="0">Fade</option><option :value="1">Flicker</option><option :value="2">Typewriter</option></select></label>
            <label v-if="current.type === 'hud'">HUD channel
              <select v-model.number="current.channel"><option :value="-1">Automatic</option><option v-for="n in 4" :key="n" :value="n">{{ n }}</option></select>
            </label>
            <label>Hold (s)<input v-model.number="current.hold" type="number" min="0" max="120" step="0.01" /></label>
            <label>{{ current.effect === 2 ? 'Per letter (s)' : 'Fade in (s)' }}<input v-model.number="current.fadeIn" type="number" min="0" max="120" step="0.01" /></label>
            <label>Fade out (s)<input v-model.number="current.fadeOut" type="number" min="0" max="120" step="0.01" /></label>
            <label>Effect time (s)<input v-model.number="current.fx" type="number" min="0" max="120" step="0.01" :disabled="current.effect !== 2" /></label>
            <label v-if="current.type === 'hud' && current.effect === 2">Effect color <input v-model="current.effectColor" type="color" /></label>
          </div>
          <div class="hud-buttons hud-layer-actions">
            <button type="button" :disabled="messages.length >= maxLayers" @click="add(current.type, current)">Duplicate</button>
            <button type="button" aria-label="Move layer earlier" :disabled="messages[0]?.id === selected" @click="moveLayer(-1)">↑</button>
            <button type="button" aria-label="Move layer later" :disabled="messages.at(-1)?.id === selected" @click="moveLayer(1)">↓</button>
            <button type="button" class="hud-remove" @click="remove">Remove</button>
          </div>
        </div>
        <p v-else class="hud-empty">Add a HUD or DHUD message to start.</p>
        <p v-if="warning" class="hud-callout">{{ warning }} The editor shows all layers so you can arrange them.</p>
      </section>
    </div>

    <section class="hud-panel hud-export" aria-labelledby="hud-code-title">
      <header class="hud-panel-head">
        <div><p class="hud-kicker">03 · EXPORT</p><h2 id="hud-code-title">AMX Mod X code</h2></div>
        <div class="hud-buttons">
          <button type="button" class="hud-primary" :disabled="!visible || !code" @click="copyCode">Copy Pawn</button>
          <button type="button" :disabled="!visible || !code" @click="download">{{ fullPlugin ? 'Download .sma' : 'Download snippet' }}</button>
        </div>
      </header>
      <div class="hud-toolbar">
        <label>Output<select v-model="fullPlugin"><option :value="false">Code snippet</option><option :value="true">Complete plugin (.sma)</option></select></label>
        <label>Messages<select v-model="scope"><option value="all">All layers</option><option value="selected">Selected only</option></select></label>
        <label>Recipient<select v-model="broadcast"><option :value="false">One player (id)</option><option :value="true">All players (0)</option></select></label>
      </div>
      <p class="hud-export-help">
        {{ fullPlugin ? 'Compile with AMX Mod X 1.10, install on a test server, and type /hudpreview in chat.' : 'Paste inside a callback. For one player, pass a valid connected player index as id.' }}
      </p>
      <textarea ref="output" class="hud-code" aria-label="Generated Pawn code" readonly spellcheck="false" :value="code" rows="9" placeholder="Add a non-empty message to generate code."></textarea>
    </section>
    <p class="hud-status" role="status" aria-live="polite">{{ status }}</p>
  </div>
</template>

<style scoped>
.hud-tool { --border: var(--sl-color-gray-5); --surface: var(--sl-color-bg-nav); --editor-ink: var(--sl-color-white); display: grid; gap: 1.2rem; }
.hud-workspace { display: grid; grid-template-columns: minmax(0, 1.65fr) minmax(17rem, 1fr); align-items: start; gap: 1rem; }
.hud-panel { min-width: 0; border: 1px solid var(--border); background: var(--surface); border-radius: .65rem; overflow: hidden; }
.hud-panel-head { padding: .8rem 1rem; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .6rem; }
.hud-panel h2 { font-size: 1.13rem; color: var(--editor-ink); line-height: 1.25; margin: .15rem 0 0; }
.hud-kicker { font: 600 .68rem/1.3 var(--sl-font-mono); color: var(--sl-color-gray-3); letter-spacing: .12em; margin: 0; }
.hud-count { color: var(--sl-color-gray-2); font-size: .75rem; background: var(--sl-color-gray-6); border-radius: 2rem; padding: .15rem .45rem; }
.hud-buttons { display: flex; gap: .35rem; flex-wrap: wrap; }
.hud-tool :is(button, input, select, textarea) { font: inherit; }
.hud-tool :is(button:not(.hud-marker), .hud-file, input:not([type="checkbox"]), select, textarea) { border: 1px solid var(--border); border-radius: .32rem; background: var(--sl-color-bg); color: var(--sl-color-text); }
.hud-tool :is(button:not(.hud-marker), .hud-file) { cursor: pointer; min-block-size: 2.15rem; padding: .33rem .56rem; font-size: .82rem; font-weight: 600; }
.hud-tool :is(button, input, select, textarea, .hud-file):focus-visible, .hud-scroll:focus-visible { outline: 2px solid var(--sl-color-text-accent); outline-offset: 2px; }
.hud-tool button:disabled, .hud-tool input:disabled { opacity: .48; cursor: default; }
.hud-replay { display: inline-flex; align-items: center; gap: .3rem; }
.hud-tool button.hud-primary { background: var(--sl-color-accent-low); border-color: var(--sl-color-accent); color: var(--sl-color-accent-high); }
.hud-tool button:not(.hud-marker):not(:disabled):hover, .hud-file:hover { border-color: var(--sl-color-text-accent); }
.hud-toolbar { display: flex; flex-wrap: wrap; gap: .45rem .8rem; align-items: end; padding: .65rem 1rem; border-block: 1px solid var(--border); }
.hud-tool label { display: grid; gap: .22rem; font-size: .79rem; color: var(--sl-color-gray-2); }
.hud-tool label.hud-check { display: flex; min-block-size: 2rem; align-items: center; gap: .3rem; }
.hud-tool :is(select, input:not([type="checkbox"]), textarea) { min-width: 0; max-width: 100%; padding: .3rem .44rem; min-block-size: 2rem; }
.hud-tool input[type="color"] { padding: .11rem .25rem; width: 100%; cursor: pointer; }
.hud-scroll { overflow: auto; max-block-size: min(73vh, 58rem); background: #181915; }
.hud-screen { position: relative; overflow: hidden; aspect-ratio: 16 / 9; isolation: isolate; color: #ffd05c; user-select: none; }
.hud-screen.has-grid::after { content: ''; position: absolute; inset: 0; z-index: 1; pointer-events: none; background-image: linear-gradient(to right,#ffffff32 1px, transparent 1px),linear-gradient(to bottom,#ffffff32 1px, transparent 1px); background-size: 10% 10%; }
.hud-backdrop { position: absolute; display: block; inset: 0; width: 100%; height: 100%; object-fit: fill; pointer-events: none; }
.hud-overlay { position: absolute; inset: auto 3% 4%; display: flex; justify-content: space-between; color: #ffcd55; font: 700 clamp(8px,2.2vw,18px)/1 monospace; text-shadow: 0 1px 3px #000; pointer-events: none; }
.hud-cross { position: absolute; top: 50%; left: 50%; width: 16px; height: 16px; transform: translate(-50%,-50%); pointer-events: none; background: linear-gradient(#acd651a6,#acd651a6) center / 1px 16px no-repeat, linear-gradient(#acd651a6,#acd651a6) center / 16px 1px no-repeat; }
.hud-marker { z-index: 2; position: absolute; display: block; max-width: 100%; padding: 3px 4px; background: transparent; border: 1px solid transparent; white-space: pre-wrap; overflow-wrap: anywhere; cursor: grab; touch-action: none; line-height: 1.15; font-family: Verdana, sans-serif; text-shadow: 0 1px 2px #000, 0 0 3px #000; }
.hud-tool button.hud-marker.hud { font: 700 var(--hud-font)/1.16 Verdana, sans-serif; }
.hud-tool button.hud-marker.dhud { font: 700 var(--dhud-font)/1.16 Arial, sans-serif; }
.hud-marker.is-selected { z-index: 3; border-color: #ffdf8199; border-radius: 3px; background: #16130e49; }
.hud-marker.is-stretched .hud-marker-text { display: inline-block; transform: scaleX(1.13); }
.hud-marker:active { cursor: grabbing; }
.hud-not-yet { visibility: hidden; }
.hud-preview-foot { display: grid; gap: .55rem; padding: .66rem 1rem; }
.hud-preview-foot p, .hud-export-help, .hud-bytes, .hud-empty { margin: 0; color: var(--sl-color-gray-2); font-size: .79rem; }
.hud-tool label.hud-file { display: inline-flex; position: relative; align-items: center; }
.hud-file input { position: absolute; inset: 0; width: 100%; opacity: 0; cursor: pointer; }
.hud-file:focus-within { outline: 2px solid var(--sl-color-text-accent); outline-offset: 2px; }
.hud-layers { padding: .65rem 1rem; margin: 0; list-style: none; display: grid; gap: .3rem; max-block-size: 9.8rem; overflow: auto; border-block: 1px solid var(--border); }
.hud-layers button { display: flex; align-items: center; text-align: left; gap: .43rem; width: 100%; }
.hud-layers button[aria-pressed="true"] { border-color: var(--sl-color-accent); background: var(--sl-color-accent-low); }
.hud-dot { width: .63rem; height: .63rem; border-radius: 50%; flex: none; }
.hud-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--sl-color-gray-2); }
.hud-form { padding: .7rem 1rem; display: grid; gap: .48rem; }
.hud-form textarea { width: 100%; resize: vertical; }
.hud-form-grid { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: .48rem .7rem; }
.hud-axis { display: grid; gap: .2rem; }
.hud-layer-actions { margin-block-start: .2rem; }
.hud-tool button.hud-remove { margin-inline-start: auto; }
.hud-callout { color: var(--sl-color-text); background: var(--sl-color-orange-low); border-inline-start: 2px solid var(--sl-color-orange); padding: .45rem .7rem; margin: .25rem 1rem 1rem; font-size: .78rem; }
.hud-empty { padding: .65rem 1rem 1rem; }
.hud-bytes.hud-warning { color: var(--sl-color-orange-high); }
.hud-export-help { margin: .65rem 1rem; }
.hud-tool .hud-code { display: block; margin: 0 1rem 1rem; width: calc(100% - 2rem); padding: .75rem; resize: vertical; white-space: pre; overflow-wrap: normal; font: .85rem/1.5 var(--sl-font-mono); }
.hud-status { margin: -.7rem 0 0; min-height: 1.5rem; color: var(--sl-color-gray-2); font-size: .82rem; }
@media(max-width: 56rem) { .hud-workspace { grid-template-columns: minmax(0, 1fr); } }
@media(max-width: 31rem) {
  .hud-panel-head, .hud-toolbar, .hud-form, .hud-layers, .hud-preview-foot { padding-inline: .65rem; }
  .hud-tool :is(button:not(.hud-marker), .hud-file, select, input:not([type="checkbox"])) { min-block-size: 2.6rem; }
  .hud-marker.is-selected { padding-block: 7px; }
}
</style>
