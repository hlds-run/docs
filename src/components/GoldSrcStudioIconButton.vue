<script setup>
import GoldSrcStudioIcon from './GoldSrcStudioIcon.vue';
defineProps({ icon:{type:String,required:true}, label:{type:String,required:true}, accent:Boolean });
</script>

<template>
  <button type="button" class="studio-icon-button" :class="{ 'studio-icon-accent':accent }" :aria-label="label" :title="label">
    <GoldSrcStudioIcon :name="icon" />
  </button>
</template>

<style scoped>
button.studio-icon-button {
  box-sizing:border-box; display:inline-grid; place-items:center; flex:none;
  inline-size:var(--studio-control-size,2.22rem); block-size:var(--studio-control-size,2.22rem); min-inline-size:0; min-block-size:0; padding:0;
  color:var(--sl-color-text); background:var(--sl-color-bg-nav); border:1px solid var(--sl-color-gray-5); border-radius:.4rem;
  cursor:pointer;
}
button.studio-icon-button svg { inline-size:1.04rem; block-size:1.04rem; }
button.studio-icon-button:is(:hover,[aria-pressed=true]):not(:disabled) { border-color:var(--sl-color-text-accent); }
button.studio-icon-button:focus-visible { outline:2px solid var(--sl-color-text-accent); outline-offset:2px; }
button.studio-icon-button:disabled { opacity:.43; cursor:default; }
button.studio-icon-button.studio-icon-accent { background:var(--sl-color-accent-low); border-color:var(--sl-color-accent); color:var(--sl-color-text-accent); }
@media (pointer:coarse) {
  button.studio-icon-button { inline-size:var(--studio-control-size,2.65rem); block-size:var(--studio-control-size,2.65rem); }
}
</style>
