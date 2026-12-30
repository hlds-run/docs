<script setup>
import { fromContextGroups } from "../lib/goldsrc-assets/studio-command-registry.mjs";
import GoldSrcStudioProgress from './GoldSrcStudioProgress.vue';
import GoldSrcViewerContextMenu from './GoldSrcViewerContextMenu.vue';
import { computed, ref, shallowRef, watch } from 'vue';
import {
  createDemoStudioWad, parseStudioWad, parseWadPalette, readWadImage, wadImageRgba, WAD_LIMITS,
} from '../lib/goldsrc-assets/studio-wad.mjs';

const emit = defineEmits(['catalog','copy']);
const props = defineProps({allowCopy:Boolean});
const wadInput = ref(null);
const paletteInput = ref(null);
const canvas = ref(null);
const archives = shallowRef([]);
const activeId = ref(-1);
const entryIndex = ref(-1);
const filter = ref('');
const imagesOnly = ref(false);
const page = ref(0);
const level = ref(0);
const palette = shallowRef(null);
const paletteName = ref('');
const previewIndices = ref(false);
const alphaMode = ref('auto');
const zoom = ref(3);
const opening = ref(false);
const error = ref('');
const status = ref('Open a WAD archive to browse its textures.');
const previewMetadata = ref(null);
const renderError = ref('');
const pageLimit = 96;
const maxArchives = 8;
let loadSequence = 0;
let archiveSequence = 0;

const kindNames = Object.freeze({
  miptex: 'Mip texture', picture: 'QPIC image', decal: 'Gradient decal',
  palette: 'RGB palette', sound: 'Sound', font: 'Font', label: 'Label', other: 'Other',
});
const activeArchive = computed(() => archives.value.find(item => item.id === activeId.value));
const entries = computed(() => activeArchive.value?.archive.entries ?? []);
const entry = computed(() => entries.value[entryIndex.value]);
const filtered = computed(() => {
  const pattern = filter.value.trim().toLowerCase();
  return entries.value.filter(item => (!imagesOnly.value || item.previewable) &&
    (!pattern || item.label.toLowerCase().includes(pattern)));
});
const pageCount = computed(() => Math.max(1, Math.ceil(filtered.value.length / pageLimit)));
const visibleRows = computed(() => filtered.value.slice(page.value * pageLimit, (page.value + 1) * pageLimit));
const inspection = computed(() => {
  const selected = entry.value;
  if (!selected?.previewable) return { image: null, error: '' };
  try { return { image: readWadImage(activeArchive.value.archive, selected.index), error: '' }; }
  catch (reason) { return { image: null, error: reason.message }; }
});
const image = computed(() => inspection.value.image);
const pixelWidth = computed(() => image.value?.mipLevels[level.value]?.width ?? 0);

const viewerMenu = ref(null);
function openViewerMenu(event) {
  if (event.type === 'keydown' && !((event.shiftKey && event.key === 'F10') || event.key === 'ContextMenu')) return;
  viewerMenu.value?.openEvent(event);
}
const zoomLevels = [1, 2, 3, 4, 8];
const menuGroups = computed(() => [
  { id: 'mips', label: 'Mip level', items: (image.value?.mipLevels ?? []).map(mip => ({
    id: 'mip-' + mip.level, label: mip.level + ' · ' + mip.width + ' × ' + mip.height,
    role: 'menuitemradio', checked: level.value === mip.level,
  })) },
  { id: 'zoom', label: 'Zoom', items: zoomLevels.map(scale => ({
    id: 'zoom-' + scale, label: scale + '×', role: 'menuitemradio', checked: zoom.value === scale,
  })) },
  { id: 'export', label: 'Export', items: [
    { id: 'png', label: 'Export mip as PNG', disabled: !previewMetadata.value },
  ] },
]);
function selectViewerOption(id) {
  if (id.startsWith('mip-')) level.value = Number(id.slice(4));
  else if (id.startsWith('zoom-')) zoom.value = Number(id.slice(5));
  else if (id === 'png') downloadPreview();
}
watch([entry, activeArchive], () => viewerMenu.value?.close());

