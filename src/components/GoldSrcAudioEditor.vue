<script setup>
import { fromContextGroups } from "../lib/goldsrc-assets/studio-command-registry.mjs";
import GoldSrcStudioProgress from './GoldSrcStudioProgress.vue';
import GoldSrcStudioIconButton from './GoldSrcStudioIconButton.vue';
import GoldSrcViewerContextMenu from './GoldSrcViewerContextMenu.vue';
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
import {
  createStudioAudioDemo, encodeGoldSrcWav, fadeEnvelopeGain, GOLD_SRC_AUDIO_DEPTHS, GOLD_SRC_AUDIO_RATES,
  MAX_AUDIO_INPUT_BYTES, MAX_AUDIO_SECONDS, previewPcm, renderGoldSrcAudio, waveformPeaks,
} from '../lib/goldsrc-assets/studio-audio.mjs';

const fileInput = ref(null);
const canvas = ref(null);
const waveform = ref(null), audioOptions = ref(null);
const playhead = ref(0);
const dragging = ref(null);
const waveformWidth = ref(0);
const track = shallowRef(null);
const peakPairs = shallowRef(null);
const busy = ref('');
const importStatus = ref('');
const status = ref('');
const error = ref('');
const playing = ref(false);
const sampleRate = ref(22050);
const bitDepth = ref(16);
const trimStart = ref(0);
const trimEnd = ref(0);
const gainDb = ref(0);
const normalize = ref(false);
const fadeIn = ref(0);
const fadeOut = ref(0);
const loop = ref(false);
const loopStart = ref(0);

const duration = computed(() => track.value?.duration ?? 0);
const minimumSpan = computed(() => Math.min(duration.value, 1 / Math.min(track.value?.audio.sampleRate ?? sampleRate.value, sampleRate.value)));
const percent = (seconds) => (duration.value ? Math.min(100, Math.max(0, seconds / duration.value * 100)) : 0) + '%';
const ticks = computed(() => Array.from({ length: 5 }, (_, i) => duration.value * i / 4));
const clock = (seconds) => {
  const ms = Math.round(seconds * 1000);
  return Math.floor(ms / 60000) + ':' + (Math.floor(ms / 1000) % 60).toString().padStart(2, '0') + '.' + (ms % 1000).toString().padStart(3, '0');
};
const selectedSeconds = computed(() => Math.max(0, Number(trimEnd.value) - Number(trimStart.value)));
const time = (n) => (Number(n) || 0).toFixed(3);
const size = (n) => n > 1024 * 1024 ? (n / (1024*1024)).toFixed(2) + ' MiB' : (n / 1024).toFixed(1) + ' KiB';
const audioType = /\.(?:wav|wave|mp3|ogg|oga|opus|flac|m4a|m4b|mp4|aac|aif|aiff|aifc|webm|caf)$/i;
const isAudioFile = (file) => file && (file.type?.startsWith('audio/') || audioType.test(file.name ?? ''));
const canConvert = computed(() => Boolean(track.value) && !busy.value && selectedSeconds.value > 0);
const fadePosition = (edge) => edge === 'fade-in'
  ? trimStart.value + (Number(fadeIn.value) || 0)
  : trimEnd.value - (Number(fadeOut.value) || 0);
const fadeHandlesOverlap = computed(() => Math.abs(fadePosition('fade-out') - fadePosition('fade-in')) * waveformWidth.value < duration.value * 30);
const selection = computed(() => ({
  trimStart: trimStart.value, trimEnd: trimEnd.value, gainDb: gainDb.value, normalize: normalize.value,
  fadeIn: fadeIn.value, fadeOut: fadeOut.value, sampleRate: sampleRate.value, bitDepth: bitDepth.value,
  loopStart: loop.value ? loopStart.value : null,
}));

let worker = null;
let workerSource = -1;
let workerFailed = false;
let rpcId = 0;
const pending = new Map();
let readGeneration = 0;
let jobGeneration = 0;
let cache = null;
let originalSelection = '';
let audioContext = null;
let activePreview = null;
let finishedSelection = false;
let liveRefreshTimer = 0;
let liveRefreshQueued = false;
let liveRefreshRunning = false;
let previewGeneration = 0;
let animationId = 0;
let resizeObserver;
let unmounted = false;

function loseWorker() {
  worker?.terminate();
  worker = null;
  workerFailed = true;
  workerSource = -1;
  for (const request of pending.values()) request.reject(Error('The audio worker is unavailable.'));
  pending.clear();
}

function getWorker() {
  if (workerFailed || typeof Worker === 'undefined') return null;
  if (worker) return worker;
  try {
    worker = new Worker(new URL('../lib/goldsrc-assets/studio-audio.worker.mjs', import.meta.url), { type: 'module' });
    worker.addEventListener('message', ({ data }) => {
      const request = pending.get(data.id);
      if (!request) return;
      pending.delete(data.id);
      if (data.error) request.reject(Error(data.error));
      else request.resolve(data.result);
    });
    worker.addEventListener('error', (event) => {
      event.preventDefault();
      loseWorker();
    });
    worker.addEventListener('messageerror', loseWorker);
    return worker;
  } catch {
    loseWorker();
    return null;
  }
}

function rpc(op, fields) {
  const instance = getWorker();
  if (!instance) return Promise.reject(Error('The audio worker is unavailable.'));
  return new Promise((resolve, reject) => {
    const id = ++rpcId;
    pending.set(id, { resolve, reject });
    try { instance.postMessage({ id, op, ...fields }); }
    catch (reason) { pending.delete(id); reject(reason); }
  });
}

