<script setup>
import GoldSrcStudioProgress from './GoldSrcStudioProgress.vue';
import { computed, markRaw, nextTick, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from 'vue';
import { collectDroppedModels, droppedModelDirectory, MODEL_FOLDER_LIMITS, modelFilePath, safeModelFolderPath } from '../lib/goldsrc-assets/studio-model-folder.mjs';
import { parseStudioModel, sampleStudioPose, studioTextureRgba } from '../lib/model-viewer/studio-model.mjs';
import { exportStudioReferenceSmd, exportStudioSequenceSmd, studioSmdStarterQc, studioSmdMaterials } from '../lib/model-viewer/studio-smd.mjs';
import { encodeIndexedBmp } from '../lib/model-viewer/studio-edit.mjs';
import { createStudioSourceZip } from '../lib/goldsrc-assets/studio-source-zip.mjs';
import StudioEditPanel from './StudioEditPanel.vue';
import StudioHitboxHandles from './StudioHitboxHandles.vue';
import GoldSrcViewportShell from './GoldSrcViewportShell.vue';
import GoldSrcStudioEmpty from './GoldSrcStudioEmpty.vue';
import GoldSrcStudioIcon from './GoldSrcStudioIcon.vue';
import GoldSrcStudioIconButton from './GoldSrcStudioIconButton.vue';
import WorkbenchTab from './workbench/WorkbenchTab.vue';
import WorkbenchSplitter from './workbench/WorkbenchSplitter.vue';
import './workbench/workbench.css';
import GoldSrcViewportPopover from './GoldSrcViewportPopover.vue';
import GoldSrcModelContextMenu from './GoldSrcModelContextMenu.vue';
import { createStudioPropMount } from '../lib/model-viewer/studio-attachment.mjs';
import { exportModelAnimationGif, modelPreviewBackground } from '../lib/model-viewer/preview-export.mjs';
import { createStudioDemo } from '../lib/model-viewer/studio-demo.mjs';
import { loadStockManifest, readStockAsset } from '../lib/goldsrc-assets/studio-stock-assets.ts';
import { createModelViewport } from '../lib/model-viewer/render-viewport.mjs';

const props = defineProps({ active: { type: Boolean, default: true }, studioInspector: {type:Boolean,default:true} });
const canvas = ref(null);
const contextMenu = ref(null);
const picker = ref(null);
const folderPicker = ref(null);
const companionPicker = ref(null);
const documents = shallowRef([]);
const active = ref(0);
const tablist = ref(null);
const folderToggle = ref(null);
const initialOpenButton = ref(null);
const emit = defineEmits(['folder-indexed']);
const folderIndex = shallowRef(null);
const folderQuery = ref(''), folderDirectory = ref('');
const folderCrumbs = computed(() => folderDirectory.value.split('/').filter(Boolean)
  .map((name,index,parts)=>({name,path:parts.slice(0,index+1).join('/')})));
const folderPage = ref(0);
const folderPageSize = 20;
const folderMatches = computed(() => {
  const keys = folderQuery.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!folderIndex.value) return [];
  if (keys.length) return folderIndex.value.entries.filter(entry=>keys.every(key=>entry.key.includes(key)));
  const current=folderIndex.value.directories.get(folderDirectory.value);
  return current ? [...current.children,...current.files] : [];
});
const visibleFolderEntries = computed(() => folderMatches.value.slice(folderPage.value * folderPageSize, (folderPage.value + 1) * folderPageSize));
watch([folderQuery,folderDirectory], () => { folderPage.value = 0; });
function navigateFolder(path) {
  folderQuery.value = '';
  folderDirectory.value = path;
  folderPage.value = 0;
}
const model = computed(() => documents.value[active.value]?.model ?? null);
const activeDoc = computed(() => documents.value[active.value]);
const propId = ref('');
const hostAnchor = ref('');
const propAnchor = ref('');
const mountCandidates = computed(() => documents.value.filter(doc => doc !== activeDoc.value && doc.model.bones.length && sceneHasGeometry(doc.model)));
const propDoc = computed(() => mountCandidates.value.find(doc => doc.id === propId.value));
function mountPoints(scene) {
  return [
    ...(scene?.attachments ?? []).map((a,i)=>({ value: 'attachment:'+i, label: 'Attachment · '+(a.name || (i+1)) })),
    ...(scene?.bones ?? []).map((b,i)=>({ value: 'bone:'+i, label: 'Bone · '+(b.name || (i+1)) })),
  ];
}
const hostPoints = computed(() => mountPoints(model.value));
const propPoints = computed(() => mountPoints(propDoc.value?.model));
watch(hostPoints, points => {
  if (!points.some(point => point.value === hostAnchor.value)) hostAnchor.value = points[0]?.value ?? '';
}, { immediate: true });
watch(propDoc, () => { propAnchor.value = ''; });
function mountSelection(value) {
  const [kind,index] = value.split(':');
  return value ? { kind,index:Number(index) } : null;
}
function updateProp() {
  if (!renderer) return;
  if (!propDoc.value || !hostAnchor.value || !model.value) { renderer.setProp(null); return; }
  try {
    const propModel = propDoc.value.model;
    const pose = sampleStudioPose(propModel,{sequence:-1});
    renderer.setProp({ model:propModel, mount:createStudioPropMount(propModel,pose,mountSelection(propAnchor.value)),
      anchor:mountSelection(hostAnchor.value) });
  } catch (reason) {
    renderer.setProp(null);
    error.value = reason?.message ?? String(reason);
  }
}
watch([propDoc,hostAnchor,propAnchor],updateProp,{flush:'post'});
const duplicatedNames = computed(() => {
  const seen = new Set(), duplicate = new Set();
  for (const doc of documents.value) {
    const key = doc.name.toLowerCase();
    if (seen.has(key)) duplicate.add(key);
    seen.add(key);
  }
  return duplicate;
});
watch(() => activeDoc.value?.id, () => {
  nextTick(() => {
    const rail = tablist.value;
    const selected = rail?.querySelector('[data-active="true"]');
    if (!selected) return;
    const bounds = rail.getBoundingClientRect();
    const tab = selected.getBoundingClientRect();
    if (tab.left < bounds.left) rail.scrollLeft -= bounds.left - tab.left;
    else if (tab.right > bounds.right) rail.scrollLeft += tab.right - bounds.right;
  });
});
const textureName = computed(() => {
  const doc = activeDoc.value;
  if (!doc || readMdlCount(doc.bytes, 180) > 0) return undefined;
  for (const stem of documentStems(doc)) {
    const target = fileKey(stem + 'T.mdl');
    const key = [...doc.buffers.keys()].find(name => fileKey(name) === target);
    if (key) return key;
  }
  return undefined;
});
const filename = computed(() => activeDoc.value?.path ?? activeDoc.value?.name ?? '');
const status = ref('Open a Studio model or select its folder.');
const error = ref('');
const busy = ref(false);
const dragging = ref(false);
const playing = ref(false);
const sequence = ref(-1);
const frame = ref(0);
const speed = ref(1);
const loop = ref(true);
const blends = reactive([0, 0]);
const controllers = ref([]);
const mouth = ref(0);
const eventSounds = shallowRef(new Map());
const playEventSounds = ref(false);
const soundNotice = ref('');
const millimetresPerUnit = ref('');
const measure = ref(false);
const pickedTextureIndex = ref(null);
const pickedTexture = computed(() => model.value?.textures[pickedTextureIndex.value]);
function showPickedTexture() {
  if (!pickedTexture.value) return;
  settings.texture = pickedTextureIndex.value;
  selectSurface('uv');
}
function dismissPickedTexture() {
  pickedTextureIndex.value = null;
  canvas.value?.focus({preventScroll:true});
}
const optionsOpen = ref(false);
const previewBackground = ref('default');
const previewColor = ref('#1a2a3e');
const exportProgress = ref(null);
const selectedHitbox = ref(null);
const editPanel = ref(null);
const editDetails = ref(null);
const editorOpen = ref(false);
const hitboxHandles = shallowRef([]);
const draftHitbox = shallowRef(null);
let exportController;
const rgbaBackground = computed(() => modelPreviewBackground(previewBackground.value,previewColor.value) ?? [.038,.059,.093,1]);
const highlightedHitbox = computed(() => {
  const box=draftHitbox.value?.index===selectedHitbox.value ? draftHitbox.value : model.value?.hitboxes[selectedHitbox.value];
  return box ? 'Hitbox · ' + (model.value?.bones[box.bone]?.name || 'Bone ' + box.bone) + ' · Group ' + box.group : '';
});
function updateHitboxSelection(index) {
  hitboxHandles.value=[];
  selectedHitbox.value=index;
  draftHitbox.value=null;
  renderer?.setHitboxPreview(index);
}
function updateHitboxDraft(draft) {
  draftHitbox.value=draft;
  renderer?.setHitboxPreview(selectedHitbox.value,draft);
}
function syncEditDetails() { editorOpen.value = Boolean(editDetails.value?.open); }
function setViewportHitboxBound(index, side, axis, value) {
  editPanel.value?.setHitboxBound(index, side, axis, value);
}
function cancelAnimationExport() { exportController?.abort(); }

const inspectorTabs = [{id:'details', label:'Details'}, {id:'skeleton', label:'Skeleton'}, {id:'preview', label:'Preview'}];
const inspectorView = ref('details');
const inspectorTabRefs = Object.create(null);
const skeletonQuery = ref('');
const sequenceQuery = ref('');
const inspectorRowsLimit = 160;
function switchInspector(id, focus = false) {
  inspectorView.value = id;
  if (focus) inspectorTabRefs[id]?.focus();
}
function inspectorKey(event, index) {
  const count = inspectorTabs.length;
  const target = { ArrowRight:(index + 1) % count, ArrowLeft:(index - 1 + count) % count,
    Home:0, End:count - 1 }[event.key];
  if (target == null) return;
  event.preventDefault();
  switchInspector(inspectorTabs[target].id, true);
}
const rigRows = computed(() => {
  const bones = model.value?.bones ?? [];
  const children = bones.map(() => []);
  const roots = [];
  for (let i=0; i<bones.length; i++) {
    const parent = bones[i].parent;
    if (Number.isInteger(parent) && parent >= 0 && parent < bones.length && parent !== i) children[parent].push(i);
    else roots.push(i);
  }
  const seen = new Set(), ordered = [];
  function walk(seed) {
    const pending = [[seed,0]];
    while (pending.length) {
      const [index,depth] = pending.pop();
      if (seen.has(index)) continue;
      seen.add(index);
      const bone = bones[index];
      ordered.push({index, depth, name:bone.name || 'Unnamed bone', parent:bone.parent});
      const next = children[index];
      for (let i=next.length-1;i>=0;i--) pending.push([next[i],depth+1]);
    }
  }
  for (const root of roots) walk(root);
  for (let i=0;i<bones.length;i++) if (!seen.has(i)) walk(i);
  return ordered;
});
const matchingBones = computed(() => {
  const query = skeletonQuery.value.trim().toLowerCase();
  return query ? rigRows.value.filter(b => b.name.toLowerCase().includes(query) || String(b.index) === query) : rigRows.value;
});
const matchingSequences = computed(() => {
  const query = sequenceQuery.value.trim().toLowerCase();
  return (model.value?.sequences ?? []).map((clip,index) => ({clip,index})).filter(({clip,index}) =>
    !query || (clip.name || '').toLowerCase().includes(query) || String(index) === query);
});
watch(() => activeDoc.value?.id, () => {
  skeletonQuery.value='';
  sequenceQuery.value='';
});

const layoutBox = ref(null);
const layoutWidth = ref(0);
const screenWidth = ref(0);
const screenHeight = ref(0);
const displayMode = ref('inline');
const inspectorSize = ref(284);
const stageSize = ref(0);
const transportSize = ref(0);
const layoutKey = 'hlds.studio.model-workbench.v1';
let sizeObserver, persistTimer, sizeFrame;
const fullViewport = computed(() => displayMode.value !== 'inline');
const sideBySide = computed(() => layoutWidth.value >= 720);
const inspectorMax = computed(() => Math.max(184, Math.min(625, layoutWidth.value - 352)));
const inspectorWidth = computed(() => Math.min(inspectorSize.value, inspectorMax.value));
const stageMax = computed(() => Math.max(300, Math.min(1440, screenHeight.value * 1.32)));
const defaultStage = computed(() => Math.round(Math.max(sideBySide.value ? 288 : 256,
  Math.min(sideBySide.value ? 768 : 416, screenHeight.value * (sideBySide.value ? .61 : .52)))));