watch([filter, imagesOnly, activeId], () => { page.value = 0; });
watch(pageCount, count => { page.value = Math.min(page.value, count - 1); });
watch([image, level, palette, previewIndices, alphaMode, canvas], paint, { flush: 'post', immediate: true });

function selectArchive(id) {
  activeId.value = id;
  const archive = activeArchive.value?.archive;
  entryIndex.value = archive?.entries.find(item => item.previewable)?.index ?? archive?.entries[0]?.index ?? -1;
  level.value = 0;
  alphaMode.value = 'auto';
}
function selectItem(index) {
  entryIndex.value = index;
  level.value = 0;
  alphaMode.value = 'auto';
}
function appendArchive(name, archive) {
  const bytes = archives.value.reduce((sum, item) => sum + item.archive.byteLength, archive.byteLength);
  if (archives.value.length >= maxArchives || bytes > WAD_LIMITS.fileBytes) {
    throw new Error('Close an archive first. Up to 8 archives or 128 MiB can stay open.');
  }
  const id = archiveSequence++;
  archives.value = [...archives.value, { id, name, archive }];
  selectArchive(id);
}
function closeArchive() {
  const current = archives.value.findIndex(item => item.id === activeId.value);
  const remaining = archives.value.filter(item => item.id !== activeId.value);
  archives.value = remaining;
  selectArchive(remaining[Math.max(0, current - 1)]?.id ?? -1);
  status.value = remaining.length ? 'Archive closed.' : 'Open a WAD archive to browse its textures.';
}
async function openFiles(files) {
  const ticket = ++loadSequence;
  error.value = '';
  opening.value = true;
  try {
    const incoming = Array.from(files ?? []);
    const wadFiles = incoming.filter(file => /\.wad$/i.test(file.name));
    const palFiles = incoming.filter(file => /\.(?:lmp|pal)$/i.test(file.name));
    if (!wadFiles.length && !palFiles.length) throw new Error('Select a .wad archive or a raw .lmp/.pal palette.');
    const total = wadFiles.reduce((sum, file) => sum + file.size, 0) +
      archives.value.reduce((sum, item) => sum + item.archive.byteLength, 0);
    if (archives.value.length + wadFiles.length > maxArchives || total > WAD_LIMITS.fileBytes) {
      throw new Error('Select fewer archives or close an archive first. The workspace limit is 8 WADs or 128 MiB.');
    }
    const warnings = [];
    let opened = 0;
    for (const file of wadFiles) {
      try {
        const archive = parseStudioWad(await file.arrayBuffer());
        if (ticket !== loadSequence) return;
        appendArchive(file.name, archive);
        opened++;
      } catch (reason) { warnings.push(file.name + ': ' + reason.message); }
    }
    const file = palFiles[0];
    if (file) {
      try {
        if (file.size !== 768) throw new Error('The palette must be a raw 768-byte RGB file.');
        const bytes = parseWadPalette(await file.arrayBuffer());
        if (ticket !== loadSequence) return;
        palette.value = bytes;
        paletteName.value = file.name;
      } catch (reason) { warnings.push(file.name + ': ' + reason.message); }
    }
    if (ticket !== loadSequence) return;
    if (opened) status.value = 'Opened ' + opened + (opened === 1 ? ' archive.' : ' archives.');
    else if (file && !warnings.length) status.value = 'Loaded palette: ' + file.name + '.';
    error.value = warnings.join(' · ');
  } catch (reason) {
    if (ticket === loadSequence) error.value = reason.message;
  } finally { if (ticket === loadSequence) opening.value = false; }
}
function revealTexture(id,index) {
  const match=archives.value.find(item=>item.id===id);
  if (!match?.archive.entries[index]?.previewable) return false;
  filter.value='';
  selectArchive(id); selectItem(index);
  return true;
}
watch(archives,list=>emit('catalog',list.map(item=>({ id:item.id,name:item.name,
  entries:item.archive.entries.filter(e=>e.previewable && (e.kind==='miptex' || e.kind==='decal')).map(e=>({name:e.name,index:e.index,kind:e.kind})) }))));