async function preparePeaks(audio) {
  if (getWorker()) {
    try { return await rpc('peaks', { audio }); }
    catch (reason) { if (!workerFailed) throw reason; }
  }
  return waveformPeaks(audio);
}

function wakePlaybackContext() {
  const Constructor = window.AudioContext ?? window.webkitAudioContext;
  if (!Constructor) throw Error('This browser does not support Web Audio.');
  if (!audioContext || audioContext.state === 'closed') audioContext = new Constructor();
  return audioContext;
}

async function decodeAudio(bytes) {
  const Offline = window.OfflineAudioContext ?? window.webkitOfflineAudioContext;
  // Native decoding uses a fixed working rate to control memory. WAV at 11.025 kHz is then
  // downsampled using the converter's explicit antialias filter.
  const decoder = Offline ? new Offline(1, 1, 22050) : wakePlaybackContext();
  try {
    return await new Promise((resolve, reject) => {
      const result = decoder.decodeAudioData(bytes, resolve, reject);
      if (result?.then) result.then(resolve, reject);
    });
  } catch {
    throw Error('This browser could not decode the file. Try a PCM WAV or a different browser.');
  }
}

function installTrack({ audio, name, generation, localFile, peaks }) {
  const seconds = audio.channels[0].length / audio.sampleRate;
  stop();
  track.value = { audio, duration: seconds, name, generation, localFile };
  peakPairs.value = peaks;
  trimStart.value = 0;
  trimEnd.value = seconds;
  playhead.value = 0;
  finishedSelection = false;
  fadeIn.value = 0;
  fadeOut.value = 0;
  loopStart.value = 0;
  loop.value = false;
  cache = null;
  originalSelection = JSON.stringify(selection.value);
  status.value = '';
  drawWaveform();
  return true;
}

// A candidate must validate before asking to discard anything. Calculating
// peaks does not switch the worker source used by the current preview/export.
async function stageTrack({ name, localFile, label, load }) {
  const generation = ++readGeneration;
  importStatus.value = label;
  error.value = '';
  try {
    const audio = await load();
    if (generation !== readGeneration || unmounted) return false;
    const peaks = await preparePeaks(audio);
    if (generation !== readGeneration || unmounted) return false;
    if (hasAudioDraft() && !window.confirm('Replace this edited audio? Download a GoldSrc WAV first to keep its changes.')) return false;
    return installTrack({ audio, name, generation, localFile, peaks });
  } catch (reason) {
    if (generation === readGeneration && !unmounted) error.value = reason?.message ?? String(reason);
    return false;
  } finally {
    if (generation === readGeneration) importStatus.value = '';
  }
}

function keepCurrentTrack() {
  // Returning to the current document wins over a pending replacement.
  ++readGeneration;
  importStatus.value = '';
  return true;
}

/** Parent Asset Studio routes a shared drag-and-drop or file selection here. */
async function openFiles(files) {
  const file = Array.from(files ?? []).find(isAudioFile);
  if (!file) {
    if (files?.length) error.value = 'Choose an audio file, such as WAV, MP3, FLAC, M4A or Ogg.';
    return false;
  }
  if (hasOpenLocalFile(file)) return keepCurrentTrack();
  return stageTrack({ name: file.name, localFile: file, label: 'Decoding audio…', load: async () => {
    if (!file.size) throw Error('This file is empty.');
    if (file.size > MAX_AUDIO_INPUT_BYTES) throw Error('Choose a file up to 64 MiB.');
    const decoded = await decodeAudio(await file.arrayBuffer());
    if (decoded.duration > MAX_AUDIO_SECONDS) throw Error('Choose audio no longer than 10 minutes.');
    if (decoded.numberOfChannels > 8) throw Error('Choose audio with at most eight channels.');
    return {
      sampleRate: decoded.sampleRate,
      channels: Array.from({ length: decoded.numberOfChannels }, (_, i) => decoded.getChannelData(i)),
    };
  } });
}
function hasOpenLocalFile(file) {
  return !!file && track.value?.localFile === file;
}
function hasAudioDraft() {
  return !!track.value && originalSelection !== JSON.stringify(selection.value);
}
function getOpenDocumentStatus(file) {
  return hasOpenLocalFile(file) ? (hasAudioDraft() ? 'edited' : 'open') : null;
}
function activateOpenLocalFile(file) {
  return hasOpenLocalFile(file) && keepCurrentTrack();
}
function getImportError() { return error.value; }
function studioDocument(){return track.value?{name:track.value.name,file:track.value.localFile}:null}
function studioCommands(){if(!(track.value))return [];return [...fromContextGroups(waveformActions.value,selectWaveformAction,'goldsrcaudioeditor').map(command=>({...command,stage:/export|download|save frame/i.test(command.label)?'export':undefined})),{id:'audio:download',label:'Download GoldSrc WAV',group:'Export',stage:'export',disabled:!canConvert.value,run:download},{id:'audio:edit',label:'Audio conversion settings',group:'Edit',stage:'edit',run:()=>{if(audioOptions.value){audioOptions.value.open=true;audioOptions.value.scrollIntoView({block:'nearest'})}}}]}
function openStudioMenu(event){if(!(track.value)||!waveformMenu.value)return false;void waveformMenu.value.openEvent(event);return true}
defineExpose({openFiles, getOpenDocumentStatus, activateOpenLocalFile, getImportError,studioDocument,studioCommands,openStudioMenu});

