<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import HudTimeline from './HudTimeline.vue';
import {
  defaultMotionRate, maxMotionRate, normalizeMotionRate, defaultMotionStrength, defaultMotionTime, hudMotionEasings, hudMotionGroups, hudMotionPosition, maxMotionStrength,
  maxMotionTime, minMotionTime, motionStrengthLabel, normalizeMotionFadeIn, normalizeMotionFadeOut, normalizeMotionStrength, normalizeMotionTime,
} from '../lib/hud-motion.mjs';
import { parseHudPawn } from '../lib/hud-pawn-import.mjs';
import { buildHudPreviewTrail, hudPreviewTrail, isPreviewTrailLayer } from '../lib/hud-preview-trail.mjs';
import { hudMotionScenes } from '../lib/hud-motion-scenes.mjs';
import {
  bounded, byteLength, createHudShareFragment, defaultHudDraft, generatePawn, gridSteps, hudByteLimit, hudPreviewParts, limitText, maxHudLayers,
  hudOverlapKind, maxHudShareLength, newMessage, normalizeHudDraft, normalizeHudInterval, normalizeMessage, previewDuration, previewEnd, previewFrame, readHudShareFragment, resolutionChoices, resolutions, snapPosition,
} from '../lib/hud-generator.mjs';

const presets = [
  { label: 'Welcome banner', type: 'hud', text: 'Welcome to the server!\nHave a good game.', centerX: true, y: .18, color: '#b2ecff', hold: 4 },
  { label: 'Round announcement', type: 'hud', text: 'New round', centerX: true, centerY: true, color: '#ffe6ad', hold: 1.8 },
  { label: 'Warning', type: 'dhud', text: 'Check the objective', centerX: true, y: .32, color: '#ff9468', effect: 1, hold: 2 },
  { label: 'Typewriter notice', type: 'hud', text: 'Match starting soon…', x: .04, y: .67, color: '#e1ffbf', effect: 2, hold: 2.5, fadeIn: .036, fx: .15 },
];
const docsBase = import.meta.env.BASE_URL.replace(/\/$/, '');
const formatDocs = `${docsBase}/concepts/amxx-pawn-format-strings/`;
const hudColorDocs = `${docsBase}/reference/amxx/amxmodx/set_hudmessage/`;
const scheduleDocs = `${docsBase}/reference/amxx/amxmisc/set_task_ex/`;
const taskIdDocs = `${docsBase}/guides/amxx-player-task-ids/`;
const presetChoice = ref(-1);
const spatialPairs = ref([]);
const checks = ref(null);
const props = defineProps({ backdrop: { type: String, required: true } });
const storageKey = 'hlds-run:hud-generator:v1';
let nextId = 2;
const messages = ref([newMessage('hud', 1)]);
const selected = ref(1);
const resolution = ref('1024');
const zoom = ref(1);
const showGrid = ref(false);
const gridStep = ref(.01);
const gridStepLabel = computed(() => gridStep.value.toFixed(gridStep.value === .025 ? 3 : 2));
function cycleGridStep() {
  gridStep.value = gridSteps[(gridSteps.indexOf(gridStep.value) + 1) % gridSteps.length];
}
const stretch = ref(false);
const fullPlugin = ref(false);
const broadcast = ref(false);
const scope = ref('all');
const trigger = ref('command');
const interval = ref(30);
const preview = ref(null);
const editorRoot = ref(null);
const fullControl = ref(null);
const previewControl = ref(null);
const previewExit = ref(null);
const confirmDialog = ref(null);
const confirmChange = ref(null);
let confirmReturnFocus;
const previewOnly = ref(false);
const previewFit = ref('fit');
const previewScope = ref('selected');
const editPreviewPositions = ref(false);
let returnToEditorFullscreen = false;
const isFullscreen = ref(false);
const expanded = ref(false);
let savedOverflow = '';
const output = ref(null);
const codeHost = ref(null);
const codeReady = ref(false);
const editingCode = ref(false);
const codeDraft = ref('');
const codeError = ref('');
let importSelectionId = null;
const editHost = ref(null);
const editFallback = ref(null);
const draftReady = ref(false);
let draftViewer;
let codeViewer;
let codeExtensions;
let codeTooling;
let codeToolingLoad;
let exportObserver;
const screenshot = ref('');
const status = ref('');
const shareStatus = ref('');
const shared = ref(false);
const shareLink = ref('');
const shareField = ref(null);
const previewPanel = ref(null);
const exportPanel = ref(null);
const elapsed = ref(null);
const trailElapsed = ref(null);
const playing = ref(false);
const playbackRate = ref(1);
const loopPlayback = ref(true);
const stageWidth = ref(680);
const measuredStageHeight = ref(0);
const visible = ref(false);
let request = 0;
let watchSize, watchTrailMarkers;
const trailMarkerSizes = ref(new Map());
let drag;
let initialized = false;
let editingTimeline = false;
let localDraft = defaultHudDraft();

const current = computed(() => messages.value.find(item => item.id === selected.value));
function isMoving(item) { return item?.type === 'hud' && !!item.motion && item.motion !== 'none'; }
const movingCurrent = computed(() => isMoving(current.value));
const motionProject = computed(() => messages.value.some(isMoving));
function applyMotion(event) {
  const item = current.value;
  if (!item || item.type !== 'hud') return;
  const wasMoving = isMoving(item);
  item.motion = event.currentTarget.value;
  if (!isMoving(item)) return;
  if (!wasMoving && item.motionEasing === 'linear' && !item.motionFadeIn && !item.motionFadeOut && item.motion.startsWith('enter-')) {
    item.motionEasing = 'ease-in-out';
    item.motionFadeIn = .2;
    item.motionFadeOut = .3;
  }
  if (item.centerX) item.x = .5;
  if (item.centerY) item.y = .5;
  item.centerX = false;
  item.centerY = false;
  item.sync = false;
  if (!(item.channel > 0)) item.channel = 4;
}
const screen = computed(() => resolutions[resolution.value]);
const canPosition = computed(() => !previewOnly.value || editPreviewPositions.value);
const gridActive = computed(() => previewOnly.value ? editPreviewPositions.value : showGrid.value);
const stretched = computed(() => !previewOnly.value && screen.value.stretched && stretch.value);
const stageRatio = computed(() => stretched.value ? 16 / 9 : screen.value.width / screen.value.height);
const stageHeight = computed(() => measuredStageHeight.value || stageWidth.value / stageRatio.value);
const glyphStretch = computed(() => previewOnly.value
  ? stageWidth.value / stageHeight.value / (screen.value.width / screen.value.height)
  : stretched.value ? 4 / 3 : 1);
const stageFont = computed(() => ({
  '--stage-ratio': stageRatio.value,
  '--stage-zoom': zoom.value,
  '--glyph-stretch': glyphStretch.value,
  '--hud-font': `${stageHeight.value * 15 / screen.value.height}px`,
  '--dhud-font': `${stageHeight.value * 27 / 768}px`,
  '--grid-step': `${gridStep.value * 100}%`,
}));
const normalizedLayers = computed(() => messages.value.map(item => normalizeMessage(item, item.id)));
const chosenScene = computed(() => hudMotionScenes.find(scene => presetChoice.value === `scene:${scene.id}`));
function sceneCapacity(scene, layers) {
  const decks = layers.filter(layer => layer.type === 'hud');
  const occupied = new Set(decks.map(layer => layer.channel));
  const channels = [1, 2, 3, 4].filter(channel => !occupied.has(channel));
  const sceneHudCount = scene.layers.filter(layer => layer.type === 'hud').length;
  const supplied = sceneHudCount <= channels.length && sceneHudCount + decks.length <= 4;
  const sceneDhudCount = scene.layers.length - sceneHudCount;
  const fits = layers.length + scene.layers.length <= maxHudLayers
    && layers.length - decks.length + sceneDhudCount <= 8 && supplied;
  return { channels, fits };
}
const canAddPreset = computed(() => chosenScene.value
  ? sceneCapacity(chosenScene.value, normalizedLayers.value).fits
  : Boolean(presets[presetChoice.value]) && messages.value.length < maxHudLayers);

const rendered = computed(() => normalizedLayers.value.map(item => {
  const renderedItem = { ...item, ...hudMotionPosition(item, elapsed.value), frame: previewFrame(item, elapsed.value) };
  return { ...renderedItem, parts: hudPreviewParts(renderedItem, elapsed.value) };
}));
function inPreviewScope(item) {
  return !previewOnly.value || previewScope.value !== 'selected' || item.id === selected.value;
}
const previewLayers = computed(() => rendered.value.filter(inPreviewScope));
const previewTrailPlans = computed(() => normalizedLayers.value.filter(inPreviewScope).flatMap(item => {
  const size = trailMarkerSizes.value.get(item.id);
  // styleOf clamps the marker’s border box against the same stage dimensions.
  // Horizontal glyph stretching is on its child, not on this anchor.
  const fraction = size ? { x: size.width / stageWidth.value, y: size.height / stageHeight.value } : undefined;
  const plan = buildHudPreviewTrail(item, fraction);
  return plan ? [{ plan, item }] : [];
}));
const previewTrails = computed(() => {
  const time = trailElapsed.value ?? elapsed.value;
  if (time == null) return [];
  return previewTrailPlans.value.flatMap(({ plan, item }) => hudPreviewTrail(plan, time)
    .map(segment => ({ ...segment, id: `${item.id}:${segment.step}`, color: item.color })));
});
const previewTrailEnd = computed(() => Math.max(0, ...previewTrailPlans.value.map(({ plan }) => plan.fadeEnd)));
const projectDuration = computed(() => Math.max(0, ...normalizedLayers.value
  .filter(item => item.text.trim() && (!previewOnly.value || previewScope.value !== 'selected' || item.id === selected.value))
  .map(previewEnd)));
const exportedLayers = computed(() => normalizedLayers.value.filter(item => limitText(item.text, item.type).trim()
  && (scope.value !== 'selected' || item.id === selected.value)));
const exportsMotion = computed(() => exportedLayers.value.some(isMoving));
const requiresFullExport = computed(() => exportedLayers.value.length > 1 || exportsMotion.value
  || exportedLayers.value.some(item => item.delay > 0));
