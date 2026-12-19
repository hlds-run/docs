<script setup>
import { computed, nextTick, onMounted, onBeforeUnmount, ref } from 'vue';
import GoldSrcModelViewer from './GoldSrcModelViewer.vue';
import GoldSrcSpriteAuthor from './GoldSrcSpriteAuthor.vue';
import GoldSrcWadAuthor from './GoldSrcWadAuthor.vue';
import GoldSrcSpriteViewer from './GoldSrcSpriteViewer.vue';
import GoldSrcWadViewer from './GoldSrcWadViewer.vue';
import GoldSrcAudioEditor from './GoldSrcAudioEditor.vue';
import GoldSrcPakViewer from './GoldSrcPakViewer.vue';
import GoldSrcVideoViewer from './GoldSrcVideoViewer.vue';
import GoldSrcBspViewer from './GoldSrcBspViewer.vue';
import GoldSrcDemoViewer from './GoldSrcDemoViewer.vue';
import GoldSrcReplay from './GoldSrcReplay.vue';
import GoldSrcStudioIcon from './GoldSrcStudioIcon.vue';
import GoldSrcStudioTabs from './GoldSrcStudioTabs.vue';

const categories = [
  ['models','Models','.mdl','Preview a model, compare skins and scrub its animations.'],
  ['maps','Maps','.bsp · .wad','Fly through a map in 3D or inspect its orthographic plan.'],
  ['sprites','Sprites','.spr','Inspect animated sprites or build one from image frames.'],
  ['textures','WAD textures','.wad','Browse texture packs, extract a mip or build a WAD.'],
  ['audio','Audio','.wav export','Trim, loop and convert sound to GoldSrc-compatible WAV.'],
  ['demos','Demos','.dem','Read demo records or replay a supported CS 1.6 match.'],
  ['archives','Archives','.pak','Browse an archive and open individual files in the right tool.'],
  ['video','Video','local files','Review a video, save a frame or export timestamped notes.'],
];
const active = ref('models'), compact = ref(false), tabs = ref(null), dropping = ref(false);
const current = computed(() => categories.find(([key]) => key === active.value) ?? categories[0]);
const modes = {
  sprites:[['view','View SPR'],['create','Create SPR']],
  textures:[['view','Browse WAD'],['create','Create WAD']],
  demos:[['inspect','Inspect records'],['replay','3D replay (CS 1.6)']],
};
let compactQuery;
const models = ref(null), sprites = ref(null), textures = ref(null), audio = ref(null), archives = ref(null), video = ref(null), maps = ref(null), demos = ref(null);
const refs = { models, sprites, textures, audio, archives, video, maps, demos };
const fileInput = ref(null), status = ref(''), wadCatalog = ref([]);
const replay = ref(null), showReplay=ref(false);
const spriteAuthor = ref(null), wadAuthor = ref(null), showSpriteAuthor = ref(false), showWadAuthor = ref(false);
function revealActiveTab(focus = false) {
  const button = tabs.value?.querySelector('[aria-selected="true"]');
  if (focus) button?.focus({ preventScroll:true });
  if (!button || !compact.value) return;
  const rail = tabs.value.getBoundingClientRect(), selected = button.getBoundingClientRect();
  if (selected.left < rail.left) tabs.value.scrollLeft -= rail.left - selected.left;
  else if (selected.right > rail.right) tabs.value.scrollLeft += selected.right - rail.right;
}
function select(name, focus = false) {
  active.value = name;
  history.replaceState(history.state, '', '#' + name);
  void nextTick(() => revealActiveTab(focus));
}
function updateFromHash() {
  const name = location.hash.slice(1);
  if (categories.some(([k]) => k === name)) active.value = name;
  else if (!name) active.value = 'models';
  void nextTick(revealActiveTab);
}
function updateOrientation() {
  compact.value = compactQuery.matches;
  void nextTick(revealActiveTab);
}
function navigateTabs(event,index) {
  const keys = compact.value ? ['ArrowLeft','ArrowRight'] : ['ArrowUp','ArrowDown'];
  let next = event.key === 'Home' ? 0 : event.key === 'End' ? categories.length-1
    : event.key === keys[0] ? (index - 1 + categories.length) % categories.length
    : event.key === keys[1] ? (index + 1) % categories.length : -1;
  if (next < 0) return;
  event.preventDefault();
  select(categories[next][0],true);
}
function dragOver(event) {
  if (!event.dataTransfer?.types.includes('Files')) return;
  event.preventDefault();
  dropping.value = true;
}
function dragLeave(event) {
  if (!event.relatedTarget || !event.currentTarget.contains(event.relatedTarget)) dropping.value = false;
}
function drop(event) {
  dropping.value = false;
  if (event.defaultPrevented || !event.dataTransfer?.files.length) return;
  event.preventDefault();
  void routeFiles(event.dataTransfer.files);
}
async function routeFiles(files) {
  const groups = { models:[], sprites:[], textures:[], audio:[], archives:[], video:[], maps:[], demos:[] }, unrecognized = [];
  for (const file of Array.from(files ?? [])) {
    const ext = file.name.split('.').at(-1).toLowerCase();
    if (ext === 'mdl') groups.models.push(file);
    else if (ext === 'spr') groups.sprites.push(file);
    else if (ext === 'dem') groups.demos.push(file);
    else if (ext === 'bsp') groups.maps.push(file);
    else if (ext === 'pak') groups.archives.push(file);
    else if (['wad','pal','lmp'].includes(ext)) groups.textures.push(file);
    else if (file.type.startsWith('audio/') || ['wav','wave','mp3','m4a','aac','ogg','oga','flac','opus','aiff','aif','caf'].includes(ext)) groups.audio.push(file);
    else if (file.type.startsWith('video/') || ['mp4','m4v','mov','webm','mkv','avi','ogv'].includes(ext)) groups.video.push(file);
    else unrecognized.push(file.name);
  }
  const found = Object.keys(groups).filter(key => groups[key].length);
  if (!found.length) { status.value = 'None of these files match a supported format.'; return; }
  const addMapTextures = active.value === 'maps' && groups.textures.some(file => /\.wad$/i.test(file.name));
  const mapBundle = groups.maps.length && found.every(key => key === 'maps' || key === 'textures');
  select(addMapTextures || mapBundle ? 'maps' : found.includes(active.value) ? active.value : found[0]);
  await nextTick();
  status.value = '';
  if (groups.demos.length) {
    replay.value?.openFiles([...groups.demos,...groups.maps,...groups.textures,...groups.models,...groups.audio]);
    showReplay.value=false;
  }
  if (groups.textures.length) showWadAuthor.value = false;
  if (groups.sprites.length) showSpriteAuthor.value = false;
  const mapWads = groups.textures.filter(file => /\.wad$/i.test(file.name));
  const targets = new Set(found);
  if (mapWads.length) targets.add('maps');
  await Promise.all([...targets].map(async key => {
    const files = key === 'maps' ? [...groups.maps, ...mapWads] : groups[key];
    try { await refs[key].value?.openFiles(files); }
    catch (error) { status.value = error?.message ?? String(error); }
  }));
  if (unrecognized.length) status.value = 'Skipped unsupported files: ' + unrecognized.slice(0, 8).join(', ');
  else if (!status.value && found.length > 1) status.value = 'Files sent to: ' + found.map(key => categories.find(c => c[0] === key)[1]).join(', ') + '.';
}
function viewTexture(entry) { if(textures.value?.revealTexture(entry.id,entry.index)) { showWadAuthor.value = false; select('textures'); } }
function previewSprite(file) {
  void sprites.value?.openFiles([file]);
  showSpriteAuthor.value = false;
  select('sprites');
}
function addWadTexture({archive,index,palette}) {
  showWadAuthor.value = true;
  wadAuthor.value?.addWadEntry(archive,index,palette);
}
function onPick(event) {
  void routeFiles(event.target.files);
  event.target.value = '';
}
onMounted(() => {
  compactQuery = window.matchMedia('(max-width: 62rem)');
  updateOrientation();
  updateFromHash();
  compactQuery.addEventListener('change', updateOrientation);
  window.addEventListener('hashchange', updateFromHash);
});
onBeforeUnmount(() => {
  compactQuery?.removeEventListener('change', updateOrientation);
  window.removeEventListener('hashchange', updateFromHash);
});
</script>