function selectAudio(event) {
  void openFiles(event.target.files);
  event.target.value = '';
}

function trySample() {
  if (track.value?.localFile === null) return keepCurrentTrack();
  return stageTrack({ name: 'studio-audio-demo.wav', localFile: null, label: 'Preparing example…', load: createStudioAudioDemo });
}

function detachPreview() {
  const preview = activePreview;
  activePreview = null;
  if (preview) {
    preview.node.onended = null;
    try { preview.node.stop(); } catch { /* already stopped */ }
    preview.node.disconnect();
  }
  if (animationId) cancelAnimationFrame(animationId);
  animationId = 0;
}

function stop() {
  previewGeneration++;
  liveRefreshQueued = false;
  clearTimeout(liveRefreshTimer);
  liveRefreshTimer = 0;
  detachPreview();
  playing.value = false;
}

function finishPreview(output) {
  stop();
  finishedSelection = true;
  playhead.value = trimEnd.value;
  status.value = 'Preview finished.' + (output ? clipping(output) : '');
}

function stopForUser() {
  stop();
  playhead.value = trimStart.value;
  finishedSelection = false;
  status.value = 'Preview stopped.';
}

function resetSelection() {
  trimStart.value = 0;
  trimEnd.value = duration.value;
  playhead.value = 0;
  finishedSelection = false;
}

function editBoundary(edge, seconds) {
  if (!Number.isFinite(seconds)) return;
  updatePlayhead();
  if (edge === 'start') {
    trimStart.value = Math.max(0, Math.min(trimEnd.value - minimumSpan.value, seconds));
  } else {
    trimEnd.value = Math.min(duration.value, Math.max(trimStart.value + minimumSpan.value, seconds));
  }
  if (playing.value && playhead.value >= trimEnd.value) {
    if (loop.value) {
      // The old cue remains valid until a new buffer is installed.
      detachPreview();
      playhead.value = trimStart.value;
    } else finishPreview();
  }
  playhead.value = Math.max(trimStart.value, Math.min(trimEnd.value, playhead.value));
  const span = selectedSeconds.value;
  fadeIn.value = Math.min(Number(fadeIn.value) || 0, span);
  fadeOut.value = Math.min(Number(fadeOut.value) || 0, span);
  loopStart.value = Math.min(Number(loopStart.value) || 0, Math.max(0, span - minimumSpan.value));
}

function numericEdit(edge, event) {
  editBoundary(edge, event.target.valueAsNumber);
  event.target.value = time(edge === 'start' ? trimStart.value : trimEnd.value);
}

function scrub(seconds) {
  stop();
  finishedSelection = false;
  playhead.value = Math.max(0, Math.min(duration.value, seconds));
}

function position(event) {
  const box = waveform.value.getBoundingClientRect();
  return (event.clientX - box.left) / Math.max(1, box.width) * duration.value;
}

function beginDrag(edge, event) {
  if (!event.isPrimary || (event.pointerType === 'mouse' && event.button !== 0) || dragging.value) return;
  if (edge === 'seek' && event.target instanceof Element && event.target.closest('[data-trim-handle]')) return;
  event.preventDefault();
  event.stopPropagation();
  event.currentTarget.focus({ preventScroll: true });
  event.currentTarget.setPointerCapture(event.pointerId);
  const boundary = edge === 'start' ? trimStart.value : edge === 'end' ? trimEnd.value : fadePosition(edge);
  dragging.value = { edge, id: event.pointerId, offset: edge === 'seek' ? 0 : boundary - position(event) };
  if (edge === 'seek') scrub(position(event));
}

function drag(event) {
  const gesture = dragging.value;
  if (!gesture || event.pointerId !== gesture.id) return;
  const seconds = position(event) + gesture.offset;
  if (gesture.edge === 'seek') scrub(seconds);
  else if (gesture.edge === 'fade-in') editFade(gesture.edge, seconds - trimStart.value);
  else if (gesture.edge === 'fade-out') editFade(gesture.edge, trimEnd.value - seconds);
  else editBoundary(gesture.edge, seconds);
}

function endDrag(event) {
  if (event.pointerId === dragging.value?.id) dragging.value = null;
}

function editFade(edge, seconds) {
  if (!Number.isFinite(seconds)) return;
  const value = Math.min(selectedSeconds.value, Math.max(0, seconds));
  (edge === 'fade-in' ? fadeIn : fadeOut).value = value < 0.000001 ? 0 : value;
}

function numericFade(edge, event) {
  editFade(edge, event.target.valueAsNumber);
  event.target.value = time(edge === 'fade-in' ? fadeIn.value : fadeOut.value);
}

function timelineKey(edge, event) {
  const isFade = edge === 'fade-in' || edge === 'fade-out';
  const value = edge === 'start' ? trimStart.value : edge === 'end' ? trimEnd.value
    : edge === 'fade-in' ? fadeIn.value : edge === 'fade-out' ? fadeOut.value : playhead.value;
  const step = event.shiftKey ? 0.1 : 0.01;
  const direction = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[event.key];
  let next;
  if (direction) next = value + step * direction;
  else if (event.key === 'Home') next = 0;
  else if (event.key === 'End') next = isFade ? selectedSeconds.value : duration.value;
  else if (event.key === 'PageUp') next = value + 1;
  else if (event.key === 'PageDown') next = value - 1;
  else return;
  event.preventDefault();
  if (edge === 'seek') scrub(next);
  else if (isFade) editFade(edge, next);
  else editBoundary(edge, next);
}