const inlineStageHeight = computed(() => Math.max(150, Math.min(stageSize.value || defaultStage.value, stageMax.value)));
const compactLandscape = computed(() => screenWidth.value >= 496 && screenHeight.value <= 448 && screenWidth.value > screenHeight.value);
const transportMin = computed(() => screenWidth.value < 640 && !compactLandscape.value ? 102 : 56);
const transportMax = computed(() => Math.max(transportMin.value, Math.min(174, Math.floor(screenHeight.value * .37))));
const transportHeight = computed(() => Math.max(transportMin.value,Math.min(transportSize.value || transportMin.value,transportMax.value)));
const viewportSizes = computed(() => ({
  '--mv-inline-height': inlineStageHeight.value + 'px',
  '--mv-dock-max-height': (inlineStageHeight.value + 110) + 'px',
  '--mv-transport-height': fullViewport.value ? transportHeight.value + 'px' : '0px',
  '--studio-control-size': fullViewport.value && !compactLandscape.value ? (transportHeight.value > transportMin.value + 20 ? '3.2rem' : '2.75rem') : '2.65rem',
}));
function updateWorkspaceBounds() {
  screenWidth.value = window.innerWidth;
  screenHeight.value = window.innerHeight;
  const measured=layoutBox.value?.clientWidth;
  if (measured) layoutWidth.value = measured;
}
function restoreWorkspaceSizes() {
  try {
    const saved=JSON.parse(localStorage.getItem(layoutKey) || '{}');
    if (Number.isFinite(saved.inspector) && saved.inspector >= 184) inspectorSize.value=saved.inspector;
    if (Number.isFinite(saved.stage) && saved.stage >= 150) stageSize.value=saved.stage;
    if (Number.isFinite(saved.transport) && saved.transport >= 56) transportSize.value=saved.transport;
  } catch { /* Private or quota-limited browsing still supports resizing. */ }
}
watch([inspectorSize,stageSize,transportSize], () => {
  clearTimeout(persistTimer);
  persistTimer=setTimeout(() => {
    try { localStorage.setItem(layoutKey,JSON.stringify({inspector:inspectorSize.value,stage:stageSize.value,transport:transportSize.value})); }
    catch { /* An unsaved preference doesn't block the workbench. */ }
  },180);
});

const snapVertex = ref(false);
const measurePoints = shallowRef([]);
const measureResult = computed(() => measurePoints.value.length === 2 ? Math.hypot(...measurePoints.value[0].map((v,i) => v - measurePoints.value[1][i])) : null);
const current = computed(() => model.value?.sequences?.[sequence.value]);
const endFrame = computed(() => current.value?.available ? Math.max(0, current.value.frames - 1) : 0);
const canPlay = computed(() => endFrame.value > 0 && current.value.fps > 0);
const hasGeometry = computed(() => sceneHasGeometry(model.value));
const hasTextures = computed(() => (model.value?.textures.length ?? 0) > 0);
const missingCompanions = computed(() => [...new Map(
  [...companionCandidates(activeDoc.value).values()].map(entry => [entry.slot, entry]),
).values()]);
const missingTexture = computed(() => missingCompanions.value.some(entry => entry.slot === 'textures'));
const viewportStats = shallowRef({ warnings: [], contextLost: false });
const settings = reactive({
  mode: 'textured', solidShading: 'smooth', showWireOverlay: false, showUv: true,
  skin: 0, bodygroups: [], texture: 0, camera: 'orbit', firstPersonSource: 'auto',
  showGrid: true, showAxes: true, showBones: false, showHitboxes: false,
  showAttachments: false, showBounds: false, showHull: false, showNormals: false, orthographic: false,
  topColor: null, bottomColor: null,
});

const surfaceModes = [
  { id: 'textured', label: 'Textured', hint: 'Show the model’s original materials.' },
  { id: 'solid', label: 'Solid', hint: 'Shade geometry without textures.' },
  { id: 'wireframe', label: 'Wireframe', hint: 'Show triangle edges without filled surfaces.' },
  { id: 'uv', label: 'Texture & UV', hint: 'Inspect the selected texture and its UV coordinates.' },
];
const effectiveMode = computed(() => {
  const mode = settings.mode;
  if (model.value && !hasGeometry.value && hasTextures.value) return 'uv';
  if (!hasTextures.value && (mode === 'textured' || mode === 'uv')) return 'solid';
  return mode;
});
const modeLabel = computed(() => surfaceModes.find(mode => mode.id === effectiveMode.value)?.label ?? '');
const cameraPresets = [
  ['iso', '3D'], ['front', 'Front'], ['left', 'Left'], ['top', 'Top'],
  ['back', 'Back'], ['right', 'Right'], ['bottom', 'Bottom'],
];
const frameText = computed(() => Number(frame.value).toFixed(2));
const fullPrecision = (vec) => vec ? Array.from(vec, (v) => Number(v).toPrecision(9)).join(', ') : '—';
const boundsSize = (small, big) => {
  if (!small || !big) return '—';
  const size = Array.from(big, (value, axis) => value - small[axis]);
  const scale = Number(millimetresPerUnit.value);
  const local = size.map(v => v.toFixed(3)).join(' × ') + ' units';
  return Number.isFinite(scale) && scale > 0
    ? local + ' / ' + size.map(v => (v * scale).toFixed(3)).join(' × ') + ' mm'
    : local;
};
const localTime = computed(() => canPlay.value ? (frame.value / current.value.fps).toFixed(3) : '—');
const modelStats = computed(() => model.value ? [
  ['Bones', model.value.bones.length], ['Sequences', model.value.sequences.length],
  ['Body parts', model.value.bodyParts.length], ['Textures', model.value.textures.length],
  ['Skin families', model.value.skinFamilies.length], ['Hitboxes', model.value.hitboxes.length],
  ['Attachments', model.value.attachments.length],
] : []);
const labels = {
  showGrid: 'Grid', showAxes: 'Axes', showBones: 'Bones', showHitboxes: 'Hitboxes',
  showAttachments: 'Attachments', showBounds: 'Clipping bounds', showHull: 'Movement hull', showNormals: 'Normals',
  orthographic: 'Orthographic (orbit)',
};
let renderer, raf, previous;
const playingAudio = new Set();
const soundEvents = new Set([1004, 1008, 5004]);
let loadId = 0;
let nextDocumentId = 0;
const maxFile = 64 * 1024 * 1024;
const maxTotal = 128 * 1024 * 1024;
const maxRetained = 192 * 1024 * 1024;

function getMagic(bytes) {
  return String.fromCharCode(...bytes.subarray(0, 4));
}
const baseFileName = (name) => String(name || '').split(/[\\/]/).at(-1);
const fileKey = (name) => baseFileName(name).toLowerCase();
const modelStem = (name) => baseFileName(name).replace(/\.mdl$/i, '');
function documentStems(doc) {
  return [...new Set([modelStem(doc.name), modelStem(doc.model.name)].filter(Boolean))];
}
function readMdlCount(bytes, offset) {
  return bytes.length < offset + 4 ? 0
    : new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getInt32(offset, true);
}
function textureOnlyBytes(bytes, fileSize = bytes.length) {
  return bytes.length >= 244 && getMagic(bytes) === 'IDST' && readMdlCount(bytes, 4) === 10
    && readMdlCount(bytes, 72) >= 244 && readMdlCount(bytes, 72) <= fileSize
    && readMdlCount(bytes, 180) > 0 && readMdlCount(bytes, 140) === 0
    && readMdlCount(bytes, 164) === 0 && readMdlCount(bytes, 204) === 0;
}
function sceneHasGeometry(scene) {
  return Boolean(scene?.bodyParts.some(part => part.models.some(variant => variant.meshes.some(mesh => mesh.triangles > 0))));
}
function companionCandidates(doc) {
  const candidates = new Map();
  if (!doc) return candidates;
  const stems = documentStems(doc);
  const primary = stems[0] || 'model';
  if (sceneHasGeometry(doc.model) && !doc.model.textures.length) {
    for (const stem of stems) candidates.set(fileKey(stem + 'T.mdl'), {
      slot: 'textures', expected: primary + 'T.mdl', format: 'IDST',
    });
  }
  for (const clip of doc.model.sequences) {
    if (clip.available || !clip.group) continue;
    const suffix = String(clip.group).padStart(2, '0') + '.mdl';
    const named = baseFileName(doc.model.sequenceGroups[clip.group]?.filename);
    const companion = { slot: 'animation-' + clip.group, expected: named || primary + suffix, format: 'IDSQ' };
    for (const name of [named, ...stems.map(stem => stem + suffix)].filter(Boolean)) {
      candidates.set(fileKey(name), companion);
    }
  }
  return candidates;
}

function folderKey(path) {
  return path.slice(0, path.lastIndexOf('/') + 1);
}
function parseDocument(bytes, name, buffers) {
  // The parser already counts the main file and expects a single basename namespace.
  const companions = new Map([...buffers].filter(([key]) => fileKey(key) !== fileKey(name)));
  return parseStudioModel(bytes, { name, companions });
}
function packInfo(items) {
  const folders = new Map(), paths = new Set();
  for (const item of items) {
    const path = item.path ?? item.name;
    const folder = folderKey(path);
    const key = folder + fileKey(item.name);
    if (paths.has(key)) throw Error('There are duplicate model paths in this selection: ' + path + '.');
    paths.add(key);
    if (!folders.has(folder)) folders.set(folder, { mains: [], textures: [], animations: [] });
    const pack = folders.get(folder);
    const magic = getMagic(item.bytes);
    if (magic === 'IDSQ') pack.animations.push(item);
    else if (magic === 'IDST') (textureOnlyBytes(item.bytes) ? pack.textures : pack.mains).push(item);
  }
  return [...folders.values()].flatMap(({ mains, textures, animations }) =>
    (mains.length ? mains : textures).map(item => ({
      ...item,
      buffers: new Map([
        ...[...textures, ...animations].map(file => [file.name, file.bytes]),
        [item.name, item.bytes],
      ]),
    })),
  );
}

function addDocuments(items) {
  const pick = packInfo(items);
  const known = new Set(documents.value.flatMap(doc => [...doc.buffers.values()]));
  for (const item of items) known.add(item.bytes);
  const total = [...known].reduce((sum,data)=>sum+data.length,0);
  if (total > maxRetained) throw Error('The model tabs exceed 192 MiB of source files. Close a model before opening another.');
  if (!pick.length) throw Error('No main Studio model was found. Select a GoldSrc IDST .mdl with its companion files.');
  const failed = [];
  const parsed = [];
  for (const { name, path = name, bytes, buffers, file } of pick) {
    try {
      parsed.push(markRaw({ id: ++nextDocumentId, name, path, bytes, buffers, localFile: file, undo: [], redo: [], model: parseDocument(bytes, name, buffers) }));
    } catch (reason) { failed.push(path + ': ' + (reason?.message ?? reason)); }
  }
  if (!parsed.length) throw Error(failed.join(' · '));
  active.value = documents.value.length;
  documents.value = [...documents.value, ...parsed];
  status.value = 'Opened ' + parsed.length + (parsed.length === 1 ? ' model.' : ' models.');
  error.value = failed.join(' · ');
}