function captureBrowseLocation() {
  if (!activeArchive.value || !entry.value) return null;
  return { archiveId: activeId.value, entryIndex: entryIndex.value, level: level.value, alphaMode: alphaMode.value };
}
function restoreBrowseLocation(location) {
  const match = archives.value.find(item => item.id === location.archiveId);
  if (!match?.archive.entries[location.entryIndex]) return false;
  activeId.value = location.archiveId;
  entryIndex.value = location.entryIndex;
  level.value = location.level;
  alphaMode.value = location.alphaMode;
  return true;
}
function studioDocument(){return activeArchive.value?{name:activeArchive.value.name}:null}
function studioCommands(){if(!(activeArchive.value))return [];return [...fromContextGroups(menuGroups.value,selectViewerOption,'goldsrcwadviewer').map(command=>({...command,stage:/export|download|save frame/i.test(command.label)?'export':undefined})),]}
function openStudioMenu(event){if(!(activeArchive.value)||!viewerMenu.value)return false;void viewerMenu.value.openEvent(event);return true}
defineExpose({openFiles, revealTexture, captureBrowseLocation, restoreBrowseLocation,studioDocument,studioCommands,openStudioMenu});

function selectFiles(event) {
  void openFiles(event.target.files);
  event.target.value = '';
}
function openExample() {
  const existing = archives.value.find(item => item.name === 'studio-texture-demo.wad');
  if (existing) { selectArchive(existing.id); return; }
  try {
    appendArchive('studio-texture-demo.wad', parseStudioWad(createDemoStudioWad()));
    status.value = 'Opened three original textures: a wall tile, a masked grate, and a gradient decal.';
    error.value = '';
  } catch (reason) { error.value = reason.message; }
}
function paint() {
  const target = canvas.value;
  previewMetadata.value = null;
  renderError.value = '';
  if (!target || !image.value) return;
  target.width = 1;
  target.height = 1;
  try {
    const preview = wadImageRgba(image.value, level.value, {
      externalPalette: palette.value, previewIndices: previewIndices.value, alphaMode: alphaMode.value,
    });
    const ctx = target.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D is not available in this browser.');
    target.width = preview.width;
    target.height = preview.height;
    ctx.putImageData(new ImageData(preview.rgba, preview.width, preview.height), 0, 0);
    previewMetadata.value = { width: preview.width, height: preview.height, alphaMode: preview.alphaMode, paletteSource: preview.paletteSource };
  } catch (reason) { renderError.value = reason.message; }
}
function downloadPreview() {
  if (!previewMetadata.value || !canvas.value || !entry.value) return;
  const name = entry.value.label.replace(/[^\p{L}\p{N}{}+_.-]+/gu, '_').slice(0, 56) || 'texture';
  const suffix = level.value === 0 ? '' : '-mip' + level.value;
  canvas.value.toBlob(blob => {
    if (!blob) { error.value = 'Could not produce the PNG file.'; return; }
    const href = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = href;
    link.download = name + suffix + '.png';
    link.click();
    setTimeout(() => URL.revokeObjectURL(href), 1000);
  }, 'image/png');
}
</script>

