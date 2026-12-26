<script setup>
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';

const props = defineProps({ label: { type: String, required: true }, active: { type: Boolean, default: true }, mobileImmersive: { type: Boolean, default: false }, playTarget: { type: Object, default: null } });
const emit = defineEmits(['display-change']);
const shell = ref(null);
const toggle = ref(null);
const mode = ref('inline');
const playButton = ref(null);
const playing = ref(false);
const lockState = ref('');
let playTarget;
let playRun = 0;
let returnToPlay = false;
const useTopLayer = ref(false);
let previousOverflow;
let keepFocus = false;

function releasePage() {
  if (previousOverflow === undefined) return;
  document.documentElement.style.overflow = previousOverflow;
  previousOverflow = undefined;
}
function restoreFocus() {
  const panel = shell.value;
  const shouldFocus = panel?.isConnected && (keepFocus || panel.contains(document.activeElement));
  const destination = returnToPlay ? playButton : toggle;
  keepFocus = false;
  returnToPlay = false;
  if (shouldFocus) void nextTick(() => destination.value?.focus({ preventScroll: true }));
}
function fullscreenChanged() {
  if (document.fullscreenElement === shell.value) mode.value = 'native';
  else if (mode.value === 'native') {
    mode.value = 'inline';
    if (playing.value) clearPlay();
    restoreFocus();
  }
}
async function toggleFullscreen() {
  const panel = shell.value;
  if (!panel || (!props.active && mode.value === 'inline')) return;
  if (mode.value === 'native') {
    if (document.fullscreenElement === panel) await document.exitFullscreen().catch(() => undefined);
    return;
  }
  if (mode.value === 'expanded') {
    if (useTopLayer.value) panel.hidePopover?.();
    useTopLayer.value = false;
    mode.value = 'inline';
    releasePage();
    restoreFocus();
    return;
  }
  keepFocus = true;
  if (typeof panel.requestFullscreen === 'function') {
    try {
      await panel.requestFullscreen();
      if (shell.value === panel && document.fullscreenElement === panel) mode.value = 'native';
      return;
    } catch { /* Fullscreen can be denied on embedded or mobile pages. */ }
  }
  if (shell.value !== panel || !panel.isConnected) return;
  previousOverflow = document.documentElement.style.overflow;
  document.documentElement.style.overflow = 'hidden';
  useTopLayer.value = typeof panel.showPopover === 'function';
  mode.value = 'expanded';
  await nextTick();
  if (useTopLayer.value) {
    // Stay above the docs header even when native fullscreen is denied.
    try { panel.showPopover(); }
    catch { useTopLayer.value = false; await nextTick(); }
  }
  toggle.value?.focus({ preventScroll: true });
}
defineExpose({ toggleFullscreen });
function clearPlay() {
  playRun++;
  playing.value = false;
  returnToPlay = true;
  lockState.value = '';
  if (playTarget && document.pointerLockElement === playTarget) document.exitPointerLock();
}
async function leavePlay() {
  if (!playing.value) return;
  clearPlay();
  if (mode.value !== 'inline') await toggleFullscreen();
  else restoreFocus();
}
function pointerChanged() {
  if (!playTarget) return;
  if (document.pointerLockElement === playTarget) {
    if (!playing.value) document.exitPointerLock();
    else {
      lockState.value = 'locked';
      playTarget.focus({ preventScroll: true });
    }
  } else if (playing.value && lockState.value === 'locked') {
    // Browsers consume their unlock gesture; Escape may never reach keydown.
    void leavePlay();
  }
}
function pointerError() {
  if (playing.value && lockState.value === 'pending') lockState.value = 'fallback';
}
async function startPlay(event) {
  if (playing.value || mode.value !== 'inline' || !props.playTarget || !props.active) return;
  playTarget = props.playTarget;
  playing.value = true;
  returnToPlay = true;
  const run = ++playRun;
  const mouse = event.pointerType !== 'touch' && event.pointerType !== 'pen';
  lockState.value = mouse ? 'pending' : 'touch';
  if (mouse) {
    try {
      // Fullscreen consumes the activation. Issue both calls in this gesture,
      // with pointer lock first; older browsers return void here.
      if (typeof playTarget.requestPointerLock !== 'function') pointerError();
      else playTarget.requestPointerLock()?.catch(() => { if (playRun === run) pointerError(); });
    } catch { pointerError(); }
  }
  playTarget.focus({ preventScroll: true });
  await toggleFullscreen();
  if (playRun === run && playing.value) playTarget.focus({ preventScroll: true });
  else if (mode.value !== 'inline') await toggleFullscreen();
}
function playKeys(event) {
  if (!playing.value || event.key !== 'Escape') return;
  event.preventDefault();
  void leavePlay();
}
function expandedKeys(event) {
  if (event.defaultPrevented || mode.value !== 'expanded') return;
  if (event.key === 'Escape') {
    event.preventDefault();
    void toggleFullscreen();
  } else if (event.key === 'Tab') {
    const focusable = [...shell.value.querySelectorAll('button:not(:disabled), select:not(:disabled), input:not(:disabled), summary, a[href], [tabindex]:not([tabindex="-1"])')]
      .filter(el => el.tabIndex >= 0 && el.getClientRects().length > 0);
    if (!focusable.length) return;
    const active = document.activeElement;
    if (!focusable.includes(active) || (event.shiftKey ? active === focusable.at(0) : active === focusable.at(-1))) {
      event.preventDefault();
      (event.shiftKey ? focusable.at(-1) : focusable.at(0)).focus();
    }
  }
}
watch(mode, next => emit('display-change',next));
watch(() => props.playTarget, target => { if (!target && playing.value) void leavePlay(); });
watch(() => props.active, active => {
  if (!active && mode.value !== 'inline') {
    keepFocus = false;
    if (playing.value) void leavePlay();
    else void toggleFullscreen();
  }
});
onMounted(() => {
  document.addEventListener('fullscreenchange', fullscreenChanged);
  document.addEventListener('pointerlockchange', pointerChanged);
  document.addEventListener('pointerlockerror', pointerError);
  window.addEventListener('keydown', playKeys, true);
  window.addEventListener('keydown', expandedKeys);
});
onBeforeUnmount(() => {
  document.removeEventListener('fullscreenchange', fullscreenChanged);
  document.removeEventListener('pointerlockchange', pointerChanged);
  document.removeEventListener('pointerlockerror', pointerError);
  window.removeEventListener('keydown', playKeys, true);
  if (playing.value) clearPlay();
  window.removeEventListener('keydown', expandedKeys);
  releasePage();
  if (document.fullscreenElement === shell.value) void document.exitFullscreen().catch(() => undefined);
});
</script>

