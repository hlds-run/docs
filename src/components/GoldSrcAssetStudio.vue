<script setup>
import { computed, defineAsyncComponent, nextTick, onMounted, onBeforeUnmount, ref, shallowRef } from 'vue';
import { droppedModelDirectory, modelFilePath } from '../lib/goldsrc-assets/studio-model-folder.mjs';
import GoldSrcModelViewer from './GoldSrcModelViewer.vue';
import GoldSrcSpriteAuthor from './GoldSrcSpriteAuthor.vue';
import GoldSrcWadAuthor from './GoldSrcWadAuthor.vue';
import GoldSrcWeaponHudEditor from './GoldSrcWeaponHudEditor.vue';
import GoldSrcSpriteViewer from './GoldSrcSpriteViewer.vue';
import GoldSrcWadViewer from './GoldSrcWadViewer.vue';
import GoldSrcAudioEditor from './GoldSrcAudioEditor.vue';
import GoldSrcPakViewer from './GoldSrcPakViewer.vue';
import GoldSrcVideoViewer from './GoldSrcVideoViewer.vue';
import GoldSrcMapWorkshop from './GoldSrcMapWorkshop.vue';
import GoldSrcBspViewer from './GoldSrcBspViewer.vue';
import GoldSrcDemoViewer from './GoldSrcDemoViewer.vue';
import GoldSrcReplay from './GoldSrcReplay.vue';
import GoldSrcStudioIcon from './GoldSrcStudioIcon.vue';
import GoldSrcStudioIconButton from './GoldSrcStudioIconButton.vue';
import GoldSrcStudioTabs from './GoldSrcStudioTabs.vue';
import WorkbenchTab from './workbench/WorkbenchTab.vue';
import './workbench/workbench.css';
const GoldSrcSkyboxEditor = defineAsyncComponent(() => import('./GoldSrcSkyboxEditor.vue'));
const GoldSrcOverviewEditor = defineAsyncComponent(() => import('./GoldSrcOverviewEditor.vue'));


import { isMapArchive, MAP_ARCHIVE_ACCEPT } from '../lib/goldsrc-assets/map-package-resources.ts';
import { createStudioDocumentSession } from '../lib/goldsrc-assets/studio-document-session.ts';
import { GAME_FOLDER_FILE_LIMIT, indexGameFolder } from '../lib/goldsrc-assets/studio-game-folder.mjs';

const categories = [
  ['models','Models','.mdl','Preview a model, compare skins and scrub its animations.'],
  ['maps','Maps','.bsp · .map · .wad','Fly through a map in 3D or inspect its orthographic plan.'],
  ['sprites','Sprites','.spr','Inspect animated sprites, build them from images or edit a weapon HUD list.'],
  ['textures','WAD textures','.wad','Browse texture packs, extract a mip or build a WAD.'],
  ['audio','Audio','.wav export','Trim, loop and convert sound to GoldSrc-compatible WAV.'],
  ['demos','Demos','.dem','Read demo records or replay a supported CS 1.6 match.'],
  ['archives','Archives','.pak','Browse an archive and open individual files in the right tool.'],
  ['video','Video','local files','Review a video, save a frame or export timestamped notes.'],
];
const active = ref('models'), tabs = ref(null), dropping = ref(false);
const drawer = ref(false), drawerButton = ref(null), libraryButton = ref(null), drawerSearch = ref(null), drawerQuery = ref('');
const drawerAssetError = ref('');
let drawerLauncher = null;
const localAssets = shallowRef([]);
const gameFolderInput = ref(null), gameFolder = shallowRef(null), gameFolderNotice = ref('');
const drawerSource = ref('recent'), resourceKind = ref('all'), showSidecars = ref(false);
const gameFolderCount = computed(() => gameFolder.value?.entries.filter(entry => !entry.possibleSidecar).length ?? 0);
const openDrawerDocuments = computed(() => localAssets.value.filter(entry => documentSession.describe(entry)));
const drawerEntries = computed(() => drawerSource.value === 'folder' ? gameFolder.value?.entries ?? []
  : drawerSource.value === 'documents' ? openDrawerDocuments.value : localAssets.value);

// Each row retains the browser File object captured at import. Metadata is
// presentation only: distinct files can have identical name, size and mtime.
const drawerFileIds = new WeakMap();
let nextDrawerFileId = 0;
const duplicateDrawerPaths = computed(() => {
  const counts = new Map();
  for (const entry of drawerEntries.value) counts.set(entry.path, (counts.get(entry.path) ?? 0) + 1);
  return new Set([...counts].filter(([, count]) => count > 1).map(([path]) => path));
});

