<script setup>
import { computed, onBeforeUnmount, ref, shallowRef, watchPostEffect } from 'vue';
import {
  HUD_LIST_LIMITS, HUD_ROLES, parseWeaponHud, validateWeaponHud, weaponHudCrop, weaponHudFileName, writeWeaponHud,
} from '../lib/goldsrc-assets/studio-weapon-hud.mjs';
import { createStudioSpriteDemo, parseStudioSprite, SPRITE_LIMITS, spriteFrameRgba } from '../lib/goldsrc-assets/studio-sprite.mjs';

const rows = ref([]);
const selected = ref(0);
const name = ref('weapon_custom');
const sheets = shallowRef(new Map());
const sheetCanvas = ref(null);
const cropCanvas = ref(null);
const error = ref('');
const busy = ref(false);
const preserveOverflow = ref(false);
const notice = ref('');
const dragBox = ref(null);
const row = computed(() => rows.value[selected.value]);
const sheet = computed(() => sheets.value.get(row.value?.sprite.toLowerCase()));
const frame = computed(() => sheet.value?.slots[0]?.frames[0]);
const errors = computed(() => validateWeaponHud(rows.value));
const rectFields = [['x','X'], ['y','Y'], ['width','Width'], ['height','Height']];
const rect = computed(() => dragBox.value ?? row.value);
const validCrop = computed(() => row.value && weaponHudCrop(row.value, frame.value));
const badCrop = computed(() => rows.value.some(entry => {
  const sprite = sheets.value.get(entry.sprite.toLowerCase());
  return sprite && !weaponHudCrop(entry, sprite.slots[0]?.frames[0]);
}));
const missingCount = computed(() => new Set(rows.value.map(entry => entry.sprite.toLowerCase())
  .filter(stem => stem && !sheets.value.has(stem))).size);
const additive = computed(() => sheet.value?.textureFormat === 1);
const canExport = computed(() => !!rows.value.length && !!weaponHudFileName(name.value) && !errors.value.some(Boolean) && (!badCrop.value || preserveOverflow.value));
const synthetic = () => ({
  role: 'weapon', resolution: 640, sprite: 'example_hud', x: 5, y: 5, width: 20, height: 20,
});
let request = 0;
let sheetSizes = new Map();
let start = null;
const maxFiles = 32;
const maxBytes = 48 * 1024 * 1024;
let drawnSheet;
let drawnCanvas;

function demo() {
  request++;
  busy.value = false;
  error.value = notice.value = '';
  name.value = 'weapon_example';
  const sprite = parseStudioSprite(createStudioSpriteDemo());
  sheets.value = new Map([['example_hud', sprite]]);
  sheetSizes = new Map([['example_hud', sprite.slots[0].frames[0].indices.byteLength]]);
  preserveOverflow.value = false;
  rows.value = [synthetic(), { ...synthetic(), role: 'weapon_s', x: 0, y: 0, width: 30, height: 30 }];
  selected.value = 0;
}

async function openFiles(files) {
  const list = Array.from(files ?? []);
  const configs = list.filter(file => /(?:^|\/)weapon_[a-z0-9_-]+\.txt$/i.test(file.name));
  const images = list.filter(file => /\.spr$/i.test(file.name));
  if (!configs.length && !images.length) { error.value = 'Choose a weapon_*.txt or one or more .spr files.'; return; }
  if (configs.length > 1) { error.value = 'Open one weapon sprite list at a time.'; return; }
  if (images.length > maxFiles) { error.value = 'Open at most 32 sprite sheets per selection.'; return; }
  const id = ++request;
  busy.value = true;
  error.value = notice.value = '';
  try {
    if (configs[0]) {
      if (configs[0].size > HUD_LIST_LIMITS.bytes) throw new Error('HUD sprite list exceeds 64 KiB.');
      const parsed = parseWeaponHud(await configs[0].text());
      if (id !== request) return;
      preserveOverflow.value = false;
      rows.value = parsed;
      name.value = configs[0].name.replace(/\.txt$/i, '');
      selected.value = 0;
    }
    const next = new Map(sheets.value);
    const problems = [];
    const sizes = new Map(sheetSizes);
    let total = [...sizes.values()].reduce((sum, size) => sum + size, 0);
    for (const file of images) {
      const stem = file.name.replace(/\.spr$/i, '').toLowerCase();
      const previousSize = sizes.get(stem) ?? 0;
      if ((!next.has(stem) && next.size >= maxFiles) || file.size > SPRITE_LIMITS.fileBytes || total - previousSize + file.size > maxBytes) {
        problems.push(file.name + ': sheet budget exceeded (32 files / 48 MiB).');
        continue;
      }
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        if (id !== request) return;
        next.set(stem, parseStudioSprite(bytes));
        sizes.set(stem, file.size);
        total += file.size - previousSize;
      } catch (reason) { problems.push(file.name + ': ' + (reason?.message ?? String(reason))); }
    }
    if (id !== request) return;
    if (images.length) {
      sheets.value = next;
      sheetSizes = sizes;
      if (!rows.value.length && next.size) addRow();
      notice.value = next.size + ' sprite sheet(s) available.';
    }
    error.value = problems.join(' ');
  } catch (reason) {
    if (id === request) error.value = reason?.message ?? String(reason);
  } finally { if (id === request) busy.value = false; }
}