<template>
  <div ref="shell" class="studio-viewport" :aria-label="label"
    :role="mode === 'expanded' ? 'dialog' : 'region'" :aria-modal="mode === 'expanded' ? true : undefined"
    :data-viewport-display="mode" :data-viewport-play="playing" :data-viewport-pointer="playing ? lockState : undefined" :data-mobile-immersive="mobileImmersive" :data-viewport-layer="useTopLayer ? 'top' : 'css'" :popover="useTopLayer ? 'manual' : null">
    <div class="studio-viewport__bar">
      <strong class="studio-viewport__title">{{ label }}</strong>
      <div class="studio-viewport__tools"><slot name="toolbar" /></div>
      <button v-if="props.playTarget" v-show="mode === 'inline'" ref="playButton" type="button" class="studio-viewport__play"
        :disabled="!active" aria-label="Play full screen" title="Play full screen" @click="startPlay">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M8 5l11 7-11 7z"/></svg>
        <span>Play full screen</span>
      </button>
      <button ref="toggle" type="button" class="studio-viewport__expand"
        :aria-label="mode === 'inline' ? 'Full screen' : 'Exit full screen'"
        :title="mode === 'inline' ? 'Full screen' : 'Exit full screen'" @click="toggleFullscreen">
        <svg v-if="mode === 'inline'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"/></svg>
        <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M4 9h5V4m11 5h-5V4M9 20v-5H4m11 5v-5h5"/></svg>
        <span>{{ mode === 'inline' ? 'Full screen' : 'Exit full screen' }}</span>
      </button>
    </div>
    <div class="studio-viewport__stage"><slot /></div>
    <div v-if="playing" class="studio-viewport__play-hud">
      <span role="status">{{ lockState === 'locked' ? 'Mouse captured · Esc to exit' : lockState === 'fallback' ? 'Mouse capture unavailable · Drag to look' : lockState === 'touch' ? 'Swipe to look' : 'Esc to exit' }}</span>
      <button type="button" class="studio-viewport__expand" aria-label="Exit play mode" @click="leavePlay">Exit play</button>
    </div>
    <slot name="divider" />
    <div v-if="$slots.footer" class="studio-viewport__footer"><slot name="footer" /></div>
  </div>
