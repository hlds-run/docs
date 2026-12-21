<script setup>
defineProps({ label:{type:String,required:true}, value:{type:Number,default:undefined} });
</script>

<template>
  <div class="studio-progress">
    <span role="status">{{ label }}</span>
    <progress :aria-label="label" max="100" :value="value" />
  </div>
</template>

<style scoped>
.studio-progress{display:grid;gap:.22rem;inline-size:min(100%,26rem);font-size:.875rem}
.studio-progress progress{display:block;inline-size:100%;block-size:.55rem;accent-color:var(--sl-color-text-accent,currentColor)}
</style>
