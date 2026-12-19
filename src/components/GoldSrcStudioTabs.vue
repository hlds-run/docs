<script setup>
import { ref } from 'vue';

const props = defineProps({
  items:{type:Array,required:true}, modelValue:{type:String,required:true},
  label:{type:String,required:true}, prefix:{type:String,required:true}, panelId:{type:String,default:''},
});
const emit = defineEmits(['update:modelValue']);
const tablist = ref(null);
function onKey(event,index) {
  let target = index;
  if (event.key === 'Home') target = 0;
  else if (event.key === 'End') target = props.items.length - 1;
  else if (event.key === 'ArrowLeft') target = (index + props.items.length - 1) % props.items.length;
  else if (event.key === 'ArrowRight') target = (index + 1) % props.items.length;
  else return;
  event.preventDefault();
  emit('update:modelValue', props.items[target][0]);
  tablist.value?.querySelectorAll('[role=tab]')[target]?.focus();
}
</script>

<template>
  <div ref="tablist" class="studio-subtabs" role="tablist" :aria-label="label">
    <button v-for="([key,title],index) in items" :id="prefix+'-tab-'+key" :key="key" role="tab" type="button"
      :aria-selected="key===modelValue" :aria-controls="panelId || prefix+'-panel-'+key" :tabindex="key===modelValue?0:-1"
      @click="emit('update:modelValue',key)" @keydown="onKey($event,index)">{{ title }}</button>
  </div>
</template>

<style scoped>
.studio-subtabs { display:flex; gap:1.1rem; border-block-end:1px solid var(--studio-line,var(--sl-color-gray-5)); margin:0 0 .85rem; overflow-x:auto; }
.studio-subtabs button { flex:none; white-space:nowrap; padding:.45rem .05rem .52rem; min-height:2.55rem; background:transparent; color:var(--sl-color-gray-2); border:0; border-block-end:2px solid transparent; border-radius:0; cursor:pointer; font:600 .83rem/1.2 var(--sl-font); }
.studio-subtabs button:hover,.studio-subtabs button[aria-selected=true] { color:var(--sl-color-text); }
.studio-subtabs button[aria-selected=true] { border-block-end-color:var(--sl-color-text-accent); }
.studio-subtabs button:focus-visible { outline:2px solid var(--sl-color-text-accent); outline-offset:-3px; border-radius:.25rem; }
</style>