<template>
  <section class="wad not-content" aria-labelledby="wad-heading">
    <h2 id="wad-heading">WAD texture browser</h2>
    <p class="wad-soft">Browse GoldSrc WAD3 textures and compatible Quake WAD2 images. Files stay in this browser.</p>
    <div class="wad-toolbar">
      <button class="wad-primary" type="button" :disabled="opening" @click="wadInput.click()">Open WAD files</button>
      <button type="button" :disabled="opening" @click="openExample">Try the sample WAD</button>
      <button type="button" :disabled="opening" @click="paletteInput.click()">Load palette</button>
      <input ref="wadInput" type="file" accept=".wad" multiple hidden @change="selectFiles" />
      <input ref="paletteInput" type="file" accept=".lmp,.pal" hidden @change="selectFiles" />
      <span v-if="paletteName" class="wad-soft">Palette: {{ paletteName }}</span>
      <button v-if="paletteName" type="button" @click="palette = null; paletteName = ''">Remove palette</button>
    </div>
    <GoldSrcStudioProgress v-if="opening" label="Reading local WAD files…" />
    <p v-else class="wad-soft" role="status">{{ status }}</p>
    <p v-if="error" class="wad-error" role="alert">{{ error }}</p>

    <template v-if="activeArchive">
      <div class="wad-toolbar">
        <label>Archive
          <select aria-label="Archive" :value="activeId" @change="selectArchive(Number($event.target.value))">
            <option v-for="item in archives" :key="item.id" :value="item.id">{{ item.name }}</option>
          </select>
        </label>
        <span class="wad-pill">{{ activeArchive.archive.format }}</span>
        <span class="wad-soft">{{ entries.length }} entries · {{ activeArchive.archive.byteLength.toLocaleString() }} bytes</span>
        <button type="button" @click="closeArchive">Close archive</button>
      </div>
      <p v-if="activeArchive.archive.invalidCount || activeArchive.archive.compressionCount" class="wad-soft">
        {{ activeArchive.archive.invalidCount }} invalid · {{ activeArchive.archive.compressionCount }} compressed entries.
        These entries are listed but cannot be previewed.
      </p>
      <div class="wad-grid">
        <div class="wad-directory">
          <div class="wad-filters">
            <label>Filter by name <input v-model="filter" type="search" placeholder="Texture or lump name" /></label>
            <label><input v-model="imagesOnly" type="checkbox" /> Previewable images only</label>
          </div>
          <div class="wad-table">
            <table>
              <caption class="wad-only-a11y">WAD archive directory entries</caption>
              <thead><tr><th scope="col">Name</th><th scope="col">Type</th><th scope="col">Bytes</th></tr></thead>
              <tbody>
                <tr v-for="item in visibleRows" :key="item.index" :class="{ 'wad-selected': entryIndex === item.index }">
                  <th scope="row"><button type="button" :aria-pressed="entryIndex === item.index" @click="selectItem(item.index)">{{ item.label }}</button></th>
                  <td>{{ kindNames[item.kind] }}<small v-if="item.invalid">Invalid range</small><small v-else-if="item.compression">Compressed</small></td>
                  <td>{{ item.diskSize.toLocaleString() }}</td>
                </tr>
              </tbody>
            </table>
            <p v-if="!visibleRows.length" class="wad-soft">No entries match this filter.</p>
          </div>
          <div class="wad-toolbar wad-paging">
            <button type="button" :disabled="page === 0" @click="page--">Previous page</button>
            <span class="wad-soft" aria-live="polite">{{ page + 1 }} / {{ pageCount }} · {{ filtered.length }} matching</span>
            <button type="button" :disabled="page + 1 >= pageCount" @click="page++">Next page</button>
          </div>
        </div>

        <div v-if="entry" class="wad-detail">
          <h3>{{ entry.label }}</h3>
          <dl class="wad-meta">
            <dt>Type</dt><dd>{{ kindNames[entry.kind] }} (0x{{ entry.type.toString(16).padStart(2, '0') }})</dd>
            <dt>File offset</dt><dd>{{ entry.offset < 0 ? entry.offset : '0x' + entry.offset.toString(16) }}</dd>
            <dt>Stored / declared</dt><dd>{{ entry.diskSize.toLocaleString() }} / {{ entry.size.toLocaleString() }} bytes</dd>
            <dt>Compression</dt><dd>{{ entry.compression || 'None' }}</dd>
            <template v-if="image">
              <dt>Original size</dt><dd>{{ image.width }} × {{ image.height }} px</dd>
              <dt>Palette</dt><dd>{{ previewMetadata?.paletteSource || image.paletteSource || 'Not included' }}</dd>
              <template v-if="image.internalName && image.internalName !== entry.name"><dt>Internal name</dt><dd>{{ image.internalName }}</dd></template>
            </template>
          </dl>

          <template v-if="image">
            <div class="wad-toolbar wad-inspection">
              <label>Mip level
                <select aria-label="Mip level" v-model.number="level">
                  <option v-for="mip in image.mipLevels" :key="mip.level" :value="mip.level">{{ mip.level }} · {{ mip.width }} × {{ mip.height }}</option>
                </select>
              </label>
              <label>Zoom
                <select aria-label="Zoom" v-model.number="zoom">
                  <option v-for="scale in zoomLevels" :key="scale" :value="scale">{{ scale }}×</option>
                </select>
              </label>
              <label>Transparency
                <select aria-label="Transparency" v-model="alphaMode">
                  <option value="auto">Auto</option>
                  <option value="opaque">Opaque</option>
                  <option value="mask">Mask index 255</option>
                  <option value="gradient">Gradient decal</option>
                </select>
              </label>
              <label v-if="!image.palette && !palette"><input v-model="previewIndices" type="checkbox" /> Preview indices as grayscale</label>
            </div>
            <p v-if="renderError" class="wad-soft" role="status">{{ renderError }}</p>
            <div v-show="previewMetadata" class="wad-preview" tabindex="0" aria-haspopup="menu" aria-label="Scrollable texture preview"
              @contextmenu="openViewerMenu" @keydown="openViewerMenu">
              <canvas ref="canvas" :style="{ width: pixelWidth * zoom + 'px' }" role="img"
                :aria-label="entry.label + ' mip level ' + level" />
            </div>
            <GoldSrcViewerContextMenu ref="viewerMenu" label="Texture view settings" :groups="menuGroups" @select="selectViewerOption" />
            <div class="wad-toolbar wad-download">
              <button type="button" :disabled="!previewMetadata" @click="downloadPreview">Export mip as PNG</button>
              <button v-if="props.allowCopy" type="button" :disabled="!image || !['miptex','decal'].includes(entry?.kind)" @click="emit('copy',{archive:activeArchive.archive,index:entry.index,palette:palette})">Copy to new pack</button>
              <span v-if="previewMetadata" class="wad-soft">{{ previewMetadata.width }} × {{ previewMetadata.height }} px · zoom only affects this preview</span>
            </div>
          </template>
          <p v-else class="wad-soft">{{ inspection.error || (entry.invalid ? 'The directory record points outside the WAD data.'
            : entry.compression ? 'Compressed lumps are not decoded by this browser.'
            : 'This lump type has no image preview.') }}</p>
        </div>
      </div>
    </template>

    <details class="wad-note"><summary>Formats and palettes</summary>
      <p>WAD3 mip textures carry their own indexed palettes; masked textures and gradient player decals can preserve transparency. WAD2 mip textures and QPIC images usually require the matching <code>palette.lmp</code> (768 RGB bytes). A grayscale index preview is diagnostic, not the texture’s original colours.</p>
      <p>Unsupported and compressed entries remain visible in the directory. This tool does not write WAD archives.</p>
    </details>
  </section>
