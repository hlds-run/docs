<script setup>
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
import GoldSrcStudioIcon from './GoldSrcStudioIcon.vue';

defineProps({
  modes: { type: Array, required: true },
  mode: { type: String, required: true },
  overlays: { type: Array, required: true },
  canFit: Boolean,
});
const emit = defineEmits(['mode', 'overlay', 'fit']);
const menu = ref(null);
const point = ref(null);
let opener = null;

const items = () => [...(menu.value?.querySelectorAll('button:not(:disabled)') ?? [])];
async function openAt(x, y, trigger) {
  opener = trigger;
  point.value = { x, y };
  await nextTick();
  if (!menu.value) return;
  const { offsetWidth, offsetHeight } = menu.value;
  point.value = {
    x: Math.max(8, Math.min(x, window.innerWidth - offsetWidth - 8)),
    y: Math.max(8, Math.min(y, window.innerHeight - offsetHeight - 8)),
  };
  (menu.value.querySelector('[role="menuitemradio"][aria-checked="true"]:not(:disabled)') ?? items()[0])
    ?.focus({ preventScroll: true });
}
function close(restore = false) {
  if (!point.value) return;
  point.value = null;
  if (restore) opener?.focus({ preventScroll: true });
  opener = null;
}
function choose(action, value) {
  emit(action, value);
  close(true);
}
function keydown(event) {
  if (event.key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();
    close(true);
    return;
  }
  if (event.key === 'Tab') {
    close(true);
    return;
  }
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
  event.preventDefault();
  const buttons = items();
  if (!buttons.length) return;
  const index = buttons.indexOf(document.activeElement);
  const target = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1
    : event.key === 'ArrowDown' ? (index + 1) % buttons.length : (index - 1 + buttons.length) % buttons.length;
  buttons[target].focus();
}
function outside(event) {
  if (point.value && !menu.value?.contains(event.target)) {
    close(event.type === 'pointerdown' && menu.value?.contains(document.activeElement));
  }
}
function resize() { close(true); }
onMounted(() => {
  document.addEventListener('pointerdown', outside, true);
  document.addEventListener('focusin', outside);
  window.addEventListener('resize', resize);
});
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', outside, true);
  document.removeEventListener('focusin', outside);
  window.removeEventListener('resize', resize);
});
defineExpose({ openAt, close });
</script>

<template>
  <div v-if="point" ref="menu" class="studio-model-context" role="menu" aria-label="Model viewport settings"
    :style="{ left: point.x + 'px', top: point.y + 'px' }" @keydown="keydown" @contextmenu.prevent>
    <div role="group" aria-label="Camera">
      <button type="button" role="menuitem" tabindex="-1" :disabled="!canFit" @click="choose('fit')">
        <GoldSrcStudioIcon name="fit" /> <span>Fit model</span>
      </button>
    </div>
    <div role="separator" />
    <div role="group" aria-label="Render mode">
      <span class="studio-context-label" aria-hidden="true">Render mode</span>
      <button v-for="item in modes" :key="item.id" type="button" role="menuitemradio" tabindex="-1"
        :disabled="item.disabled" :aria-checked="mode === item.id" @click="choose('mode', item.id)">
        <span class="studio-context-mark" aria-hidden="true">{{ mode === item.id ? '●' : '○' }}</span><span>{{ item.label }}</span>
      </button>
    </div>
    <div role="separator" />
    <div role="group" aria-label="Overlays">
      <span class="studio-context-label" aria-hidden="true">Overlays</span>
      <button v-for="item in overlays" :key="item.id" type="button" role="menuitemcheckbox" tabindex="-1"
        :disabled="item.disabled" :aria-checked="item.checked" @click="choose('overlay', item.id)">
        <span class="studio-context-mark" aria-hidden="true">{{ item.checked ? '✓' : '' }}</span><span>{{ item.label }}</span>
      </button>
    </div>
  </div>
</template>

<style scoped>
.studio-model-context { position:fixed; z-index:40; width:min(14rem,calc(100vw - 1rem)); max-height:calc(100dvh - 1rem); overflow:auto; overscroll-behavior:contain; padding:.3rem; background:var(--sl-color-bg-nav); color:var(--sl-color-text); border:1px solid var(--sl-color-gray-4); border-radius:.5rem; box-shadow:0 .45rem 1.65rem #0005; line-height:1.25; }
.studio-model-context button { display:flex; align-items:center; gap:.55rem; width:100%; min-height:2rem; padding:.28rem .4rem; border:0; border-radius:.28rem; background:none; color:inherit; font:inherit; font-size:.8rem; text-align:left; cursor:pointer; }
.studio-model-context button:not(:disabled):is(:hover,:focus-visible) { background:var(--sl-color-gray-6); outline:1px solid var(--sl-color-text-accent); outline-offset:-1px; }
.studio-model-context button:disabled { opacity:.45; cursor:default; }
.studio-model-context [role="separator"] { margin:.25rem .25rem; border-top:1px solid var(--sl-color-gray-5); }
.studio-context-label { display:block; padding:.26rem .4rem; font-size:.7rem; font-weight:600; }
.studio-context-mark,.studio-model-context svg { flex:none; width:1rem; height:1rem; text-align:center; }
</style>