const drawerRows = computed(() => {
  const filter = drawerQuery.value.trim().toLowerCase();
  return drawerEntries.value.filter(entry => (!filter || entry.path.toLowerCase().includes(filter))
    && (drawerSource.value !== 'folder' || ((resourceKind.value === 'all' || resourceKind.value === entry.category)
      && (!entry.possibleSidecar || showSidecars.value))));
});
const visibleDrawerRows = computed(() => drawerRows.value.slice(0,120).map(entry => ({
  ...entry, documentStatus: documentSession.describe(entry)?.status,
})));
const categoriesById = new Map(categories.map(item => [item[0],item]));
const current = computed(() => categories.find(([key]) => key === active.value) ?? categories[0]);
const modes = {
  sprites:[['view','View SPR'],['create','Create SPR'],['weapon-hud','Weapon HUD']],
  textures:[['view','Browse WAD'],['create','Create WAD']],
  maps:[['inspect','Inspect BSP'],['workshop','Map Workshop'],['skybox','Skybox editor'],['overview','Overview editor']],
  demos:[['inspect','Inspect records'],['replay','3D replay (CS 1.6)']],
};
const models = ref(null), sprites = ref(null), textures = ref(null), audio = ref(null), archives = ref(null), video = ref(null), maps = ref(null), demos = ref(null);
const refs = { models, sprites, textures, audio, archives, video, maps, demos };
const fileInput = ref(null), status = ref(''), wadCatalog = ref([]);
const replay = ref(null), showReplay=ref(false);
const mapWorkshop = ref(null), mapFileInput = ref(null);
const mapFileAccept = '.bsp,.map,' + MAP_ARCHIVE_ACCEPT;
const mapTool = ref('inspect'), mapToolsSeen = ref({workshop:false,skybox:false,overview:false});
const currentOverviewMap = computed(() => maps.value?.getOverviewSource?.() ?? null);
function selectMapTool(tool) {
  if (tool!=='inspect' && !Object.hasOwn(mapToolsSeen.value,tool)) return;
  if (tool!=='inspect') mapToolsSeen.value[tool]=true;
  mapTool.value=tool;
}

const weaponHud = ref(null), spriteAuthor = ref(null), wadAuthor = ref(null), spriteMode = ref('view'), showWadAuthor = ref(false);
function revealActiveTab(focus = false) {
  const button = tabs.value?.querySelector('[aria-selected="true"]');
  if (focus) button?.focus({ preventScroll:true });
  if (!button || !tabs.value) return;
  const rail = tabs.value.getBoundingClientRect(), selected = button.getBoundingClientRect();
  if (selected.left < rail.left) tabs.value.scrollLeft -= rail.left - selected.left;
  else if (selected.right > rail.right) tabs.value.scrollLeft += selected.right - rail.right;
}
const handoffs = shallowRef([]);
const backButton = ref(null);
const backTarget = computed(() => handoffs.value.at(-1));
function workspaceLocation() {
  const section = active.value;
  const mode = section === 'maps' ? mapTool.value
    : section === 'sprites' ? spriteMode.value
    : section === 'textures' ? (showWadAuthor.value ? 'create' : 'view')
    : null;
  const label = modes[section]?.find(([id]) => id === mode)?.[1] ?? categoriesById.get(section)?.[1];
  const control = document.activeElement;
  const source = section === 'textures' && mode === 'view' ? textures.value?.captureBrowseLocation() : null;
  return { section, mode, label, y: window.scrollY, control, source };
}
function followHandoff(change) {
  const from = workspaceLocation();
  if (!change()) return;
  const to = workspaceLocation();
  if (from.section === to.section && from.mode === to.mode) return;
  handoffs.value = [...handoffs.value.slice(-7), from];
  void nextTick(() => backButton.value?.focus());
}
function returnFromHandoff() {
  const from = backTarget.value;
  if (!from) return;
  handoffs.value = handoffs.value.slice(0, -1);
  if (from.section === 'maps') selectMapTool(from.mode);
  if (from.section === 'sprites') spriteMode.value = from.mode;
  if (from.section === 'textures') showWadAuthor.value = from.mode === 'create';
  const restored = !from.source || textures.value?.restoreBrowseLocation(from.source);
  if (!restored) status.value = 'The source WAD is no longer open.';
  select(from.section, false, true);
  void nextTick(() => {
    window.scrollTo({ top: from.y, behavior: 'instant' });
    if (restored && from.control instanceof HTMLElement && from.control !== document.body && from.control.isConnected && from.control.getClientRects().length) {
      from.control.focus({ preventScroll: true });
    } else revealActiveTab(true);
  });
}
function select(name, focus = false, preserveHandoffs = false) {
  if (!preserveHandoffs) handoffs.value = [];
  active.value = name;
  history.replaceState(history.state, '', '#' + name);
  void nextTick(() => revealActiveTab(focus));
}
function updateFromHash() {
  handoffs.value = [];
  const name = location.hash.slice(1);
  if (categories.some(([k]) => k === name)) active.value = name;
  else if (!name) active.value = 'models';
  void nextTick(revealActiveTab);
}
function navigateTabs(event,index) {
  const keys = ['ArrowLeft','ArrowRight'];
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
  if (event.defaultPrevented || !event.dataTransfer) return;
  const directory=droppedModelDirectory(event.dataTransfer);
  if (directory) {
    event.preventDefault();
    select('models');
    void models.value?.openDroppedFolder(directory);
  } else if (event.dataTransfer.files.length) {
    event.preventDefault();
    void routeFiles(event.dataTransfer.files);
  }
}
function classify(file) {
  const ext = file.name.split('.').at(-1).toLowerCase();
  if (ext === 'mdl') return 'models';
  if (ext === 'spr' || /^weapon_[a-z0-9_-]+\.txt$/i.test(file.name)) return 'sprites';
  if (ext === 'dem') return 'demos';
  if (ext === 'bsp' || ext === 'map' || isMapArchive(file.name)) return 'maps';
  if (ext === 'pak') return 'archives';
  if (['wad','pal','lmp'].includes(ext)) return 'textures';
  if (file.type?.startsWith('audio/') || ['wav','wave','mp3','m4a','aac','ogg','oga','flac','opus','aiff','aif','caf'].includes(ext)) return 'audio';
  if (file.type?.startsWith('video/') || ['mp4','m4v','mov','webm','mkv','avi','ogv'].includes(ext)) return 'video';
  return null;
}
const drawerLimit = 4096;
function drawerFileId(file) {
  if (!drawerFileIds.has(file)) drawerFileIds.set(file, ++nextDrawerFileId);
  return drawerFileIds.get(file);
}
function pickGameFolder(event) {
  const input = event.target;
  const files = input.files;
  if (!files?.length) return; // Closing the chooser keeps the previous catalog.
  const catalog = indexGameFolder(files);
  input.value = '';
  if (!catalog.entries.length) {
    gameFolderNotice.value = (catalog.name ? 'No supported non-empty models, sounds or sprites were found in this folder.'
      : 'The browser did not provide folder paths. Use Open assets to pick individual files.')
      + (catalog.truncated ? ' Checked only the first ' + GAME_FOLDER_FILE_LIMIT.toLocaleString('en') + ' files.' : '');
    return;
  }
  gameFolder.value = { ...catalog, entries: catalog.entries.map(entry => ({ ...entry, id: drawerFileId(entry.file) })) };
  drawerSource.value = 'folder';
  resourceKind.value = 'all';
  showSidecars.value = false;
  drawerQuery.value = '';
  gameFolderNotice.value = catalog.truncated ? 'Checked the first ' + GAME_FOLDER_FILE_LIMIT.toLocaleString('en') + ' files. Choose a smaller folder to find more.' : '';
  void nextTick(() => drawerSearch.value?.focus({ preventScroll: true }));
}
function forgetGameFolder() {
  gameFolder.value = null;
  gameFolderNotice.value = '';
  drawerSource.value = 'recent';
  drawerQuery.value = '';
  void nextTick(() => drawerSearch.value?.focus({ preventScroll: true }));
}

