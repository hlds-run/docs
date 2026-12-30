<script setup>
import { ref, watch } from 'vue';
import GoldSrcStudioIcon from './GoldSrcStudioIcon.vue';

const props = defineProps({label:{type:String,required:true},icon:{type:String,default:'sliders'},open:Boolean,dockTarget:String});
const emit = defineEmits(['update:open']);
const anchor = ref(null);
const panel = ref(null);
function dismiss(event) {
  if (!props.open) return;
  event.preventDefault();
  event.stopPropagation();
  emit('update:open',false);
  anchor.value?.focus({preventScroll:true});
}
watch(() => props.open, (open, wasOpen) => {
  if (wasOpen && !open && (anchor.value?.parentElement?.contains(document.activeElement) || panel.value?.contains(document.activeElement))) {
    anchor.value.focus({preventScroll:true});
  }
}, {flush:'pre'});
</script>

<template>
  <div class="studio-dock-pop" @keydown.esc="dismiss">
    <button ref="anchor" type="button" class="studio-dock-pop-toggle" :title="label" :aria-label="label"
      :aria-expanded="open" @click="emit('update:open',!open)"><GoldSrcStudioIcon :name="icon" /></button>
    <Teleport defer :to="dockTarget || 'body'" :disabled="!dockTarget">
    <div v-if="open" ref="panel" class="studio-dock-pop-body" :class="{'studio-dock-pop-body--docked':!!dockTarget}" role="region" :aria-label="label" @keydown.esc="dismiss">
      <strong>{{ label }}</strong>
      <slot />
    </div>
    </Teleport>
  </div>
</template>

<style scoped>
button.studio-dock-pop-toggle { display:inline-grid; place-items:center; box-sizing:border-box; inline-size:var(--studio-control-size,2.22rem); block-size:var(--studio-control-size,2.22rem); min-inline-size:0; min-block-size:0; color:inherit; background:var(--sl-color-bg-nav); border:1px solid var(--sl-color-gray-5); border-radius:.4rem; cursor:pointer; padding:0; }
button.studio-dock-pop-toggle svg { width:1.04rem; height:1.04rem; }
button.studio-dock-pop-toggle:is(:hover,[aria-expanded=true]) { border-color:var(--sl-color-text-accent); }
button.studio-dock-pop-toggle:focus-visible { outline:2px solid var(--sl-color-text-accent); outline-offset:2px; }
.studio-dock-pop-body { position:absolute; z-index:12; inset:auto .45rem calc(100% + .26rem) auto; inline-size:min(24rem,calc(100% - .9rem)); max-block-size:min(23rem,max(5rem,calc(100dvh - 8rem))); padding:.68rem; overflow:auto; overscroll-behavior:contain; background:var(--sl-color-bg-nav); color:var(--sl-color-text); border:1px solid var(--sl-color-gray-4); border-radius:.55rem; box-shadow:0 .45rem 1.65rem #0005; overflow-wrap:anywhere; }
.studio-dock-pop-body.studio-dock-pop-body--docked{position:static;inset:auto;inline-size:100%;max-block-size:none;min-height:0;border:0;border-radius:0;box-shadow:none;padding:.6rem;overflow:visible}
.studio-dock-pop-body--docked > :deep(.bsp-photo-scroll){overflow:visible;min-height:0}
.studio-dock-pop-body > strong { display:block; font-size:.86rem; margin-block-end:.35rem; }
@media (pointer:coarse) {
  button.studio-dock-pop-toggle { inline-size:var(--studio-control-size,2.65rem); block-size:var(--studio-control-size,2.65rem); }
}
</style>