const waveformMenu = ref(null);
const waveformActions = computed(() => [
  { id:'transport',label:'Preview',items:[
    { id:'toggle',label:playing.value?'Pause preview':'Play export preview',icon:playing.value?'pause':'play',disabled:!canConvert.value },
    { id:'stop',label:'Stop and return to trim start',icon:'stop' },
  ] },
  { id:'selection',label:'Selection',items:[
    { id:'reset',label:'Reset trim',icon:'restart' },
    { id:'loop',label:'Export loop cue',role:'menuitemcheckbox',checked:loop.value },
  ] },
]);
function selectWaveformAction(id) {
  if (id==='toggle') togglePlayback();
  else if (id==='stop') stopForUser();
  else if (id==='reset') { stop(); resetSelection(); }
  else if (id==='loop') loop.value=!loop.value;
}

function togglePlayback() {
  if (playing.value) {
    updatePlayhead();
    stop();
    status.value = 'Preview paused.';
  } else void preview();
}

async function buildOutput() {
  const source = track.value;
  if (!source) throw Error('Open an audio file first.');
  const plan = { ...selection.value };
  const key = source.generation + ':' + JSON.stringify(plan);
  if (cache?.key === key) return cache.output;
  let output;
  if (getWorker()) {
    try {
      if (workerSource !== source.generation) {
        await rpc('source', { audio: source.audio });
        workerSource = source.generation;
      }
      if (track.value !== source) return null;
      if (!workerFailed) output = await rpc('render', { options: plan });
    } catch (reason) {
      if (!workerFailed) throw reason;
    }
  }
  if (!output) output = renderGoldSrcAudio(source.audio, plan);
  if (track.value !== source || key !== source.generation + ':' + JSON.stringify(selection.value)) return null;
  cache = { key, output };
  return output;
}

function startPreviewNode(context, output) {
  detachPreview();
  const buffer = context.createBuffer(1, output.samples.length, output.sampleRate);
  buffer.copyToChannel(previewPcm(output.samples, output.bitDepth), 0);
  const node = context.createBufferSource();
  node.buffer = buffer;
  const cueSeconds = output.loopStartSample == null ? null : output.loopStartSample / output.sampleRate;
  if (cueSeconds != null) {
    node.loop = true;
    node.loopStart = cueSeconds;
    node.loopEnd = buffer.duration;
  }
  node.connect(context.destination);
  const requestedOffset = playhead.value - trimStart.value;
  const offset = !finishedSelection && playhead.value < trimEnd.value
    && requestedOffset >= 0 && requestedOffset < buffer.duration ? requestedOffset : 0;
  finishedSelection = false;
  activePreview = {
    node, offset, startedAt: context.currentTime, duration: buffer.duration,
    trimStart: Number(trimStart.value), trimEnd: Number(trimEnd.value), cueSeconds,
  };
  node.onended = () => {
    if (activePreview?.node !== node) return;
    if ((liveRefreshRunning || liveRefreshQueued) && activePreview.trimEnd < trimEnd.value) {
      // The old selection ended while a wider one is being rendered.
      playhead.value = Math.max(trimStart.value, activePreview.trimEnd);
      detachPreview();
    } else finishPreview(output);
  };
  node.start(0, offset);
  playing.value = true;
  animatePlayhead();
  status.value = 'Playing the quantized export preview.' + clipping(output);
}

async function preview() {
  if (!canConvert.value || playing.value) return;
  error.value = '';
  const token = ++previewGeneration;
  const job = ++jobGeneration;
  busy.value = 'Rendering preview…';
  try {
    const context = wakePlaybackContext();
    // Resume during the user gesture, before awaiting the worker.
    await context.resume();
    const output = await buildOutput();
    if (output && token === previewGeneration && !unmounted) startPreviewNode(context, output);
  } catch (reason) {
    if (token === previewGeneration) {
      stop();
      error.value = reason?.message ?? String(reason);
    }
  } finally { if (job === jobGeneration) busy.value = ''; }
}

function queueLiveRefresh() {
  liveRefreshQueued = true;
  if (liveRefreshTimer || liveRefreshRunning) return;
  liveRefreshTimer = window.setTimeout(() => {
    liveRefreshTimer = 0;
    void refreshLivePreview();
  }, 50);
}

async function refreshLivePreview() {
  if (!playing.value || !audioContext || !liveRefreshQueued) return;
  liveRefreshQueued = false;
  liveRefreshRunning = true;
  const token = previewGeneration;
  try {
    const output = await buildOutput();
    if (!playing.value || token !== previewGeneration || unmounted) return;
    if (!output) {
      liveRefreshQueued = true;
      return;
    }
    updatePlayhead();
    if (playhead.value >= trimEnd.value) {
      if (!loop.value) return finishPreview(output);
      playhead.value = trimStart.value + (output.loopStartSample ?? 0) / output.sampleRate;
    }
    startPreviewNode(audioContext, output);
  } catch (reason) {
    if (token === previewGeneration) {
      stop();
      error.value = reason?.message ?? String(reason);
    }
  } finally {
    liveRefreshRunning = false;
    if (playing.value && liveRefreshQueued) queueLiveRefresh();
  }
}

function clipping(output) {
  if (!output.clippedSamples) return '';
  const percent = output.clippedSamples / output.samples.length * 100;
  return ' ' + output.clippedSamples.toLocaleString('en') + ' clipped samples (' + percent.toFixed(2) + '%); try less gain.';
}