function remember(files) {
  const incoming = [], siblings = new Map();
  for (const file of files ?? []) {
    const category = classify(file);
    if (!category || !file.size) continue;
    const path = modelFilePath(file);
    const parent=category==='models' && path.includes('/') ? path.slice(0,path.lastIndexOf('/')) : '';
    if (parent) {
      if (!siblings.has(parent)) siblings.set(parent,[]);
      siblings.get(parent).push(file);
    }
    incoming.push({ id:drawerFileId(file), path, category, file, modelSiblings:siblings.get(parent) });
    if (incoming.length >= drawerLimit) break;
  }
  rememberDrawerEntries(incoming);
}
function rememberDrawerEntries(incoming) {
  if (!incoming.length) return;
  const deduplicated = new Map();
  for (const entry of [...incoming, ...localAssets.value]) {
    if (!deduplicated.has(entry.id)) deduplicated.set(entry.id,entry);
    if (deduplicated.size === drawerLimit) break;
  }
  localAssets.value = [...deduplicated.values()];
}
function trackFileInput(event) {
  const target = event.target;
  if (target instanceof HTMLInputElement && target.type === 'file' && target !== gameFolderInput.value) remember(target.files);
}
function setDrawer(open, focus = false, launcher = null) {
  drawer.value = open;
  if (open) {
    drawerLauncher = launcher ?? drawerButton.value;
    drawerAssetError.value = '';
  }
  if (!focus) return;
  const target = open ? drawerSearch.value : drawerLauncher ?? drawerButton.value;
  void nextTick(() => {
    const control = target?.isConnected ? target : open ? drawerSearch.value : drawerButton.value;
    control?.focus({ preventScroll:true });
  });
}
function toggleLibrary() {
  if (drawer.value && drawerLauncher === libraryButton.value) {
    setDrawer(false,true);
    return;
  }
  drawerSource.value = openDrawerDocuments.value.length ? 'documents' : gameFolder.value ? 'folder' : 'recent';
  drawerQuery.value = '';
  setDrawer(true,true,libraryButton.value);
}
function shellKeys(event) {
  if (event.defaultPrevented) return;
  if (event.key === 'Escape' && drawer.value) {
    event.preventDefault();
    setDrawer(false,true);
    return;
  }
  if (!(event.code === 'Space' && event.ctrlKey && !event.altKey && !event.metaKey) ||
      event.target?.closest?.('input,textarea,select,[contenteditable="true"]')) return;
  event.preventDefault();
  setDrawer(!drawer.value,true);
}
const documentSession = createStudioDocumentSession({
  models: () => models.value,
  audio: () => audio.value,
  workshop: () => mapWorkshop.value,
  inspect: () => maps.value,
});
async function openDrawerAsset(entry) {
  const fromGameFolder = drawerSource.value === 'folder';
  const retained = documentSession.describe(entry);
  if (retained?.activate()) {
    if (fromGameFolder) rememberDrawerEntries([entry]);
    setDrawer(false,true);
    if (retained.location.section === 'maps') selectMapTool(retained.location.mode);
    select(retained.location.section);
    status.value = '';
    return;
  }
  if (drawerSource.value === 'documents') {
    drawerAssetError.value = 'This document is no longer available. Open it again from Recent imports.';
    return;
  }
  if (entry.category === 'audio') {
    drawerAssetError.value = '';
    if (!await audio.value?.openFiles([entry.file])) {
      drawerAssetError.value = audio.value?.getImportError() ?? '';
      return;
    }
    if (fromGameFolder) rememberDrawerEntries([entry]);
    setDrawer(false,true);
    select('audio');
    status.value = '';
    return;
  }
  if (fromGameFolder) rememberDrawerEntries([entry]);
  setDrawer(false,true);
  if (entry.modelSiblings) {
    select('models');
    void models.value?.openFolderAsset(entry.file,entry.modelSiblings);
  } else if (fromGameFolder && entry.category === 'sprites') {
    previewSprite(entry.file);
    status.value = '';
  } else void routeFiles([entry.file]);
}
async function routeFiles(files) {
  const groups = { models:[], sprites:[], textures:[], audio:[], archives:[], video:[], maps:[], demos:[] }, unrecognized = [];
  remember(files);
  for (const file of files ?? []) {
    const category = classify(file);
    if (category) groups[category].push(file);
    else unrecognized.push(file.name);
  }
  const found = Object.keys(groups).filter(key => groups[key].length);
  if (!found.length) { status.value = 'None of these files match a supported format.'; return; }
  if (found.length === 1 && found[0] === 'audio') {
    if (await audio.value?.openFiles(groups.audio)) {
      select('audio');
      status.value = unrecognized.length ? 'Skipped unsupported files: ' + unrecognized.slice(0, 8).join(', ') + '.' : '';
    } else if (active.value !== 'audio' && audio.value?.getImportError()) {
      status.value = audio.value.getImportError();
    }
    return;
  }

  const addMapTextures = active.value === 'maps' && groups.textures.some(file => /\.wad$/i.test(file.name));
  const sourceMaps = groups.maps.filter(file=>/\.map$/i.test(file.name));
  const compiledMaps = groups.maps.filter(file=>!/\.map$/i.test(file.name));
  if (sourceMaps.length) selectMapTool('workshop');
  else if (compiledMaps.length || addMapTextures) selectMapTool('inspect');
  const mapBundle = groups.maps.length && found.every(key => key === 'maps' || key === 'textures');
  select(sourceMaps.length || addMapTextures || mapBundle ? 'maps' : found.includes(active.value) ? active.value : found[0]);
  await nextTick();
  status.value = '';
  if (groups.demos.length) {
    replay.value?.openFiles([...groups.demos,...compiledMaps,...groups.textures,...groups.models,...groups.audio]);
    showReplay.value=false;
  }
  if (groups.textures.length) showWadAuthor.value = false;
  const openHud = groups.sprites.some(file => /\.txt$/i.test(file.name)) || (active.value === 'sprites' && spriteMode.value === 'weapon-hud');
  if (groups.sprites.length) spriteMode.value = openHud ? 'weapon-hud' : 'view';
  const mapWads = groups.textures.filter(file => /\.wad$/i.test(file.name));
  const targets = new Set(found);
  if (mapWads.length) targets.add('maps');
  if (sourceMaps.length) await mapWorkshop.value?.openFiles(sourceMaps);
  await Promise.all([...targets].map(async key => {
    const files = key === 'maps' ? [...compiledMaps, ...mapWads] : groups[key];
    if (!files.length) return;
    try { await (key === 'sprites' && openHud ? weaponHud : refs[key]).value?.openFiles(files); }
    catch (error) { status.value = error?.message ?? String(error); }
  }));
  if (unrecognized.length) status.value = 'Skipped unsupported files: ' + unrecognized.slice(0, 8).join(', ');
  else if (!status.value && found.length > 1) status.value = 'Files sent to: ' + found.map(key => categories.find(c => c[0] === key)[1]).join(', ') + '.';
}
function viewTexture(entry) {
  followHandoff(() => {
    if (!textures.value?.revealTexture(entry.id, entry.index)) return false;
    showWadAuthor.value = false;
    select('textures', false, true);
    return true;
  });
}
function previewSprite(file, preserveHandoffs = false) {
  void sprites.value?.openFiles([file]);
  spriteMode.value = 'view';
  select('sprites', false, preserveHandoffs);
}
function inspectSprite(file) {
  followHandoff(() => {
    previewSprite(file, true);
    return true;
  });
}
function addWadTexture({archive,index,palette}) {
  followHandoff(() => {
    showWadAuthor.value = true;
    wadAuthor.value?.addWadEntry(archive,index,palette);
    return true;
  });
}
function onPick(event) {
  void routeFiles(event.target.files);
  event.target.value = '';
}
function revealActiveTabOnResize() { revealActiveTab(); }
onMounted(() => {
  updateFromHash();
  window.addEventListener('hashchange', updateFromHash);
  window.addEventListener('resize', revealActiveTabOnResize);
});
onBeforeUnmount(() => {
  window.removeEventListener('resize', revealActiveTabOnResize);
  window.removeEventListener('hashchange', updateFromHash);
});
</script>

