<script setup lang="ts">
import PlaygroundIcon from '../PlaygroundIcon.vue';

withDefaults(defineProps<{ label?: string; filename?: string }>(), {
  label: 'Download .amxx',
  filename: 'plugin.amxx',
});
</script>

<template>
  <a class="wb-download ym-disable-tracklink" :aria-label="label" :download="filename">
    <PlaygroundIcon name="download" />
    <span class="wb-download-tooltip" aria-hidden="true">{{ label }}</span>
  </a>
</template>