async function readModelFiles(files, retainLocalFiles) {
  const accepted = Array.from(files ?? []).filter(file => /\.mdl$/i.test(file.name));
  if (!accepted.length) throw Error('Select one or more .mdl files.');
  if (accepted.length > 128 || accepted.some(file => file.size > maxFile)
     || accepted.reduce((sum, file) => sum + file.size, 0) > maxTotal)
    throw Error('Select a smaller set: up to 128 files, 64 MiB per file, 128 MiB at a time.');
  return await Promise.all(accepted.map(async file => ({ file: retainLocalFiles ? file : undefined, name: file.name, path: modelFilePath(file), bytes: new Uint8Array(await file.arrayBuffer()) })));
}
function buildFolderIndex(files) {
  if ((files?.length ?? 0)>MODEL_FOLDER_LIMITS.entries) throw Error('This directory is too large to browse. Open a smaller models folder.');
  const entries = [], paths = new Map(), directories = new Map();
  function directory(path) {
    if (!directories.has(path)) {
      directories.set(path,{children:[],files:[]});
      if (path) {
        const parts=path.split('/'), name=parts.pop();
        directory(parts.join('/')).children.push({path,name,directory:true});
      }
    }
    return directories.get(path);
  }
  for (const file of files ?? []) {
    if (!/\.mdl$/i.test(file.name)) continue;
    const path = modelFilePath(file);
    if (!safeModelFolderPath(path) || path.split('/').at(-1)!==file.name) continue;
    if (entries.length>=MODEL_FOLDER_LIMITS.models) throw Error('More than 8,192 MDL files found. Open a smaller model folder.');
    const entry = { file, path, key:path.toLowerCase(), name:file.name };
    entries.push(entry);
    const lookup = folderKey(path) + fileKey(file.name);
    paths.set(lookup, paths.has(lookup) ? null : entry);
  }
  if (!entries.length) throw Error('No .mdl files found in this folder.');
  const collator = new Intl.Collator(undefined, { numeric: true });
  entries.sort((a,b) => collator.compare(a.path,b.path));
  for (const entry of entries) directory(folderKey(entry.path).slice(0,-1)).files.push(entry);
  const root=directories.get('');
  const start=root.children.length===1 && !root.files.length ? root.children[0].path : '';
  return { entries, paths, directories, name:start || 'Model folders', start };
}
function installFolder(files) {
  const index = buildFolderIndex(files);
  folderIndex.value = index;
  navigateFolder(index.start);
  status.value = 'Choose a model from the folder.';
  emit('folder-indexed',index.entries.map(entry=>entry.file));
}
function indexFolder(event) {
  error.value = '';
  try { installFolder(event.target.files); }
  catch (reason) { error.value=reason?.message??String(reason); }
  event.target.value = '';
}
async function openDroppedFolder(entries) {
  if (busy.value) return;
  busy.value = true; error.value = '';
  try { installFolder(await collectDroppedModels(entries)); }
  catch (reason) { error.value=reason?.message??String(reason); }
  finally { busy.value=false; }
}
function findOpenLocalFile(file) {
  return file ? documents.value.findIndex(doc => doc.localFile === file || doc.folderEntry?.file === file) : -1;
}
function getOpenDocumentStatus(file) {
  if (busy.value) return null;
  const entry = documents.value[findOpenLocalFile(file)];
  return entry ? (entry.revision ? 'edited' : 'open') : null;
}
function activateOpenLocalFile(file) {
  if (busy.value) return false;
  const existing = findOpenLocalFile(file);
  if (existing < 0) return false;
  active.value = existing;
  error.value = '';
  return true;
}
async function openFolderAsset(file, siblings) {
  if (busy.value) return;
  const entry=folderIndex.value?.entries.find(entry=>entry.file===file);
  if (entry) return openFolderEntry(entry);
  try {
    const index=buildFolderIndex(siblings);
    const match=index.entries.find(entry=>entry.file===file);
    if (match) await openFolderEntry(match,index);
  } catch (reason) { error.value=reason?.message??String(reason); }
}
async function openFolderEntry(entry,index=folderIndex.value) {
  if (busy.value) return;
  if (activateOpenLocalFile(entry.file)) return;
  const request = ++loadId;
  busy.value = true;
  error.value = '';
  try {
    let count = 0;
    async function read(file) {
      if (file.size > maxFile || count + file.size > maxTotal) {
        throw Error('This model and its companions allow up to 64 MiB per file and 128 MiB combined. Other files in the folder do not count.');
      }
      count += file.size;
      return new Uint8Array(await file.arrayBuffer());
    }
    const { file, path } = entry;
    const name = file.name;
    const bytes = await read(file);
    if (getMagic(bytes) === 'IDSQ') throw Error('This file is an animation companion. Open its main model instead.');
    const buffers = new Map([[name, bytes]]);
    const doc = { name, path, bytes, buffers, model: parseDocument(bytes, name, buffers) };
    const slots = new Set(), warnings = [];
    for (const [key, wanted] of companionCandidates(doc)) {
      if (slots.has(wanted.slot)) continue;
      const lookup = folderKey(path) + key;
      if (!index.paths.has(lookup)) continue;
      const match = index.paths.get(lookup);
      if (match === null) { warnings.push('Ambiguous companion: ' + wanted.expected); continue; }
      if (match === entry) continue;
      // Inspect a small header before spending the memory budget on a sidecar.
      const header = new Uint8Array(await match.file.slice(0, 244).arrayBuffer());
      const type = getMagic(header);
      if (type !== wanted.format || readMdlCount(header, 4) !== 10
        || (type === 'IDST' && !textureOnlyBytes(header, match.file.size))) continue;
      const data = await read(match.file);
      const next = new Map(buffers).set(match.file.name, data);
      try {
        const upgraded = parseDocument(bytes, name, next);
        if (wanted.slot === 'textures' ? !upgraded.textures.length
          : upgraded.sequences.some(clip => !clip.available && 'animation-' + clip.group === wanted.slot)) {
          throw Error('Could not link companion.');
        }
        buffers.set(match.file.name, data);
        doc.model = upgraded;
        slots.add(wanted.slot);
      } catch {
        warnings.push('Could not link ' + match.file.name + '.');
      }
    }
    if (request !== loadId) return;
    const known = new Set(documents.value.flatMap(open => [...open.buffers.values()]));
    for (const data of buffers.values()) known.add(data);
    if ([...known].reduce((sum, data) => sum + data.length, 0) > maxRetained) {
      throw Error('The model tabs exceed 192 MiB of source files. Close a model before opening another.');
    }
    active.value = documents.value.length;
    documents.value = [...documents.value, markRaw({ ...doc, folderEntry: entry, id: ++nextDocumentId, undo: [], redo: [] })];
    status.value = 'Opened 1 model.';
    error.value = warnings.join(' · ');
  } catch (reason) {
    if (request === loadId) error.value = reason?.message ?? String(reason);
  } finally { if (request === loadId) busy.value = false; }
}