function pick(event) {
  void openFiles(event.target.files);
  event.target.value = '';
}
function addRow() {
  if (rows.value.length >= HUD_LIST_LIMITS.rows) return;
  const current = row.value;
  const resolution = current?.resolution || 640;
  const role = HUD_ROLES.find(value => !rows.value.some(entry => entry.role.toLowerCase() === value && entry.resolution === resolution)) ?? 'custom';
  rows.value.push({ role, resolution, sprite: current?.sprite ?? sheets.value.keys().next().value ?? '', x: 0, y: 0, width: 1, height: 1 });
  selected.value = rows.value.length - 1;
}
function removeRow() {
  rows.value.splice(selected.value, 1);
  selected.value = Math.max(0, Math.min(selected.value, rows.value.length - 1));
}
function clearSheets() {
  request++;
  busy.value = false;
  sheetSizes = new Map();
  sheets.value = new Map();
  error.value = notice.value = '';
}
function download() {
  if (!canExport.value) return;
  const url = URL.createObjectURL(new Blob([writeWeaponHud(rows.value)], { type: 'text/plain' }));
  const anchor = Object.assign(document.createElement('a'), { href: url, download: weaponHudFileName(name.value) });
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function coordinate(event) {
  const box = event.currentTarget.getBoundingClientRect();
  return [
    Math.max(0, Math.min(frame.value.width - 1, Math.floor((event.clientX - box.left) * frame.value.width / box.width))),
    Math.max(0, Math.min(frame.value.height - 1, Math.floor((event.clientY - box.top) * frame.value.height / box.height))),
  ];
}
function begin(event) {
  if (!row.value || !frame.value || event.button !== 0 || start) return;
  event.currentTarget.setPointerCapture(event.pointerId);
  start = { point: coordinate(event), id: event.pointerId, row: row.value, frame: frame.value };
  move(event);
}
function move(event) {
  if (start?.id !== event.pointerId || start.row !== row.value || start.frame !== frame.value) return;
  const [a, b] = start.point;
  const [x, y] = coordinate(event);
  dragBox.value = { x: Math.min(a,x), y: Math.min(b,y), width: Math.abs(a-x)+1, height: Math.abs(b-y)+1 };
}
function end(event) {
  if (start?.id !== event.pointerId) return;
  move(event);
  if (dragBox.value && start.row === row.value && start.frame === frame.value) Object.assign(row.value, dragBox.value);
  cancel(event);
}
function cancel(event) {
  if (start?.id !== event.pointerId) return;
  start = dragBox.value = null;
}
watchPostEffect(() => {
  const image = frame.value, source = sheetCanvas.value, output = cropCanvas.value;
  if (!image || !source) { drawnSheet = drawnCanvas = null; return; }
  if (drawnSheet !== sheet.value || drawnCanvas !== source) {
    source.width = image.width;
    source.height = image.height;
    source.getContext('2d').putImageData(new ImageData(spriteFrameRgba(sheet.value, image), image.width, image.height), 0, 0);
    drawnSheet = sheet.value;
    drawnCanvas = source;
  }
  if (!output || !row.value || !validCrop.value) return;
  const { x, y, width, height } = row.value;
  output.width = width;
  output.height = height;
  output.getContext('2d').drawImage(source, x, y, width, height, 0, 0, width, height);
});
onBeforeUnmount(() => { request++; });
defineExpose({ openFiles });
</script>

<template>
  <section class="hud-editor" aria-label="Weapon sprite list editor">
    <div class="hud-toolbar">
      <label class="hud-file">Open weapon list<input type="file" accept=".txt" @change="pick" /></label>
      <label class="hud-file">Add SPR sheets<input type="file" accept=".spr" multiple @change="pick" /></label>
      <button type="button" class="hud-button" @click="demo">Try example</button>
      <button v-if="sheets.size" type="button" class="hud-button" @click="clearSheets">Clear sheets</button>
    </div>
    <p class="hud-note">Edit the picture, selected picture, ammo or crosshair entries in a GoldSrc <code>weapon_*.txt</code>. Open the referenced <code>.spr</code> sheets separately to see the actual crops. Local files stay in the browser.</p>
    <p v-if="busy" role="status">Reading local files…</p>
    <p v-if="notice" role="status">{{ notice }}</p>
    <p v-if="error" role="alert">{{ error }}</p>

    <div class="hud-workbench">
      <div class="hud-inspector">
        <label>Export filename<input v-model="name" spellcheck="false" maxlength="67" /></label>
        <p v-if="!weaponHudFileName(name)" class="hud-warning">Use a filename such as weapon_custom.txt.</p>
        <label v-if="rows.length">HUD entries
          <select v-model="selected" size="6">
            <option v-for="(entry, index) in rows" :key="index" :value="index">{{ index + 1 }} · {{ entry.role || 'New entry' }} · {{ entry.resolution }} · {{ entry.sprite }}.spr</option>
          </select>
        </label>
        <div class="hud-toolbar">
          <button type="button" class="hud-button" :disabled="rows.length >= HUD_LIST_LIMITS.rows" @click="addRow">Add entry</button>
          <button v-if="row" type="button" class="hud-button" @click="removeRow">Remove entry</button>
        </div>
        <div v-if="row" class="hud-fields">
          <label>HUD role<input v-model="row.role" list="weapon-hud-roles" maxlength="63" spellcheck="false" /></label>
          <datalist id="weapon-hud-roles"><option v-for="role in HUD_ROLES" :key="role" :value="role" /></datalist>
          <label>Resolution<input v-model.number="row.resolution" type="number" min="1" max="32767" step="1" list="weapon-hud-resolutions" /></label>
          <datalist id="weapon-hud-resolutions"><option :value="320"/><option :value="640"/><option :value="1280"/><option :value="2560"/></datalist>
          <label class="hud-stem">Sprite name (without .spr)<input v-model="row.sprite" list="weapon-hud-sheets" maxlength="63" spellcheck="false" /></label>
          <datalist id="weapon-hud-sheets"><option v-for="[stem] in sheets" :key="stem" :value="stem" /></datalist>
          <label v-for="[key, label] in rectFields" :key="key">{{ label }}
            <input v-model.number="row[key]" type="number" :min="key === 'x' || key === 'y' ? 0 : 1" max="32767" step="1" />
          </label>
        </div>
        <p v-if="errors[selected]" class="hud-warning">{{ errors[selected] }}</p>
      </div>
      <div class="hud-preview">
        <div v-if="frame" class="hud-artwork">
          <figure>
            <figcaption>Sheet · frame 0 · {{ frame.width }} × {{ frame.height }}</figcaption>
            <div class="hud-stage" :style="{ width: Math.min(frame.width * 3, 560) + 'px' }">
              <canvas ref="sheetCanvas" :class="{ 'hud-additive': additive }" aria-label="Full sprite sheet" />
              <svg :viewBox="'0 0 ' + frame.width + ' ' + frame.height" aria-hidden="true"
                   @pointerdown="begin" @pointermove="move" @pointerup="end" @pointercancel="cancel" @lostpointercapture="cancel">
                <rect v-if="weaponHudCrop(rect, frame)" :x="rect.x" :y="rect.y" :width="rect.width" :height="rect.height"
                      fill="#ffb94026" stroke="#ffb940" stroke-width="2" vector-effect="non-scaling-stroke" />
              </svg>
            </div>
            <p class="hud-note">Drag on the sheet to set the rectangle, or enter pixel coordinates.</p>
          </figure>
          <figure>
            <figcaption>Selected crop</figcaption>
            <div v-if="validCrop" class="hud-stage hud-crop">
              <canvas ref="cropCanvas" :class="{ 'hud-additive': additive }" aria-label="Preview of the selected HUD crop" />
            </div>
            <p v-else class="hud-warning">The rectangle is outside this sprite sheet.</p>
          </figure>
        </div>
        <p v-else-if="row?.sprite" class="hud-note">Add <code>{{ row.sprite }}.spr</code> to preview this entry.</p>
        <p v-else class="hud-note">Open a weapon list and its sprites, or try the example.</p>
      </div>
    </div>

    <div class="hud-toolbar">
      <button class="hud-button hud-primary" type="button" :disabled="!canExport || busy" @click="download">Download weapon TXT</button>
      <span class="hud-note">{{ rows.length }} {{ rows.length === 1 ? 'entry' : 'entries' }}</span>
    </div>
    <p v-if="errors.some(Boolean)" class="hud-warning">Fix invalid entries before exporting.</p>
    <div v-if="badCrop" class="hud-warning">
      <p>Some rectangles extend beyond their sheets. Fix the coordinates, or keep these entries if you need to preserve an existing list.</p>
      <label class="hud-overflow"><input v-model="preserveOverflow" type="checkbox" /> Keep out-of-bounds entries when exporting</label>
    </div>
    <p v-if="missingCount" class="hud-note">{{ missingCount }} referenced sheet(s) not loaded. Their rectangles cannot be checked here; the sprite names are kept in the exported list.</p>
  </section>
</template>

<style scoped>
.hud-editor { display:grid; gap:1rem; min-width:0; }
.hud-editor p, .hud-editor figure { margin:0; }
.hud-toolbar { display:flex; flex-wrap:wrap; align-items:center; gap:.55rem; }
.hud-file,.hud-button { display:inline-flex; align-items:center; box-sizing:border-box; min-height:2.55rem; margin:0; border:1px solid var(--sl-color-gray-4); border-radius:.4rem; padding:.38rem .64rem; color:inherit; background:var(--sl-color-bg-nav); font:600 .83rem/1.2 var(--sl-font); cursor:pointer; }
.hud-file { position:relative; }
.hud-primary { color:var(--sl-color-accent-high); background:var(--sl-color-accent-low); border-color:var(--sl-color-accent); }
.hud-button:disabled { opacity:.5; cursor:not-allowed; }
.hud-file:hover,.hud-button:not(:disabled):hover { border-color:var(--sl-color-text-accent); }
.hud-button:focus-visible { outline:2px solid var(--sl-color-text-accent); outline-offset:2px; }
.hud-file:focus-within { outline:2px solid var(--sl-color-accent-high); outline-offset:2px; }
.hud-file input { position:absolute; width:100%; height:100%; inset:0; opacity:0; cursor:pointer; }
.hud-note { color:var(--sl-color-gray-3); font-size:.875rem; overflow-wrap:anywhere; }
.hud-warning { color:#e6a84b; font-size:.875rem; }
.hud-overflow { display:inline-flex; align-items:center; gap:.3rem; margin-top:.4rem; }
.hud-workbench { display:grid; grid-template-columns:minmax(13rem, 19rem) minmax(0,1fr); gap:.8rem; }
.hud-inspector,.hud-preview { min-width:0; padding:.8rem; border:1px solid var(--sl-color-gray-5); background:var(--sl-color-gray-6); border-radius:.55rem; }
.hud-inspector { display:grid; align-content:start; gap:.8rem; }
.hud-inspector label { display:grid; align-content:start; gap:.3rem; min-width:0; font-size:.875rem; }
.hud-inspector input,.hud-inspector select { min-width:0; width:100%; box-sizing:border-box; background:var(--sl-color-black); color:var(--sl-color-white); border:1px solid var(--sl-color-gray-4); border-radius:.35rem; padding:.3rem; font:inherit; }
.hud-fields { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:.55rem; }
.hud-stem { grid-column:1 / -1; }
.hud-artwork { display:grid; gap:1rem; align-items:start; }
.hud-artwork figcaption { margin-bottom:.35rem; font-size:.83rem; color:var(--sl-color-gray-3); }
.hud-stage { position:relative; isolation:isolate; display:block; max-width:100%; background:#33363b repeating-conic-gradient(#282b2f 0 25%,#33363b 0 50%) 0 0 / 16px 16px; }
.hud-stage canvas { display:block; width:100%; height:auto; image-rendering:pixelated; }
.hud-stage .hud-additive { mix-blend-mode:plus-lighter; }
.hud-stage svg { position:absolute; inset:0; width:100%; height:100%; cursor:crosshair; touch-action:none; }
.hud-crop { width:max-content; }
.hud-crop canvas { width:auto; min-width:48px; max-width:min(100%, 400px); }
@media (max-width:680px) { .hud-workbench { grid-template-columns:minmax(0,1fr); } }
</style>