<template>
  <div class="asset-shell wb-kit not-content" :class="{ 'is-dropping':dropping }"
    @dragover="dragOver" @dragleave="dragLeave" @drop="drop" @change.capture="trackFileInput" @keydown="shellKeys">
    <div class="asset-command asset-drop">
      <div class="asset-brand">
        <span class="asset-brand-mark"><GoldSrcStudioIcon name="models" /></span>
        <div><strong>Asset Studio</strong><span>GoldSrc workspace</span></div>
      </div>
      <div class="asset-command-actions">
        <span class="asset-local" title="Files stay on this device"><GoldSrcStudioIcon name="local" /> <span>Local only</span></span>
        <button ref="libraryButton" type="button" class="asset-library"
          aria-controls="asset-content-drawer" :aria-expanded="drawer" @click="toggleLibrary">
          <GoldSrcStudioIcon name="archives" /> Library
        </button>
        <button type="button" class="asset-open" @click="fileInput.click()"><GoldSrcStudioIcon name="folder" /> Open assets</button>
        <input ref="fileInput" type="file" :accept="'.mdl,.spr,.txt,.wad,.bsp,.map,.dem,.pak,.pal,.lmp,.wav,.mp3,.ogg,.flac,.opus,.mkv,.mov,audio/*,video/*,'+MAP_ARCHIVE_ACCEPT" hidden multiple @change="onPick" />
      </div>
    </div>
    <div ref="tabs" role="tablist" aria-label="Asset formats" aria-orientation="horizontal" class="asset-tabs wb-tab-bar">
      <WorkbenchTab v-for="([key,label,ext],i) in categories" :id="'asset-tab-' + key" :key="key" :title="label + ' · ' + ext"
        :selected="active===key" :controls="'asset-panel-' + key" @click="select(key)" @keydown="navigateTabs($event,i)">
        <GoldSrcStudioIcon :name="key" /><span>{{ label }}</span>
      </WorkbenchTab>
    </div>
    <div class="asset-workbench">
      <div class="asset-body">
        <h2 class="sr-only">{{ current[1] }}</h2>
        <button v-if="backTarget" ref="backButton" class="asset-workspace-back" type="button" @click="returnFromHandoff">
          <GoldSrcStudioIcon name="chevron" /> Back to {{ backTarget.label }}
        </button>
        <p v-if="status" role="status" class="asset-status">{{ status }}</p>
        <div v-show="active==='models'" id="asset-panel-models" role="tabpanel" aria-labelledby="asset-tab-models"><GoldSrcModelViewer ref="models" :active="active==='models'" @folder-indexed="remember" /></div>
        <div v-show="active==='sprites'" id="asset-panel-sprites" role="tabpanel" aria-labelledby="asset-tab-sprites">
          <GoldSrcStudioTabs :items="modes.sprites" :model-value="spriteMode" label="Sprite workspace" prefix="studio-sprites" @update:model-value="spriteMode=$event" />
          <div v-show="spriteMode==='view'" id="studio-sprites-panel-view" role="tabpanel" aria-labelledby="studio-sprites-tab-view"><GoldSrcSpriteViewer ref="sprites" :active="active==='sprites' && spriteMode==='view'" /></div>
          <div v-show="spriteMode==='create'" id="studio-sprites-panel-create" role="tabpanel" aria-labelledby="studio-sprites-tab-create"><GoldSrcSpriteAuthor ref="spriteAuthor" allow-preview @preview="inspectSprite" /></div>
          <div v-show="spriteMode==='weapon-hud'" id="studio-sprites-panel-weapon-hud" role="tabpanel" aria-labelledby="studio-sprites-tab-weapon-hud"><GoldSrcWeaponHudEditor ref="weaponHud" @inspect-sprite="inspectSprite" /></div>
        </div>
        <div v-show="active==='textures'" id="asset-panel-textures" role="tabpanel" aria-labelledby="asset-tab-textures">
          <GoldSrcStudioTabs :items="modes.textures" :model-value="showWadAuthor?'create':'view'" label="WAD workspace" prefix="studio-wad" @update:model-value="showWadAuthor=$event==='create'" />
          <div v-show="!showWadAuthor" id="studio-wad-panel-view" role="tabpanel" aria-labelledby="studio-wad-tab-view"><GoldSrcWadViewer ref="textures" @catalog="wadCatalog=$event" allow-copy @copy="addWadTexture" /></div>
          <div v-show="showWadAuthor" id="studio-wad-panel-create" role="tabpanel" aria-labelledby="studio-wad-tab-create"><GoldSrcWadAuthor ref="wadAuthor" /></div>
        </div>
        <div v-show="active==='audio'" id="asset-panel-audio" role="tabpanel" aria-labelledby="asset-tab-audio"><GoldSrcAudioEditor ref="audio" /></div>
        <div v-show="active==='maps'" id="asset-panel-maps" role="tabpanel" aria-labelledby="asset-tab-maps">
          <div class="map-workspace-toolbar">
            <GoldSrcStudioIconButton v-if="mapTool==='inspect' || mapTool==='workshop'" icon="folder" label="Open map files"
              title="Open a BSP, MAP source or map archive" accent @click="mapFileInput?.click()" />
            <input ref="mapFileInput" type="file" hidden multiple :accept="mapFileAccept" aria-label="Map files" @change="onPick" />
            <GoldSrcStudioTabs class="map-workspace-modes" :items="modes.maps" :model-value="mapTool" label="Map workspace"
              prefix="studio-map-tool" @update:model-value="selectMapTool" />
          </div>
          <div v-show="mapTool==='inspect'" id="studio-map-tool-panel-inspect" role="tabpanel" aria-labelledby="studio-map-tool-tab-inspect">
            <GoldSrcBspViewer ref="maps" :active="active==='maps' && mapTool==='inspect'" :wad-catalog="wadCatalog" @view-texture="viewTexture" @open-package-asset="file => routeFiles([file])" />
          </div>
          <div v-show="mapTool==='workshop'" id="studio-map-tool-panel-workshop" role="tabpanel" aria-labelledby="studio-map-tool-tab-workshop">
            <GoldSrcMapWorkshop v-if="mapToolsSeen.workshop" ref="mapWorkshop" />
          </div>
          <div v-show="mapTool==='skybox'" id="studio-map-tool-panel-skybox" role="tabpanel" aria-labelledby="studio-map-tool-tab-skybox">
            <GoldSrcSkyboxEditor v-if="mapToolsSeen.skybox" />
          </div>
          <div v-show="mapTool==='overview'" id="studio-map-tool-panel-overview" role="tabpanel" aria-labelledby="studio-map-tool-tab-overview">
            <GoldSrcOverviewEditor v-if="mapToolsSeen.overview" :active="active==='maps' && mapTool==='overview'" :current-bsp="currentOverviewMap" />
          </div>
        </div>
        <div v-show="active==='archives'" id="asset-panel-archives" role="tabpanel" aria-labelledby="asset-tab-archives"><GoldSrcPakViewer ref="archives" @open-assets="routeFiles" /></div>
        <div v-show="active==='demos'" id="asset-panel-demos" role="tabpanel" aria-labelledby="asset-tab-demos">
          <GoldSrcStudioTabs :items="modes.demos" :model-value="showReplay?'replay':'inspect'" label="Demo workspace" prefix="studio-demo" @update:model-value="showReplay=$event==='replay'" />
          <div v-show="!showReplay" id="studio-demo-panel-inspect" role="tabpanel" aria-labelledby="studio-demo-tab-inspect"><GoldSrcDemoViewer ref="demos" @opened="replay?.setDemo($event)" /></div>
          <div v-show="showReplay" id="studio-demo-panel-replay" role="tabpanel" aria-labelledby="studio-demo-tab-replay"><GoldSrcReplay ref="replay" :active="active==='demos' && showReplay" /></div>
        </div>
        <div v-show="active==='video'" id="asset-panel-video" role="tabpanel" aria-labelledby="asset-tab-video"><GoldSrcVideoViewer ref="video" :active="active==='video'" /></div>
      </div>
    </div>
    <footer class="asset-status-bar">
      <section v-show="drawer" id="asset-content-drawer" class="asset-content-drawer" aria-label="Local Content Browser">
        <div class="asset-drawer-heading">
          <label><span>Find or reopen a local asset</span><input ref="drawerSearch" v-model="drawerQuery" type="search" placeholder="Search local assets" /></label>
          <button type="button" class="asset-drawer-icon" aria-label="Close Content Drawer" @click="setDrawer(false,true)"><GoldSrcStudioIcon name="close" /></button>
        </div>
        <div class="asset-folder-toolbar">
          <button type="button" class="asset-drawer-icon" @click="gameFolderInput.click()"><GoldSrcStudioIcon name="folder" /> Add game folder</button>
          <input ref="gameFolderInput" type="file" webkitdirectory multiple hidden aria-label="Choose a local game folder" @change="pickGameFolder" />
          <label>Source
            <select v-model="drawerSource" aria-label="Content source">
              <option value="documents">Open documents ({{ openDrawerDocuments.length }})</option>
              <option value="recent">Recent imports</option><option v-if="gameFolder" value="folder">Game folder</option>
            </select>
          </label>
          <label v-if="drawerSource === 'folder'">Resource type
            <select v-model="resourceKind" aria-label="Resource type">
              <option value="all">All resources</option><option value="models">Models</option>
              <option value="audio">Sounds</option><option value="sprites">Sprites</option>
            </select>
          </label>
          <button v-if="gameFolder" type="button" class="asset-drawer-icon" @click="forgetGameFolder">Forget folder</button>
        </div>
        <p v-if="drawerSource === 'folder'" class="asset-drawer-empty">{{ gameFolder.name || 'Game folder' }} · {{ gameFolderCount.toLocaleString('en') }} resources · Files open one at a time</p>
        <p v-if="gameFolderNotice" class="asset-drawer-empty" role="status">{{ gameFolderNotice }}</p>
        <p v-if="drawerAssetError" class="asset-drawer-empty" role="alert">{{ drawerAssetError }}</p>
        <label v-if="drawerSource === 'folder' && ['all','models'].includes(resourceKind) && gameFolderCount < gameFolder.entries.length" class="asset-folder-sidecars">
          <input type="checkbox" v-model="showSidecars" /> Show possible model sidecars
        </label>
        <p v-if="drawerSource === 'recent' && !localAssets.length" class="asset-drawer-empty">Open or drop assets, or add a game folder to browse models, sounds and sprites. Nothing is uploaded.</p>
        <p v-else-if="drawerSource === 'documents' && !openDrawerDocuments.length" class="asset-drawer-empty">No open map, model or audio document in this tab. Choose Recent imports to browse other files.</p>
        <p v-else-if="!drawerRows.length" class="asset-drawer-empty">No local assets match this search.</p>
        <ul v-else class="asset-drawer-items">
          <li v-for="entry in visibleDrawerRows" :key="entry.id">
            <button type="button" :title="entry.path" @click="openDrawerAsset(entry)">
              <GoldSrcStudioIcon :name="entry.category" /><span>{{ entry.path }}</span>
              <small>{{ entry.category === 'audio' && drawerSource === 'folder' ? 'Sounds' : categoriesById.get(entry.category)?.[1] }}<template v-if="entry.possibleSidecar"> · Possible model sidecar</template><template v-if="duplicateDrawerPaths.has(entry.path)"> · Import {{ entry.id }}</template><template v-if="entry.documentStatus"> · Open document</template><template v-if="entry.documentStatus === 'edited'"> · Edited locally</template></small>
            </button>
          </li>
        </ul>
        <p v-if="drawerRows.length>120" class="asset-drawer-empty">Showing 120 of {{ drawerRows.length }} results. Narrow the search to find other files.</p>
      </section>
      <button ref="drawerButton" type="button" class="asset-drawer-toggle" aria-controls="asset-content-drawer" :aria-expanded="drawer" title="Content Drawer (Ctrl+Space)" @click="setDrawer(!drawer,true)">
        <GoldSrcStudioIcon name="folder" /><span>Content Drawer</span><kbd aria-hidden="true">Ctrl Space</kbd>
      </button>
      <span class="asset-status-hint">{{ localAssets.length }} local asset{{ localAssets.length===1 ? '' : 's' }}</span>
    </footer>
  </div>