</template>

<style scoped>
.wad { --wad-border: var(--sl-color-gray-5); --wad-bg: var(--sl-color-bg-nav); color: var(--sl-color-text); min-width: 0; }
.wad * { box-sizing: border-box; }
.wad h2,.wad h3 { margin:.25rem 0 .45rem; }
.wad-toolbar { display:flex; flex-wrap:wrap; align-items:center; gap:.45rem; min-width:0; }
.wad-toolbar label { min-width:0; max-width:100%; overflow-wrap:anywhere; }
.wad-toolbar select { max-width:min(100%,21rem); }
.wad button,.wad select,.wad input[type=search] { font:inherit; font-size:.84rem; color:inherit; background:var(--wad-bg); border:1px solid var(--wad-border); border-radius:.4rem; padding:.32rem .55rem; }
.wad button { cursor:pointer; }
.wad button:disabled { opacity:.5; cursor:default; }
.wad button:not(:disabled):hover,.wad button[aria-pressed=true] { border-color:var(--sl-color-text-accent); }
.wad button.wad-primary,.wad-pill { background:var(--sl-color-accent-low); border-color:var(--sl-color-accent); color:var(--sl-color-accent-high); font-weight:650; }
.wad-pill { border:1px solid var(--sl-color-accent); border-radius:1rem; padding:.1rem .5rem; font-size:.75rem; }
.wad-soft,.wad-error { font-size:.83rem; margin:.42rem 0; }
.wad-soft { color:var(--sl-color-gray-2); overflow-wrap:anywhere; }
.wad-error { border:1px solid var(--sl-color-red-high,#db5c70); border-radius:.4rem; padding:.4rem .55rem; overflow-wrap:anywhere; }
.wad-grid { margin-top:.68rem; display:grid; grid-template-columns:minmax(0, .95fr) minmax(0, 1.05fr); gap:.7rem; }
.wad-directory,.wad-detail,.wad-note { min-width:0; border:1px solid var(--wad-border); background:var(--wad-bg); border-radius:.5rem; padding:.6rem; }
.wad-filters { display:grid; gap:.32rem; margin-bottom:.45rem; font-size:.85rem; }
.wad-filters input[type=search] { width:100%; margin-top:.15rem; }
.wad-table { max-height:31rem; overflow:auto; }
.wad table { font-size:.8rem; border-collapse:collapse; text-align:left; width:100%; }
.wad th,.wad td { border-bottom:1px solid var(--wad-border); padding:.25rem; vertical-align:top; }
.wad th:first-child { overflow-wrap:anywhere; }
.wad th button { text-align:left; max-width:100%; overflow-wrap:anywhere; padding:.17rem .3rem; }
.wad td small { display:block; font-size:.7rem; }
.wad-selected { background:var(--sl-color-accent-low); }
.wad-paging,.wad-inspection,.wad-download { margin-top:.55rem; }
.wad-inspection label { font-size:.82rem; }
.wad-inspection label:has(select) { display:grid; gap:.16rem; }
.wad-meta { margin:.4rem 0; font-size:.82rem; display:grid; grid-template-columns:auto minmax(0, 1fr); gap:.15rem .65rem; }
.wad-meta dd { margin:0; overflow-wrap:anywhere; font-variant-numeric:tabular-nums; }
.wad-preview { overflow:auto; max-height:34rem; min-height:5rem; margin-top:.5rem; padding:.55rem; border:1px solid var(--wad-border); border-radius:.35rem; background:repeating-conic-gradient(#4a505b 0% 25%,#343944 0% 50%) 0 / 20px 20px; }
.wad-preview canvas { display:block; max-width:none; image-rendering:pixelated; height:auto; }
.wad-note { margin-top:.65rem; font-size:.83rem; }
.wad-note summary { cursor:pointer; font-weight:650; }
.wad-only-a11y { position:absolute; width:1px; height:1px; padding:0; margin:-1px; overflow:hidden; clip:rect(0,0,0,0); white-space:nowrap; border:0; }
@media (max-width:760px) { .wad-grid { grid-template-columns:1fr; } .wad-table { max-height:17rem; } }
</style>