function exportName(name) {
  const stem = String(name).replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').trim().slice(0, 100);
  return (stem || 'audio') + '-goldsrc.wav';
}

async function download() {
  if (!canConvert.value) return;
  const job = ++jobGeneration;
  const source = track.value;
  busy.value = 'Preparing WAV…';
  error.value = '';
  try {
    const output = await buildOutput();
    if (!output || track.value !== source || unmounted) return;
    const bytes = encodeGoldSrcWav(output);
    const url = URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = exportName(track.value.name);
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    status.value = 'WAV ready: ' + time(output.duration) + ' s · ' + size(bytes.length) + '.' + clipping(output);
  } catch (reason) {
    if (job === jobGeneration) error.value = reason?.message ?? String(reason);
  } finally { if (job === jobGeneration) busy.value = ''; }
}

function updatePlayhead() {
  const preview = activePreview;
  if (!preview || !audioContext) return;
  const elapsed = preview.offset + Math.max(0, audioContext.currentTime - preview.startedAt);
  const elapsedInClip = preview.cueSeconds != null && elapsed >= preview.duration
    ? preview.cueSeconds + (elapsed - preview.duration) % (preview.duration - preview.cueSeconds)
    : Math.min(elapsed, preview.duration);
  playhead.value = Math.max(trimStart.value, Math.min(trimEnd.value, preview.trimStart + elapsedInClip));
}

function animatePlayhead() {
  updatePlayhead();
  if (activePreview && playhead.value >= trimEnd.value && !loop.value) finishPreview();
  else if (activePreview) animationId = requestAnimationFrame(animatePlayhead);
}

function drawWaveform() {
  const target = canvas.value;
  if (!target || !target.clientWidth || !target.clientHeight) return;
  waveformWidth.value = target.clientWidth;
  const scale = Math.min(2, window.devicePixelRatio || 1);
  const width = Math.max(1, Math.round(target.clientWidth * scale));
  const height = Math.max(1, Math.round(target.clientHeight * scale));
  if (target.width !== width || target.height !== height) {
    target.width = width;
    target.height = height;
  }
  const c = target.getContext('2d');
  if (!c) return;
  const center = height / 2;
  const amplitude = height * 0.43;
  c.fillStyle = '#111923';
  c.fillRect(0, 0, width, height);
  c.fillStyle = '#344555';
  c.fillRect(0, center, width, Math.ceil(scale));

  const peaks = peakPairs.value;
  if (!peaks?.length || !duration.value) return;
  const coord = (seconds) => Math.min(width, Math.max(0, Number(seconds) / duration.value * width));
  const left = coord(trimStart.value);
  const right = coord(trimEnd.value);
  if (right > left) {
    c.fillStyle = '#1b3839';
    c.fillRect(left, 0, right - left, height);
  }
  const buckets = peaks.length / 2;
  // Aggregate a bucket range when rendering at mobile widths so narrow peaks remain visible.
  for (let x = 0; x < width; x += Math.round(scale)) {
    const first = Math.min(buckets - 1, Math.floor(x * buckets / width));
    const last = Math.min(buckets, Math.max(first + 1, Math.ceil((x + scale) * buckets / width)));
    let low = 1, high = -1;
    for (let i = first; i < last; i++) {
      low = Math.min(low, peaks[i * 2]);
      high = Math.max(high, peaks[i * 2 + 1]);
    }
    c.fillStyle = x >= left && x <= right ? '#71ded0' : '#56717e';
    c.fillRect(x, center - high * amplitude, Math.ceil(scale), Math.max(scale, (high - low) * amplitude));
  }
  if (right > left && (fadeIn.value || fadeOut.value)) {
    const sourceRate = track.value.audio.sampleRate;
    const sourceFrames = Math.round(trimEnd.value * sourceRate) - Math.round(trimStart.value * sourceRate);
    const frames = Math.max(1, Math.round(sourceFrames * sampleRate.value / sourceRate));
    const inFrames = Math.round(fadeIn.value * sampleRate.value);
    const outFrames = Math.round(fadeOut.value * sampleRate.value);
    const top = 14 * scale;
    const bottom = height * .42;
    c.beginPath();
    for (let x = left; x <= right; x = Math.min(right, x + scale)) {
      const frame = (frames - 1) * (x - left) / (right - left);
      const y = bottom - fadeEnvelopeGain(frame, frames, inFrames, outFrames) * (bottom - top);
      if (x === left) c.moveTo(x, y);
      else c.lineTo(x, y);
      if (x === right) break;
    }
    c.lineWidth = 2 * scale;
    c.strokeStyle = '#ffcb8f';
    c.stroke();
  }
}

watch(selection, () => {
  cache = null;
  if (playing.value) queueLiveRefresh();
  drawWaveform();
}, { flush: 'post' });

onMounted(() => {
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(drawWaveform);
    if (canvas.value) resizeObserver.observe(canvas.value);
  }
  drawWaveform();
});

onBeforeUnmount(() => {
  unmounted = true;
  ++readGeneration;
  stop();
  resizeObserver?.disconnect();
  loseWorker();
  audioContext?.close().catch(() => {});
});
</script>

