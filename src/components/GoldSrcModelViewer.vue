<script setup>
import { computed, markRaw, nextTick, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from 'vue';
import { parseStudioModel, sampleStudioPose, studioTextureRgba } from '../lib/model-viewer/studio-model.mjs';
import { exportStudioReferenceSmd, exportStudioSequenceSmd, studioSmdStarterQc, studioSmdMaterials } from '../lib/model-viewer/studio-smd.mjs';
import { encodeIndexedBmp } from '../lib/model-viewer/studio-edit.mjs';
import { createStudioSourceZip } from '../lib/goldsrc-assets/studio-source-zip.mjs';
import StudioEditPanel from './StudioEditPanel.vue';
import GoldSrcViewportShell from './GoldSrcViewportShell.vue';
import GoldSrcStudioEmpty from './GoldSrcStudioEmpty.vue';
import GoldSrcStudioIcon from './GoldSrcStudioIcon.vue';
import GoldSrcStudioIconButton from './GoldSrcStudioIconButton.vue';
import GoldSrcViewportPopover from './GoldSrcViewportPopover.vue';
import GoldSrcStudioTabs from './GoldSrcStudioTabs.vue';
import { createStudioDemo } from '../lib/model-viewer/studio-demo.mjs';
import { createModelViewport } from '../lib/model-viewer/render-viewport.mjs';

const props = defineProps({ active: { type: Boolean, default: true } });
const canvas = ref(null);
const picker = ref(null);
const folderPicker = ref(null);
const companionPicker = ref(null);
const documents = shallowRef([]);
const active = ref(0);
const documentsTabs = computed(() => documents.value.map((entry, i) => [String(i), entry.path]));
const model = computed(() => documents.value[active.value]?.model ?? null);
const activeDoc = computed(() => documents.value[active.value]);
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
const optionsOpen = ref(false);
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
  skin: 0, bodygroups: [], texture: 0, camera: 'orbit',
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
function textureOnlyBytes(bytes) {
  return bytes.length >= 244 && getMagic(bytes) === 'IDST' && readMdlCount(bytes, 4) === 10
    && readMdlCount(bytes, 72) >= 244 && readMdlCount(bytes, 72) <= bytes.length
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
  const limit = Math.max(1, 24 - documents.value.length);
  for (const { name, path = name, bytes, buffers } of pick) {
    if (parsed.length >= limit) break;
    try {
      parsed.push(markRaw({ id: ++nextDocumentId, name, path, bytes, buffers, undo: [], redo: [], model: parseDocument(bytes, name, buffers) }));
    } catch (reason) { failed.push(path + ': ' + (reason?.message ?? reason)); }
  }
  if (!parsed.length) throw Error(failed.join(' · '));
  const retained = documents.value.slice(0, 24 - parsed.length);
  documents.value = [...retained, ...parsed];
  active.value = retained.length;
  status.value = 'Opened ' + parsed.length + (parsed.length === 1 ? ' model.' : ' models.');
  const skipped = pick.length - parsed.length - failed.length;
  if (skipped > 0) status.value += ' ' + skipped + ' more not opened because the model tabs are full.';
  error.value = failed.join(' · ');
}

async function readModelFiles(files) {
  const accepted = Array.from(files ?? []).filter(file => /\.mdl$/i.test(file.name));
  if (!accepted.length) throw Error('Select one or more .mdl files.');
  if (accepted.length > 128 || accepted.some(file => file.size > maxFile)
     || accepted.reduce((sum, file) => sum + file.size, 0) > maxTotal)
    throw Error('Select a smaller set: up to 128 files, 64 MiB per file, 128 MiB at a time.');
  return await Promise.all(accepted.map(async file => ({ name: file.name, path: file.webkitRelativePath || file.name, bytes: new Uint8Array(await file.arrayBuffer()) })));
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
async function openFiles(files, companionsOnly = false) {
  const request = ++loadId;
  const doc = activeDoc.value;
  const candidates = companionCandidates(doc);
  busy.value = true;
  error.value = '';
  try {
    const data = await readModelFiles(files);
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
function openDemo() {
  error.value = '';
  try { addDocuments([{ name: 'studio-survey-robot.mdl', bytes: createStudioDemo() }]); }
  catch (reason) { error.value = reason?.message ?? String(reason); }
}
function replaceDocument(snapshot, undo, redo) {
  const currentDoc = activeDoc.value;
  const { bytes, buffers } = snapshot;
  const updated = parseDocument(bytes, currentDoc.name, buffers);
  const list = [...documents.value];
  list[active.value] = markRaw({...currentDoc,bytes,buffers,model:updated,undo,redo});
  documents.value = list;
}
const takeSnapshot = (entry) => ({bytes:entry.bytes,buffers:entry.buffers});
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
    replaceDocument({bytes:companion ? doc.bytes : bytes,buffers}, [...undo,old], []);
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
defineExpose({ openFiles });
function handleDrop(event) {
  dragging.value = false;
  void openFiles(event.dataTransfer?.files);
}
function removeActive() {
  const next = documents.value.filter((unused, index) => index !== active.value);
  active.value = Math.max(0, Math.min(active.value, next.length - 1));
  documents.value = next;
  if (!next.length) status.value = 'Open a Studio model or select its folder.';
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
function selectSequence(index) {
  sequence.value = index;
  frame.value = 0;
  loop.value = Boolean((current.value?.flags ?? 0) & 1);
  playing.value = false;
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
    const blob = await renderer?.capture();
    if (blob) saveUrl(blob, (activeDoc.value?.name ?? 'model').replace(/\.mdl$/i, '') + '-preview.png');
  } catch (reason) { error.value = reason?.message ?? String(reason); }
}
function toggleMeasurement() {
  measure.value = !measure.value;
  clearMeasure();
  optionsOpen.value = false;
}
function closeViewportOptions() { optionsOpen.value = false; }
function clearMeasure() {
  measurePoints.value = [];
  renderer?.setMeasurement([]);
}
function pickPoint(hit, event) {
  if (!measure.value) return;
  if (snapVertex.value) hit = renderer?.pickAt(event.clientX,event.clientY,{snap:'vertex'});
  if (!hit) return;
  playing.value = false;
  measurePoints.value = measurePoints.value.length === 1 ? [...measurePoints.value,hit.point] : [hit.point];
  renderer?.setMeasurement(measurePoints.value);
}
function updateSettings() {
  renderer?.setSettings({
    ...settings, mode: effectiveMode.value,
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
  if (mode === 'uv') { measure.value = false; clearMeasure(); }
}
function surfaceDisabled(mode) {
  if (!model.value) return true;
  if (mode === 'uv') return !hasTextures.value;
  if (!hasGeometry.value) return true;
  return mode === 'textured' && !hasTextures.value;
}
watch(activeDoc, (doc, old) => {
  const value = doc?.model ?? null;
  const preserve = Boolean(doc && doc.id === old?.id);
  clearMeasure();
  if (preserve) {
    settings.bodygroups = value.bodyParts.map((part, i) => Math.min(settings.bodygroups[i] ?? 0, Math.max(0, part.models.length - 1)));
    settings.skin = Math.min(settings.skin, Math.max(0, value.skinFamilies.length - 1));
    settings.texture = Math.min(settings.texture, Math.max(0, value.textures.length - 1));
    if (old.model.sequences?.[sequence.value]?.available !== current.value?.available) playing.value = false;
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
    selectSequence(value?.sequences.findIndex(clip => clip.available) ?? -1);
  }
  try {
    renderer?.setScene(value, null, { preserveCamera: preserve });
    if (!preserve) renderer?.resetCamera();
    updateSettings();
  } catch (reason) { error.value = reason?.message ?? String(reason); }
  drawPose();
});
watch([settings, effectiveMode], updateSettings, { deep: true });
watch([sequence, frame, blends, controllers, mouth], drawPose, { deep: true });
onMounted(async () => {
  await nextTick();
  try {
    renderer = markRaw(createModelViewport(canvas.value, {
      textureToRgba: studioTextureRgba, onPick: pickPoint,
      onChange: stats => { viewportStats.value = stats; },
      onError: problem => { error.value = problem?.message ?? String(problem); },
    }));
    if (model.value) renderer.setScene(model.value);
    updateSettings();
    drawPose();
  } catch (reason) {
    error.value = reason?.message ?? 'WebGL is not available in this browser.';
  }
  raf = requestAnimationFrame(animate);
});
onBeforeUnmount(() => { cancelAnimationFrame(raf); renderer?.dispose(); for (const entry of playingAudio) stopEventSound(entry); });
</script>

<template>
  <section class="mv not-content" aria-labelledby="mv-heading" @dragover.prevent="dragging = true" @dragleave.self="dragging = false" @drop.prevent="handleDrop">
    <h2 id="mv-heading" class="sr-only">Studio model workbench</h2>
    <input ref="picker" hidden type="file" accept=".mdl" multiple @change="handleInput" />
    <input ref="folderPicker" hidden type="file" webkitdirectory multiple @change="handleInput" />
    <input ref="companionPicker" data-model-companions hidden type="file" accept=".mdl" multiple @change="handleInput($event, true)" />
    <GoldSrcStudioEmpty v-if="!model" icon="models" format="STUDIO MDL / VERSION 10"
      :title="dragging ? 'Drop model files here' : 'Open a GoldSrc model'">
      Select an MDL with its texture and animation files, or open a model folder.
      <template #actions>
        <button type="button" class="mv-primary" :disabled="busy" @click="picker.click()">Open MDL files</button>
        <button type="button" :disabled="busy" @click="folderPicker.click()">Open model folder</button>
        <button type="button" class="mv-subtle" :disabled="busy" @click="openDemo">Try the sample model</button>
      </template>
    </GoldSrcStudioEmpty>
    <div v-if="model" class="mv-filebar">
      <span class="mv-file-name"><GoldSrcStudioIcon name="models" /><span class="mv-filename" :title="filename">{{ filename }}</span></span>
      <div class="mv-toolbar mv-file-actions">
        <button type="button" :disabled="busy" @click="picker.click()">Open MDL files</button>
        <button type="button" :disabled="busy" @click="folderPicker.click()">Open model folder</button>
        <button type="button" class="mv-icon-button" :disabled="busy" aria-label="Close current" title="Close current" @click="removeActive"><GoldSrcStudioIcon name="close" /></button>
      </div>
      <details class="mv-file-menu">
        <summary><GoldSrcStudioIcon name="folder" /> Files</summary>
        <div class="mv-file-menu-pop">
          <button type="button" :disabled="busy" @click="$event.currentTarget.closest('details').open=false; picker.click()">Open MDL files</button>
          <button type="button" :disabled="busy" @click="$event.currentTarget.closest('details').open=false; folderPicker.click()">Open model folder</button>
          <button type="button" :disabled="busy" @click="$event.currentTarget.closest('details').open=false; removeActive()">Close current</button>
        </div>
      </details>
    </div>
    <p v-if="busy || model" class="mv-status" :class="{ 'mv-quiet':!busy && /^Opened \d+ models?\.$/.test(status) }" role="status">{{ busy ? 'Reading model files…' : status }}</p>
    <p v-if="error" class="mv-error" role="alert">{{ error }}</p>
    <GoldSrcStudioTabs v-if="documents.length > 1" :items="documentsTabs" :model-value="String(active)"
      label="Open models" prefix="studio-model" panel-id="studio-model-current" @update:model-value="active=Number($event)" />
    <div v-show="model" id="studio-model-current" class="mv-layout"
      :role="documents.length > 1 ? 'tabpanel' : undefined"
      :aria-labelledby="documents.length > 1 ? 'studio-model-tab-' + active : undefined">
      <div class="mv-main">
        <GoldSrcViewportShell label="Model 3D viewport" :active="props.active" @display-change="closeViewportOptions">
          <template #toolbar>
            <div class="mv-canvas-toolbar" data-model-canvas-toolbar>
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
          <div data-viewport-surface class="mv-stage" :class="{ 'mv-dropping': dragging }" :data-surface-mode="model ? effectiveMode : 'empty'">
            <canvas ref="canvas" aria-label="Interactive GoldSrc model preview" aria-describedby="mv-canvas-hint" @keydown.space.prevent="togglePlay()" />
            <p id="mv-canvas-hint" class="sr-only">Drag to rotate, Shift-drag to pan, scroll or pinch to zoom. Focus the canvas and press Space to play or pause.</p>
            <div v-if="model && measure" class="mv-measure-hud" aria-label="Measurement tools">
              <output v-if="measureResult != null" class="mv-measure-result">
                {{ measureResult.toFixed(4) }} units<span v-if="Number(millimetresPerUnit) > 0"> · {{ (measureResult * Number(millimetresPerUnit)).toFixed(3) }} mm</span>
              </output>
              <span v-else>{{ measurePoints.length ? 'Pick the second point' : 'Pick two points' }}</span>
              <GoldSrcStudioIconButton v-if="measurePoints.length" icon="restart" label="Clear points" @click="clearMeasure" />
              <GoldSrcStudioIconButton icon="close" label="Exit measurement" @click="toggleMeasurement" />
            </div>
            <div v-if="!model || dragging" class="mv-empty"><strong>{{ dragging ? 'Drop MDL files here' : 'No model open' }}</strong><span>Open a GoldSrc Studio MDL v10 and its companions.</span></div>
            <span v-else class="mv-stage-mode">{{ modeLabel }}<template v-if="settings.showWireOverlay && ['solid', 'textured'].includes(effectiveMode)"> + wire</template></span>
          </div>
          <template #footer>
            <div v-if="model" class="mv-player-dock">
              <div class="mv-animation" role="group" aria-label="Animation timeline">
                <label class="mv-sequence"><span class="sr-only">Sequence</span>
                  <select aria-label="Sequence" :value="sequence" :disabled="!model.sequences.length"
                    @change="selectSequence(Number($event.target.value))">
                    <option :value="-1">Bind pose</option>
                    <option v-for="(s,index) in model.sequences" :key="index" :value="index">{{ index }} · {{ s.name || 'Unnamed' }}{{ s.available ? '' : ' (companion missing)' }}</option>
                  </select>
                </label>
                <div class="mv-transport" role="group" aria-label="Playback controls">
                  <GoldSrcStudioIconButton icon="previous" label="Previous frame" :disabled="!endFrame" @click="step(-1)" />
                  <GoldSrcStudioIconButton :icon="playing?'pause':'play'" :label="playing?'Pause':'Play'" :disabled="!canPlay" accent @click="togglePlay" />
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
                        <GoldSrcStudioIconButton icon="capture" label="Save preview" @click="screenshot" />
                        <GoldSrcStudioIconButton icon="ruler" label="Measure" :disabled="!hasGeometry || effectiveMode==='uv'" :aria-pressed="measure" @click="toggleMeasurement" />
                        <label><input v-model="snapVertex" type="checkbox" /> Snap to vertex</label>
                      </div>
                      <div class="mv-toolbar">
                        <label>Speed <select v-model.number="speed"><option v-for="rate in [0.25, 0.5, 1, 1.5, 2]" :key="rate" :value="rate">{{ rate }}×</option></select></label>
                        <label><input v-model="loop" type="checkbox" /> Loop</label>
                        <small v-if="current?.available">{{ current.fps }} fps<template v-if="canPlay"> · {{ localTime }} s</template></small>
                      </div>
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
      <aside class="mv-sidebar" aria-label="Model properties">
        <details class="mv-panel" open>
          <summary>Display settings</summary>
          <label v-if="effectiveMode === 'solid'">Solid lighting <select v-model="settings.solidShading"><option value="smooth">Smooth</option><option value="flat">Flat</option></select></label>
          <label v-if="effectiveMode !== 'uv'">Camera <select v-model="settings.camera"><option value="orbit">Orbit</option><option value="free">Free look</option><option value="firstPerson">First person</option></select></label>
          <label v-else><span><input v-model="settings.showUv" type="checkbox" /> UV edges</span></label>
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
          <details class="mv-panel"><summary>Edit model</summary>
            <StudioEditPanel :bytes="activeDoc?.bytes" :texture-bytes="textureName ? activeDoc?.buffers.get(textureName) : undefined"
              :sequence-index="sequence" :texture-index="settings.texture" :revisions="activeDoc?.undo.length" :redo-count="activeDoc?.redo.length"
              @change="changeBytes" @undo="undoOrRedo(false)" @redo="undoOrRedo(true)" @download="downloadWorkingFile" />
          </details>
          <details class="mv-panel" open><summary>Model information</summary>

            <dl class="mv-stats"><template v-for="[key, value] in modelStats" :key="key"><dt>{{ key }}</dt><dd>{{ value }}</dd></template></dl>
            <ul v-if="model.warnings?.length"><li v-for="(warning, i) in model.warnings" :key="i">{{ warning }}</li></ul>
          </details>
          <details class="mv-panel"><summary>Bones and attachments</summary>
            <p v-for="(bone, i) in model.bones" :key="'b' + i">{{ i }} · {{ bone.name }} <small>parent {{ bone.parent }}</small></p>
            <p v-for="(a, i) in model.attachments" :key="'a' + i">{{ a.name || 'Attachment ' + i }} · bone {{ a.bone }}<br /><code>{{ fullPrecision(a.origin ?? a.position) }}</code></p>
          </details>
          <details class="mv-panel"><summary>Hitboxes</summary>
            <p>Bounds are relative to the owning bone, in Studio units.</p>
            <label>Millimetres per unit (optional) <input v-model.number="millimetresPerUnit" type="number" step="any" min="0" placeholder="Set your project’s scale" /></label>
            <p v-for="(box, i) in model.hitboxes" :key="i">#{{ i }} · bone {{ box.bone }} · group {{ box.group }}<br /><code>{{ fullPrecision(box.min ?? box.bbmin) }} → {{ fullPrecision(box.max ?? box.bbmax) }}</code><br /><small>{{ boundsSize(box.min ?? box.bbmin, box.max ?? box.bbmax) }}</small></p>
          </details>
        </template>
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
.mv-layout { display:grid; grid-template-columns:minmax(0,1fr) minmax(13rem,18rem); gap:.7rem; }
.mv-main,.mv-sidebar { min-width:0; }
.mv-stage { position:relative; border:1px solid var(--mv-border); border-radius:.55rem; overflow:hidden; background:#151c27; }
.mv-stage canvas { display:block; width:100%; touch-action:none; }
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
.mv-player-dock { position:relative; container-type:inline-size; border-block-start:1px solid var(--mv-border); padding:.42rem .5rem; }
.mv-animation { display:grid; grid-template-columns:minmax(5.5rem,11rem) auto minmax(2.2rem,1fr) max-content auto;
  grid-template-areas:"sequence transport scrub readout options"; align-items:center; gap:.3rem .46rem; min-width:0; }
.mv-sequence { grid-area:sequence; min-width:0; }
.mv-sequence select { display:block; width:100%; min-width:0; height:2.22rem; text-overflow:ellipsis; padding:.2rem .38rem; }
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
.mv-icon-button svg { display:block; inline-size:.95rem; }
.mv button.mv-subtle { border-color:transparent; color:var(--sl-color-text-accent); }
.mv-stage canvas { height:clamp(18rem,61vh,48rem); }
@media (max-width: 48rem) {
  .mv-stage canvas { height:clamp(16rem,52vh,26rem); }
  .mv-layout { grid-template-columns:1fr; }
  .mv-filebar .mv-toolbar button { min-height:2.5rem; }
}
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
</style>
