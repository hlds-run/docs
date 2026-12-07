<script setup lang="ts">
defineProps<{ name: 'add' | 'open' | 'link' | 'play' | 'stop' | 'download' | 'copy' | 'terminal' | 'settings' | 'lint' }>();
</script>

<template>
  <svg class="pg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">
    <g v-if="name === 'add'"><path d="M12 5v14M5 12h14"/></g>
    <g v-else-if="name === 'open'"><path d="M3 19V7a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v2"/><path d="m3 19 2.4-7h15.8a1 1 0 0 1 .95 1.32L20 19z"/></g>
    <g v-else-if="name === 'link'"><path d="M10 13.5a4 4 0 0 0 5.7.1l4.3-4.3a4 4 0 0 0-5.7-5.7l-2.5 2.5m.2 4.4a4 4 0 0 0-5.7-.1L2 14.7a4 4 0 0 0 5.7 5.7l2.5-2.5"/></g>
    <g v-else-if="name === 'play'"><path d="m8 5 12 7-12 7z"/></g>
    <g v-else-if="name === 'stop'"><rect x="6" y="6" width="12" height="12" rx="1"/></g>
    <g v-else-if="name === 'download'"><path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/></g>
    <g v-else-if="name === 'copy'"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></g>
    <g v-else-if="name === 'terminal'"><path d="m5 7 5 5-5 5m8 0h6"/></g>
    <g v-else-if="name === 'lint'"><path d="M4 5h11M4 10h8m-8 5h4m4 0 3 3 5-6"/></g>
    <g v-else-if="name === 'settings'"><path d="M4 6h7m4 0h5M4 12h3m4 0h9M4 18h10m4 0h2"/><circle cx="13" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="16" cy="18" r="2"/></g>
  </svg>
</template>

<style scoped>
.pg-icon { inline-size: 1em; block-size: 1em; flex: 0 0 1em; }
</style>