<template>
  <section class="audio-studio not-content" aria-labelledby="studio-audio-heading" @dragover.prevent @drop.prevent.stop="openFiles($event.dataTransfer?.files)">
    <div class="audio-header">
      <div>
        <h2 id="studio-audio-heading">GoldSrc audio editor</h2>
        <p>Trim and convert audio to a mono PCM WAV for game sound effects.</p>
      </div>
      <span class="audio-local">Local files · no upload</span>
    </div>

    <div class="audio-actions">
      <button class="audio-primary" type="button" :disabled="Boolean(importStatus || busy)" @click="fileInput.click()">Open audio file</button>
      <input ref="fileInput" hidden type="file" accept="audio/*,.wav,.wave,.mp3,.ogg,.oga,.opus,.flac,.m4a,.aac,.aif,.aiff,.webm,.mp4" @change="selectAudio" />
      <button type="button" :disabled="Boolean(importStatus || busy)" @click="trySample">Try a test tone</button>
    </div>
    <div class="audio-workspace" :class="{ 'audio-empty': !track }">
      <template v-if="track">
        <div class="audio-file">
          <strong>{{ track.name }}</strong>
          <span>{{ time(duration) }} s · {{ track.audio.channels.length }} decoded channel{{ track.audio.channels.length === 1 ? '' : 's' }}</span>
        </div>
        <div class="audio-transport">
          <div class="audio-actions">
            <GoldSrcStudioIconButton :icon="playing ? 'pause' : 'play'" :label="playing ? 'Pause preview' : 'Play export preview'" :disabled="!canConvert" accent @click="togglePlayback" />
            <GoldSrcStudioIconButton icon="stop" label="Stop preview and return to trim start" :disabled="!track" @click="stopForUser" />
            <span class="audio-timecode" aria-label="Playback position">{{ clock(playhead) }}</span>
          </div>
          <span class="audio-clip-length">{{ time(selectedSeconds) }} s selected</span>
        </div>
      </template>
      <div class="audio-timeline" @pointermove="drag" @pointerup="endDrag" @pointercancel="endDrag" @lostpointercapture="endDrag">
        <div v-if="track" class="audio-ruler" aria-hidden="true">
          <span v-for="(tick, i) of ticks" :key="i" :style="{ left: percent(tick) }">{{ clock(tick).slice(0, -2) }}</span>
        </div>
        <div ref="waveform" class="audio-wave" tabindex="-1" @contextmenu="track && waveformMenu?.openEvent($event)">
          <canvas ref="canvas" aria-hidden="true" />
          <template v-if="track">
            <div class="audio-seek" role="slider" tabindex="0" aria-haspopup="menu" aria-label="Playback position" :aria-valuemin="0" :aria-valuemax="duration" :aria-valuenow="playhead" :aria-valuetext="time(playhead) + ' seconds'"
              @pointerdown="beginDrag('seek', $event)" @keydown="waveformMenu?.openEvent($event); if (!$event.defaultPrevented) timelineKey('seek', $event)" />
            <div class="audio-selection" :style="{ left: percent(trimStart), right: percent(duration - trimEnd) }" />
            <div v-if="loop" class="audio-cue" :style="{ left: percent(Number(trimStart) + Number(loopStart)) }" aria-hidden="true" />
            <div class="audio-playhead" :style="{ left: percent(playhead) }" aria-hidden="true" />
            <div v-for="edge in ['fade-in', 'fade-out']" :key="edge" class="audio-fade-grip"
              :class="{ 'audio-fade-grip-lower': edge === 'fade-out' && fadeHandlesOverlap }"
              role="slider" tabindex="0" :aria-label="edge === 'fade-in' ? 'Fade in duration' : 'Fade out duration'"
              :aria-valuemin="0" :aria-valuemax="selectedSeconds" :aria-valuenow="edge === 'fade-in' ? fadeIn : fadeOut"
              :aria-valuetext="time(edge === 'fade-in' ? fadeIn : fadeOut) + ' seconds'"
              :title="(edge === 'fade-in' ? 'Fade in: ' + time(fadeIn) : 'Fade out: ' + time(fadeOut)) + ' s'"
              :style="{ left: percent(fadePosition(edge)) }"
              @pointerdown="beginDrag(edge, $event)" @keydown="timelineKey(edge, $event)">
              <span :class="'audio-fade-symbol-' + edge" aria-hidden="true" />
            </div>
            <div v-for="edge in ['start', 'end']" :key="edge" class="audio-handle" :class="['audio-handle-' + edge, { 'audio-handle-active': dragging?.edge === edge }]"
              data-trim-handle role="slider" tabindex="0" :aria-label="'Trim ' + edge" :aria-valuemin="edge === 'start' ? 0 : trimStart + minimumSpan"
              :aria-valuemax="edge === 'start' ? Math.max(0, trimEnd - minimumSpan) : duration" :aria-valuenow="edge === 'start' ? trimStart : trimEnd"
              :aria-valuetext="time(edge === 'start' ? trimStart : trimEnd) + ' seconds'"
              :style="{ left: percent(edge === 'start' ? trimStart : trimEnd) }"
              @pointerdown="beginDrag(edge, $event)" @keydown="timelineKey(edge, $event)">
              <span aria-hidden="true" />
            </div>
          </template>
          <p v-else>Drop audio here to start editing</p>
        </div>
      </div>
      <GoldSrcViewerContextMenu v-if="track" ref="waveformMenu" label="Audio waveform settings" :groups="waveformActions" @select="selectWaveformAction" />
      <div v-if="track" class="audio-trim-tools">
        <label>Start <input :value="time(trimStart)" type="number" aria-label="Trim start (seconds)" min="0" :max="trimEnd - minimumSpan" step="any" @change="numericEdit('start', $event)" /> s</label>
        <label>End <input :value="time(trimEnd)" type="number" aria-label="Trim end (seconds)" :min="trimStart + minimumSpan" :max="duration" step="any" @change="numericEdit('end', $event)" /> s</label>
        <button type="button" @click="resetSelection">Reset trim</button>
      </div>
    </div>
    <p v-if="track" class="audio-note">Drag the side grips to trim or the amber corner grips to fade. Click the waveform to seek. Focus a grip and use the arrows for fine adjustments.</p>

    <div v-if="track" class="audio-export-bar">
      <button class="audio-primary" type="button" :disabled="!canConvert" @click="download">Download GoldSrc WAV</button>
      <span>{{ sampleRate.toLocaleString('en') }} Hz · {{ bitDepth }}-bit mono<span v-if="loop"> · Loop cue</span></span>
    </div>
    <GoldSrcStudioProgress v-if="importStatus || busy" :label="importStatus || busy" />
    <p v-else-if="status" class="audio-status" role="status">{{ status }}</p>
    <p v-if="error" class="audio-error" role="alert">{{ error }}</p>

    <details v-if="track" ref="audioOptions" class="audio-options">
      <summary>Audio &amp; export settings</summary>
      <div class="audio-settings">
        <fieldset>
          <legend>Level and fades</legend>
          <label>Gain (dB)
            <input v-model.number="gainDb" type="number" min="-60" max="24" step="any" />
          </label>
          <label class="audio-check"><input v-model="normalize" type="checkbox" /> Normalize peak to −1 dBFS before gain</label>
          <label>Fade in (seconds)
            <input :value="time(fadeIn)" @change="numericFade('fade-in', $event)" type="number" min="0" :max="selectedSeconds" step="any" />
          </label>
          <label>Fade out (seconds)
            <input :value="time(fadeOut)" @change="numericFade('fade-out', $event)" type="number" min="0" :max="selectedSeconds" step="any" />
          </label>
        </fieldset>
        <fieldset>
          <legend>WAV export</legend>
          <label>Sample rate
            <select aria-label="Sample rate" v-model.number="sampleRate">
              <option v-for="rate in GOLD_SRC_AUDIO_RATES" :key="rate" :value="rate">{{ rate.toLocaleString('en') }} Hz</option>
            </select>
          </label>
          <label>Bit depth
            <select aria-label="Bit depth" v-model.number="bitDepth">
              <option v-for="depth in GOLD_SRC_AUDIO_DEPTHS" :key="depth" :value="depth">{{ depth }}-bit PCM</option>
            </select>
          </label>
          <label class="audio-check"><input v-model="loop" type="checkbox" /> Add a loop cue to the WAV</label>
          <label v-if="loop">Loop start (seconds into selection)
            <input v-model.number="loopStart" type="number" min="0" :max="selectedSeconds" step="any" />
          </label>
          <p v-if="loop">First play the clip, then repeat from the cue to its end. Check looping in your target game.</p>
          <p v-else>All source channels are averaged to mono.</p>
        </fieldset>
      </div>
    </details>
    <p class="audio-note">Start with 22,050 Hz, 16-bit mono PCM. Import depends on browser codecs: try PCM WAV if MP3, FLAC, Ogg or M4A is not recognized. Files up to 64 MiB and 10 minutes.</p>
  </section>