watch(requiresFullExport, required => { if (required) fullPlugin.value = true; }, { flush: 'sync' });
const code = computed(() => generatePawn(messages.value, {
  full: fullPlugin.value, broadcast: broadcast.value, trigger: trigger.value, interval: interval.value,
  selectedId: scope.value === 'selected' ? selected.value ?? -1 : undefined,
}));
const overlapPairs = computed(() => {
  const layers = new Map(normalizedLayers.value.map((item, index) => [item.id, { item, index }]));
  return spatialPairs.value.flatMap(([id, otherId]) => {
    const a = layers.get(id), b = layers.get(otherId);
    if (!a || !b) return [];
    const kind = hudOverlapKind(a.item, b.item);
    return kind ? [{ id, otherId, first: a.index + 1, second: b.index + 1, kind }] : [];
  });
});
const holdOverlaps = computed(() => overlapPairs.value.filter(pair => pair.kind === 'hold'));
const overlapLabels = computed(() => {
  const numbers = {};
  for (const { id, otherId, first, second } of holdOverlaps.value) {
    (numbers[id] ??= []).push(second);
    (numbers[otherId] ??= []).push(first);
  }
  return Object.fromEntries(Object.entries(numbers)
    .map(([id, others]) => [id, 'May overlap with ' + (others.length === 1 ? 'message ' : 'messages ') + others.sort((a, b) => a - b).join(', ')]));
});
function openChecks() {
  if (!checks.value) return;
  checks.value.open = true;
  jumpTo(checks.value);
  checks.value.querySelector('summary')?.focus({ preventScroll: true });
}
const diagnostics = computed(() => {
  const present = normalizedLayers.value.map((item, index) => ({ item, index })).filter(({ item }) => item.text.trim());
  const issues = [];
  const fixed = new Map();
  for (const { item, index } of present) {
    const bytes = byteLength(item.text), limit = hudByteLimit(item.type);
    if (bytes > limit) issues.push(`Message ${index + 1}: ${bytes}/${limit} UTF-8 bytes; export trims the excess.`);
    if (previewDuration(item) <= 0) issues.push(`Message ${index + 1} has no display time.`);
    if (item.type === 'hud' && item.channel !== -1 && !(item.sync && fullPlugin.value)) {
      if (!fixed.has(item.channel)) fixed.set(item.channel, []);
      fixed.get(item.channel).push(index + 1);
    }
  }
  for (const [channel, numbers] of fixed) {
    if (numbers.length > 1) issues.push(`Messages ${numbers.join(', ')} share HUD channel ${channel}; later sends replace earlier ones.`);
  }
  const classic = present.filter(({ item }) => item.type === 'hud').length;
  if (classic > 4) issues.push('Only four classic HUD channels can be visible together.');
  if (present.length - classic > 8) issues.push('The game only stacks eight DHUD messages at a time.');
  return [
    ...issues,
    ...holdOverlaps.value.map(({ first, second }) => `Messages ${first} and ${second} overlap while both are fully visible.`),
  ];
});

function observeTrailMarkers() {
  if (!watchTrailMarkers || !preview.value) return;
  watchTrailMarkers.disconnect();
  for (const marker of preview.value.querySelectorAll('[data-trail-layer]')) {
    watchTrailMarkers.observe(marker, { box: 'border-box' });
  }
}

function measureOverlaps() {
  if (!preview.value || !visible.value || previewOnly.value || elapsed.value !== null) return;
  const stage = preview.value.getBoundingClientRect();
  const items = [...preview.value.querySelectorAll('.hud-marker')].map((marker, index) => {
    const item = normalizedLayers.value[index], box = marker.querySelector('.hud-marker-text');
    if (!box || !item?.text.trim()) return null;
    const range = document.createRange();
    range.selectNodeContents(box);
    const lines = [...range.getClientRects()];
    return { id: item.id, lines };
  }).filter(Boolean);
  const hits = [];
  for (let i = 0; i < items.length; i++) {
    for (const b of items.slice(i + 1)) {
      const a = items[i];
      if (a.lines.some(r => b.lines.some(s => Math.min(r.right, s.right, stage.right) - Math.max(r.left, s.left, stage.left) > 1
        && Math.min(r.bottom, s.bottom, stage.bottom) - Math.max(r.top, s.top, stage.top) > 1))) {
        hits.push([a.id, b.id]);
      }
    }
  }
  spatialPairs.value = hits;
}

function snapshot() {
  return {
    messages: messages.value,
    selectedIndex: messages.value.findIndex(item => item.id === selected.value),
    resolution: resolution.value, zoom: zoom.value, showGrid: showGrid.value, gridStep: gridStep.value, stretch: stretch.value,
    fullPlugin: fullPlugin.value, broadcast: broadcast.value, scope: scope.value, trigger: trigger.value, interval: interval.value,
  };
}
function applyDraft(draft) {
  const clean = normalizeHudDraft(draft);
  nextId = clean.messages.length + 1;
  messages.value = clean.messages;
  selected.value = messages.value[clean.selectedIndex]?.id ?? null;
  resolution.value = clean.resolution;
  zoom.value = clean.zoom;
  showGrid.value = clean.showGrid;
  gridStep.value = clean.gridStep;
  stretch.value = clean.stretch;
  broadcast.value = clean.broadcast;
  scope.value = clean.scope;
  fullPlugin.value = clean.fullPlugin || requiresFullExport.value;
  trigger.value = clean.trigger ?? 'command';
  interval.value = clean.interval ?? 30;
}
function persistLocal() {
  localDraft = normalizeHudDraft(snapshot());
  try {
    localStorage.setItem(storageKey, JSON.stringify(localDraft));
    return true;
  } catch {
    return false;
  }
}
function applyHash() {
  const result = readHudShareFragment(location.hash);
  shareLink.value = '';
  if (result.kind === 'share') {
    if (!shared.value) localDraft = normalizeHudDraft(snapshot());
    shared.value = true;
    applyDraft(result.draft);
    shareStatus.value = 'Shared setup opened. Your local draft is unchanged.';
  } else {
    if (shared.value) applyDraft(localDraft);
    shared.value = false;
    shareStatus.value = result.kind === 'invalid' ? 'That HUD setup link is invalid or unsupported. Showing your local draft.' : '';
  }
}
function dropShareFragment() {
  history.replaceState(history.state, '', location.pathname + location.search);
  shared.value = false;
  shareLink.value = '';
}
function returnToLocal() {
  applyDraft(localDraft);
  dropShareFragment();
  shareStatus.value = 'Back to your local draft.';
}
function replaceLocal() {
  dropShareFragment();
  shareStatus.value = persistLocal()
    ? 'Shared setup saved as your local draft.'
    : 'Using this setup in the current tab. The browser could not save it.';
}
function reportAnalyticsGoal(goal) {
  window.dispatchEvent(new CustomEvent('hlds:analytics-goal', { detail: goal }));
}
async function shareSetup() {
  let link;
  try {
    link = location.origin + location.pathname + createHudShareFragment(snapshot());
    if (link.length > maxHudShareLength) throw new RangeError();
  } catch {
    shareLink.value = '';
    shareStatus.value = 'This setup is too long for a share link. Shorten it or download the Pawn code instead.';
    return;
  }
  try {
    await navigator.clipboard.writeText(link);
    shareLink.value = link;
    shareStatus.value = 'Setup link copied.';
    reportAnalyticsGoal('hud_share_setup');
  } catch {
    shareLink.value = link;
    shareStatus.value = 'Copy the selected link to share this setup.';
    await nextTick();
    shareField.value?.focus();
    shareField.value?.select();
  }
}
function syncFullscreen() {
  const wasFullscreen = isFullscreen.value;
  isFullscreen.value = document.fullscreenElement === editorRoot.value;
  if (wasFullscreen && !isFullscreen.value) {
    const wasPreview = previewOnly.value;
    if (wasPreview) resetPreviewMode();
    void nextTick(() => (wasPreview ? previewControl : fullControl).value?.focus({ preventScroll: true }));
  }
}
async function enterFullscreen(focusTarget) {
  if (!isFullscreen.value && !expanded.value) {
    if (editorRoot.value?.requestFullscreen) {
      try {
        await editorRoot.value.requestFullscreen();
        await nextTick();
        focusTarget.value?.focus({ preventScroll: true });
        return;
      } catch { /* iOS and embedded browsers may block fullscreen. */ }
    }
    savedOverflow = document.documentElement.style.overflow;
    expanded.value = true;
    document.documentElement.style.overflow = 'hidden';
  }
  await nextTick();
  focusTarget.value?.focus({ preventScroll: true });
}
async function leaveFullscreen(focusTarget) {
  if (isFullscreen.value) await document.exitFullscreen().catch(() => {});
  if (expanded.value) {
    expanded.value = false;
    document.documentElement.style.overflow = savedOverflow;
  }
  await nextTick();
  focusTarget.value?.focus({ preventScroll: true });
}
function toggleFullscreen() {
  return isFullscreen.value || expanded.value ? leaveFullscreen(fullControl) : enterFullscreen(fullControl);
}
async function enterPreviewMode() {
  returnToEditorFullscreen = isFullscreen.value || expanded.value;
  stop();
  previewOnly.value = true;
  await enterFullscreen(previewExit);
}
function resetPreviewMode() {
  previewOnly.value = false;
  editPreviewPositions.value = false;
  returnToEditorFullscreen = false;
  stop();
}
async function closePreviewMode() {
  const keepFullscreen = returnToEditorFullscreen;
  resetPreviewMode();
  if (!keepFullscreen) await leaveFullscreen(previewControl);
  else await nextTick(() => previewControl.value?.focus({ preventScroll: true }));
}
function onFullscreenKey(event) {
  if (!expanded.value || !editorRoot.value || confirmDialog.value?.open) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    void (previewOnly.value ? closePreviewMode() : toggleFullscreen());
  } else if (event.key === 'Tab') {
    const focusable = [...editorRoot.value.querySelectorAll('button:not(:disabled), select:not(:disabled), input:not(:disabled), textarea:not(:disabled), a[href], [tabindex="0"]')]
      .filter(el => el.tabIndex >= 0 && el.getClientRects().length);
    const first = focusable[0], last = focusable.at(-1), active = document.activeElement;
    if (event.shiftKey && active === first) { event.preventDefault(); last?.focus(); }
    else if (!event.shiftKey && active === last) { event.preventDefault(); first?.focus(); }
  }
}
function jumpTo(panel) {
  panel?.focus({ preventScroll: true });
  panel?.scrollIntoView({ block: 'start' });
}