</template>

<style scoped>
.map-workspace-toolbar { display:flex; align-items:center; gap:.65rem; margin-block-end:.85rem; }
.map-workspace-modes { flex:1; min-inline-size:0; margin:0; }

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
.asset-library,.asset-open { display:inline-flex; align-items:center; gap:.38rem; min-height:2.55rem; border-radius:.45rem; border:1px solid var(--sl-color-accent); color:var(--sl-color-accent-high); background:var(--sl-color-accent-low); padding:.32rem .62rem; font:650 .83rem/1.2 var(--sl-font); white-space:nowrap; cursor:pointer; }
.asset-library { background:var(--studio-main); border-color:var(--studio-line); color:inherit; }
.asset-library[aria-expanded=true] { border-color:var(--sl-color-text-accent); }
.asset-library svg,.asset-open svg { inline-size:1rem; }
.asset-library:hover,.asset-open:hover { border-color:var(--sl-color-text-accent); }

.asset-tabs { overflow-x:auto; min-width:0; align-items:stretch; scrollbar-width:thin; overscroll-behavior-inline:contain; }
.asset-tabs :deep(.wb-tab) { display:inline-flex; flex:none; align-items:center; gap:.4rem; min-block-size:2.35rem; padding:.32rem .67rem; white-space:nowrap; }
.asset-tabs :deep(.wb-tab svg) { width:.95rem; height:.95rem; }
.asset-tabs :deep(.wb-tab[aria-selected="true"] svg) { color:var(--sl-color-text-accent); }
.asset-workbench { min-width:0; min-height:clamp(22rem,63vh,42rem); }
.asset-body { min-width:0; padding:.55rem .65rem .65rem; }
.asset-workspace-back { display:inline-flex; align-items:center; gap:.3rem; min-block-size:2.4rem; margin-block-end:.35rem; padding:.25rem .4rem; border:0; border-radius:.35rem; background:transparent; color:var(--sl-color-text-accent); font:600 .8rem/1.2 var(--sl-font); cursor:pointer; }
.asset-workspace-back svg { inline-size:.85rem; block-size:.85rem; transform:rotate(180deg); }
.asset-workspace-back:hover { background:var(--sl-color-accent-low); }
.asset-workspace-back:focus-visible { outline:2px solid currentColor; outline-offset:-2px; }
.asset-status { margin:0 0 .45rem; padding:.4rem .58rem; color:var(--studio-muted); font-size:.78rem; border-inline-start:2px solid var(--sl-color-text-accent); background:var(--studio-rail); overflow-wrap:anywhere; }
.asset-status-bar { position:sticky; inset-block-end:0; z-index:12; display:flex; justify-content:space-between; align-items:center; gap:.55rem; min-height:2.3rem; padding:.2rem .48rem; background:var(--studio-rail); border-block-start:1px solid var(--studio-line); border-radius:0 0 .85rem .85rem; }
.asset-drawer-toggle,.asset-drawer-icon { display:inline-flex; gap:.4rem; align-items:center; background:var(--studio-main); border:1px solid var(--studio-line); border-radius:.35rem; color:inherit; font:600 .76rem/1.2 var(--sl-font); padding:.3rem .48rem; min-height:1.9rem; cursor:pointer; }
.asset-drawer-toggle[aria-expanded=true] { border-color:var(--sl-color-text-accent); color:var(--sl-color-text-accent); }
.asset-drawer-toggle svg,.asset-drawer-icon svg { width:.93rem; height:.93rem; }
.asset-status-hint,.asset-drawer-toggle kbd { color:var(--studio-muted); font-size:.67rem; }
.asset-drawer-toggle kbd { border:1px solid var(--studio-line); border-radius:.24rem; padding:.15rem .24rem; font-family:var(--sl-font-mono); }
.asset-content-drawer { position:absolute; inset:auto .36rem calc(100% + .26rem); min-width:0; max-height:min(53vh,25rem); overflow:auto; overscroll-behavior:contain; box-shadow:0 .45rem 1.5rem #0005; padding:.6rem; background:var(--studio-rail); border:1px solid var(--studio-line); border-radius:.52rem; }
.asset-drawer-heading { display:flex; gap:.6rem; align-items:flex-end; justify-content:space-between; margin-block-end:.65rem; }
.asset-folder-toolbar { display:flex; flex-wrap:wrap; align-items:center; gap:.35rem .55rem; margin-block-end:.45rem; }
.asset-folder-toolbar label,.asset-folder-sidecars { display:inline-flex; align-items:center; flex-wrap:wrap; gap:.35rem; font-size:.75rem; }
.asset-folder-toolbar select { background:var(--studio-main); border:1px solid var(--studio-line); border-radius:.3rem; padding:.25rem .4rem; color:inherit; font:inherit; }
.asset-folder-sidecars { margin-block:.3rem; }
.asset-drawer-heading label { display:grid; gap:.3rem; font-size:.78rem; width:min(30rem,100%); min-width:0; }
.asset-drawer-heading input { margin:0; padding:.36rem .46rem; min-width:0; font:inherit; color:inherit; border:1px solid var(--studio-line); border-radius:.36rem; background:var(--studio-main); }
.asset-drawer-items { display:grid; grid-template-columns:repeat(auto-fill,minmax(min(13rem,100%),1fr)); gap:.37rem; list-style:none; margin:0; padding:0; }
.asset-drawer-items li { min-width:0; }
.asset-drawer-items button { display:grid; grid-template-columns:1.15rem minmax(0,1fr); align-items:center; gap:.12rem .45rem; width:100%; min-width:0; padding:.44rem .49rem; color:inherit; background:var(--studio-main); border:1px solid var(--studio-line); border-radius:.35rem; font:500 .78rem/1.3 var(--sl-font); text-align:start; cursor:pointer; }
.asset-drawer-items button:hover { border-color:var(--sl-color-text-accent); }
.asset-drawer-items svg { grid-row:1 / 3; color:var(--sl-color-text-accent); width:1rem; height:1rem; }
.asset-drawer-items span { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.asset-drawer-items small,.asset-drawer-empty { color:var(--studio-muted); font-size:.72rem; }
.asset-drawer-empty { margin:.35rem 0; }
.asset-library:focus-visible,.asset-open:focus-visible,.asset-drawer-toggle:focus-visible,.asset-drawer-icon:focus-visible,.asset-drawer-items button:focus-visible { outline:2px solid var(--sl-color-text-accent); outline-offset:-2px; }
@media (max-width:42rem) {
  .asset-command { padding-inline:.48rem; }
  .asset-body { padding:.34rem .35rem .45rem; }
  .asset-tabs :deep(.wb-tab) { min-block-size:2.65rem; padding:.36rem .55rem; }
  .asset-local,.asset-drawer-toggle kbd { display:none; }
  .asset-command-actions { gap:.28rem; }
  .asset-library,.asset-open { min-height:2.75rem; padding-inline:.42rem; }
  .asset-drawer-toggle,.asset-drawer-icon { min-height:2.55rem; }
}
/* Keep both command labels on a single row on the narrowest phones. */
@media (max-width:23rem) {
  .asset-brand-mark,.asset-brand div>span { display:none; }
  .asset-command-actions { flex:none; }
}
/* With Library available in the header, the closed footer need not cover
   the viewer's primary actions in short or landscape windows. */
@media (max-height:36rem) {
  .asset-status-bar:not(:has(.asset-drawer-toggle[aria-expanded=true])) { position:relative; inset:auto; }
}
</style>
