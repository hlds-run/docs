<script setup>
import { BSP_SPAWN_STYLES } from '../lib/goldsrc-assets/studio-bsp-spawn-teams.mjs'
const props=defineProps({counts:{type:Object,required:true},id:String,overlay:Boolean})
const sides=['ct','t','neutral']
</script>

<template>
  <ul v-if="counts.ct || counts.t" :id="id" class="bsp-spawn-legend" :class="{'bsp-spawn-legend--overlay':overlay}" aria-label="Player spawn teams">
    <li v-for="side in sides.filter(side=>props.counts[side]>0)" :key="side" :data-spawn-team="side"
      :style="{'--spawn-color':BSP_SPAWN_STYLES[side].color,'--spawn-color-light':BSP_SPAWN_STYLES[side].light}"
      :title="BSP_SPAWN_STYLES[side].label">
      <i aria-hidden="true"></i>
      <span aria-hidden="true">{{ BSP_SPAWN_STYLES[side].short }} {{ counts[side] }}</span>
      <span class="bsp-legend-sr">{{ BSP_SPAWN_STYLES[side].label }}: {{ counts[side] }}</span>
    </li>
  </ul>
</template>

<style scoped>
.bsp-spawn-legend { display:flex; flex-wrap:wrap; gap:.3rem .8rem; align-items:center; padding:0; margin:.25rem 0 .45rem; list-style:none; font-size:.78rem; line-height:1.3; }
.bsp-spawn-legend li { display:inline-flex; align-items:center; gap:.28rem; margin:0; white-space:nowrap; }
.bsp-spawn-legend i { width:.53rem; height:.53rem; flex:none; background:var(--spawn-color); border-radius:1px; }
.bsp-spawn-legend [data-spawn-team=t] i { transform:rotate(45deg); }
.bsp-spawn-legend [data-spawn-team=neutral] i { border-radius:50%; }
:global([data-theme=light]) .bsp-spawn-legend:not(.bsp-spawn-legend--overlay) i { background:var(--spawn-color-light); }
.bsp-spawn-legend--overlay { background:#101b28ed;color:#f2f7fc; margin:0; padding:.28rem .48rem; border-radius:.32rem; pointer-events:none; }
.bsp-legend-sr { position:absolute; width:1px; height:1px; padding:0; margin:-1px; overflow:hidden; clip-path:inset(50%); white-space:nowrap; border:0; }
</style>