onMounted(() => {
  try {
    localDraft = normalizeHudDraft(JSON.parse(localStorage.getItem(storageKey) || 'null'));
  } catch { /* The editor also works with local storage disabled. */ }
  applyDraft(localDraft);
  applyHash();
  window.addEventListener('hashchange', applyHash);
  document.addEventListener('fullscreenchange', syncFullscreen);
  document.addEventListener('keydown', onFullscreenKey);
  initialized = true;
  if (typeof ResizeObserver === 'function') {
    watchSize = new ResizeObserver(items => {
      const rect = items[0]?.contentRect;
      if (rect?.width > 0 && rect.height > 0) {
        stageWidth.value = rect.width;
        measuredStageHeight.value = rect.height;
      }
    });
    if (preview.value) watchSize.observe(preview.value);
    watchTrailMarkers = new ResizeObserver(items => {
      const updated = new Map(trailMarkerSizes.value);
      let changed = false;
      for (const { target, borderBoxSize } of items) {
        const id = Number(target.dataset.trailLayer);
        const width = borderBoxSize?.[0]?.inlineSize ?? target.offsetWidth;
        const height = borderBoxSize?.[0]?.blockSize ?? target.offsetHeight;
        const previous = updated.get(id);
        // Keep the last known border box when the text disappears but its tail remains.
        if (width > 0 && height > 0 && (width !== previous?.width || height !== previous?.height)) {
          updated.set(id, { width, height });
          changed = true;
        }
      }
      if (changed) trailMarkerSizes.value = updated;
    });
    observeTrailMarkers();
  }
  visible.value = true;
  // Keep the preview interactive without loading the editor below it.
  if (typeof IntersectionObserver === 'function' && exportPanel.value) {
    exportObserver = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      exportObserver?.disconnect();
      prepareCodeViewer();
    }, { rootMargin: '240px 0px' });
    exportObserver.observe(exportPanel.value);
  }
});

watch([messages, selected, resolution, zoom, showGrid, gridStep, stretch, fullPlugin, broadcast, scope, trigger, interval], () => {
  if (initialized && !shared.value) persistLocal();
}, { deep: true });

watch(messages, () => { if (!editingTimeline) stop(); }, { deep: true, flush: 'sync' });
watch([normalizedLayers, previewOnly, previewScope, selected], ([layers]) => {
  const existing = new Set(layers.map(item => item.id));
  const sizes = trailMarkerSizes.value;
  if ([...sizes.keys()].some(id => !existing.has(id))) {
    trailMarkerSizes.value = new Map([...sizes].filter(([id]) => existing.has(id)));
  }
  observeTrailMarkers();
}, { flush: 'post' });
watch(code, updateCodeViewer, { flush: 'post' });
watch([normalizedLayers, stageFont, stageWidth, visible, previewOnly, () => elapsed.value === null], measureOverlaps, { flush: 'post' });
onUnmounted(() => {
  window.removeEventListener('hashchange', applyHash);
  document.removeEventListener('fullscreenchange', syncFullscreen);
  document.removeEventListener('keydown', onFullscreenKey);
  if (expanded.value) document.documentElement.style.overflow = savedOverflow;
  cancelAnimationFrame(request);
  watchSize?.disconnect();
  watchTrailMarkers?.disconnect();
  exportObserver?.disconnect();
  codeViewer?.destroy();
  draftViewer?.destroy();
  if (screenshot.value) URL.revokeObjectURL(screenshot.value);
});

function add(type, from) {
  if (messages.value.length >= maxHudLayers) return;
  const id = nextId++;
  const item = from ? { ...from, id } : newMessage(type, id, messages.value.length);
  if (from && from.type === 'hud' && !isMoving(from)) item.channel = -1;
  messages.value.push(item);
  selected.value = id;
}
function applyScene(scene, replace = false) {
  const { channels, fits } = sceneCapacity(scene, replace ? [] : normalizedLayers.value);
  if (!fits) return;
  stop();
  if (editingCode.value) closeCodeEditing();
  const added = scene.layers.map(layer => {
    const id = nextId++;
    return normalizeMessage({
      ...newMessage(layer.type, id), ...layer, centerX: false, centerY: false,
      channel: layer.type === 'hud' ? channels.shift() : -1,
    }, id);
  });
  if (replace) {
    messages.value = added;
    scope.value = 'all';
  } else messages.value.push(...added);
  selected.value = added[0].id;
  presetChoice.value = -1;
  status.value = replace ? `Loaded ${scene.label}.` : `Added ${scene.label}; existing messages are unchanged.`;
}
function addPreset() {
  if (chosenScene.value) return applyScene(chosenScene.value);
  const preset = presets[presetChoice.value];
  if (!preset || messages.value.length >= maxHudLayers) return;
  const { type } = preset;
  add(type, normalizeMessage({ ...newMessage(type, 0), ...preset }, 0));
  presetChoice.value = -1;
}
function removeMessage(id) {
  const index = messages.value.findIndex(item => item.id === id);
  if (index < 0) return;
  messages.value.splice(index, 1);
  if (selected.value === id) selected.value = messages.value[Math.min(index, messages.value.length - 1)]?.id ?? null;
}
async function requestConfirmation(action, event) {
  confirmReturnFocus = event?.currentTarget;
  confirmChange.value = action;
  await nextTick();
  if (confirmDialog.value?.showModal) confirmDialog.value.showModal();
  else if (window.confirm(action.kind === 'reset' ? 'Reset this setup to defaults?' : action.kind === 'scene' ? 'Replace the current messages with this scene?' : 'Remove this message?')) applyConfirmation();
  else finishConfirmation();
}
function finishConfirmation() {
  confirmChange.value = null;
  void nextTick(() => {
    const target = confirmReturnFocus?.isConnected ? confirmReturnFocus : editorRoot.value?.querySelector('.hud-layer-header .hud-add');
    target?.focus({ preventScroll: true });
    confirmReturnFocus = undefined;
  });
}
function applyConfirmation() {
  const action = confirmChange.value;
  if (!action) return;
  if (action.kind === 'delete') removeMessage(action.id);
  else if (action.kind === 'scene') applyScene(action.scene, true);
  else {
    stop();
    if (editingCode.value) closeCodeEditing();
    applyDraft(defaultHudDraft());
    clearScreenshot();
    playbackRate.value = 1;
    loopPlayback.value = true;
    presetChoice.value = -1;
    previewFit.value = 'fit';
    previewScope.value = 'selected';
    shareLink.value = '';
    if (shared.value) {
      // Reset the current shared view, not the recipient's local draft.
      history.replaceState(history.state, '', location.pathname + location.search);
      shareStatus.value = 'Shared view reset. Your local draft is unchanged.';
    } else {
      shareStatus.value = '';
      persistLocal();
    }
    status.value = 'Setup reset to defaults.';
  }
  if (confirmDialog.value?.open) confirmDialog.value.close(); else finishConfirmation();
}
function stop() {
  cancelAnimationFrame(request);
  elapsed.value = null;
  trailElapsed.value = null;
  playing.value = false;
}
function scrubTimeline(value) {
  cancelAnimationFrame(request);
  playing.value = false;
  trailElapsed.value = null;
  elapsed.value = Math.max(0, value);
}
function changeTimeline(id, key, value) {
  changeTimelinePhases(id, { [key]: value });
}
function changeTimelinePhases(id, updates) {
  const layer = messages.value.find(item => item.id === id);
  if (!layer) return;
  selected.value = id;
  cancelAnimationFrame(request);
  playing.value = false;
  trailElapsed.value = null;
  editingTimeline = true;
  Object.assign(layer, updates);
  editingTimeline = false;
}
const motionFieldNormalizers = { motionRate: normalizeMotionRate, motionTime: normalizeMotionTime, motionStrength: normalizeMotionStrength, motionFadeIn: normalizeMotionFadeIn, motionFadeOut: normalizeMotionFadeOut };
function commitMotionField(event, key) {
  const item = current.value, field = event.currentTarget;
  if (!isMoving(item)) return;
  const raw = field.valueAsNumber;
  const value = motionFieldNormalizers[key](Number.isFinite(raw) ? raw : item[key]);
  item[key] = value;
  field.value = String(value);
}
function commitAlpha(event, key) {
  const field = event.currentTarget;
  const layer = current.value;
  if (!layer) return;
  const value = Math.round(bounded(field.valueAsNumber, 0, 255, layer[key]));
  layer[key] = value;
  field.value = String(value);
}
function cyclePlaybackRate() {
  playbackRate.value = playbackRate.value === 1 ? .5 : playbackRate.value === .5 ? .25 : 1;
}
function play() {
  if (playing.value) {
    cancelAnimationFrame(request);
    playing.value = false;
    return;
  }
  if (!projectDuration.value) return;
  cancelAnimationFrame(request);
  // A paused preview-only tail resumes at its frozen time. A finished run replays.
  let clock = trailElapsed.value != null && trailElapsed.value < previewTrailEnd.value
    ? trailElapsed.value : elapsed.value != null && elapsed.value < projectDuration.value ? elapsed.value : 0;
  elapsed.value = Math.min(clock, projectDuration.value);
  trailElapsed.value = clock > elapsed.value ? clock : null;
  let previousFrame = performance.now();
  playing.value = true;
  function tick(now) {
    const duration = projectDuration.value;
    if (!duration) return stop();
    // Allow the preview trail to finish without extending the exported message or playhead.
    const playbackEnd = Math.max(duration, previewTrailEnd.value);
    const next = clock + Math.max(0, now - previousFrame) * playbackRate.value / 1000;
    previousFrame = now;
    clock = loopPlayback.value ? next % playbackEnd : Math.min(next, playbackEnd);
    elapsed.value = Math.min(clock, duration);
    trailElapsed.value = clock > duration ? clock : null;
    if (!loopPlayback.value && clock >= playbackEnd) {
      playing.value = false;
      return;
    }
    request = requestAnimationFrame(tick);
  }
  request = requestAnimationFrame(tick);
}
function startDrag(event, item) {
  if (event.button !== 0 || !preview.value || !canPosition.value) return;
  selected.value = item.id;
  stop();
  if (isMoving(item)) item = normalizedLayers.value.find(layer => layer.id === item.id) ?? item;
  event.currentTarget.setPointerCapture(event.pointerId);
  const rect = preview.value.getBoundingClientRect();
  drag = { id: item.id, pointer: event.pointerId, rect, sx: event.clientX, sy: event.clientY,
    x: item.centerX ? .5 : item.x, y: item.centerY ? .5 : item.y, moved: false };
}
function shiftTo(item, axis, value) {
  item[axis] = snapPosition(value, gridActive.value ? gridStep.value : 0);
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
  if (!match || !canPosition.value) return;
  const item = messages.value.find(message => message.id === id);
  if (!item) return;
  event.preventDefault();
  selected.value = id;
  const [axis, direction] = match;
  const normalized = normalizeMessage(item, item.id);
  const centered = axis === 'x' ? item.centerX : item.centerY;
  const step = gridActive.value ? gridStep.value : .01;
  shiftTo(item, axis, (centered ? .5 : normalized[axis]) + direction * step * (event.shiftKey ? 5 : 1));
}