</template>

<style scoped>
.studio-viewport { min-width:0; border:1px solid var(--sl-color-gray-5); border-radius:.65rem; background:var(--sl-color-bg-nav); overflow:hidden; }
.studio-viewport__bar { display:flex; flex-wrap:wrap; align-items:center; gap:.45rem .65rem; padding:.45rem .6rem; }
.studio-viewport__title { font-size:.78rem; color:var(--sl-color-gray-2); white-space:nowrap; }
.studio-viewport__tools { display:flex; flex:1 1 auto; flex-wrap:wrap; gap:.35rem; align-items:center; min-width:0; }
.studio-viewport__expand { display:inline-flex; align-items:center; gap:.3rem; margin-inline-start:auto; min-height:2rem; white-space:nowrap; border:1px solid var(--sl-color-gray-5); border-radius:.4rem; color:var(--sl-color-text); background:var(--sl-color-bg); padding:.3rem .6rem; font:inherit; font-size:.8rem; cursor:pointer; }
.studio-viewport__play { display:none; align-items:center; gap:.3rem; min-height:2rem; white-space:nowrap; border:1px solid var(--sl-color-gray-5); border-radius:.4rem; color:var(--sl-color-text); background:var(--sl-color-bg); padding:.3rem .6rem; font:inherit; font-size:.8rem; cursor:pointer; }
.studio-viewport__play svg { width:.95rem; height:.95rem; }
@media (any-pointer:fine) { .studio-viewport__play { display:inline-flex; } }
.studio-viewport[data-viewport-play="true"]:is(:fullscreen,[data-viewport-display="expanded"]) {
  position:fixed; inset:0;
}
.studio-viewport[data-viewport-play="true"]:is(:fullscreen,[data-viewport-display="expanded"]) .studio-viewport__stage {
  position:absolute; inset:0;
}
.studio-viewport[data-viewport-play="true"]:is(:fullscreen,[data-viewport-display="expanded"]) :is(.studio-viewport__bar,.studio-viewport__footer) { display:none; }
.studio-viewport__play-hud {
  position:absolute; z-index:25; inset:max(.5rem,env(safe-area-inset-top,0px)) max(.5rem,env(safe-area-inset-right,0px)) auto auto;
  display:flex; align-items:center; gap:.45rem; color:#f1f8ff; background:#101a28df; padding:.25rem .4rem; border-radius:.4rem; font-size:.8rem;
}
.studio-viewport__play-hud button { margin:0; }
.studio-viewport__expand:hover { border-color:var(--sl-color-accent); }
.studio-viewport__expand:focus-visible { outline:2px solid var(--sl-color-text-accent); outline-offset:2px; }
.studio-viewport__expand svg { width:.95rem; height:.95rem; flex:none; }
.studio-viewport__stage { min-width:0; }
.studio-viewport__footer { position:relative; flex-shrink:0; }
.studio-viewport__footer:empty { display:none; }
.studio-viewport:is(:fullscreen,[data-viewport-display="expanded"]) {
  width:100%; height:100%; min-width:0; max-width:none; max-height:none; margin:0; border:0; border-radius:0;
  display:flex; flex-direction:column; background:var(--sl-color-bg-nav); color:var(--sl-color-text); box-sizing:border-box;
}
.studio-viewport[data-viewport-display="expanded"] { position:fixed; z-index:200; inset:0; height:100dvh; }
:global(html:has(.studio-viewport[data-viewport-display="expanded"][data-viewport-layer="css"]) .header) { visibility:hidden; }
.studio-viewport:is(:fullscreen,[data-viewport-display="expanded"]) .studio-viewport__bar { flex:0 0 auto; padding-block-start:max(.32rem,env(safe-area-inset-top,0px)); }
.studio-viewport:is(:fullscreen,[data-viewport-display="expanded"]) .studio-viewport__footer { flex:0 0 auto; overflow:visible; padding-block-end:env(safe-area-inset-bottom,0px); }
.studio-viewport:is(:fullscreen,[data-viewport-display="expanded"]) .studio-viewport__stage { flex:1 1 0; min-height:0; position:relative; }
.studio-viewport:is(:fullscreen,[data-viewport-display="expanded"]) .studio-viewport__stage :slotted([data-viewport-surface]) { position:absolute; inset:0; height:100%; width:100%; border:0; border-radius:0; margin:0; }
.studio-viewport:is(:fullscreen,[data-viewport-display="expanded"]) .studio-viewport__stage :deep([data-viewport-surface] canvas) { height:100%; width:100%; max-height:none; margin:0; }
@media (max-width: 42rem) {
  .studio-viewport__title,.studio-viewport__expand span { display:none; }
  .studio-viewport__bar { gap:.28rem; padding:.32rem .42rem; }
  .studio-viewport__tools { flex:1 1 0; gap:.3rem; }
  .studio-viewport__expand { padding:.35rem; min-width:2.55rem; min-height:2.55rem; justify-content:center; flex:none; }
  .studio-viewport__expand svg { width:1.04rem; height:1.04rem; }
}
@media (max-height: 28rem) and (orientation: landscape) {
  .studio-viewport:is(:fullscreen,[data-viewport-display="expanded"]) .studio-viewport__title,
  .studio-viewport:is(:fullscreen,[data-viewport-display="expanded"]) .studio-viewport__expand span { display:none; }
}

