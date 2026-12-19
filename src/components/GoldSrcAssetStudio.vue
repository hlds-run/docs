<script setup>
import { nextTick, onMounted, onBeforeUnmount, ref } from 'vue';
import GoldSrcModelViewer from './GoldSrcModelViewer.vue';
import GoldSrcSpriteViewer from './GoldSrcSpriteViewer.vue';
import GoldSrcWadViewer from './GoldSrcWadViewer.vue';
import GoldSrcAudioEditor from './GoldSrcAudioEditor.vue';
import GoldSrcPakViewer from './GoldSrcPakViewer.vue';
import GoldSrcVideoViewer from './GoldSrcVideoViewer.vue';
import GoldSrcBspViewer from './GoldSrcBspViewer.vue';
import GoldSrcDemoViewer from './GoldSrcDemoViewer.vue';

const categories = [
  ['models','Models','.mdl'],
  ['sprites','Sprites','.spr'],
  ['textures','WAD textures','.wad'],
  ['audio','Audio','PCM WAV export'],
  ['maps','Maps','.bsp'],
  ['archives','Archives','.pak'],
  ['demos','Demos','.dem'],
  ['video','Video','review'],
];
const active = ref('models');
const models = ref(null), sprites = ref(null), textures = ref(null), audio = ref(null), archives = ref(null), video = ref(null), maps = ref(null), demos = ref(null);
const refs = { models, sprites, textures, audio, archives, video, maps, demos };
const fileInput = ref(null), status = ref(''), wadCatalog = ref([]);
function select(name, focus = false) {
  active.value = name;
  history.replaceState(null, '', '#' + name);
  if (focus) document.getElementById('asset-tab-' + name)?.focus();
}
function updateFromHash() {
  const name = location.hash.slice(1);
  if (categories.some(([k]) => k === name)) active.value = name;
}
function navigateTabs(event,index) {
  const offsets = { ArrowRight:1, ArrowLeft:-1 };
  let next = event.key === 'Home' ? 0 : event.key === 'End' ? categories.length-1
    : event.key in offsets ? (index + offsets[event.key] + categories.length) % categories.length : -1;
  if (next < 0) return;
  event.preventDefault();
  select(categories[next][0],true);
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
  if (!found.length) { status.value = 'Choose a GoldSrc model, sprite, WAD archive, or audio file.'; return; }
  select(found.includes(active.value) ? active.value : found[0]);
  await nextTick();
  status.value = '';
  await Promise.all(found.map(async key => {
    try { await refs[key].value?.openFiles(groups[key]); }
    catch (error) { status.value = error?.message ?? String(error); }
  }));
  if (unrecognized.length) status.value = 'Skipped unsupported files: ' + unrecognized.slice(0, 8).join(', ');
  else if (!status.value) status.value = 'Sent files to ' + found.map(key => categories.find(c => c[0] === key)[1]).join(', ') + '.';
}
function viewTexture(entry) { if(textures.value?.revealTexture(entry.id,entry.index)) select('textures'); }
function onPick(event) {
  void routeFiles(event.target.files);
  event.target.value = '';
}
onMounted(() => { updateFromHash(); window.addEventListener('hashchange', updateFromHash); });
onBeforeUnmount(() => window.removeEventListener('hashchange', updateFromHash));
</script>

<template>
  <div class="asset-shell not-content">
    <div class="asset-drop" @dragover.prevent @drop.prevent="routeFiles($event.dataTransfer?.files)">
      <button type="button" class="asset-open" @click="fileInput.click()">Open assets</button>
      <input ref="fileInput" type="file" accept=".mdl,.spr,.wad,.bsp,.dem,.pak,.pal,.lmp,.wav,.mp3,.ogg,.flac,.opus,.mkv,.mov,audio/*,video/*" hidden multiple @change="onPick" />
      <span>Or drop files here · assets stay on this device</span>
    </div>
    <p v-if="status" role="status" class="asset-status">{{ status }}</p>
    <div role="tablist" aria-label="Asset formats" class="asset-tabs">
      <button v-for="([key,label,ext],i) in categories" :id="'asset-tab-' + key" :key="key" role="tab" type="button"
        :tabindex="active===key ? 0 : -1" :aria-selected="active===key" :aria-controls="'asset-panel-' + key"
        @click="select(key)" @keydown="navigateTabs($event,i)">{{ label }} <small>{{ ext }}</small></button>
    </div>
    <div v-show="active==='models'" id="asset-panel-models" role="tabpanel" aria-labelledby="asset-tab-models"><GoldSrcModelViewer ref="models" /></div>
    <div v-show="active==='sprites'" id="asset-panel-sprites" role="tabpanel" aria-labelledby="asset-tab-sprites"><GoldSrcSpriteViewer ref="sprites" :active="active==='sprites'" /></div>
    <div v-show="active==='textures'" id="asset-panel-textures" role="tabpanel" aria-labelledby="asset-tab-textures"><GoldSrcWadViewer ref="textures" @catalog="wadCatalog=$event" /></div>
    <div v-show="active==='audio'" id="asset-panel-audio" role="tabpanel" aria-labelledby="asset-tab-audio"><GoldSrcAudioEditor ref="audio" /></div>
    <div v-show="active==='maps'" id="asset-panel-maps" role="tabpanel" aria-labelledby="asset-tab-maps"><GoldSrcBspViewer ref="maps" :wad-catalog="wadCatalog" @view-texture="viewTexture" /></div>
    <div v-show="active==='archives'" id="asset-panel-archives" role="tabpanel" aria-labelledby="asset-tab-archives"><GoldSrcPakViewer ref="archives" @open-assets="routeFiles" /></div>
    <div v-show="active==='demos'" id="asset-panel-demos" role="tabpanel" aria-labelledby="asset-tab-demos"><GoldSrcDemoViewer ref="demos" /></div>
    <div v-show="active==='video'" id="asset-panel-video" role="tabpanel" aria-labelledby="asset-tab-video"><GoldSrcVideoViewer ref="video" :active="active==='video'" /></div>
  </div>
</template>

<style scoped>
.asset-shell { margin-block:1rem 1.5rem; }
.asset-drop { display:flex; flex-wrap:wrap; gap:.65rem; align-items:center; padding:.75rem; border:1px dashed var(--sl-color-gray-4); border-radius:.6rem; color:var(--sl-color-gray-2); font-size:.86rem; }
.asset-open,.asset-tabs button { font:inherit; border:1px solid var(--sl-color-gray-5); color:var(--sl-color-text); background:var(--sl-color-bg-nav); cursor:pointer; padding:.42rem .68rem; border-radius:.4rem; }
.asset-open { background:var(--sl-color-accent-low); border-color:var(--sl-color-accent); color:var(--sl-color-accent-high); font-weight:650; }
.asset-tabs { display:flex; flex-wrap:wrap; gap:.4rem; margin-block:.8rem; }
.asset-tabs small { margin-inline-start:.35rem; font-size:.72rem; color:var(--sl-color-gray-2); }
.asset-tabs [aria-selected=true] { border-color:var(--sl-color-text-accent); color:var(--sl-color-text-accent); }
.asset-status { margin:.4rem 0 0; font-size:.82rem; }
</style>