function styleOf(item) {
  return {
    left: `${(item.centerX ? .5 : item.x) * 100}%`,
    top: `${(item.centerY ? .5 : item.y) * 100}%`,
    transform: `translate(${item.centerX ? '-50%' : `min(0px, calc(${stageWidth.value * (1 - item.x)}px - 100%))`}, ${item.centerY ? '-50%' : `min(0px, calc(${stageHeight.value * (1 - item.y)}px - 100%))`})`,
    opacity: item.frame.opacity,
    color: item.color,
    textAlign: item.centerX ? 'center' : 'left',
  };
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
function prepareCodeViewer() {
  codeToolingLoad ??= import('../lib/code-viewer').then(async tooling => {
    codeExtensions = await tooling.codeHighlighting('pawn');
    codeTooling = tooling;
    updateCodeViewer();
  }).catch(() => { /* Keep both native textareas available. */ });
}
function updateCodeViewer() {
  if (!codeTooling || !codeHost.value || editingCode.value) return;
  if (!codeViewer && document.activeElement === output.value) return;
  if (!codeViewer && output.value?.offsetHeight) {
    codeHost.value.style.setProperty('--hud-generated-code-height', output.value.offsetHeight + 'px');
  }
  const scroll = codeViewer?.scrollDOM.scrollTop ?? 0;
  codeViewer?.destroy();
  codeViewer = undefined;
  codeReady.value = Boolean(code.value);
  if (!codeReady.value) return;
  // The documentation viewer builds fold ranges from a fixed document. Recreate
  // its read-only state when the generated program changes.
  codeViewer = codeTooling.createCodeViewer(codeHost.value, code.value, 'Generated Pawn code', codeExtensions);
  codeViewer.scrollDOM.scrollTop = scroll;
}
async function openCodeEditing() {
  importSelectionId = scope.value === 'selected' ? selected.value : null;
  codeDraft.value = exportsMotion.value ? '' : code.value;
  codeError.value = '';
  editingCode.value = true;
  await nextTick();
  if (codeTooling && editHost.value) {
    // The full documentation viewer's fold cache is for fixed source files.
    // These first two extensions are just Pawn parsing and token highlighting.
    draftViewer = codeTooling.createCodeViewer(editHost.value, codeDraft.value, 'Editable Pawn code',
      codeExtensions.slice(0, 2), undefined, { editable: true, onChange: text => { codeDraft.value = text; } });
    draftReady.value = true;
    await nextTick();
    draftViewer.focus();
  } else {
    // Let the first edit proceed with native controls if the editor is still loading.
    editFallback.value?.focus();
    prepareCodeViewer();
  }
}
async function loadPawnSource(event) {
  const input = event.currentTarget, file = input.files?.[0];
  input.value = '';
  if (!file) return;
  if (file.size > 48 * 1024) { codeError.value = 'Select a Pawn source file no larger than 48 KiB.'; return; }
  try {
    const source = await file.text();
    if (!editingCode.value) return;
    if (draftViewer) draftViewer.dispatch({ changes: { from: 0, to: draftViewer.state.doc.length, insert: source } });
    else codeDraft.value = source;
    codeError.value = '';
  } catch {
    codeError.value = 'Could not read the file.';
  }
}
function closeCodeEditing() {
  draftViewer?.destroy();
  draftViewer = undefined;
  draftReady.value = false;
  editingCode.value = false;
  codeError.value = '';
  void nextTick(updateCodeViewer);
}
function applyCodeEditing() {
  try {
    const imported = parseHudPawn(codeDraft.value);
    const previous = messages.value;
    if (importSelectionId != null) {
      const index = previous.findIndex(item => item.id === importSelectionId);
      if (index < 0 || !imported.messages.length || imported.messages.length !== 1) {
        throw new Error('Selected-only editing needs one set/show pair and the original message. Switch Output Messages to All layers to import multiple messages.');
      }
      const updated = imported.messages[0], old = previous[index];
      const next = [...previous];
      next[index] = { ...updated, id: old.id, x: updated.centerX ? old.x : updated.x, y: updated.centerY ? old.y : updated.y };
      messages.value = next;
      selected.value = old.id;
    } else {
      const oldIndex = Math.max(0, previous.findIndex(item => item.id === selected.value));
      messages.value = imported.messages.map((item, index) => {
        const old = previous[index];
        return { ...item, id: nextId++, x: item.centerX && old ? old.x : item.x, y: item.centerY && old ? old.y : item.y };
      });
      selected.value = messages.value[Math.min(messages.value.length - 1, oldIndex)]?.id ?? null;
    }
    if (!imported.trigger || imported.trigger === 'command') broadcast.value = imported.broadcast;
    trigger.value = imported.trigger ?? 'command';
    interval.value = imported.interval ?? 30;
    fullPlugin.value = imported.fullPlugin || requiresFullExport.value;
    stop();
    closeCodeEditing();
    status.value = 'Pawn changes applied to the preview.';
  } catch (error) {
    codeError.value = error instanceof Error ? error.message : 'Could not read the edited Pawn code.';
  }
}
function selectGeneratedCode() {
  if (codeViewer) {
    codeViewer.focus();
    codeViewer.dispatch({ selection: { anchor: 0, head: codeViewer.state.doc.length } });
  } else {
    output.value?.focus();
    output.value?.select();
  }
}
async function copyCode() {
  try {
    await navigator.clipboard.writeText(code.value);
    status.value = 'Pawn code copied.';
    reportAnalyticsGoal('hud_copy_pawn');
  } catch {
    selectGeneratedCode();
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
  reportAnalyticsGoal('hud_download_pawn');
}
</script>

<template>
  <Teleport to="body" :disabled="!expanded">
  <div ref="editorRoot" class="hud-tool not-content" :class="{ 'hud-expanded': expanded, 'hud-preview-only': previewOnly, 'hud-preview-fill': previewOnly && previewFit === 'stretch', 'hud-preview-arranging': previewOnly && editPreviewPositions }"
    :role="expanded ? 'dialog' : undefined" :aria-modal="expanded ? 'true' : undefined" :aria-label="previewOnly ? 'Fullscreen game preview' : 'HUD and DHUD editor'">
    <noscript>Enable JavaScript to edit HUD messages and generate AMX Mod X code.</noscript>
    <div class="hud-workspace">
      <section ref="previewPanel" tabindex="-1" class="hud-panel" aria-labelledby="hud-preview-title">
        <header v-show="!previewOnly" class="hud-panel-head">
          <div><p class="hud-kicker">01 · POSITION</p><h2 id="hud-preview-title">Game preview</h2></div>
          <div class="hud-buttons">
            <button type="button" class="hud-icon-button" :disabled="!visible" aria-label="Copy setup link"
              aria-description="The link includes the message text and settings, but not the screenshot."
              title="Copy setup link (message text included)" @click="shareSetup">
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13.5 14 9.5m-6 7.5-1.5 1.5a3.5 3.5 0 0 1-5-5L5 10a3.5 3.5 0 0 1 5 0m4 4a3.5 3.5 0 0 0 5 0l3.5-3.5a3.5 3.5 0 0 0-5-5L16 7" /></svg>
            </button>
            <button ref="previewControl" type="button" class="hud-icon-button" :disabled="!visible || !code"
              aria-label="Fullscreen preview" title="Fullscreen preview (without editor)" @click="enterPreviewMode">
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">
                <rect x="3" y="5" width="18" height="14" rx="2" /><path d="M7 11V9h2m6 0h2v2m0 2v2h-2m-6 0H7v-2" />
              </svg>
            </button>
            <button ref="fullControl" type="button" class="hud-icon-button" :aria-pressed="expanded || isFullscreen"
              :aria-label="expanded || isFullscreen ? 'Exit fullscreen' : 'Fullscreen'"
              :title="expanded || isFullscreen ? 'Exit fullscreen (Esc)' : 'Fullscreen'"
              :disabled="!visible" @click="toggleFullscreen">
              <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5">
                <path :d="expanded || isFullscreen ? 'M2 5h3V2m6 0v3h3M2 11h3v3m6 0v-3h3' : 'M6 2H2v4m8-4h4v4M2 10v4h4m8-4v4h-4'" />
              </svg>
            </button>
          </div>
        </header>
        <div v-if="previewOnly" class="hud-preview-controls" role="group" aria-label="Fullscreen preview controls">
          <button ref="previewExit" type="button" @click="closePreviewMode">Back to editor</button>
          <label>Preview resolution
            <select v-model="resolution">
              <option v-for="[key, preset] in resolutionChoices" :key="key" :value="key">{{ preset.width }} × {{ preset.height }}</option>
            </select>
          </label>
          <label>Screen fit
            <select v-model="previewFit"><option value="fit">Keep proportions</option><option value="stretch">Stretch to screen</option></select>
          </label>
          <label v-if="messages.length > 1">Preview messages
            <select v-model="previewScope" @change="stop"><option value="selected">Selected only</option><option value="all">All layers</option></select>
          </label>
          <label class="hud-check"><input v-model="editPreviewPositions" type="checkbox" @change="stop" /> Edit positions</label>
          <button v-if="editPreviewPositions" type="button" class="hud-grid-step"
            :aria-label="`Grid step ${gridStepLabel}. Click to cycle sizes.`" @click="cycleGridStep">Grid step · {{ gridStepLabel }}</button>
          <button type="button" class="hud-speed-button" :aria-label="`Playback speed: ${playbackRate}×. Click to change.`"
            title="Change playback speed" @click="cyclePlaybackRate">{{ playbackRate }}×</button>
          <label class="hud-check"><input v-model="loopPlayback" type="checkbox" /> Loop</label>
          <button type="button" class="hud-primary" :disabled="!projectDuration" @click="play">{{ playing ? 'Pause' : 'Play effects' }}</button>
          <button v-if="elapsed !== null" type="button" @click="stop">Show static</button>
        </div>
        <div v-if="!previewOnly && (shared || shareLink || shareStatus)" class="hud-share-feedback">
          <div v-if="shared" class="hud-share-loaded">
            <p>Shared setup. Your local draft is unchanged.</p>
            <div class="hud-buttons">
              <button type="button" @click="returnToLocal">Back to my draft</button>
              <button type="button" @click="replaceLocal">Replace my local draft</button>
            </div>
          </div>
          <div v-if="shareLink || shareStatus" class="hud-share-receipt">
            <p v-if="shareStatus" role="status">{{ shareStatus }}</p>
            <input v-if="shareLink" ref="shareField" :value="shareLink" aria-label="Last generated setup link"
              type="url" readonly @focus="$event.target.select()" />
          </div>
        </div>
        <div v-show="!previewOnly" class="hud-toolbar">
          <label>Resolution
            <select v-model="resolution">
              <option v-for="[key, preset] in resolutionChoices" :key="key" :value="key">{{ preset.width }} × {{ preset.height }} · {{ preset.aspect }}</option>
            </select>
          </label>
          <label>Zoom
            <select v-model.number="zoom">
              <option :value="1">Fit</option><option :value="1.5">150%</option><option :value="2">200%</option>
            </select>
          </label>
          <label class="hud-check"><input v-model="showGrid" type="checkbox" /> Grid &amp; snap</label>
          <button v-if="showGrid" type="button" class="hud-grid-step"
            :aria-label="`Grid step ${gridStepLabel}. Click to cycle sizes.`" @click="cycleGridStep">Grid step · {{ gridStepLabel }}</button>
          <label v-if="screen.stretched" class="hud-check"><input v-model="stretch" type="checkbox" /> Stretch 4:3 to 16:9</label>
          <span v-if="stretched" class="hud-aspect-info">Source 4:3 → display 16:9</span>
        </div>
        <div class="hud-scroll" tabindex="0" aria-label="Scrollable preview">
          <div ref="preview" class="hud-screen" :class="{ 'has-grid': gridActive, 'is-wide-stretch': stretched }" :style="{ ...stageFont }">
            <img class="hud-backdrop" :src="screenshot || backdrop" alt="" draggable="false" />
            <template v-if="!screenshot">
              <span class="hud-cross" aria-hidden="true"></span>
              <div class="hud-overlay" aria-hidden="true"><span>+ 100 &nbsp; ◈ 100</span><span>◷ 1:55</span><span>$ 800</span></div>
            </template>
            <svg v-if="previewTrails.length" class="hud-motion-trail" viewBox="0 0 100 100"
              preserveAspectRatio="none" aria-hidden="true" focusable="false">
              <line v-for="segment in previewTrails" :key="segment.id" :x1="segment.from.x * 100" :y1="segment.from.y * 100"
                :x2="segment.to.x * 100" :y2="segment.to.y * 100" :stroke="segment.color" :stroke-opacity="segment.opacity"
                vector-effect="non-scaling-stroke" />
            </svg>
            <button v-for="(item, index) in previewLayers" v-show="item.frame.text.trim() && (item.frame.opacity > 0 || elapsed === null)"
              :key="item.id" type="button" class="hud-marker" :data-trail-layer="isPreviewTrailLayer(item) ? item.id : undefined"
              :class="[item.type, { 'is-selected': canPosition && item.id === selected && elapsed === null, 'is-stretched': stretched || previewOnly, 'has-overlap': !previewOnly && !!overlapLabels[item.id] }]"
              :aria-label="'Move ' + item.type.toUpperCase() + ' message ' + (index + 1) + (!previewOnly && overlapLabels[item.id] ? '. ' + overlapLabels[item.id] : '')" :tabindex="canPosition ? undefined : -1" :style="styleOf(item)"
              @focus="selected = item.id" @click="selected = item.id" @keydown="nudge($event, item.id)"
              @pointerdown="startDrag($event, item)" @pointermove="dragMove"
              @pointerup="drag = null" @pointercancel="drag = null" @lostpointercapture="drag = null"
            ><span class="hud-marker-text"><span v-for="(part, partIndex) in item.parts.visible" :key="partIndex" :style="{ color: part.color }">{{ part.text }}</span><span class="hud-not-yet">{{ item.parts.hidden }}</span></span><span v-if="!previewOnly && overlapLabels[item.id]" class="hud-marker-warning" aria-hidden="true">⚠</span></button>
          </div>
        </div>
        <div v-if="current" v-show="!previewOnly" class="hud-position-bar" role="group" aria-label="Message position">
          <strong>{{ movingCurrent ? 'End position' : 'Position' }}</strong>
          <label>X <input v-model.number="current.x" type="number" min="0" max="1" :step="showGrid ? gridStep : 0.001" :disabled="current.centerX" /></label>
          <label v-if="!movingCurrent" class="hud-check"><input v-model="current.centerX" type="checkbox" /> Center X</label>
          <label>Y <input v-model.number="current.y" type="number" min="0" max="1" :step="showGrid ? gridStep : 0.001" :disabled="current.centerY" /></label>
          <label v-if="!movingCurrent" class="hud-check"><input v-model="current.centerY" type="checkbox" /> Center Y</label>
        </div>
        <HudTimeline v-show="!previewOnly" :playhead="elapsed ?? 0" :project-duration="projectDuration"
          :layers="normalizedLayers" :selected-id="selected" :overlap-labels="overlapLabels"
          :can-duplicate="messages.length < maxHudLayers"
          @seek="scrubTimeline" @select-layer="selected = $event" @change-phase="changeTimeline" @change-phases="changeTimelinePhases"
          @duplicate-layer="add($event.type, $event)" @remove-layer="requestConfirmation({kind:'delete', id:$event.id, index:$event.index}, $event.event)">
          <template #layers>
            <div class="hud-layer-strip">
              <div class="hud-layer-header">
                <span>{{ messages.length }} {{ messages.length === 1 ? 'message' : 'messages' }}</span>
                <div class="hud-buttons">
                  <button type="button" class="hud-add" :disabled="!visible || messages.length >= maxHudLayers" @click="add('hud')">+ HUD</button>
                  <button type="button" class="hud-add" :disabled="!visible || messages.length >= maxHudLayers" @click="add('dhud')">+ DHUD</button>
                  <button type="button" class="hud-reset" :disabled="!visible" @click="requestConfirmation({kind:'reset'}, $event)">Reset</button>
                </div>
              </div>
              <div class="hud-presets">
                <label>Quick preset
                  <select v-model.number="presetChoice" :disabled="!visible">
                    <option :value="-1">Choose a preset</option>
                    <optgroup label="Single messages">
                      <option v-for="(preset, index) in presets" :key="preset.label" :value="index">{{ preset.label }} · {{ preset.type.toUpperCase() }}</option>
                    </optgroup>
                    <optgroup label="Scenes">
                      <option v-for="scene in hudMotionScenes" :key="scene.id" :value="`scene:${scene.id}`">{{ scene.label }}</option>
                    </optgroup>
                  </select>
                </label>
                <button type="button" :disabled="!visible || !canAddPreset" @click="addPreset">{{ chosenScene ? 'Add scene' : 'Add preset' }}</button>
                <button v-if="chosenScene && messages.length" type="button" :disabled="!visible" @click="requestConfirmation({kind:'scene', scene:chosenScene}, $event)">Replace messages…</button>
              </div>
              <p v-if="chosenScene" class="hud-bytes">{{ canAddPreset ? 'Adding a scene keeps your existing messages.' : 'This scene does not fit the free HUD channels or layer slots. Remove layers or replace the current messages.' }}
                After loading, adjust each layer’s text, motion and timing on the timeline.</p>
            </div>
          </template>
          <div class="hud-timeline-transport" role="group" aria-label="Timeline playback">
            <button type="button" class="hud-primary hud-icon-button" :aria-label="playing ? 'Pause effects' : 'Play effects'" :title="playing ? 'Pause effects' : 'Play effects'" :disabled="!visible || !projectDuration" @click="play">
              <svg aria-hidden="true" viewBox="0 0 16 16" width="12" height="12" fill="currentColor">
                <path :d="playing ? 'M4 3h3v10H4zm5 0h3v10H9z' : 'M3 2l11 6-11 6z'" />
              </svg>
            </button>
            <button type="button" class="hud-speed-button" :aria-label="`Playback speed: ${playbackRate}×. Click to change.`"
              title="Change playback speed" @click="cyclePlaybackRate">{{ playbackRate }}×</button>
            <label class="hud-check"><input v-model="loopPlayback" type="checkbox" /> Loop</label>
            <button v-if="elapsed !== null" type="button" @click="stop">Edit layout</button>
          </div>
        </HudTimeline>
        <details v-if="current" v-show="!previewOnly" open class="hud-message-settings">
          <summary>Text &amp; appearance</summary>
          <div class="hud-form">
            <div class="hud-text-field">
              <label>Message text<textarea v-model="current.text" rows="2" maxlength="1200" spellcheck="false"></textarea></label>
              <p class="hud-bytes" :class="{ 'hud-warning': byteLength(current.text) > hudByteLimit(current.type) }">
                {{ byteLength(current.text) }} / {{ hudByteLimit(current.type) }} UTF-8 bytes
                <span v-if="byteLength(current.text) > hudByteLimit(current.type)">· Export trims the excess.</span>
              </p>
            </div>
            <div class="hud-form-grid">
              <label>Type<select class="hud-compact-select" v-model="current.type"><option value="hud">HUD</option><option value="dhud">DHUD</option></select></label>
              <label>Text color <input v-model="current.color" type="color" /></label>
              <label v-if="current.type === 'hud'">Position motion
                <select class="hud-compact-select" :value="current.motion || 'none'" @change="applyMotion">
                  <option value="none">None</option>
                  <optgroup v-for="[group, choices] in hudMotionGroups" :key="group" :label="group">
                    <option v-for="[value, label] in choices" :key="value" :value="value">{{ label }}</option>
                  </optgroup>
                </select>
              </label>
              <label v-if="!movingCurrent">Effect<select class="hud-compact-select" v-model.number="current.effect">
                <option :value="0">Fade</option><option :value="1">Flicker</option><option :value="2">Typewriter</option>
              </select></label>
              <label v-if="current.type === 'hud' && (!current.sync || movingCurrent)">HUD channel
                <select class="hud-compact-select" v-model.number="current.channel"><option v-if="!movingCurrent" :value="-1">Automatic</option><option v-for="n in 4" :key="n" :value="n">{{ n }}</option></select>
              </label>
              <label v-if="current.type === 'hud' && !movingCurrent" class="hud-check"><input v-model="current.sync" type="checkbox" @change="current.sync && (fullPlugin = true)" /> Sync HUD</label>
              <label v-if="current.type === 'hud' && !movingCurrent && current.effect !== 0">{{ current.effect === 2 ? 'Reveal color' : 'Flicker color' }} <input v-model="current.effectColor" type="color" /></label>
            </div>
            <div v-if="movingCurrent" class="hud-form-grid">
              <label>Travel time (s)
                <input type="number" inputmode="decimal" :value="current.motionTime ?? defaultMotionTime" :min="minMotionTime" :max="maxMotionTime" step="0.1" @change="commitMotionField($event, 'motionTime')" />
              </label>
              <label>{{ motionStrengthLabel(current.motion) }} (%)
                <input type="number" inputmode="numeric" :value="current.motionStrength ?? defaultMotionStrength" min="0" :max="maxMotionStrength" step="1" @change="commitMotionField($event, 'motionStrength')" />
              </label>
              <label>Motion update rate (Hz)
                <input type="number" inputmode="numeric" :value="current.motionRate ?? defaultMotionRate" :min="defaultMotionRate" :max="maxMotionRate" step="1" aria-describedby="hud-motion-rate-help" @change="commitMotionField($event, 'motionRate')" />
              </label>
              <label>Travel easing
                <select class="hud-compact-select" v-model="current.motionEasing">
                  <option v-for="[value, label] in hudMotionEasings" :key="value" :value="value">{{ label }}</option>
                </select>
              </label>
              <label>Initial fade in (s)
                <input type="number" inputmode="decimal" :value="current.motionFadeIn ?? 0" min="0" max="120" step="0.1" @change="commitMotionField($event, 'motionFadeIn')" />
              </label>
              <label>Final fade out (s)
                <input type="number" inputmode="decimal" :value="current.motionFadeOut ?? 0" min="0" max="120" step="0.001" @change="commitMotionField($event, 'motionFadeOut')" />
              </label>
            </div>
            <p v-if="movingCurrent" id="hud-motion-rate-help" class="hud-layer-limit">Updates per second for this layer, not game FPS. Start at 10–20 Hz; higher rates send more HUD messages. The server and client can deliver fewer updates than requested.</p>
            <p v-if="movingCurrent" class="hud-layer-limit">Drag the text to set its end position. Easing changes travel speed, not the path. The text fades in at the start position before moving, then fades out after arrival and hold. Native fades do not run during travel: each position update would restart them.</p>
            <p v-if="movingCurrent && current.motion.startsWith('peek-')" class="hud-layer-limit">Corner peeks begin just inside the screen and rise before sliding inward. Set the end position near that corner for a Toasty!-style entrance; this does not move the message off-screen.</p>
            <details v-if="current.type === 'hud' && !movingCurrent" class="hud-advanced">
              <summary>Classic HUD alpha bytes</summary>
              <div class="hud-form-grid">
                <label>Primary alpha byte <input :value="current.alpha1" type="number" inputmode="numeric" min="0" max="255" step="1" @change="commitAlpha($event, 'alpha1')" /></label>
                <label>Secondary alpha byte <input :value="current.alpha2" type="number" inputmode="numeric" min="0" max="255" step="1" @change="commitAlpha($event, 'alpha2')" /></label>
              </div>
              <p>Leave both at 0 unless you are testing a specific game client. Primary alpha travels with the main text color; secondary alpha travels with the flicker or reveal color. Both are raw bytes (0–255) exported through <a :href="hudColorDocs"><code>set_hudmessage</code></a>. The reference GoldSrc renderer blends RGB only, so changing these bytes does not make the text transparent here. Use Fade in and Fade out for the visible transitions.</p>
            </details>
          </div>
          <p class="hud-layer-limit">In game: four HUD channels or eight stacked DHUD messages. You can arrange more layers here.</p>
        </details>
        <div v-if="!previewOnly && holdOverlaps.length" class="hud-overlap-banner">
          <span role="status"><span aria-hidden="true">⚠</span>
            {{ holdOverlaps.length }} possible {{ holdOverlaps.length === 1 ? 'overlap' : 'overlaps' }} in preview
          </span>
          <button type="button" @click="openChecks">See affected messages</button>
        </div>
        <details v-show="!previewOnly" ref="checks" class="hud-diagnostics">
          <summary>Project checks <span class="hud-count">{{ diagnostics.length }}</span></summary>
          <ul v-if="diagnostics.length"><li v-for="issue in diagnostics" :key="issue">{{ issue }}</li></ul>
          <p v-else>No channel, text or preview overlap warnings.</p>
          <p v-for="{first, second} in overlapPairs.filter(pair => pair.kind === 'transition')" :key="`${first}:${second}`" class="hud-transition-note">
            Info: Messages {{ first }} and {{ second }} only overlap during a transition.
          </p>
          <p>Overlap checks use browser text bounds and timeline timing. They are advisory, not a GoldSrc render check.</p>
          <p v-if="motionProject">Spatial checks use end positions; a moving layer can also cross other text along its path.</p>
        </details>
        <div v-show="!previewOnly" class="hud-preview-foot">
          <p>Drag a message or focus it and use the arrow keys. Grid &amp; snap aligns positions to the chosen step. This is a layout preview, not a pixel match for the game client.</p>
          <div class="hud-buttons">
            <label class="hud-file">Use your screenshot<input type="file" accept="image/png,image/jpeg,image/webp" @change="loadScreenshot" /></label>
            <button v-if="screenshot" type="button" @click="clearScreenshot">Use demo scene</button>
            <button type="button" class="hud-preview-jump" @click="jumpTo(exportPanel)">Pawn export</button>
          </div>
        </div>
      </section>

    </div>

    <section v-show="!previewOnly" ref="exportPanel" tabindex="-1" class="hud-panel hud-export" aria-labelledby="hud-code-title" @focusin.once="prepareCodeViewer">
      <header class="hud-panel-head">
        <div><p class="hud-kicker">02 · EXPORT</p><h2 id="hud-code-title">AMX Mod X code</h2></div>
        <div class="hud-buttons">
          <template v-if="editingCode">
            <button type="button" @click="closeCodeEditing">Cancel code edit</button>
            <button type="button" class="hud-primary" @click="applyCodeEditing">Apply to preview</button>
          </template>
          <template v-else>
            <button type="button" :disabled="!visible" @click="openCodeEditing">{{ code && !exportsMotion ? 'Edit Pawn' : 'Import Pawn' }}</button>
            <button type="button" class="hud-primary" :disabled="!visible || !code" @click="copyCode">Copy Pawn</button>
            <button type="button" :disabled="!visible || !code" @click="download">{{ fullPlugin ? 'Download .sma' : 'Download snippet' }}</button>
          </template>
        </div>
      </header>
      <div v-show="!editingCode" class="hud-toolbar">
        <label>Output<select v-model="fullPlugin"><option :value="false" :disabled="requiresFullExport">Code snippet</option><option :value="true">Complete plugin (.sma)</option></select></label>
        <p v-if="fullPlugin && exportedLayers.length" class="hud-export-help">The complete plugin schedules every layer with <a :href="scheduleDocs"><code>set_task_ex</code></a>. AMX Mod X rounds delays under 0.1 s (including 0.0 s) up to 0.1 s, so in-game starts can differ from the preview. <a :href="taskIdDocs">How named task IDs encode player slots</a>.</p>
        <label>Messages<select v-model="scope"><option value="all">All layers</option><option value="selected">Selected only</option></select></label>
        <label v-if="fullPlugin">Show when
          <select v-model="trigger"><option value="command">On /hudpreview</option><option value="join">Player enters server</option><option value="round">CS 1.6 round starts</option><option value="interval">On a fixed interval</option></select>
        </label>
        <label v-if="fullPlugin && trigger === 'interval'">Every (seconds)
          <input v-model.number="interval" type="number" min="5" max="600" step="1" @blur="interval = normalizeHudInterval(interval)" />
        </label>
        <label v-if="!fullPlugin || trigger === 'command'">Recipient<select v-model="broadcast"><option :value="false">One player (id)</option><option :value="true">All players (0)</option></select></label>
      </div>
      <p v-show="!editingCode" class="hud-export-help">
        {{ !fullPlugin ? 'Paste inside a callback. For one player, pass a valid connected player index as id.'
          : trigger === 'command' ? 'Compile with AMX Mod X 1.10, install on a test server, and type /hudpreview in chat.'
          : trigger === 'join' ? 'The joining player’s message sequence is scheduled when they enter the server.'
          : 'This trigger sends to all players. Test the generated plugin on your server first.' }}
        <span v-if="messages.some(item => item.sync)">
          {{ fullPlugin ? 'Each Sync HUD layer reuses one synchronization object; AMX Mod X picks the channel.'
            : 'A full .sma is required for Sync HUD. Snippets use ordinary HUD calls.' }}
        </span>
      </p>
      <p v-if="exportsMotion && !editingCode" class="hud-export-help">Moving exports send up to about 10 updates per second per occupied channel and player, for at most 8 seconds of travel. Test on a private server first. Save a setup link to edit this project later; the Pawn importer does not read dynamic movement code.</p>
      <details v-show="!editingCode" class="hud-format-help">
        <summary>Pawn formatting: %s, %n and more</summary>
        <p>Message text in the editor is literal. In source code, a format string can substitute values:</p>
        <ul>
          <li><code>%s</code> prints a string; <code>%d</code> or <code>%i</code> an integer; <code>%.2f</code> a float with two decimals.</li>
          <li><code>%n</code> prints the name of the player whose index you pass, e.g. <code>show_hudmessage(id, "Hello, %n!", id);</code>. Broadcast recipient <code>0</code> does not personalize the text.</li>
          <li><code>%%</code> writes a literal percent in a format string. The generator already passes editor text as data via <code>"%s"</code>, so enter one <code>%</code> in the editor.</li>
        </ul>
        <p>See <a :href="formatDocs">Format strings in AMX Mod X Pawn</a> for examples and the difference between the recipient and the name argument. Dynamic expressions are not imported.</p>
      </details>
      <div v-show="!editingCode && codeReady" ref="codeHost" class="hud-code-output hud-code-generated source-viewer"></div>
      <textarea v-show="!editingCode && !codeReady" ref="output" class="hud-code" aria-label="Generated Pawn code" @blur="updateCodeViewer" readonly spellcheck="false" :value="code" rows="9" placeholder="Add a non-empty message to generate code."></textarea>
      <div v-if="editingCode" class="hud-code-edit">
        <p class="hud-export-help">
          Paste code, open a source file, or edit the generated set/show calls. Only supported literal calls are imported; nothing runs in your browser.
          {{ importSelectionId != null ? 'Applies to the selected message.' : 'Applying replaces the current message layers.' }}
        </p>
        <label class="hud-file">Open .sma or .txt <input type="file" accept=".sma,.txt,text/plain" @change="loadPawnSource" /></label>
        <div v-show="draftReady" ref="editHost" class="hud-code-output source-viewer"></div>
        <textarea v-show="!draftReady" ref="editFallback" v-model="codeDraft" rows="9" class="hud-code" aria-label="Editable Pawn code" spellcheck="false"></textarea>
        <p v-if="codeError" class="hud-code-error" role="alert">{{ codeError }} No settings were changed.</p>
      </div>
    </section>
    <p v-show="!previewOnly" class="hud-status" role="status" aria-live="polite">{{ status }}</p>
    <dialog ref="confirmDialog" class="hud-confirm" aria-labelledby="hud-confirm-title" @close="finishConfirmation">
      <div v-if="confirmChange">
        <h2 id="hud-confirm-title">{{ confirmChange.kind === 'reset' ? 'Reset to defaults?' : confirmChange.kind === 'scene' ? 'Replace the current messages?' : `Remove message ${confirmChange.index}?` }}</h2>
        <p v-if="confirmChange.kind === 'reset'">
          This resets the messages, settings and local screenshot in this view.
          {{ shared ? 'Your saved local draft is unchanged.' : '' }}
        </p>
        <p v-else-if="confirmChange.kind === 'scene'">This replaces the current messages with {{ confirmChange.scene.label }}. It keeps the resolution and background settings.</p>
        <p v-else>This removes only the chosen message.</p>
        <div class="hud-buttons">
          <button type="button" autofocus @click="confirmDialog.close()">Cancel</button>
          <button type="button" class="hud-confirm-action" @click="applyConfirmation">{{ confirmChange.kind === 'reset' ? 'Reset setup' : confirmChange.kind === 'scene' ? 'Load scene' : 'Remove message' }}</button>
        </div>
      </div>
    </dialog>
  </div>
  </Teleport>
</template>

<style scoped>
.hud-tool { --border: var(--sl-color-gray-5); --surface: var(--sl-color-bg-nav); --editor-ink: var(--sl-color-white); display: grid; gap: 1.2rem; }
.hud-format-help { font-size:.82rem; padding:.45rem .7rem; }
.hud-format-help summary { cursor:pointer; }
.hud-format-help p,.hud-format-help ul { margin:.4rem 0 0; }
.hud-presets { display:flex; flex-wrap:wrap; align-items:end; gap:.45rem; }
.hud-presets label { min-width:0; }
.hud-overlap-banner { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:.3rem .6rem;
  padding:.4rem .8rem; font-size:.8rem; border-block-start:1px solid var(--border);
  color:light-dark(#8f3e00,#ffbc88); background:light-dark(#fff4e8,#3c281c); }
.hud-tool .hud-overlap-banner button { font-size:.75rem; min-block-size:1.75rem; }
.hud-diagnostics { padding:.55rem .8rem; border-block-start:1px solid var(--border); font-size:.8rem; }
.hud-diagnostics summary { cursor:pointer; }
.hud-diagnostics p,.hud-diagnostics ul { margin:.35rem 0 0; }
.hud-diagnostics ul { padding-inline-start:1.15rem; }
.hud-tool button.hud-icon-button { display: inline-grid; place-items: center; padding-inline: .45rem; }
.hud-icon-button svg { width: .95rem; height: .95rem; }
.hud-tool:is(:fullscreen,.hud-expanded) { width:100%; height:100%; padding:clamp(.65rem,2vw,1.4rem); background:var(--sl-color-bg);
  overflow:auto; overscroll-behavior:contain; align-content:start; }
.hud-tool.hud-expanded { position:fixed; z-index:9999; inset:0; }
.hud-tool.hud-preview-only { background: #111; padding: 0; gap: 0; grid-template-rows: minmax(0,1fr); align-content: stretch; }
.hud-preview-only .hud-workspace { display: block; min-height: 0; }
.hud-preview-only .hud-panel { border: 0; border-radius: 0; height: 100%; display: grid; grid-template-rows: auto minmax(0,1fr); }
.hud-preview-controls { display: flex; flex-wrap: wrap; align-items: end; gap: .4rem .6rem; padding: .5rem .65rem; }
.hud-preview-controls label { max-width: 100%; }
.hud-preview-only .hud-scroll { min-height: 0; max-block-size: none; overflow: hidden; display: grid; place-items: center; container-type: size; background: #111; }
.hud-preview-only .hud-screen { width: min(100cqw, calc(100cqh * var(--stage-ratio))); }
.hud-preview-only:not(.hud-preview-arranging) .hud-marker { pointer-events: none; }
.hud-preview-fill .hud-screen { width: 100%; height: 100%; aspect-ratio: auto; }
.hud-preview-fill .hud-backdrop { object-fit: fill; }
.hud-workspace { min-width:0; }
.hud-share-feedback { display: grid; gap: .35rem; padding: 0 1rem .5rem; }
.hud-share-feedback p { margin: 0; color: var(--sl-color-gray-2); font-size: .79rem; }
.hud-share-receipt { display:flex; flex-wrap:wrap; align-items:center; gap:.3rem .6rem; }
.hud-share-receipt input { flex:1 1 17rem; min-width:0; max-width:100%; }
.hud-share-loaded { display: flex; flex-wrap: wrap; align-items: center; gap: .35rem .65rem; }
.hud-preview-jump { display:none; }
.hud-tool:is(:fullscreen,.hud-expanded) .hud-panel { scroll-margin-block-start: .5rem; }
.hud-panel:focus { outline: 2px solid var(--sl-color-text-accent); outline-offset: 2px; }
.hud-panel { scroll-margin-block-start: 7rem; min-width: 0; border: 1px solid var(--border); background: var(--surface); border-radius: .65rem; overflow: hidden; }
.hud-panel-head { padding: .8rem 1rem; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .6rem; }
.hud-panel h2 { font-size: 1.13rem; color: var(--editor-ink); line-height: 1.25; margin: .15rem 0 0; }
.hud-kicker { font: 600 .68rem/1.3 var(--sl-font-mono); color: var(--sl-color-gray-3); letter-spacing: .12em; margin: 0; }
.hud-count { color: var(--sl-color-gray-2); font-size: .75rem; background: var(--sl-color-gray-6); border-radius: 2rem; padding: .15rem .45rem; }
.hud-buttons { display: flex; gap: .35rem; flex-wrap: wrap; }
.hud-tool :is(button, input, select, textarea) { font: inherit; }
.hud-tool :is(button:not(.hud-marker,.hud-time-key), .hud-file, input:not([type="checkbox"],[type="range"]), select, textarea) { border: 1px solid var(--border); border-radius: .32rem; background: var(--sl-color-bg); color: var(--sl-color-text); }
.hud-tool :is(button:not(.hud-marker,.hud-time-key), .hud-file) { cursor: pointer; min-block-size: 2.15rem; padding: .33rem .56rem; font-size: .82rem; font-weight: 600; }
.hud-tool :is(button, input, select, textarea, .hud-file):focus-visible, .hud-scroll:focus-visible { outline: 2px solid var(--sl-color-text-accent); outline-offset: 2px; }
.hud-tool button:disabled, .hud-tool input:disabled { opacity: .48; cursor: default; }
.hud-grid-step { min-inline-size:8.1rem; text-align:start; font-variant-numeric:tabular-nums; }
.hud-speed-button { min-inline-size:3.8rem; font-variant-numeric:tabular-nums; }
.hud-transition-note { color:var(--sl-color-gray-3); }
.hud-timeline-transport { display:flex; flex-wrap:wrap; align-items:center; gap:.3rem .6rem; }
.hud-tool button.hud-primary { background: var(--sl-color-accent-low); border-color: var(--sl-color-accent); color: var(--sl-color-accent-high); }
.hud-tool button:not(.hud-marker,.hud-time-key):not(:disabled):hover, .hud-file:hover { border-color: var(--sl-color-text-accent); }
.hud-toolbar { display: flex; flex-wrap: wrap; gap: .45rem .8rem; align-items: end; padding: .65rem 1rem; border-block: 1px solid var(--border); }
.hud-tool label { display: grid; gap: .22rem; font-size: .79rem; color: var(--sl-color-gray-2); }
.hud-aspect-info { align-self:center; font-size:.75rem; color:var(--sl-color-gray-3); }
.hud-tool label.hud-check { display: flex; min-block-size: 2rem; align-items: center; gap: .3rem; }
.hud-tool :is(select, input:not([type="checkbox"],[type="range"]), textarea) { min-width: 0; max-width: 100%; padding: .3rem .44rem; min-block-size: 2rem; }
.hud-tool input[type="color"] { padding: .11rem .25rem; width: 100%; cursor: pointer; }
.hud-scroll { overflow: auto; max-block-size: min(73vh, 58rem); background: #181915; }
.hud-screen { position: relative; overflow: hidden; width: calc(min(100%, 64vh * var(--stage-ratio)) * var(--stage-zoom)); margin-inline:auto; aspect-ratio: var(--stage-ratio); isolation: isolate; color: #ffd05c; user-select: none; }
.hud-screen.has-grid::after { content: ''; position: absolute; inset: 0; z-index: 1; pointer-events: none; background-image: linear-gradient(to right,#ffffff40 1px,transparent 1px),linear-gradient(to bottom,#ffffff40 1px,transparent 1px),linear-gradient(to right,#ffffff14 1px,transparent 1px),linear-gradient(to bottom,#ffffff14 1px,transparent 1px); background-size: 10% 10%,10% 10%,var(--grid-step) var(--grid-step),var(--grid-step) var(--grid-step); }
.hud-backdrop { position: absolute; display: block; inset: 0; width: 100%; height: 100%; object-fit: cover; pointer-events: none; }
.hud-screen.is-wide-stretch .hud-backdrop { left:12.5%; width:75%; transform:scaleX(1.333333); }
.hud-overlay { position: absolute; inset: auto 3% 4%; display: flex; justify-content: space-between; color: #ffcd55; font: 700 clamp(8px,2.2vw,18px)/1 monospace; text-shadow: 0 1px 3px #000; pointer-events: none; }
.hud-cross { position: absolute; top: 50%; left: 50%; width: 16px; height: 16px; transform: translate(-50%,-50%); pointer-events: none; background: linear-gradient(#acd651a6,#acd651a6) center / 1px 16px no-repeat, linear-gradient(#acd651a6,#acd651a6) center / 16px 1px no-repeat; }
.hud-motion-trail { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; z-index: 1;
  stroke-width: 1.25px; stroke-linecap: round; }
.hud-marker { z-index: 2; position: absolute; display: block; max-width: 100%; padding: 3px 4px; background: transparent; border: 1px solid transparent; white-space: pre-wrap; overflow-wrap: anywhere; cursor: grab; touch-action: none; line-height: 1.15; font-family: Verdana, sans-serif; text-shadow: 0 1px 2px #000, 0 0 3px #000; }
.hud-tool button.hud-marker.hud { font: 700 var(--hud-font)/1.16 Verdana, sans-serif; }
.hud-tool button.hud-marker.dhud { font: 700 var(--dhud-font)/1.16 Arial, sans-serif; }
.hud-marker.is-selected { z-index: 3; }
/* Keep the selection outline on the same transformed box as the text. */
.hud-marker-text { display: inline-block; max-inline-size: 100%; }
.hud-marker.is-selected .hud-marker-text {
  outline: 1px solid #ffdf8199; outline-offset: 3px; border-radius: 2px; background: #16130e49;
}
.hud-marker.has-overlap .hud-marker-text { outline:2px solid #ff9a49; outline-offset:3px; border-radius:2px; }
.hud-marker-warning { position:absolute; inset-block-start:0; inset-inline-end:0; transform:translate(25%,-55%);
  color:#ffb476; background:#271a11; border-radius:.2rem; padding:.04rem .2rem; font:700 .8rem/1.1 system-ui; text-shadow:none; pointer-events:none; }
.hud-marker.is-stretched .hud-marker-text { transform: scaleX(var(--glyph-stretch, 1)); }
.hud-marker:active { cursor: grabbing; }
.hud-not-yet { visibility: hidden; }
.hud-preview-foot { display: grid; gap: .55rem; padding: .66rem 1rem; }
.hud-preview-foot p, .hud-export-help, .hud-bytes, .hud-channel-note { margin: 0; color: var(--sl-color-gray-2); font-size: .79rem; }
.hud-tool label.hud-file { display: inline-flex; position: relative; align-items: center; }
.hud-file input { position: absolute; inset: 0; width: 100%; opacity: 0; cursor: pointer; }
.hud-file:focus-within { outline: 2px solid var(--sl-color-text-accent); outline-offset: 2px; }
.hud-layer-strip { padding:.15rem 0; display:grid; gap:.3rem; }
.hud-layer-header { font-size:.8rem; color:var(--sl-color-gray-2); display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:.4rem; }
.hud-position-bar { display:flex; flex-wrap:wrap; align-items:center; justify-content:center; gap:.35rem .7rem; border-block-start:1px solid var(--border); padding:.48rem 1rem; }
.hud-position-bar strong { font-size:.82rem; }
.hud-position-bar label:not(.hud-check) { display:flex; align-items:center; gap:.3rem; }
.hud-position-bar input[type="number"] { width:4.7rem; }
.hud-message-settings { border-block:1px solid var(--border); padding:.45rem 1rem; }
.hud-message-settings summary { cursor:pointer; font-weight:650; color:var(--editor-ink); font-size:.9rem; }
.hud-message-settings .hud-form { grid-template-columns:minmax(0,1.3fr) minmax(0,1fr); padding:.55rem 0; align-items:start; gap:.45rem 1rem; }
.hud-advanced { grid-column:1 / -1; }
.hud-advanced { min-width:0; border-top:1px solid var(--border); padding-top:.35rem; }
.hud-advanced summary { font-size:.8rem; }
.hud-advanced .hud-form-grid { max-width:32rem; margin-block:.45rem; }
.hud-advanced p { margin:0; color:var(--sl-color-gray-2); font-size:.76rem; }
.hud-message-settings .hud-layer-limit,.hud-message-settings .hud-callout { margin-inline:0; }
@media(max-width:38rem) { .hud-message-settings .hud-form { grid-template-columns:minmax(0,1fr); } }
.hud-form { padding: .7rem 1rem; display: grid; gap: .48rem; }
.hud-form textarea { width: 100%; resize: vertical; }
.hud-form-grid { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: .48rem .7rem; }
.hud-form-grid > label, .hud-timing-fields label { min-width: 0; align-self: end; }
.hud-tool select.hud-compact-select {
  width:100%; appearance:none; padding-inline-end:1.35rem;
  background-image:linear-gradient(45deg,transparent 50%,var(--sl-color-gray-3) 50%),
    linear-gradient(135deg,var(--sl-color-gray-3) 50%,transparent 50%);
  background-position:calc(100% - .96rem) 53%,calc(100% - .73rem) 53%;
  background-size:.24rem .24rem; background-repeat:no-repeat;
}
@media (forced-colors: active) { .hud-tool select.hud-compact-select { appearance:auto; background-image:none; } }
.hud-tool button.hud-add { background: light-dark(#eaf6ed,#183929); color: light-dark(#205635,#bff0ce); border-color: light-dark(#79aa87,#4c8662); }
.hud-tool button.hud-confirm-action { background: light-dark(#fff0ef,#41272b); color: light-dark(#912d35,#ffbec2); border-color: light-dark(#cf8a90,#a25b63); }
.hud-layer-limit { margin: .15rem 1rem .7rem; color: var(--sl-color-gray-3); font-size: .75rem; }
.hud-callout { color: var(--sl-color-text); background: var(--sl-color-orange-low); border-inline-start: 2px solid var(--sl-color-orange); padding: .45rem .7rem; margin: .25rem 1rem 1rem; font-size: .78rem; }
.hud-bytes.hud-warning { color: var(--sl-color-orange-high); }
.hud-export-help { margin: .65rem 1rem; }
.hud-tool .hud-code { display: block; margin: 0 1rem 1rem; width: calc(100% - 2rem); padding: .75rem; resize: vertical; white-space: pre; overflow-wrap: normal; font: .85rem/1.5 var(--sl-font-mono); }
.hud-code-output { margin: 0 1rem 1rem; min-width: 0; }
.hud-code-output :deep(.cm-scroller) { max-block-size: min(45vh, 27rem); }
.hud-code-generated :deep(.cm-scroller) {
  block-size: calc(var(--hud-generated-code-height, 13rem) - 2px);
  max-block-size: none;
}
@media (max-width: 49.999rem) {
  .hud-code-output :deep(.cm-editor) { box-shadow: inset 0 3px 8px light-dark(rgb(23 32 51 / 18%), rgb(0 0 0 / 55%)); }
}
.hud-code-error { color:light-dark(#912d35,#ffbec2); margin:0 1rem .75rem; font-size:.84rem; }
.hud-status { margin: -.7rem 0 0; min-height: 1.5rem; color: var(--sl-color-gray-2); font-size: .82rem; }
@media(max-width: 56rem) {
  .hud-preview-jump { display: inline-flex; }
}
@media(max-width: 31rem) {
  .hud-panel-head, .hud-toolbar, .hud-form, .hud-preview-foot { padding-inline: .65rem; }
  .hud-tool :is(button:not(.hud-marker,.hud-time-key), .hud-file, select, input:not([type="checkbox"],[type="range"])) { min-block-size: 2.6rem; }
}
.hud-confirm { position:fixed; inset:0; margin:auto; width:min(calc(100vw - 2rem),25rem); max-block-size:calc(100dvh - 2rem); overflow:auto; padding:1rem; border:1px solid var(--border); border-radius:.6rem; color:var(--sl-color-text); background:var(--sl-color-bg-nav); }
.hud-confirm::backdrop { background:#0008; }
.hud-confirm h2 { font-size:1.15rem; color:var(--sl-color-white); margin:0; }
.hud-confirm p { color:var(--sl-color-gray-2); margin:.5rem 0 1rem; }
.hud-confirm .hud-buttons { justify-content:flex-end; }
</style>