/* On touch-sized map screens the controls float over the scene. The shell
   still uses native Fullscreen when the browser allows it, otherwise 100dvh. */
@media (max-width:700px), (max-height:480px) and (any-pointer:coarse) {
  .studio-viewport[data-mobile-immersive="true"]:is(:fullscreen,[data-viewport-display="expanded"]) {
    position:fixed; inset:0;
  }
  .studio-viewport[data-mobile-immersive="true"]:is(:fullscreen,[data-viewport-display="expanded"]) .studio-viewport__stage {
    position:absolute; inset:0;
  }
  .studio-viewport[data-mobile-immersive="true"]:is(:fullscreen,[data-viewport-display="expanded"]) .studio-viewport__bar {
    position:absolute; z-index:20; inset:0 0 auto; pointer-events:none; flex-wrap:nowrap;
    padding-inline:max(.35rem,env(safe-area-inset-left,0px)) max(.35rem,env(safe-area-inset-right,0px));
  }
  .studio-viewport[data-mobile-immersive="true"]:is(:fullscreen,[data-viewport-display="expanded"]) .studio-viewport__title,
  .studio-viewport[data-mobile-immersive="true"]:is(:fullscreen,[data-viewport-display="expanded"]) .studio-viewport__expand span { display:none; }
  .studio-viewport[data-mobile-immersive="true"]:is(:fullscreen,[data-viewport-display="expanded"]) .studio-viewport__expand {
    pointer-events:auto; min-width:44px; min-height:44px; justify-content:center;
  }
  .studio-viewport[data-mobile-immersive="true"]:is(:fullscreen,[data-viewport-display="expanded"]) .studio-viewport__tools :deep(button),
  .studio-viewport[data-mobile-immersive="true"]:is(:fullscreen,[data-viewport-display="expanded"]) .studio-viewport__tools :deep(select) { pointer-events:auto; }
  .studio-viewport[data-mobile-immersive="true"]:is(:fullscreen,[data-viewport-display="expanded"]) .studio-viewport__footer {
    position:absolute; z-index:21; inset:auto 0 0; pointer-events:none;
    padding-inline:max(0px,env(safe-area-inset-left,0px)) max(0px,env(safe-area-inset-right,0px));
  }
  .studio-viewport[data-mobile-immersive="true"]:is(:fullscreen,[data-viewport-display="expanded"]) .studio-viewport__footer :deep(button),
  .studio-viewport[data-mobile-immersive="true"]:is(:fullscreen,[data-viewport-display="expanded"]) .studio-viewport__footer :deep(.studio-dock-pop-body) { pointer-events:auto; }
}
</style>