function companionMatches(item, candidate) {
  return Boolean(candidate && getMagic(item.bytes) === candidate.format
    && (candidate.format !== 'IDST' || textureOnlyBytes(item.bytes)));
}
function attachCompanionFiles(doc, data, candidates) {
  const index = documents.value.indexOf(doc);
  if (index < 0) return; // Target model closed or replaced while files were read.
  const appended = new Map(), slots = new Set(), skipped = [];
  for (const item of data) {
    const wanted = candidates.get(fileKey(item.name));
    if (!wanted) { skipped.push(item.name); continue; }
    if (!companionMatches(item, wanted)) throw Error(item.name + ' is not a valid ' + wanted.format + ' companion.');
    if (slots.has(wanted.slot)) throw Error('Select just one file for ' + wanted.expected + '.');
    slots.add(wanted.slot);
    appended.set(item.name, item.bytes);
  }
  if (!appended.size) {
    const expected = [...new Set([...candidates.values()].map(item => item.expected))];
    throw Error('This model is waiting for ' + expected.join(', ') + '.');
  }
  const replacedKeys = new Set([...appended.keys()].map(fileKey));
  const combine = (original) => new Map([
    ...[...original].filter(([name]) => !replacedKeys.has(fileKey(name))), ...appended,
  ]);
  const buffers = combine(doc.buffers);
  const retained = new Set(documents.value.flatMap(entry => [...(entry === doc ? buffers : entry.buffers).values()]));
  if ([...retained].reduce((sum, bytes) => sum + bytes.length, 0) > maxRetained) {
    throw Error('The model tabs exceed 192 MiB of source files. Close a model before adding more.');
  }
  const upgraded = parseDocument(doc.bytes, doc.name, buffers);
  if ((slots.has('textures') && !upgraded.textures.length) || upgraded.sequences.some(clip => !clip.available && slots.has('animation-' + clip.group))) {
    throw Error('Could not link the selected companion to ' + doc.name + '. Check its file name and Studio version.');
  }
  const withCompanion = snapshot => ({ ...snapshot, buffers: combine(snapshot.buffers) });
  const list = [...documents.value];
  list[index] = markRaw({ ...doc, buffers, model: upgraded, undo: doc.undo.map(withCompanion), redo: doc.redo.map(withCompanion) });
  documents.value = list;
  const count = appended.size;
  status.value = 'Added ' + count + (count === 1 ? ' companion to ' : ' companions to ') + doc.name + '.';
  error.value = skipped.length ? 'Skipped unrelated files: ' + skipped.join(', ') + '.' : '';
}
async function openFiles(files, companionsOnly = false, retainLocalFiles = true) {
  const request = ++loadId;
  const doc = activeDoc.value;
  const candidates = companionCandidates(doc);
  busy.value = true;
  error.value = '';
  try {
    const data = await readModelFiles(files, retainLocalFiles);
    if (request !== loadId) return;
    if (companionsOnly) {
      if (!doc || !candidates.size) throw Error('Open a model that needs a companion first.');
      attachCompanionFiles(doc, data, candidates);
    } else if (doc && candidates.size && data.every(item => (!folderKey(item.path) || folderKey(item.path) === folderKey(doc.path))
      && companionMatches(item, candidates.get(fileKey(item.name))))) {
      // The global Asset Studio picker and drops can also supply just sidecars.
      attachCompanionFiles(doc, data, candidates);
    } else {
      addDocuments(data);
    }
  } catch (reason) {
    if (request === loadId) error.value = reason?.message ?? String(reason);
  } finally { if (request === loadId) busy.value = false; }
}
const modelExamples = [
  { id:'marine', label:'Half-Life marine', hint:'34 textures · 2 skins · 82 sequences · 3 attachments',
    paths:['models/hgrunt.mdl','models/hgruntt.mdl','models/hgrunt01.mdl','models/hgrunt02.mdl','models/hgrunt03.mdl'] },
  { id:'gign', label:'Counter-Strike GIGN', hint:'111 sequences · interchangeable bodygroup · 2 hand attachments',
    paths:['models/player/gign/gign.mdl'] },
  { id:'nihilanth', label:'Nihilanth', hint:'12 textures · 21 sequences · 4 attachments',
    paths:['models/nihilanth.mdl'] },
];
const exampleBusy=ref(false);
let exampleRequest=null;
async function openModelExample(example) {
  if (exampleBusy.value || busy.value) return;
  const controller=new AbortController();
  exampleRequest=controller;
  exampleBusy.value=true;
  error.value='';
  try {
    const manifest=await loadStockManifest(controller.signal);
    if (!manifest || example.paths.some(path=>!Object.hasOwn(manifest.files,path))) {
      throw Error('This stock example is unavailable. The built-in survey robot still works offline.');
    }
    const result=[];
    for (const path of example.paths) {
      const bytes=await readStockAsset(manifest,path,controller.signal);
      if (!bytes) throw Error('A companion of this stock model is missing from the catalog.');
      result.push(new File([bytes],path.split('/').at(-1),{type:'application/octet-stream'}));
    }
    if (!controller.signal.aborted) await openFiles(result, false, false);
  } catch (reason) { if (!controller.signal.aborted) error.value=reason?.message??String(reason); }
  finally { if (exampleRequest===controller) { exampleRequest=null;exampleBusy.value=false; } }
}
function openDemo() {
  error.value = '';
  try { addDocuments([{ name: 'studio-survey-robot.mdl', bytes: createStudioDemo() }]); }
  catch (reason) { error.value = reason?.message ?? String(reason); }
}
function replaceDocument(snapshot, undo, redo) {
  const currentDoc = activeDoc.value;
  const { bytes, buffers, revision } = snapshot;
  const updated = parseDocument(bytes, currentDoc.name, buffers);
  const list = [...documents.value];
  list[active.value] = markRaw({...currentDoc,bytes,buffers,revision,model:updated,undo,redo});
  documents.value = list;
}
const takeSnapshot = (entry) => ({bytes:entry.bytes,buffers:entry.buffers,revision:entry.revision ?? 0});
let nextRevision = 0;
function changeBytes(bytes, companion) {
  const doc = activeDoc.value;
  if (!doc) return;
  const buffers = new Map(doc.buffers);
  const old = takeSnapshot(doc);
  try {
    if (companion && !textureName.value) throw Error('Texture companion is unavailable.');
    buffers.set(companion ? textureName.value : doc.name, bytes);
    const capacity = Math.min(7, Math.floor(maxFile / Math.max(1,bytes.length)) - 1);
    const undo = capacity > 0 ? doc.undo.slice(-capacity) : [];
    replaceDocument({bytes:companion ? doc.bytes : bytes,buffers,revision:++nextRevision}, [...undo,old], []);
    status.value = 'Changes applied to a local copy.';
  } catch (reason) { error.value = reason?.message ?? String(reason); }
}
function undoOrRedo(redo) {
  const doc = activeDoc.value;
  const source = redo ? doc?.redo : doc?.undo;
  if (!source?.length) return;
  try {
    const currentSnapshot = takeSnapshot(doc);
    replaceDocument(source.at(-1), redo ? [...doc.undo,currentSnapshot] : source.slice(0,-1),
      redo ? source.slice(0,-1) : [...doc.redo,currentSnapshot]);
  } catch (reason) { error.value = reason?.message ?? String(reason); }
}
function downloadWorkingFile(bytes,name,type = 'application/octet-stream') {
  const doc = activeDoc.value;
  if (!doc) return;
  saveUrl(new Blob([bytes || doc.bytes],{type}), name || (bytes ? textureName.value : doc.name) || 'model.mdl');
}
function handleInput(event, companionsOnly = false) {
  void openFiles(event.target.files, companionsOnly);
  event.target.value = '';
}
function studioDocument(){return model.value?{name:filename.value,file:activeDoc.value?.localFile??activeDoc.value?.folderEntry?.file,stage:editorOpen.value?'edit':'inspect'}:null}
function closeStudioDocument(file){const index=documents.value.findIndex(doc=>doc.localFile===file||doc.folderEntry?.file===file);if(index>=0)closeModel(index,true)}
function studioInspect(){if(editDetails.value)editDetails.value.open=false}
function openStudioMenu(event){if(!model.value||!contextMenu.value)return false;const el=event.currentTarget;if(!(el instanceof HTMLElement))return false;const anchor=event.target instanceof HTMLElement?event.target:el;const box=anchor.getBoundingClientRect();event.preventDefault();event.stopPropagation();contextMenu.value.openAt(event.type==='contextmenu'?event.clientX:box.left,event.type==='contextmenu'?event.clientY:box.top,anchor);return true}
function studioCommands(){if(!model.value)return [];return [
  {id:'model:fit',label:'Fit model',group:'View',disabled:effectiveMode.value==='uv',run:()=>applyPreset('fit')},
  ...surfaceModes.map(({id,label})=>({id:'model:'+id,label,group:'Surface',disabled:surfaceDisabled(id),run:()=>selectSurface(id)})),
  ...Object.entries(labels).filter(([id])=>id!=='orthographic').map(([id,label])=>({id:'model:overlay:'+id,label,group:'Overlays',checked:settings[id],disabled:effectiveMode.value==='uv',run:()=>{settings[id]=!settings[id]}})),
  {id:'model:edit',label:'Edit model',group:'Edit',stage:'edit',run:async()=>{switchInspector('details');await nextTick();if(editDetails.value)editDetails.value.open=true}},
  {id:'model:measure',label:'Measure model',group:'View',disabled:effectiveMode.value==='uv',run:toggleMeasurement},
  {id:'model:png',label:'Export model screenshot',group:'Export',stage:'export',run:screenshot},
  {id:'model:texture',label:'Export texture PNG',group:'Export',stage:'export',disabled:!hasTextures.value,run:exportTexture},
  {id:'model:source',label:'Export SMD sources',group:'Export',stage:'export',disabled:!hasGeometry.value||!!missingTexture.value,run:()=>exportSourceBundle(false)},
  {id:'model:gif',label:'Export animation GIF',group:'Export',stage:'export',disabled:!canPlay.value||effectiveMode.value==='uv',run:exportGif},
]}
defineExpose({ openFiles, openFolderAsset, openDroppedFolder, getOpenDocumentStatus, activateOpenLocalFile,studioDocument,studioCommands,closeStudioDocument,studioInspect,openStudioMenu });
function handleDrop(event) {
  dragging.value = false;
  const directory=droppedModelDirectory(event.dataTransfer);
  if (directory) void openDroppedFolder(directory);
  else void openFiles(event.dataTransfer?.files);
}
function focusModelTab(id) {
  nextTick(() => {
    if (id == null) (folderToggle.value ?? initialOpenButton.value)?.focus();
    else tablist.value?.querySelector('#studio-model-tab-' + id)?.focus();
  });
}
function closeModel(index, moveFocus = false) {
  const closing = documents.value[index];
  if (!closing) return;
  if (closing.revision && !window.confirm('Close this edited model tab? Download a model copy first to keep its changes.')) return;
  const previous = active.value;
  const next = documents.value.filter((unused, i) => i !== index);
  active.value = Math.max(0, Math.min(previous - Number(index < previous), next.length - 1));
  documents.value = next;
  if (!next.length) status.value = 'Open a Studio model or select its folder.';
  if (moveFocus) focusModelTab(next[active.value]?.id);
}
function modelTabKey(event, index) {
  const count = documents.value.length;
  let next;
  if (event.key === 'Home') next = 0;
  else if (event.key === 'End') next = count - 1;
  else if (event.key === 'ArrowRight') next = (index + 1) % count;
  else if (event.key === 'ArrowLeft') next = (index + count - 1) % count;
  else if (event.key === 'Delete') {
    event.preventDefault();
    closeModel(index, true);
    return;
  } else return;
  event.preventDefault();
  active.value = next;
  focusModelTab(documents.value[next].id);
}
function drawPose() {
  if (!model.value || !renderer) return;
  try {
    const pose = sampleStudioPose(model.value, {
      sequence: current.value?.available ? sequence.value : -1,
      frame: frame.value, blend: [...blends], controllers: [...controllers.value], mouth: mouth.value,
    });
    renderer.setPose(pose);
  } catch (reason) {
    playing.value = false;
    error.value = reason?.message ?? String(reason);
  }
}
function selectSequence(index, { newModel = false } = {}) {
  if (!newModel && index === sequence.value) return;
  for (const entry of playingAudio) stopEventSound(entry);
  sequence.value = index;
  frame.value = 0;
  previous = null;
  if (newModel) playing.value = false;
  // A bind pose or missing companion has no frames. Keep the user's playback
  // intent through it so the next playable sequence resumes without another click.
  else if (playing.value && canPlay.value) dispatchSoundEvents(0,0,true);
}
function step(amount) {
  playing.value = false;
  frame.value = Math.min(endFrame.value, Math.max(0, Math.round(frame.value) + amount));
}
function loadEventSounds(event) {
  const files = Array.from(event.target.files ?? []);
  event.target.value = '';
  if (files.length > 128 || files.reduce((total,file)=> total+file.size,0) > 64*1024*1024) {
    soundNotice.value = 'Select up to 128 sound files and 64 MiB total.';
    return;
  }
  const sounds = new Map();
  for (const file of files) {
    sounds.set(file.name.toLowerCase(),file);
    if (file.webkitRelativePath) {
      const parts = file.webkitRelativePath.toLowerCase().split('/');
      const soundRoot = parts.indexOf('sound');
      if (soundRoot >= 0) sounds.set(parts.slice(soundRoot+1).join('/'),file);
    }
  }
  eventSounds.value = sounds;
  soundNotice.value = 'Selected ' + files.length + ' local audio files.';
}
function stopEventSound(entry) {
  if (!playingAudio.delete(entry)) return;
  entry.audio.pause();
  URL.revokeObjectURL(entry.url);
}
function dispatchSoundEvents(from,to,includeStart=false) {
  if (!playEventSounds.value || !eventSounds.value.size) return;
  for (const evt of current.value?.events ?? []) {
    if (!soundEvents.has(evt.event) || (includeStart ? evt.frame < from : evt.frame <= from) || evt.frame > to) continue;
    const path = evt.options?.trim().toLowerCase().replaceAll(String.fromCharCode(92),'/').replace(/^sound\//,'');
    if (!path) continue;
    const file = eventSounds.value.get(path) ?? eventSounds.value.get(path.split('/').at(-1));
    if (!file) { soundNotice.value = 'Not selected: ' + path; continue; }
    if (playingAudio.size >= 8) stopEventSound(playingAudio.values().next().value);
    const url = URL.createObjectURL(file);
    const audio = new Audio(url);
    const entry = {url,audio};
    playingAudio.add(entry);
    for(const ev of ['ended','error']) audio.addEventListener(ev,() => stopEventSound(entry),{once:true});
    audio.play().catch(() => { soundNotice.value = 'This browser could not play ' + file.name; stopEventSound(entry); });
  }
}
function animate(now) {
  const elapsed = previous == null ? 0 : Math.min(0.1, (now - previous) / 1000);
  previous = now;
  if (playing.value && canPlay.value) {
    const before = frame.value;
    const next = before + elapsed * current.value.fps * Number(speed.value);
    if (next >= endFrame.value) {
      dispatchSoundEvents(before, endFrame.value);
      frame.value = loop.value ? next % endFrame.value : endFrame.value;
      if (loop.value) dispatchSoundEvents(0, frame.value, true);
      if (!loop.value) playing.value = false;
    } else { frame.value = next; dispatchSoundEvents(before, next); }
  }
  raf = requestAnimationFrame(animate);
}
function togglePlay() {
  if (!canPlay.value) return;
  if (!playing.value && frame.value >= endFrame.value) frame.value = 0;
  playing.value = !playing.value;
  if (playing.value && frame.value === 0) dispatchSoundEvents(0,0,true);
  if (!playing.value) for (const entry of playingAudio) stopEventSound(entry);
}
function saveUrl(blob, name) {
  const a = document.createElement('a');
  const url = URL.createObjectURL(blob);
  a.href = url; a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function exportTexture() {
  const texture = model.value?.textures[settings.texture];
  if (!texture) return;
  const image = document.createElement('canvas');
  image.width = texture.width; image.height = texture.height;
  const context = image.getContext('2d');
  if (!context) { error.value = 'Could not open a 2D context for export.'; return; }
  const pixels = studioTextureRgba(texture, { topColor: Number.isFinite(settings.topColor) ? settings.topColor : undefined, bottomColor: Number.isFinite(settings.bottomColor) ? settings.bottomColor : undefined });
  context.putImageData(new ImageData(new Uint8ClampedArray(pixels), texture.width, texture.height), 0, 0);
  image.toBlob(blob => { if (blob) saveUrl(blob, texture.name.replace(/\.[^.]*$/, '') + '.png'); }, 'image/png');
}
function exportSourceBundle(withSequence=false) {
  if (!model.value) return;
  try {
    const activeModel = model.value;
    if (!hasGeometry.value || missingTexture.value) throw Error('Open the complete model and its textures before exporting sources.');
    const geometry = {skin:settings.skin,bodygroups:[...settings.bodygroups]};
    const pose = {blend:[...blends],controllers:[...controllers.value],mouth:mouth.value};
    const qc = studioSmdStarterQc(activeModel,{name:filename.value,sequenceIndices:withSequence && sequence.value>=0 ? [sequence.value] : []});
    const files = [
      {name:qc.referenceFile,source:exportStudioReferenceSmd(activeModel,geometry)},
      {name:qc.modelFile.replace(/\.mdl$/i,'.qc'),source:qc.qc},
    ];
    for (const material of studioSmdMaterials(activeModel,geometry)) {
      const t=activeModel.textures[material.textureIndex];
      if (!t) throw Error('Open the texture companion before exporting sources.');
      files.push({name:material.name,source:encodeIndexedBmp({width:t.width,height:t.height,pixels:t.pixels,palette:t.palette})});
    }
    for (const clip of qc.sequences) files.push({name:clip.file,source:exportStudioSequenceSmd(activeModel,clip.index,pose)});
    saveUrl(new Blob([createStudioSourceZip(files)],{type:'application/zip'}),qc.modelFile.replace(/\.mdl$/i,'-sources.zip'));
  } catch (reason) { error.value=reason?.message ?? String(reason); }
}
async function screenshot() {
  try {
    const blob = await renderer?.captureClean({ background:rgbaBackground.value });
    if (blob) saveUrl(blob, (activeDoc.value?.name ?? 'model').replace(/\.mdl$/i, '') + '-preview.png');
  } catch (reason) { error.value = reason?.message ?? String(reason); }
}
async function exportGif() {
  if (!renderer || !model.value || !canPlay.value || effectiveMode.value==='uv' || exportController) return;
  const source=model.value, clip=sequence.value, fps=current.value.fps, last=endFrame.value;
  const name=(activeDoc.value?.name ?? 'model').replace(/\.mdl$/i,'');
  const poseSettings={sequence:clip,blend:[...blends],controllers:[...controllers.value],mouth:mouth.value};
  const background=rgbaBackground.value;
  const controller=new AbortController();
  exportController=controller;
  playing.value=false;
  for (const entry of playingAudio) stopEventSound(entry);
  optionsOpen.value=false;
  contextMenu.value?.close();
  exportProgress.value=0;
  try {
    const blob=await exportModelAnimationGif(renderer,{
      endFrame:last,sourceFps:fps,speed:Number(speed.value),
      samplePose:frame=>sampleStudioPose(source,{...poseSettings,frame}),
      background,signal:controller.signal,
      onProgress:(done,total)=>{exportProgress.value=done/total;},
    });
    if (!controller.signal.aborted) saveUrl(blob,name+'-animation.gif');
  } catch (reason) {
    if (!controller.signal.aborted) error.value=reason?.message??String(reason);
  } finally {
    exportController=undefined;
    exportProgress.value=null;
  }
}

function toggleMeasurement() {
  measure.value = !measure.value;
  clearMeasure();
  optionsOpen.value = false;
}
watch(() => props.active, (isActive) => { if (!isActive) { contextMenu.value?.close(); exampleRequest?.abort(); } });
function onViewportDisplay(next) {
  displayMode.value = next;
  optionsOpen.value = false;
  contextMenu.value?.close();
  cancelAnimationExport();
  updateWorkspaceBounds();
}
function clearMeasure() {
  measurePoints.value = [];
  renderer?.setMeasurement([]);
}
watch(() => [settings.skin, ...settings.bodygroups], () => { pickedTextureIndex.value = null; });
function pickPoint(hit, event) {
  if (!measure.value) {
    pickedTextureIndex.value = model.value?.textures[hit?.texture] ? hit.texture : null;
    return;
  }
  if (snapVertex.value) hit = renderer?.pickAt(event.clientX,event.clientY,{snap:'vertex'});
  if (!hit) return;
  playing.value = false;
  measurePoints.value = measurePoints.value.length === 1 ? [...measurePoints.value,hit.point] : [hit.point];
  renderer?.setMeasurement(measurePoints.value);
}
let textureDraft = null;
let overriddenTexture = null;
function refreshTextureDraft() {
  if (!renderer) return;
  if (overriddenTexture !== null && overriddenTexture !== textureDraft?.index) {
    renderer.setTextureOverride(overriddenTexture,null);
    overriddenTexture = null;
  }
  const source=model.value?.textures[textureDraft?.index];
  if (!textureDraft || !source) return;
  const image=textureDraft.image;
  const rgba=studioTextureRgba({...source,...image},{
    topColor:Number.isFinite(settings.topColor)?settings.topColor:null,
    bottomColor:Number.isFinite(settings.bottomColor)?settings.bottomColor:null,
  });
  if (renderer.setTextureOverride(textureDraft.index,rgba,{width:image.width,height:image.height})) overriddenTexture=textureDraft.index;
}
function updateTextureDraft(draft){textureDraft=draft;refreshTextureDraft();}
watch(()=>[settings.topColor,settings.bottomColor],refreshTextureDraft);
async function openTextureEditor() {
  inspectorView.value='details';
  await nextTick();
  if (editDetails.value) editDetails.value.open=true;
  editorOpen.value=true;
  editPanel.value?.openTexture(settings.texture);
}
function updateSettings() {
  renderer?.setSettings({
    ...settings, mode: effectiveMode.value, background:rgbaBackground.value,
    projection: settings.orthographic ? 'orthographic' : 'perspective',
    bodygroups: [...settings.bodygroups],
    topColor: Number.isFinite(settings.topColor) ? settings.topColor : null,
    bottomColor: Number.isFinite(settings.bottomColor) ? settings.bottomColor : null,
  });
}
function applyPreset(preset) {
  if (!model.value || effectiveMode.value === 'uv') return;
  settings.camera = 'orbit';
  updateSettings();
  if (preset === 'fit') renderer?.resetCamera();
  else renderer?.setCameraPreset(preset);
}
function selectSurface(mode) {
  settings.mode = mode;
  if (mode === 'uv') { pickedTextureIndex.value = null; measure.value = false; clearMeasure(); }
}
function surfaceDisabled(mode) {
  if (!model.value) return true;
  if (mode === 'uv') return !hasTextures.value;
  if (!hasGeometry.value) return true;
  return mode === 'textured' && !hasTextures.value;
}
watch(activeDoc, (doc, old) => {
  pickedTextureIndex.value = null;
  contextMenu.value?.close();
  cancelAnimationExport();
  if (doc?.id !== old?.id) updateHitboxSelection(null);
  const value = doc?.model ?? null;
  const preserve = Boolean(doc && doc.id === old?.id);
  clearMeasure();
  if (preserve) {
    settings.bodygroups = value.bodyParts.map((part, i) => Math.min(settings.bodygroups[i] ?? 0, Math.max(0, part.models.length - 1)));
    settings.skin = Math.min(settings.skin, Math.max(0, value.skinFamilies.length - 1));
    settings.texture = Math.min(settings.texture, Math.max(0, value.textures.length - 1));
    frame.value = Math.min(frame.value, endFrame.value);
  } else {
    settings.bodygroups = value?.bodyParts.map(() => 0) ?? [];
    settings.skin = 0;
    settings.texture = 0;
    controllers.value = [];
    for (const control of value?.boneControllers ?? []) {
      if (control.index >= 0 && control.index < 4) controllers.value[control.index] = Math.min(1, Math.max(0, (control.rest ?? 0) / 255));
    }
    mouth.value = 0;
    selectSequence(value?.sequences.findIndex(clip => clip.available) ?? -1, { newModel:true });
  }
  try {
    textureDraft=null;overriddenTexture=null;
    renderer?.setScene(value, null, { preserveCamera: preserve, filename: filename.value });
    if (!preserve) renderer?.resetCamera();
    updateSettings();
  } catch (reason) { error.value = reason?.message ?? String(reason); }
  drawPose();
  updateProp();
  renderer?.setHitboxPreview(selectedHitbox.value,draftHitbox.value);
});
watch([settings,effectiveMode,rgbaBackground],updateSettings,{deep:true});
watch([sequence, frame, blends, controllers, mouth], drawPose, { deep: true });
onMounted(async () => {
  restoreWorkspaceSizes();
  window.addEventListener('resize',updateWorkspaceBounds,{passive:true});
  sizeObserver = new ResizeObserver(() => {
    if (sizeFrame) return;
    sizeFrame=requestAnimationFrame(() => { sizeFrame=0;updateWorkspaceBounds(); });
  });
  if(layoutBox.value) sizeObserver.observe(layoutBox.value);
  updateWorkspaceBounds();
  await nextTick();
  try {
    renderer = markRaw(createModelViewport(canvas.value, {
      textureToRgba: studioTextureRgba, onPick: pickPoint,
      onContextMenu: ({x,y}) => contextMenu.value?.openAt(x,y,canvas.value),
      onChange: stats => { viewportStats.value = stats; },
      onHitboxHandles: handles => { hitboxHandles.value = handles; },
      onError: problem => { error.value = problem?.message ?? String(problem); },
    }));
    if (model.value) renderer.setScene(model.value, null, { filename: filename.value });
    updateSettings();
    drawPose();
    updateProp();
  } catch (reason) {
    error.value = reason?.message ?? 'WebGL is not available in this browser.';
  }
  raf = requestAnimationFrame(animate);
});
onBeforeUnmount(() => {
  cancelAnimationExport();
  cancelAnimationFrame(raf);
  clearTimeout(persistTimer);
  sizeObserver?.disconnect();
  if(sizeFrame)cancelAnimationFrame(sizeFrame);
  window.removeEventListener('resize',updateWorkspaceBounds);
  exampleRequest?.abort();
  renderer?.dispose();
  for (const entry of playingAudio) stopEventSound(entry);
});
</script>

<template>
  <section class="mv not-content" aria-labelledby="mv-heading" @dragover.prevent="dragging = true" @dragleave.self="dragging = false" @drop.prevent="handleDrop">
    <h2 id="mv-heading" class="sr-only">Studio model workbench</h2>
    <input ref="picker" hidden type="file" accept=".mdl" multiple @change="handleInput" />
    <input ref="folderPicker" hidden type="file" webkitdirectory multiple data-model-folder-input @change="indexFolder" />
    <input ref="companionPicker" data-model-companions hidden type="file" accept=".mdl" multiple @change="handleInput($event, true)" />
    <GoldSrcStudioEmpty v-if="!model && !folderIndex" icon="models" format="STUDIO MDL / VERSION 10"
      :title="dragging ? 'Drop model files here' : 'Open a GoldSrc model'">
      Select an MDL with its texture and animation files, or open a model folder.
      <template #actions>
        <button ref="initialOpenButton" type="button" class="mv-primary" :disabled="busy" @click="picker.click()">Open MDL files</button>
        <button type="button" :disabled="busy" @click="folderPicker.click()">Open model folder</button>
        <button type="button" class="mv-subtle" :disabled="busy" @click="openDemo">Try the sample model</button>
      </template>
    </GoldSrcStudioEmpty>
    <div v-if="model || folderIndex" class="mv-filebar">
      <span class="mv-file-name"><GoldSrcStudioIcon name="models" /><span class="mv-filename" :title="filename">{{ filename || "Model folder" }}</span></span>
      <div class="mv-toolbar mv-file-actions">
        <button type="button" :disabled="busy" @click="picker.click()">Open MDL files</button>
        <button type="button" :disabled="busy" @click="folderPicker.click()">Open model folder</button>
      </div>
      <details class="mv-file-menu">
        <summary><GoldSrcStudioIcon name="folder" /> Files</summary>
        <div class="mv-file-menu-pop">
          <button type="button" :disabled="busy" @click="$event.currentTarget.closest('details').open=false; picker.click()">Open MDL files</button>
          <button type="button" :disabled="busy" @click="$event.currentTarget.closest('details').open=false; folderPicker.click()">Open model folder</button>
        </div>
      </details>
    </div>
    <details class="mv-examples">
      <summary>Model examples</summary>
      <div class="mv-example-grid" aria-label="Model examples">
        <button type="button" :disabled="busy || exampleBusy" @click="openDemo">
          <strong>Survey robot</strong><small>Built in · 2 skins · 3 sequences · 1 attachment</small>
        </button>
        <button v-for="example in modelExamples" :key="example.id" type="button" :disabled="busy || exampleBusy" @click="openModelExample(example)">
          <strong>{{ example.label }}</strong><small>{{ example.hint }}</small>
        </button>
      </div>
    </details>
    <GoldSrcStudioProgress v-if="busy || exampleBusy" :label="exampleBusy ? 'Loading this model and its companion files…' : 'Reading model files…'" />
    <p v-else-if="model" class="mv-status" :class="{ 'mv-quiet':/^Opened \d+ models?\.$/.test(status) }" role="status">{{ status }}</p>
    <p v-if="error" class="mv-error" role="alert">{{ error }}</p>
    <details v-if="folderIndex" open class="mv-folder">
      <summary ref="folderToggle"><GoldSrcStudioIcon name="folder" /> {{ folderIndex.name }} <span>· {{ folderIndex.entries.length }} MDL files</span></summary>
      <label class="mv-folder-search">Find a model
        <input v-model="folderQuery" type="search" placeholder="Search by name or path" />
      </label>
      <nav class="mv-folder-crumbs" aria-label="Model folder path">
        <button type="button" @click="navigateFolder('')">Folders</button>
        <button v-for="crumb in folderCrumbs" :key="crumb.path" type="button"
          :aria-current="crumb.path===folderDirectory ? 'location' : undefined" @click="navigateFolder(crumb.path)">{{ crumb.name }}</button>
      </nav>
      <p v-if="!visibleFolderEntries.length">No matching model files.</p>
      <ul v-else class="mv-folder-results" aria-label="Model folder files">
        <li v-for="entry in visibleFolderEntries" :key="entry.path">
          <button v-if="entry.directory" type="button" class="mv-folder-go" :title="entry.path" :aria-label="'Open folder '+entry.name"
            @click="navigateFolder(entry.path)"><GoldSrcStudioIcon name="folder" /> {{ entry.name }}</button>
          <button v-else type="button" :disabled="busy" :title="entry.path"
            :aria-current="activeDoc?.folderEntry?.file === entry.file ? 'true' : undefined"
            @click="openFolderEntry(entry)">{{ folderQuery.trim() ? entry.path : entry.name }}</button>
        </li>
      </ul>
      <div v-if="folderMatches.length > folderPageSize" class="mv-folder-pager">
        <button type="button" :disabled="folderPage === 0" @click="folderPage--">Previous</button>
        <span aria-live="polite">{{ folderPage * folderPageSize + 1 }}–{{ Math.min((folderPage + 1) * folderPageSize, folderMatches.length) }} of {{ folderMatches.length }}</span>
        <button type="button" :disabled="(folderPage + 1) * folderPageSize >= folderMatches.length" @click="folderPage++">Next</button>
      </div>
    </details>
    <div v-if="documents.length" ref="tablist" class="mv-model-tabs wb-kit wb-tab-bar" role="tablist" aria-label="Open models">
      <div v-for="(doc, index) in documents" :key="doc.id" role="presentation" class="mv-model-tab wb-tab-group" :data-active="index === active">
        <WorkbenchTab :id="'studio-model-tab-' + doc.id" controls="studio-model-current" :selected="index === active"
          class="mv-model-tab-select wb-tab-in-group wb-file-tab" :aria-label="doc.path" :title="doc.path"
          @click="active = index" @keydown="modelTabKey($event, index)">
          <GoldSrcStudioIcon name="models" />
          <span>{{ doc.name }}<small v-if="duplicatedNames.has(doc.name.toLowerCase()) && doc.path.includes('/')"> · {{ doc.path.split('/').at(-2) }}</small></span>
        </WorkbenchTab>
        <button type="button" class="mv-model-tab-close" :aria-label="'Close ' + doc.path" :title="'Close ' + doc.path"
          @click="closeModel(index, true)"><GoldSrcStudioIcon name="close" /></button>
      </div>
    </div>
    <div v-show="model" id="studio-model-current" ref="layoutBox" class="mv-layout wb-kit" :data-studio-inspector="props.studioInspector" :class="{ 'mv-layout-wide':sideBySide }"
      :style="{ '--mv-inspector-width': inspectorWidth + 'px' }"
      :role="documents.length ? 'tabpanel' : undefined"
      :aria-labelledby="activeDoc ? 'studio-model-tab-' + activeDoc.id : undefined">
      <div class="mv-main">
        <GoldSrcViewportShell label="Model 3D viewport" :active="props.active" :style="viewportSizes" @display-change="onViewportDisplay">
          <template #toolbar>
            <div class="mv-canvas-toolbar" data-model-canvas-toolbar :inert="exportProgress!==null">
              <div class="mv-toolbar mv-modes" role="group" aria-label="Surface modes">
                <div class="mv-segments">
                  <button v-for="mode in surfaceModes" :key="mode.id" type="button" :disabled="surfaceDisabled(mode.id)"
                    :aria-pressed="Boolean(model) && effectiveMode === mode.id" :title="mode.hint"
                    @click="selectSurface(mode.id)">{{ mode.label }}</button>
                </div>
                <label class="mv-compact-render">Mode
                  <select aria-label="Model render mode" :value="effectiveMode" @change="selectSurface($event.target.value)">
                    <option v-for="mode in surfaceModes" :key="mode.id" :value="mode.id" :disabled="surfaceDisabled(mode.id)">{{ mode.label }}</option>
                  </select>
                </label>
                <label v-if="model && (effectiveMode === 'textured' || effectiveMode === 'solid')" class="mv-wire-switch">
                  <input v-model="settings.showWireOverlay" type="checkbox" /> Wire overlay
                </label>
              </div>
            </div>
          </template>
          <div id="studio-model-canvas" data-viewport-surface class="mv-stage" :data-preview-background="previewBackground" :class="{ 'mv-dropping': dragging }" :data-surface-mode="model ? effectiveMode : 'empty'">
            <canvas ref="canvas" aria-label="Interactive GoldSrc model preview" aria-describedby="mv-canvas-hint" aria-haspopup="menu" :inert="exportProgress!==null" @keydown.space.prevent="togglePlay()" />
            <GoldSrcModelContextMenu ref="contextMenu"
              :modes="surfaceModes.map(item => ({ ...item, disabled:surfaceDisabled(item.id) }))"
              :mode="effectiveMode" :can-fit="effectiveMode!=='uv'"
              :overlays="Object.entries(labels).filter(([id]) => id!=='orthographic').map(([id,label]) => ({ id,label,checked:settings[id],disabled:effectiveMode==='uv' }))"
              @mode="selectSurface" @fit="applyPreset('fit')" @overlay="id => { settings[id]=!settings[id] }" />
            <p id="mv-canvas-hint" class="sr-only">Drag to rotate, right-drag or Shift-drag to pan, scroll or pinch to zoom. Right-click or press Shift+F10 to open viewport settings. Click or tap a surface to inspect its texture. Press Space to play or pause.</p>
            <div v-if="exportProgress!==null" class="mv-export-curtain">
              <strong>Rendering animation GIF</strong>
              <progress max="1" :value="exportProgress" aria-label="GIF export progress" />
              <button type="button" @click="cancelAnimationExport">Cancel GIF export</button>
            </div>
            <StudioHitboxHandles v-if="editorOpen && inspectorView==='details' && draftHitbox && highlightedHitbox && effectiveMode!=='uv' && exportProgress===null"
              :handles="hitboxHandles" :selected="selectedHitbox" @start="playing=false" @bound-change="setViewportHitboxBound" />
            <div v-if="highlightedHitbox && effectiveMode!=='uv'" class="mv-hitbox-name" role="status">{{ highlightedHitbox }}</div>
            <div v-if="pickedTexture && !measure && effectiveMode!=='uv' && exportProgress===null" class="mv-surface-card" role="group" aria-label="Surface texture">
              <output class="mv-surface-name">{{ pickedTexture.name || 'Unnamed texture' }} · {{ pickedTexture.width }} × {{ pickedTexture.height }}</output>
              <button type="button" class="mv-surface-action" @click="showPickedTexture">Inspect UV</button>
              <GoldSrcStudioIconButton icon="close" label="Dismiss surface texture" @click="dismissPickedTexture" />
            </div>
            <div v-if="model && measure" class="mv-measure-hud" aria-label="Measurement tools">
              <output v-if="measureResult != null" class="mv-measure-result">
                {{ measureResult.toFixed(4) }} units<span v-if="Number(millimetresPerUnit) > 0"> · {{ (measureResult * Number(millimetresPerUnit)).toFixed(3) }} mm</span>
              </output>
              <span v-else>{{ measurePoints.length ? 'Pick the second point' : 'Pick two points' }}</span>
              <GoldSrcStudioIconButton v-if="measurePoints.length" icon="restart" label="Clear points" @click="clearMeasure" />
              <GoldSrcStudioIconButton icon="close" label="Exit measurement" @click="toggleMeasurement" />
            </div>
            <div v-if="!model || dragging" class="mv-empty"><strong>{{ dragging ? 'Drop MDL files or a model folder here' : 'No model open' }}</strong><span>Open a GoldSrc Studio MDL v10 and its companions.</span></div>
            <span v-else class="mv-stage-mode">{{ modeLabel }}<template v-if="settings.showWireOverlay && ['solid', 'textured'].includes(effectiveMode)"> + wire</template></span>
          </div>
          <template #divider>
            <WorkbenchSplitter v-if="model && fullViewport" :model-value="transportHeight" :min="transportMin" :max="transportMax"
              :default-size="transportMin" orientation="horizontal" anchor="end" label="Resize animation controls" controls="studio-model-transport"
              @update:model-value="transportSize=$event" />
            <WorkbenchSplitter v-else-if="model" :model-value="inlineStageHeight" :min="150" :max="stageMax"
              :default-size="defaultStage" orientation="horizontal" label="Resize model viewport" controls="studio-model-canvas"
              @update:model-value="stageSize=$event" />
          </template>
          <template #footer>
            <div v-if="model" id="studio-model-transport" class="mv-player-dock">
              <div class="mv-animation" role="group" aria-label="Animation timeline" :inert="exportProgress!==null">
                <label class="mv-sequence"><span class="sr-only">Sequence</span>
                  <select aria-label="Sequence" :value="sequence" :disabled="!model.sequences.length"
                    @change="selectSequence(Number($event.target.value))">
                    <option :value="-1">Bind pose</option>
                    <option v-for="(s,index) in model.sequences" :key="index" :value="index">{{ index }} · {{ s.name || 'Unnamed' }}{{ s.available ? '' : ' (companion missing)' }}</option>
                  </select>
                </label>
                <div class="mv-transport" role="group" aria-label="Playback controls">
                  <GoldSrcStudioIconButton icon="previous" label="Previous frame" :disabled="!endFrame" @click="step(-1)" />
                  <GoldSrcStudioIconButton :icon="playing && canPlay?'pause':'play'" :label="playing && canPlay?'Pause':'Play'" :disabled="!canPlay" accent @click="togglePlay" />
                  <GoldSrcStudioIconButton icon="next" label="Next frame" :disabled="!endFrame" @click="step(1)" />
                </div>
                <input v-model.number="frame" class="mv-scrubber" aria-label="Animation frame" type="range"
                  min="0" :max="endFrame" step="0.01" :disabled="!endFrame" @input="playing=false" />
                <output class="mv-frame-readout" aria-live="off"><template v-if="current?.available"><span class="sr-only">Frame </span>{{ frameText }} / {{ endFrame }}</template><span v-else>{{ current ? 'Missing' : 'Bind pose' }}</span></output>
                <div class="mv-dock-menu">
                  <GoldSrcViewportPopover v-model:open="optionsOpen" label="Viewer options">
                    <div class="mv-option-rows">
                      <label class="mv-compact-camera">Camera preset
                        <select aria-label="Camera preset" value="" :disabled="effectiveMode==='uv'" @change="applyPreset($event.target.value); $event.target.value=''">
                          <option value="" disabled>Angle</option>
                          <option v-for="[preset,label] in cameraPresets" :key="preset" :value="preset">{{ label }}</option>
                        </select>
                      </label>
                      <div class="mv-toolbar">
                        <GoldSrcStudioIconButton icon="fit" label="Fit model" :disabled="effectiveMode==='uv'" @click="applyPreset('fit')" />

                        <GoldSrcStudioIconButton icon="ruler" label="Measure" :disabled="!hasGeometry || effectiveMode==='uv'" :aria-pressed="measure" @click="toggleMeasurement" />
                        <label><input v-model="snapVertex" type="checkbox" /> Snap to vertex</label>
                      </div>
                      <div class="mv-toolbar">
                        <label>Speed <select v-model.number="speed"><option v-for="rate in [0.25, 0.5, 1, 1.5, 2]" :key="rate" :value="rate">{{ rate }}×</option></select></label>
                        <label><input v-model="loop" type="checkbox" /> Loop</label>
                        <small v-if="current?.available">{{ current.fps }} fps<template v-if="canPlay"> · {{ localTime }} s</template></small>
                      </div>
                      <details><summary>Background and capture</summary>
                        <label>Viewport background
                          <select v-model="previewBackground" aria-label="Viewport background">
                            <option value="default">Studio dark</option><option value="transparent">Transparent</option>
                            <option value="green">Chroma green</option><option value="custom">Custom color</option>
                          </select>
                        </label>
                        <label v-if="previewBackground==='custom'">Custom color <input v-model="previewColor" type="color" /></label>
                        <div class="mv-toolbar">
                          <button type="button" @click="screenshot">Save PNG</button>
                          <button type="button" :disabled="!canPlay || effectiveMode==='uv'" @click="exportGif">Save animation GIF</button>
                        </div>
                        <p>Exports omit guides and selection overlays. GIF loops up to 8 seconds, at up to 480 px; it uses a dark matte when Transparent is selected.</p>
                      </details>
                      <details><summary>Appearance and overlays</summary>
                        <label v-if="model.skinFamilies.length">Skin family
                          <select v-model.number="settings.skin"><option v-for="(_,i) in model.skinFamilies" :key="i" :value="i">Skin {{ i }}</option></select>
                        </label>
                        <label v-for="(part,i) in model.bodyParts" :key="i">{{ part.name || 'Body part ' + i }}
                          <select v-model.number="settings.bodygroups[i]"><option v-for="(variant,j) in part.models" :key="j" :value="j">{{ variant.name || 'Variant ' + j }}</option></select>
                        </label>
                        <label v-if="effectiveMode==='uv' && model.textures.length">Texture
                          <select v-model.number="settings.texture"><option v-for="(tex,i) in model.textures" :key="i" :value="i">{{ tex.name }}</option></select>
                        </label>
                        <div class="mv-checks"><label v-for="(label,name) in labels" :key="name"><input v-model="settings[name]" type="checkbox" /> {{ label }}</label></div>
                      </details>
                      <p v-if="current && !current.available" class="mv-clip-missing">Showing bind pose until the selected sequence’s companion is added.</p>
                      <div v-if="current?.available && current.blends>1" class="mv-checks">
                        <label>Blend X <input v-model.number="blends[0]" type="range" min="0" max="1" step="0.01" /></label>
                        <label v-if="current.blends>2">Blend Y <input v-model.number="blends[1]" type="range" min="0" max="1" step="0.01" /></label>
                      </div>
                      <div v-if="measurePoints.length" class="mv-measure-points">
                        <p v-for="(point,i) in measurePoints" :key="i">{{ i+1 }}: <code>{{ fullPrecision(point) }}</code></p>
                      </div>
                      <details v-if="current?.events?.length"><summary>Sequence events ({{ current.events.length }})</summary>
                        <label>Open local sound files <input type="file" multiple accept="audio/*,.wav" @change="loadEventSounds" /></label>
                        <label><input v-model="playEventSounds" type="checkbox" /> Preview supported sound events</label>
                        <p v-if="soundNotice" role="status">{{ soundNotice }}</p>
                        <table><thead><tr><th>Frame</th><th>Event</th><th>Options</th></tr></thead><tbody>
                          <tr v-for="(event,i) in current.events" :key="i"><td>{{ event.frame }}</td><td>{{ event.event ?? event.id }}</td><td>{{ event.options }}</td></tr>
                        </tbody></table>
                      </details>
                    </div>
                  </GoldSrcViewportPopover>
                </div>
              </div>
            </div>
          </template>
        </GoldSrcViewportShell>
        <div v-if="missingCompanions.length" class="mv-panel mv-recovery" aria-label="Missing model companions">
          <strong>Companion files needed</strong>
          <p v-if="missingTexture">Textures are missing. Solid and Wireframe still work.</p>
          <p v-if="missingCompanions.some(entry => entry.format === 'IDSQ')">Some sequences need a separate animation file.</p>
          <ul><li v-for="entry in missingCompanions" :key="entry.slot"><code>{{ entry.expected }}</code></li></ul>
          <button type="button" class="mv-primary" :disabled="busy" @click="companionPicker.click()">Add companion files</button>
        </div>
        <div v-if="model && !hasGeometry && hasTextures" class="mv-panel mv-recovery">
          <strong>Texture companion only</strong>
          <p>Inspect its textures here, or open it with the main MDL to see the animated model.</p>
        </div>
        <p v-if="viewportStats.contextLost" class="mv-error" role="status">WebGL preview paused. Waiting for the browser to restore graphics.</p>
        <ul v-if="viewportStats.warnings.length" class="mv-preview-warnings" aria-label="Preview limitations">
          <li v-for="warning in viewportStats.warnings" :key="warning">{{ warning }}</li>
        </ul>
      </div>
      <WorkbenchSplitter v-if="model && sideBySide" :model-value="inspectorWidth" :min="184" :max="inspectorMax"
        :default-size="284" orientation="vertical" anchor="end" label="Resize model properties" controls="studio-model-properties"
        @update:model-value="inspectorSize=$event" />
      <aside id="studio-model-properties" class="mv-sidebar" aria-label="Model properties" :inert="exportProgress!==null">
        <div class="mv-inspector-tabs" role="tablist" aria-label="Model inspector">
          <WorkbenchTab v-for="(tab,i) in inspectorTabs" :id="'mv-inspector-tab-' + tab.id" :key="tab.id"
            :ref="component => { inspectorTabRefs[tab.id]=component?.$el }"
            :selected="inspectorView===tab.id" :controls="'mv-inspector-' + tab.id"
            @click="switchInspector(tab.id)" @keydown="inspectorKey($event,i)">{{ tab.label }}</WorkbenchTab>
        </div>
        <div class="mv-inspector-content">
          <section v-show="inspectorView==='details'" id="mv-inspector-details" role="tabpanel" aria-labelledby="mv-inspector-tab-details">
            <h3 class="mv-inspector-title">Model details</h3>
        <details class="mv-panel" open>
          <summary>Display settings</summary>
          <label v-if="effectiveMode === 'solid'">Solid lighting <select v-model="settings.solidShading"><option value="smooth">Smooth</option><option value="flat">Flat</option></select></label>
          <label v-if="effectiveMode !== 'uv'">Camera <select v-model="settings.camera"><option value="orbit">Orbit</option><option value="free">Free look</option><option value="firstPerson">First person</option></select></label>
          <label v-if="effectiveMode !== 'uv' && settings.camera === 'firstPerson'">Start position
            <select v-model="settings.firstPersonSource">
              <option value="auto">Auto</option>
              <option value="outside">Outside (fit model)</option>
              <option value="modelEye">Model eye (if valid)</option>
              <option value="viewmodelOrigin">Viewmodel origin (if usable)</option>
            </select>
          </label>
          <label v-if="effectiveMode === 'uv'"><span><input v-model="settings.showUv" type="checkbox" /> UV edges</span></label>
          <div v-if="effectiveMode !== 'uv'" class="mv-checks"><label v-for="(label, name) in labels" :key="name"><input v-model="settings[name]" type="checkbox" /> {{ label }}</label></div>
        </details>
        <template v-if="model">
          <details class="mv-panel" open>
            <summary>Appearance</summary>
            <p v-if="missingTexture">Add the texture companion to unlock skins, Texture &amp; UV, and textured source exports.</p>
            <label v-if="model.skinFamilies.length">Skin family <select v-model.number="settings.skin"><option v-for="(_, i) in model.skinFamilies" :key="i" :value="i">Skin {{ i }}</option></select></label>
            <label v-for="(part, i) in model.bodyParts" :key="i">{{ part.name || 'Body part ' + i }}
              <select v-model.number="settings.bodygroups[i]"><option v-for="(variant, j) in part.models" :key="j" :value="j">{{ variant.name || 'Variant ' + j }}</option></select>
            </label>
            <label v-if="model.textures.length">Texture <select v-model.number="settings.texture"><option v-for="(tex, i) in model.textures" :key="i" :value="i">{{ tex.name }} ({{ tex.width }} × {{ tex.height }})</option></select></label>
            <button v-if="model.textures.length" type="button" @click="exportTexture">Export texture PNG</button>
            <details v-if="hasTextures"><summary>Player colour remap</summary>
              <label>Top <input v-model.number="settings.topColor" type="number" min="0" max="255" placeholder="Default" /></label>
              <label>Bottom <input v-model.number="settings.bottomColor" type="number" min="0" max="255" placeholder="Default" /></label>
            </details>
          </details>
          <details v-if="hostPoints.length" class="mv-panel" :open="!!propDoc">
            <summary>Prop attachment</summary>
            <p v-if="!mountCandidates.length">Open a second MDL, then return to this model’s tab to mount it.</p>
            <template v-else>
              <label>Prop model <select v-model="propId"><option value="">None</option>
                <option v-for="doc in mountCandidates" :key="doc.id" :value="doc.id">{{ doc.path || doc.name }}</option>
              </select></label>
              <template v-if="propDoc">
                <label>Host mount point <select v-model="hostAnchor">
                  <option v-for="point in hostPoints" :key="point.value" :value="point.value">{{ point.label }}</option>
                </select></label>
                <label>Prop alignment <select v-model="propAnchor"><option value="">Model origin</option>
                  <option v-for="point in propPoints" :key="point.value" :value="point.value">{{ point.label }}</option>
                </select></label>
                <p>The prop’s reference pose follows the selected point as this model animates. Enable Attachments to see the mount axes. This does not edit either MDL or reproduce engine bone merging.</p>
              </template>
            </template>
          </details>
          <details class="mv-panel" v-if="model.boneControllers.length"><summary>Bone controllers</summary>
            <label v-for="(control, i) in model.boneControllers" :key="i">Controller {{ control.index ?? i }}
              <input v-model.number="controllers[control.index ?? i]" type="range" min="0" max="1" step="0.01" />
            </label>
            <label>Mouth <input v-model.number="mouth" type="range" min="0" max="1" step="0.01" /></label>
          </details>
          <details class="mv-panel"><summary>Export model sources</summary>
            <p>Downloads the selected body/skin as an SMD, indexed BMP textures, and a starter QC. If selected, the current sequence is baked using the current blend and controllers. This does not reconstruct the original QC or compile a model.</p>
            <div class="mv-toolbar">
              <button type="button" :disabled="!hasGeometry || missingTexture" @click="exportSourceBundle(false)">Download reference ZIP</button>
              <button type="button" :disabled="!hasGeometry || missingTexture || !current?.available" @click="exportSourceBundle(true)">Download reference and sequence ZIP</button>
            </div>
          </details>
          <button v-if="model.textures.length" type="button" class="mv-edit-texture" @click="openTextureEditor">Edit texture</button>
          <details ref="editDetails" class="mv-panel" @toggle="syncEditDetails"><summary>Edit model</summary>
            <StudioEditPanel ref="editPanel" :bones="model.bones" :preview-active="editorOpen && inspectorView==='details' && props.active" @texture-preview="updateTextureDraft" @hitbox-selection="updateHitboxSelection" @hitbox-preview="updateHitboxDraft" :bytes="activeDoc?.bytes" :texture-bytes="textureName ? activeDoc?.buffers.get(textureName) : undefined"
              :sequence-index="sequence" :texture-index="settings.texture" :revisions="activeDoc?.undo.length" :redo-count="activeDoc?.redo.length"
              @change="changeBytes" @undo="undoOrRedo(false)" @redo="undoOrRedo(true)" @download="downloadWorkingFile" />
          </details>
          <details class="mv-panel" open><summary>Model information</summary>

            <dl class="mv-stats"><template v-for="[key, value] in modelStats" :key="key"><dt>{{ key }}</dt><dd>{{ value }}</dd></template></dl>
            <ul v-if="model.warnings?.length"><li v-for="(warning, i) in model.warnings" :key="i">{{ warning }}</li></ul>
          </details>
          </template>
          </section>
          <section v-if="model" v-show="inspectorView==='skeleton'" id="mv-inspector-skeleton" role="tabpanel" aria-labelledby="mv-inspector-tab-skeleton">
            <h3 class="mv-inspector-title">Skeleton tree <small>{{ model.bones.length }} bones</small></h3>
            <label class="sr-only" for="mv-bone-search">Filter bones</label>
            <input id="mv-bone-search" v-model="skeletonQuery" class="mv-inspector-search" type="search" placeholder="Filter bones by name or number" />
            <label class="mv-inspector-toggle" v-if="effectiveMode!=='uv'"><input v-model="settings.showBones" type="checkbox" /> Show skeleton in viewport</label>
            <ul v-if="matchingBones.length" class="mv-rig-list" aria-label="Skeleton bones">
              <li v-for="bone in matchingBones.slice(0,inspectorRowsLimit)" :key="bone.index"
                :style="{ '--mv-bone-depth': Math.min(7,bone.depth) }" :title="bone.name">
                <span class="mv-rig-id">{{ bone.index }}</span>
                <span class="mv-rig-name">{{ bone.name }}</span>
                <span v-if="bone.parent>=0" class="mv-rig-parent">parent {{ bone.parent }}</span>
              </li>
            </ul>
            <p v-else class="mv-inspector-note">{{ skeletonQuery.trim() ? 'No matching bones.' : 'This model has no bones.' }}</p>
            <p v-if="matchingBones.length>inspectorRowsLimit" class="mv-inspector-note">Showing {{ inspectorRowsLimit }} of {{ matchingBones.length }}. Filter to find a bone.</p>
          <details class="mv-panel"><summary>Bones and attachments</summary>
            <p v-for="(a, i) in model.attachments" :key="'a' + i">{{ a.name || 'Attachment ' + i }} · bone {{ a.bone }}<br /><code>{{ fullPrecision(a.origin ?? a.position) }}</code></p>
          </details>
          <details class="mv-panel"><summary>Hitboxes</summary>
            <p>Bounds are relative to the owning bone, in Studio units.</p>
            <label>Millimetres per unit (optional) <input v-model.number="millimetresPerUnit" type="number" step="any" min="0" placeholder="Set your project’s scale" /></label>
            <p v-for="(box, i) in model.hitboxes" :key="i">#{{ i }} · bone {{ box.bone }} · group {{ box.group }}<br /><code>{{ fullPrecision(box.min ?? box.bbmin) }} → {{ fullPrecision(box.max ?? box.bbmax) }}</code><br /><small>{{ boundsSize(box.min ?? box.bbmin, box.max ?? box.bbmax) }}</small></p>
          </details>
          </section>
          <section v-if="model" v-show="inspectorView==='preview'" id="mv-inspector-preview" role="tabpanel" aria-labelledby="mv-inspector-tab-preview">
            <h3 class="mv-inspector-title">Animation browser <small>{{ model.sequences.length }} clips</small></h3>
            <p class="mv-inspector-note">Choose a clip to load it into the viewport timeline.</p>
            <label class="sr-only" for="mv-clip-search">Filter animations</label>
            <input id="mv-clip-search" v-model="sequenceQuery" class="mv-inspector-search" type="search" placeholder="Filter animations by name or number" />
            <div class="mv-clip-list" aria-label="Animation clips">
              <button type="button" :aria-pressed="sequence===-1" @click="selectSequence(-1)">Bind pose</button>
              <button v-for="{clip,index} in matchingSequences.slice(0,inspectorRowsLimit)" :key="index" type="button"
                :aria-pressed="sequence===index" @click="selectSequence(index)">
                <span>{{ index }} · {{ clip.name || 'Unnamed' }}</span>
                <small>{{ clip.available ? clip.frames + ' frames · ' + clip.fps + ' fps' : 'Companion missing' }}</small>
              </button>
            </div>
            <p v-if="!matchingSequences.length" class="mv-inspector-note">{{ sequenceQuery.trim() ? 'No matching clips.' : 'This model has no animation clips.' }}</p>
            <p v-if="matchingSequences.length>inspectorRowsLimit" class="mv-inspector-note">Showing {{ inspectorRowsLimit }} of {{ matchingSequences.length }}. Filter to find a clip.</p>
          </section>
        </div>
      </aside>
    </div>
  </section>
</template>

<style scoped>
.mv { --mv-border: var(--sl-color-gray-5); --mv-panel: var(--sl-color-bg-nav); color: var(--sl-color-text); }
.mv * { box-sizing: border-box; }
.mv-toolbar, .mv-tabs { display:flex; flex-wrap:wrap; align-items:center; gap:.45rem; }

.mv button,.mv select,.mv input[type=number] { font:inherit; font-size:.84rem; color:inherit; background:var(--mv-panel); border:1px solid var(--mv-border); border-radius:.4rem; padding:.32rem .62rem; }
.mv button { cursor:pointer; }
.mv button:is(:hover,[aria-pressed=true]):not(:disabled) { border-color:var(--sl-color-text-accent); }
.mv button:disabled { opacity:.5; cursor:default; }
.mv button.mv-primary { background:var(--sl-color-accent-low); border-color:var(--sl-color-accent); color:var(--sl-color-accent-high); font-weight:650; }
.mv-local,.mv-status,.mv small { color:var(--sl-color-gray-2); font-size:.8rem; }
.mv-status,.mv-error { margin:.45rem 0; }
.mv-error { padding:.5rem .65rem; border:1px solid var(--sl-color-red-high,#f08794); border-radius:.4rem; }
.mv-layout { display:grid; grid-template-columns:minmax(0,1fr); gap:.45rem; }
.mv-layout.mv-layout-wide { grid-template-columns:minmax(0,1fr) auto minmax(0,var(--mv-inspector-width,284px)); gap:0; align-items:start; }
.mv-layout-wide > :deep(.wb-splitter) { min-height:100%; align-self:stretch; --wb-splitter-mark-top:min(40%,24vh); }
.mv-layout-wide .mv-sidebar { overflow-wrap:anywhere; }
.mv-main,.mv-sidebar { min-width:0; }
.mv-sidebar { display:flex; flex-direction:column; border:1px solid var(--mv-border); border-radius:.5rem; background:var(--mv-panel); }
.mv-layout-wide .mv-sidebar { max-block-size:var(--mv-dock-max-height,44rem); }
.mv-inspector-tabs { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:.08rem; padding:.2rem .24rem 0; border-block-end:1px solid var(--mv-border); }
.mv .mv-inspector-tabs button { padding:.34rem .15rem; min-block-size:2.55rem; background:transparent; color:var(--sl-color-gray-2); border:0; border-block-end:2px solid transparent; border-radius:.3rem .3rem 0 0; }
.mv .mv-inspector-tabs button[aria-selected="true"] { border-color:var(--sl-color-text-accent); background:var(--sl-color-bg); color:var(--sl-color-text); font-weight:650; }
.mv-inspector-tabs button:focus-visible { outline:2px solid var(--sl-color-text-accent); outline-offset:-3px; }
.mv-inspector-content { min-block-size:0; padding:.55rem; }
.mv-layout-wide .mv-inspector-content { overflow:auto; scrollbar-gutter:stable; }
.mv .mv-inspector-title { display:flex; justify-content:space-between; align-items:baseline; gap:.3rem; margin:0 0 .45rem; color:var(--sl-color-text); font-size:.88rem; font-weight:700; }
.mv-inspector-title small,.mv-inspector-note,.mv-rig-parent,.mv-clip-list small { color:var(--sl-color-gray-2); font-size:.74rem; }
.mv-inspector-note { margin:.35rem 0; }
.mv-inspector-search { width:100%; min-width:0; padding:.38rem .48rem; background:var(--sl-color-bg); color:inherit; border:1px solid var(--mv-border); border-radius:.32rem; font:inherit; font-size:.8rem; }
.mv-inspector-toggle { display:block; font-size:.8rem; margin:.42rem 0; }
.mv-rig-list,.mv-clip-list { margin:.45rem 0; padding:0; list-style:none; display:grid; gap:.14rem; }
.mv-rig-list li { display:grid; grid-template-columns:2ch minmax(0,1fr) max-content; gap:.35rem; margin:0; align-items:baseline; padding:.17rem .24rem .17rem calc(.24rem + min(.34rem * var(--mv-bone-depth),9%)); font-size:.76rem; background:var(--sl-color-bg); border-radius:.23rem; }
.mv-rig-id { color:var(--sl-color-gray-2); text-align:end; font-variant-numeric:tabular-nums; }
.mv-rig-name { overflow-wrap:anywhere; }
.mv .mv-clip-list button { display:grid; gap:.1rem; text-align:start; min-width:0; min-height:2.25rem; padding:.3rem .44rem; }
.mv .mv-clip-list button[aria-pressed="true"] { border-color:var(--sl-color-text-accent); background:var(--sl-color-bg); }
.mv-inspector-content .mv-panel { margin:0 0 .38rem; background:var(--sl-color-bg); }

.mv-stage { position:relative; border:1px solid var(--mv-border); border-radius:.55rem; overflow:hidden; background:#151c27; }
.mv-stage canvas { display:block; width:100%; touch-action:none; }
.mv-stage[data-preview-background="transparent"] { background:repeating-conic-gradient(#31404d 0 25%,#202c36 0 50%) 0 0/24px 24px; }
.mv-hitbox-name { position:absolute; inset:.5rem .5rem auto auto; max-width:80%; background:#262212; color:#ffe987; border:1px solid #d6bd50; border-radius:.35rem; padding:.23rem .48rem; font-size:.78rem; pointer-events:none; }
.mv-export-curtain { position:absolute; inset:0; z-index:12; display:grid; justify-items:center; align-content:center; gap:.68rem; background:#0b1528b8; color:#fff; }
.mv-export-curtain progress { inline-size:min(18rem,65%); }
.mv-stage.mv-dropping { outline:2px solid var(--sl-color-accent); }
.mv-empty { position:absolute; inset:0; display:grid; place-content:center; text-align:center; gap:.25rem; padding:1rem; pointer-events:none; color:#dce7f1; }
.mv-empty span { font-size:.85rem; }
.mv-canvas-toolbar { display:grid; gap:.46rem; margin-block:0 .45rem; }
.mv-segments { display:flex; flex-wrap:wrap; gap:.18rem; padding:.2rem; border:1px solid var(--mv-border); border-radius:.5rem; background:var(--mv-panel); }
.mv-segments button { border-color:transparent; min-height:2rem; padding-inline:.53rem; }
.mv-segments button[aria-pressed=true]:not(:disabled) { background:var(--sl-color-accent-low); border-color:var(--sl-color-accent); color:var(--sl-color-accent-high); }
.mv-wire-switch { font-size:.8rem; color:var(--sl-color-gray-2); white-space:nowrap; }
.mv-stage-mode { position:absolute; inset:.5rem auto auto .5rem; max-width:calc(100% - 1rem); pointer-events:none; padding:.2rem .43rem; border:1px solid #546173; border-radius:.32rem; background:#141c2c; color:#e4edf7; font:600 .72rem/1.3 var(--sl-font-mono); }
.mv .mv-recovery { border-color:var(--sl-color-accent); }
.mv-recovery ul,.mv-preview-warnings { padding-inline-start:1.2rem; margin:.4rem 0; }
.mv-recovery ul { margin-block:.45rem .6rem; }
.mv-preview-warnings,.mv-clip-missing { color:var(--sl-color-gray-2); font-size:.82rem; }
.mv-panel { margin:0 0 .6rem; border:1px solid var(--mv-border); padding:.58rem .7rem; border-radius:.5rem; background:var(--mv-panel); overflow-wrap:anywhere; }
.mv-panel summary { cursor:pointer; font-weight:650; }
.mv-panel label { font-size:.85rem; }
.mv-panel > label { display:grid; gap:.2rem; margin:.42rem 0; }
.mv-panel select { min-width:0; }
.mv-panel p,.mv-panel li { margin:.4rem 0; font-size:.82rem; }
.mv-panel table { font-size:.8rem; border-collapse:collapse; text-align:left; width:100%; }
.mv-panel th,.mv-panel td { padding:.2rem .25rem; border-bottom:1px solid var(--mv-border); }
.mv-checks { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:.36rem; margin-top:.4rem; }
.mv input[type=range] { width:100%; accent-color:var(--sl-color-text-accent); }
.mv-animation output { display:block; color:var(--sl-color-gray-2); font-size:.82rem; font-variant-numeric:tabular-nums; }
.mv-stats { display:grid; grid-template-columns:1fr auto; margin:.25rem 0 0; font-size:.85rem; gap:.15rem; }
.mv-stats dd { margin:0; font-variant-numeric:tabular-nums; }
.mv-filename { font: .85rem var(--sl-font-mono); }


/* The timeline is a fixed-height dock. Only an opened options panel scrolls. */
.mv-player-dock { position:relative; container-type:inline-size; border-block-start:1px solid var(--mv-border); padding:.42rem .5rem; min-block-size:var(--mv-transport-height,0); display:grid; align-items:center; }
.mv-animation { display:grid; grid-template-columns:minmax(5.5rem,11rem) auto minmax(2.2rem,1fr) max-content auto;
  grid-template-areas:"sequence transport scrub readout options"; align-items:center; gap:.3rem .46rem; min-width:0; }
.mv-sequence { grid-area:sequence; min-width:0; }
.mv-sequence select { display:block; width:100%; min-width:0; height:var(--studio-control-size,2.65rem); text-overflow:ellipsis; padding:.2rem .38rem; }
.mv-transport { grid-area:transport; display:flex; align-items:center; gap:.2rem; }
.mv-scrubber { grid-area:scrub; min-width:0; margin:0; block-size:2rem; }
.mv-frame-readout { grid-area:readout; white-space:nowrap; text-align:end; }
.mv-dock-menu { grid-area:options; justify-self:end; }
.mv-option-rows { display:grid; gap:.5rem; }
.mv-option-rows :is(label,p,summary,table) { font-size:.8rem; }
.mv-option-rows p { margin:0; }
.mv-option-rows details>label { display:flex; flex-wrap:wrap; align-items:center; gap:.3rem; margin:.3rem 0; }
.mv-option-rows details select { min-width:0; max-width:100%; }
.mv-option-rows input[type=file] { max-width:100%; }
.mv-option-rows table { width:100%; border-collapse:collapse; text-align:start; }
.mv-option-rows th,.mv-option-rows td { border-block-end:1px solid var(--mv-border); padding:.22rem; }
.mv-measure-points p { overflow-wrap:anywhere; }
.mv-surface-card { position:absolute; inset:auto .5rem .5rem auto; max-width:calc(100% - 1rem); display:flex; align-items:center; gap:.3rem; padding:.25rem .4rem; border:1px solid #546173; border-radius:.35rem; background:#141c2c; color:#e4edf7; font-size:.75rem; }
.mv-surface-name { min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.mv-surface-action { color:inherit; white-space:nowrap; cursor:pointer; padding:.35rem; }
.mv-measure-hud { position:absolute; inset:auto .5rem .5rem auto; display:flex; align-items:center; gap:.35rem; padding:.22rem .32rem .22rem .52rem;
  max-width:calc(100% - 1rem); border:1px solid #546173; border-radius:.4rem; background:#141c2c; color:#e4edf7; font-size:.78rem; }
.mv-measure-result { font-variant-numeric:tabular-nums; }
.mv-compact-camera { display:inline-flex; align-items:center; gap:.3rem; font-size:.8rem; }
.mv-compact-render { display:none; font-size:.75rem; }
.mv-quiet { position:absolute; width:1px; height:1px; overflow:hidden; clip-path:inset(50%); }
@container (max-width: 39rem) {
  .mv-animation { grid-template-columns:auto minmax(2rem,1fr) max-content auto; grid-template-areas:"sequence sequence sequence options" "transport scrub readout readout"; }
}
@media (min-width:31rem) and (max-height:28rem) and (orientation:landscape) {
  .mv [data-viewport-display]:not([data-viewport-display="inline"]) .mv-animation {
    grid-template-columns:minmax(5rem,9rem) auto minmax(2rem,1fr) max-content auto;
    grid-template-areas:"sequence transport scrub readout options";
  }
}

@media (pointer:coarse) {
  .mv-sequence select { height:2.65rem; }
}
.mv-filebar { margin-block-end:.5rem; display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:.35rem .7rem; }
.mv-file-name { display:flex; align-items:center; gap:.42rem; min-width:0; max-width:100%; }
.mv-file-name svg { inline-size:1.04rem; color:var(--sl-color-text-accent); }
.mv-filename { overflow-wrap:anywhere; }
.mv-file-menu { display:none; }
.mv button.mv-subtle { border-color:transparent; color:var(--sl-color-text-accent); }
.mv-stage canvas { height:var(--mv-inline-height,clamp(18rem,61vh,48rem)); }
@media (max-width: 48rem) {
  .mv-filebar .mv-toolbar button { min-height:2.5rem; }
}
.mv-examples { margin-block:.3rem .5rem; border:1px solid var(--sl-color-gray-5); border-radius:.4rem; padding:.3rem .55rem; }
.mv-examples summary { cursor:pointer; font:620 .77rem/1.5 var(--sl-font); }
.mv-example-grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(12rem,100%),1fr)); gap:.37rem; margin:.45rem 0 .1rem; }
.mv-example-grid button { display:grid; justify-items:start; gap:.2rem; padding:.4rem .5rem; text-align:start; min-width:0; }
.mv-example-grid small { overflow-wrap:anywhere; color:var(--sl-color-gray-2); }
@media (max-width: 42rem) {
  .mv-layout .mv-segments,.mv .mv-file-actions { display:none; }
  .mv-filebar { flex-wrap:nowrap; }
  .mv-file-menu { display:block; position:relative; flex:none; }
  .mv-file-menu summary { display:flex; list-style:none; align-items:center; gap:.3rem; padding:.37rem .49rem; min-height:2.55rem; background:var(--mv-panel); border:1px solid var(--mv-border); border-radius:.4rem; cursor:pointer; font-size:.79rem; }
  .mv-file-menu summary::-webkit-details-marker { display:none; }
  .mv-file-menu summary svg { width:.95rem; }
  .mv-file-menu-pop { position:absolute; inset:.25rem 0 auto auto; top:calc(100% + .26rem); min-width:max-content; display:grid; gap:.12rem; z-index:4; padding:.3rem; border:1px solid var(--mv-border); border-radius:.4rem; background:var(--mv-panel); box-shadow:0 .6rem 1.4rem #0003; }
  .mv-file-menu-pop button { border-color:transparent; min-height:2.4rem; text-align:start; }
  .mv-canvas-toolbar { margin:0; }
  .mv-compact-render { display:inline-flex; align-items:center; gap:.27rem; }
  .mv-compact-render select { min-height:2.4rem; max-width:9rem; }
  .mv-toolbar.mv-modes { gap:.38rem; }
  .mv-stage-mode { display:none; }
}
  .mv-folder { border:1px solid var(--sl-color-gray-5); border-radius:.5rem; padding:.45rem .65rem; margin-block-end:.65rem; min-width:0; }
  .mv-folder summary { cursor:pointer; font-weight:650; overflow-wrap:anywhere; }
  .mv-folder summary svg { width:.95rem; height:.95rem; vertical-align:middle; }
  .mv-folder summary span { color:var(--sl-color-gray-3); font-weight:400; }
  .mv-folder-search { display:flex; flex-wrap:wrap; gap:.3rem .6rem; align-items:center; margin-block:.5rem; }
  .mv-folder-search input { flex:1 1 11rem; min-width:0; background:var(--sl-color-black); color:var(--sl-color-text); border:1px solid var(--sl-color-gray-5); border-radius:.35rem; padding:.35rem .5rem; }
  .mv-folder-crumbs { display:flex; flex-wrap:wrap; gap:.3rem; margin-block:.45rem; }
  .mv-folder-crumbs button { padding:.22rem .45rem; font-size:.78rem; min-width:0; max-width:100%; overflow-wrap:anywhere; }
  .mv-folder-crumbs button[aria-current] { color:var(--sl-color-text-accent); }
  .mv-folder-results .mv-folder-go svg { width:.95rem; height:.95rem; vertical-align:middle; }
  .mv-folder-results { max-height:9.5rem; overflow:auto; list-style:none; margin:0; padding:0; }
  .mv-folder-results button { width:100%; min-width:0; text-align:start; overflow-wrap:anywhere; border:0; border-radius:.25rem; background:transparent; color:var(--sl-color-text); cursor:pointer; padding:.3rem .45rem; }
  .mv-folder-results button:hover, .mv-folder-results button[aria-current] { background:var(--sl-color-gray-6); }
  .mv-folder-pager { display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; column-gap:.5rem; margin-block-start:.4rem; }
  .mv-model-tabs { margin-block-end:.6rem; overflow-x:auto; min-width:0; border-radius:var(--wb-pane-radius) var(--wb-pane-radius) 0 0; }
  .mv-model-tab { display:flex; flex:none; align-items:stretch; max-width:min(19rem,100%); }
  .mv-model-tab button { border:0; background:transparent; color:var(--sl-color-gray-2); cursor:pointer; min-height:var(--wb-control-height); }
  .mv-model-tab button:hover { background:color-mix(in srgb, currentColor 8%, transparent); }
  .mv-model-tab button[aria-selected=true] { color:var(--sl-color-text); font-weight:650; }
  .mv-model-tab button:focus-visible { outline:2px solid var(--sl-color-text-accent); outline-offset:-2px; }
  .mv-model-tab button.mv-model-tab-select { min-width:0; padding:.35rem .5rem; font-family:var(--__sl-font-mono); }
  .mv-model-tab-select span { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
  .mv-model-tab-select svg { flex:none; width:.9rem; height:.9rem; }
  .mv-model-tab button.mv-model-tab-close { display:grid; place-items:center; flex:none; width:var(--wb-icon-control-width); padding:0; }
  .mv-model-tab-close svg { width:.95rem; height:.95rem; }
.mv-edit-texture { margin:.25rem .4rem; }
</style>