</template>

<style scoped>
.audio-studio {
  display: grid;
  gap: .75rem;
  padding: clamp(.85rem, 2vw, 1.25rem);
  border: 1px solid var(--sl-color-gray-5);
  border-radius: .6rem;
  background: var(--sl-color-bg-nav);
  color: var(--sl-color-text);
}
.audio-header, .audio-actions, .audio-file {
  display: flex;
  gap: .5rem .75rem;
  flex-wrap: wrap;
  align-items: center;
}
.audio-header, .audio-file { justify-content: space-between; }
.audio-header h2, .audio-header p, .audio-wave p, .audio-settings p, .audio-note, .audio-status, .audio-error { margin: 0; }
.audio-header h2 { font-size: 1.2rem; }
.audio-header p, .audio-status, .audio-file span, .audio-settings p, .audio-note { font-size: .82rem; }
.audio-header p, .audio-file span, .audio-settings p, .audio-note { color: var(--sl-color-gray-2); }
.audio-local {
  padding: .24rem .55rem;
  border-radius: 999px;
  background: var(--sl-color-accent-low);
  color: var(--sl-color-accent-high);
  font-size: .75rem;
}
.audio-error {
  border-inline-start: .2rem solid var(--sl-color-red-high, #f08895);
  padding-inline-start: .55rem;
  overflow-wrap: anywhere;
}
.audio-workspace { min-width: 0; overflow: hidden; border: 1px solid var(--sl-color-gray-5); border-radius: .55rem; background: var(--sl-color-bg); }
.audio-workspace .audio-file { padding: .6rem .8rem; border-bottom: 1px solid var(--sl-color-gray-5); }
.audio-transport, .audio-trim-tools { display: flex; flex-wrap: wrap; align-items: center; gap: .45rem .66rem; padding: .55rem .75rem; }
.audio-transport { justify-content: space-between; }
.audio-timecode, .audio-ruler, .audio-trim-tools input { font-family: var(--sl-font-mono, monospace); font-variant-numeric: tabular-nums; }
.audio-timecode { font-size: .95rem; }
.audio-clip-length { color: var(--sl-color-gray-2); font-size: .78rem; }
.audio-trim-tools { border-top: 1px solid var(--sl-color-gray-5); }
.audio-trim-tools label { display: inline-flex; gap: .35rem; align-items: center; font-size: .8rem; }
.audio-trim-tools input { width: 5.3rem; }
.audio-timeline { padding: 0 1.45rem; background: #111923; color: #d7e4eb; }
.audio-ruler { height: 1.7rem; position: relative; font-size: .65rem; }
.audio-ruler span { position: absolute; transform: translateX(-50%); top: .15rem; line-height: 1.3; }
.audio-ruler span::after { content: ''; position: absolute; width: 1px; height: .42rem; top: .91rem; left: 50%; background: #56717e; }
.audio-wave { position: relative; min-width: 0; background: #111923; }
.audio-wave canvas { display: block; width: 100%; height: clamp(8.5rem, 24vw, 14rem); }
.audio-seek { position: absolute; inset: 0; cursor: crosshair; }
.audio-seek:focus-visible { outline: 2px solid #fff; outline-offset: -2px; }
.audio-selection, .audio-cue, .audio-playhead { position: absolute; inset-block: 0; pointer-events: none; }
.audio-selection { border-block: 2px solid #71ded0; }
.audio-cue { border-left: 2px dashed #ffbf78; }
.audio-playhead { border-left: 2px solid #fff; }
.audio-playhead::before { content: ''; position: absolute; border: .28rem solid transparent; border-top-color: #fff; left: calc(-.28rem - 1px); }
.audio-fade-grip { position: absolute; z-index: 2; top: 0; width: 28px; height: 28px; transform: translateX(-50%); display: grid; place-items: center; cursor: ew-resize; touch-action: none; user-select: none; }
.audio-fade-grip-lower { top: 28px; }
.audio-fade-grip span { width: 13px; height: 13px; background: #ffcb8f; border: 1px solid #111923; border-radius: 2px; position: relative; }
.audio-fade-grip span::after { content: ''; position: absolute; inset: 5px 1px auto; height: 1.5px; background: #5a3317; transform: rotate(45deg); }
.audio-fade-grip .audio-fade-symbol-fade-in::after { transform: rotate(-45deg); }
.audio-fade-grip:is(:focus-visible, :hover) span { outline: 2px solid #fff; outline-offset: 1px; }
.audio-handle { box-sizing: border-box; position: absolute; inset-block: 0; width: 1.35rem; cursor: ew-resize; touch-action: none; }
.audio-handle-start { transform: translateX(-100%); border-right: 2px solid #71ded0; }
.audio-handle-end { border-left: 2px solid #71ded0; }
.audio-handle span { position: absolute; inset-block-start: 50%; transform: translateY(-50%); width: 100%; height: 2.8rem; background: #71ded0; border-radius: .22rem 0 0 .22rem; }
.audio-handle-end span { border-radius: 0 .22rem .22rem 0; }
.audio-handle span::after { content: ''; position: absolute; inset-block: .9rem; width: .32rem; left: calc(50% - .16rem); border-inline: 1px solid #234845; }
.audio-handle:is(:hover, :focus-visible, .audio-handle-active) span { background: #c0fff7; }
.audio-handle:focus-visible { z-index: 1; outline: 2px solid #fff; outline-offset: -2px; }
.audio-timeline:has(.audio-handle-active) { user-select: none; }
.audio-empty p { position: absolute; inset: 0; display: grid; place-items: center; padding: .5rem; color: #d7e4eb; text-align: center; pointer-events: none; }
@media (pointer:coarse) {
  .audio-handle { width: 1.65rem; }
  .audio-timeline { padding-inline: 1.7rem; }
}
@media (max-width: 365px) {
  .audio-ruler span:nth-child(2n) { visibility: hidden; }
}
.audio-file strong { overflow-wrap: anywhere; }
.audio-export-bar { display: flex; flex-wrap: wrap; align-items: center; gap: .45rem .7rem; }
.audio-export-bar span { color: var(--sl-color-gray-2); font-size: .78rem; }
.audio-options { min-width: 0; border-top: 1px solid var(--sl-color-gray-5); }
.audio-options summary { padding: .55rem 0 .45rem; color: var(--sl-color-text-accent); font-size: .84rem; font-weight: 650; cursor: pointer; }
.audio-options summary:focus-visible { outline: 2px solid var(--sl-color-text-accent); outline-offset: 2px; }
.audio-settings { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 12.5rem), 1fr)); gap: .55rem; }
.audio-settings fieldset {
  display: grid;
  align-content: start;
  gap: .4rem;
  margin: 0;
  min-width: 0;
  border: 1px solid var(--sl-color-gray-5);
  border-radius: .45rem;
  padding: .5rem .6rem .65rem;
}
.audio-studio legend { padding-inline: .25rem; font-weight: 650; }
.audio-settings label { display: grid; gap: .18rem; font-size: .84rem; }
.audio-settings label.audio-check { display: flex; align-items: baseline; gap: .35rem; }
.audio-studio button:not(.studio-icon-button), .audio-studio select, .audio-studio input[type="number"] {
  min-width: 0;
  border: 1px solid var(--sl-color-gray-5);
  border-radius: .34rem;
  padding: .28rem .53rem;
  color: inherit;
  background: var(--sl-color-bg);
  font: inherit;
  font-size: .84rem;
}
.audio-studio button { cursor: pointer; }
.audio-studio button:hover:not(:disabled) { border-color: var(--sl-color-text-accent); }
.audio-studio button:disabled { opacity: .55; cursor: default; }
.audio-studio .audio-primary { background: var(--sl-color-accent-low); border-color: var(--sl-color-accent); color: var(--sl-color-accent-high); font-weight: 650; }
</style>
