<script setup lang="ts">
defineProps<{ selected: boolean; controls: string }>();
</script>

<template>
  <button type="button" class="wb-tab" role="tab" :aria-controls="controls"
    :aria-selected="selected" :tabindex="selected ? 0 : -1"><slot /></button>
</template>