<template>
  <div class="asset-shell not-content" :class="{ 'is-dropping':dropping }"
    @dragover="dragOver" @dragleave="dragLeave" @drop="drop">
    <div class="asset-command asset-drop">
      <div class="asset-brand">
        <span class="asset-brand-mark"><GoldSrcStudioIcon name="models" /></span>
        <div><strong>Asset Studio</strong><span>GoldSrc workspace</span></div>
      </div>
      <div class="asset-command-actions">
        <span class="asset-local" title="Files stay on this device"><GoldSrcStudioIcon name="local" /> <span>Local only</span></span>
        <button type="button" class="asset-open" @click="fileInput.click()"><GoldSrcStudioIcon name="folder" /> Open assets</button>
        <input ref="fileInput" type="file" accept=".mdl,.spr,.wad,.bsp,.dem,.pak,.pal,.lmp,.wav,.mp3,.ogg,.flac,.opus,.mkv,.mov,audio/*,video/*" hidden multiple @change="onPick" />
      </div>
    </div>
    <div class="asset-workbench">
      <div class="asset-navigation">
        <p>Workspace</p>
        <div ref="tabs" role="tablist" aria-label="Asset formats" :aria-orientation="compact?'horizontal':'vertical'" class="asset-tabs">
          <button v-for="([key,label,ext],i) in categories" :id="'asset-tab-' + key" :key="key" role="tab" type="button"
            :tabindex="active===key ? 0 : -1" :aria-selected="active===key" :aria-controls="'asset-panel-' + key"
            @click="select(key)" @keydown="navigateTabs($event,i)">
            <GoldSrcStudioIcon :name="key" /><span>{{ label }}<small>{{ ext }}</small></span>
          </button>
        </div>
        <div class="asset-nav-help"><GoldSrcStudioIcon name="info" /><span>Drop files anywhere in the studio.</span></div>
      </div>
      <div class="asset-body">
        <header class="asset-tool">
          <span class="asset-tool-icon"><GoldSrcStudioIcon :name="current[0]" /></span>
          <div><h2>{{ current[1] }}</h2><p>{{ current[3] }}</p></div>
        </header>
        <p v-if="status" role="status" class="asset-status">{{ status }}</p>
        <div v-show="active==='models'" id="asset-panel-models" role="tabpanel" aria-labelledby="asset-tab-models"><GoldSrcModelViewer ref="models" :active="active==='models'" /></div>
        <div v-show="active==='sprites'" id="asset-panel-sprites" role="tabpanel" aria-labelledby="asset-tab-sprites">
          <GoldSrcStudioTabs :items="modes.sprites" :model-value="showSpriteAuthor?'create':'view'" label="Sprite workspace" prefix="studio-sprites" @update:model-value="showSpriteAuthor=$event==='create'" />
          <div v-show="!showSpriteAuthor" id="studio-sprites-panel-view" role="tabpanel" aria-labelledby="studio-sprites-tab-view"><GoldSrcSpriteViewer ref="sprites" :active="active==='sprites' && !showSpriteAuthor" /></div>
          <div v-show="showSpriteAuthor" id="studio-sprites-panel-create" role="tabpanel" aria-labelledby="studio-sprites-tab-create"><GoldSrcSpriteAuthor ref="spriteAuthor" allow-preview @preview="previewSprite" /></div>
        </div>
        <div v-show="active==='textures'" id="asset-panel-textures" role="tabpanel" aria-labelledby="asset-tab-textures">
          <GoldSrcStudioTabs :items="modes.textures" :model-value="showWadAuthor?'create':'view'" label="WAD workspace" prefix="studio-wad" @update:model-value="showWadAuthor=$event==='create'" />
          <div v-show="!showWadAuthor" id="studio-wad-panel-view" role="tabpanel" aria-labelledby="studio-wad-tab-view"><GoldSrcWadViewer ref="textures" @catalog="wadCatalog=$event" allow-copy @copy="addWadTexture" /></div>
          <div v-show="showWadAuthor" id="studio-wad-panel-create" role="tabpanel" aria-labelledby="studio-wad-tab-create"><GoldSrcWadAuthor ref="wadAuthor" /></div>
        </div>
        <div v-show="active==='audio'" id="asset-panel-audio" role="tabpanel" aria-labelledby="asset-tab-audio"><GoldSrcAudioEditor ref="audio" /></div>
        <div v-show="active==='maps'" id="asset-panel-maps" role="tabpanel" aria-labelledby="asset-tab-maps"><GoldSrcBspViewer ref="maps" :active="active==='maps'" :wad-catalog="wadCatalog" @view-texture="viewTexture" /></div>
        <div v-show="active==='archives'" id="asset-panel-archives" role="tabpanel" aria-labelledby="asset-tab-archives"><GoldSrcPakViewer ref="archives" @open-assets="routeFiles" /></div>
        <div v-show="active==='demos'" id="asset-panel-demos" role="tabpanel" aria-labelledby="asset-tab-demos">
          <GoldSrcStudioTabs :items="modes.demos" :model-value="showReplay?'replay':'inspect'" label="Demo workspace" prefix="studio-demo" @update:model-value="showReplay=$event==='replay'" />
          <div v-show="!showReplay" id="studio-demo-panel-inspect" role="tabpanel" aria-labelledby="studio-demo-tab-inspect"><GoldSrcDemoViewer ref="demos" @opened="replay?.setDemo($event)" /></div>
          <div v-show="showReplay" id="studio-demo-panel-replay" role="tabpanel" aria-labelledby="studio-demo-tab-replay"><GoldSrcReplay ref="replay" :active="active==='demos' && showReplay" /></div>
        </div>
        <div v-show="active==='video'" id="asset-panel-video" role="tabpanel" aria-labelledby="asset-tab-video"><GoldSrcVideoViewer ref="video" :active="active==='video'" /></div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.asset-shell {
  --studio-line:var(--sl-color-gray-5); --studio-rail:var(--sl-color-bg-nav);
  --studio-main:var(--sl-color-bg); --studio-muted:var(--sl-color-gray-2);
  margin-block:.85rem 1.6rem; border:1px solid var(--studio-line); border-radius:.9rem; background:var(--studio-main); min-width:0;
}
.asset-shell :deep(svg) { flex-shrink:0; }
.asset-shell.is-dropping { outline:2px solid var(--sl-color-text-accent); outline-offset:3px; }
.asset-command { display:flex; align-items:center; justify-content:space-between; gap:.7rem; border-block-end:1px solid var(--studio-line); padding:.58rem .85rem; background:var(--studio-rail); border-radius:.9rem .9rem 0 0; }
.asset-brand,.asset-command-actions,.asset-local { display:flex; align-items:center; gap:.55rem; }
.asset-brand strong,.asset-brand div>span { display:block; line-height:1.25; }
.asset-brand strong { font-size:.85rem; }
.asset-brand div>span { color:var(--studio-muted); font-size:.68rem; margin-block-start:.12rem; }
.asset-brand-mark,.asset-tool-icon { display:grid; place-items:center; color:var(--sl-color-text-accent); background:var(--sl-color-accent-low); border-radius:.5rem; }
.asset-brand-mark { inline-size:2rem; block-size:2rem; flex:none; }
.asset-brand-mark svg { inline-size:1.15rem; }
.asset-local { color:var(--studio-muted); font-size:.72rem; white-space:nowrap; gap:.28rem; }
.asset-local svg { inline-size:.86rem; }
.asset-open { display:inline-flex; align-items:center; gap:.38rem; min-height:2.55rem; border-radius:.45rem; border:1px solid var(--sl-color-accent); color:var(--sl-color-accent-high); background:var(--sl-color-accent-low); padding:.32rem .62rem; font:650 .83rem/1.2 var(--sl-font); white-space:nowrap; cursor:pointer; }
.asset-open svg { inline-size:1rem; }
.asset-open:hover { border-color:var(--sl-color-text-accent); }
.asset-workbench { display:grid; grid-template-columns:10.35rem minmax(0,1fr); min-width:0; }
.asset-navigation { background:var(--studio-rail); border-inline-end:1px solid var(--studio-line); border-radius:0 0 0 .9rem; min-width:0; padding:.75rem .44rem; }
.asset-navigation>p { margin:.2rem .38rem .55rem; padding-inline-start:.26rem; font:650 .63rem/1.2 var(--sl-font); color:var(--studio-muted); letter-spacing:.13em; text-transform:uppercase; }
.asset-tabs { display:flex; flex-direction:column; gap:.18rem; }
.asset-tabs button {
  position:relative; flex:none; display:flex; align-items:center; gap:.5rem; min-height:2.85rem; min-width:0; width:100%;
  border:0; border-radius:.4rem; color:var(--studio-muted); background:transparent; padding:.35rem .45rem;
  font:570 .84rem/1.1 var(--sl-font); text-align:start; cursor:pointer;
}
.asset-tabs button>svg { inline-size:1.05rem; }
.asset-tabs small { display:block; color:var(--studio-muted); font:.66rem/1.2 var(--sl-font-mono); margin-block-start:.2rem; }
.asset-tabs button:hover { color:var(--sl-color-text); background:var(--studio-main); }
.asset-tabs button[aria-selected=true] { color:var(--sl-color-text); background:var(--sl-color-accent-low); font-weight:680; }
.asset-tabs button[aria-selected=true] svg { color:var(--sl-color-text-accent); }
.asset-tabs button[aria-selected=true]::before { content:""; position:absolute; inset:.43rem auto .43rem 0; border-inline-start:2px solid var(--sl-color-text-accent); border-radius:2px; }
.asset-nav-help { display:flex; gap:.35rem; padding:.72rem .48rem .3rem; margin:.65rem .13rem 0; border-block-start:1px solid var(--studio-line); color:var(--studio-muted); font-size:.7rem; line-height:1.35; }
.asset-nav-help svg { inline-size:.87rem; margin-block-start:.08rem; }
.asset-body { min-width:0; padding:.95rem; }
.asset-tool { display:flex; align-items:center; gap:.68rem; margin-block:0 .9rem; }
.asset-tool-icon { inline-size:2.55rem; block-size:2.55rem; flex:none; }
.asset-tool-icon svg { inline-size:1.4rem; }
.asset-tool h2 { font-size:1.13rem; line-height:1.14; letter-spacing:-.015em; margin:0; }
.asset-tool p { margin:.19rem 0 0; font-size:.78rem; color:var(--studio-muted); }
.asset-status { margin:0 0 .65rem; padding:.45rem .6rem; color:var(--studio-muted); font-size:.78rem; border-inline-start:2px solid var(--sl-color-text-accent); background:var(--studio-rail); overflow-wrap:anywhere; }
.asset-open:focus-visible,.asset-tabs button:focus-visible { outline:2px solid var(--sl-color-text-accent); outline-offset:-2px; }
@media (max-width: 62rem) {
  .asset-workbench { display:block; }
  .asset-navigation { border-inline-end:0; border-block-end:1px solid var(--studio-line); border-radius:0; padding:0 .42rem; }
  .asset-navigation>p,.asset-nav-help { display:none; }
  .asset-tabs { flex-direction:row; overflow-x:auto; overscroll-behavior-inline:contain; scrollbar-width:thin; gap:.15rem; }
  .asset-tabs button { width:auto; min-width:max-content; min-height:2.85rem; padding:.45rem .57rem; border-radius:0; }
  .asset-tabs small { display:none; }
  .asset-tabs button[aria-selected=true]::before { inset:auto .27rem 0; border-inline:0; border-block-end:2px solid var(--sl-color-text-accent); }
}
@media (max-width: 42rem) {
  .asset-body { padding:.65rem; }
  .asset-tool { margin-block-end:.65rem; }
  .asset-tool-icon { inline-size:2.05rem; block-size:2.05rem; }
  .asset-tool-icon svg { inline-size:1.15rem; }
  .asset-command { padding-inline:.55rem; }
  .asset-local span { display:none; }
}
</style>
