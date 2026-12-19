<script setup>
import GoldSrcStudioIcon from './GoldSrcStudioIcon.vue';
defineProps({ icon:{type:String,required:true}, format:{type:String,required:true}, title:{type:String,required:true} });
</script>

<template>
  <div class="studio-empty">
    <div class="studio-empty-art" aria-hidden="true">
      <svg viewBox="0 0 320 144" class="studio-empty-grid" fill="none">
        <path d="M5 72h310M30 46h260M30 98h260M76 22h168M76 122h168M160 4v136m-38-128-25 120m-15-110-54 100m170 10L198 12m94 110L238 22" />
        <path d="M160 13v8m0 102v8M17 72h12m262 0h12" class="studio-empty-ticks" />
      </svg>
      <span><GoldSrcStudioIcon :name="icon" /></span>
    </div>
    <p class="studio-empty-format">{{ format }}</p>
    <h3>{{ title }}</h3>
    <p class="studio-empty-copy"><slot /></p>
    <div class="studio-empty-actions"><slot name="actions" /></div>
  </div>
</template>

<style scoped>
.studio-empty { display:grid; justify-items:center; text-align:center; min-width:0; border:1px solid var(--studio-line,var(--sl-color-gray-5)); border-radius:.65rem; padding:.32rem .75rem 1.05rem; background:var(--studio-rail,var(--sl-color-bg-nav)); }
.studio-empty-art { width:min(100%,17.5rem); height:6.35rem; position:relative; display:grid; place-items:center; }
.studio-empty-grid { position:absolute; inset:0; width:100%; height:100%; stroke:var(--sl-color-text-accent); opacity:.25; mask-image:radial-gradient(ellipse,#000 22%,transparent 73%); }
.studio-empty-ticks { stroke-width:2; }
.studio-empty-art span { display:grid; place-items:center; inline-size:3.2rem; block-size:3.2rem; border:1px solid var(--sl-color-accent); border-radius:.75rem; background:var(--sl-color-accent-low); color:var(--sl-color-text-accent); position:relative; transform:rotate(-8deg); }
.studio-empty-art span svg { inline-size:1.75rem; transform:rotate(8deg); }
.studio-empty-format { margin:0 !important; color:var(--sl-color-text-accent); letter-spacing:.075em; font:650 .7rem/1.3 var(--sl-font-mono); }
.studio-empty h3 { margin:.28rem 0 0 !important; font-size:clamp(1.05rem,3vw,1.34rem); line-height:1.23; }
.studio-empty-copy { margin:.35rem 0 .72rem !important; font-size:.8rem; color:var(--sl-color-gray-2); max-inline-size:34rem; }
.studio-empty-actions { display:flex; flex-wrap:wrap; justify-content:center; gap:.3rem .44rem; }
.studio-empty-actions :slotted(button) { min-height:2.55rem; }
</style>
