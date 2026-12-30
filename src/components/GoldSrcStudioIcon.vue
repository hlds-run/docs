<script setup>
defineProps({ name: { type:String, required:true } });
const lines = {
  models:'M12 2.8 21 8v8l-9 5.2L3 16V8l9-5.2ZM3 8l9 5.2L21 8M12 13.2v8M7.5 5.4l9 5.2',
  maps:'M2.5 6l6-3 7 3 6-3v15l-6 3-7-3-6 3V6Zm6-3v15m7-12v15',
  sprites:'M4 3.5h11.5v11.5H4zM8.5 15v5.5H20V9h-4.5M7 11l2-2 2 2 1.5-1.5M8 6.5h.02',
  textures:'m12 3 9 5-9 5-9-5 9-5ZM3 12l9 5 9-5M3 16l9 5 9-5',
  audio:'M3 10v4m4-8v12m5-15v18m5-14v10m4-7v4',
  archives:'M3 8h18v13H3zM2 3h20v5H2zm7 10h6',
  demos:'M3 4h18v16H3zM10 8l6 4-6 4V8ZM3 8h2M3 16h2m14-8h2m-2 8h2',
  video:'M3 5h18v14H3zm7 3.5 5.5 3.5-5.5 3.5v-7Z',
  folder:'M3 6a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v2M3 7v11a2 2 0 0 0 2 2h13a2 2 0 0 0 1.9-1.4l2-6A2 2 0 0 0 20 10H7l-4 8',
  local:'M6 10V7a6 6 0 0 1 12 0v3M5 10h14v11H5zM12 14v3',
  info:'M12 17v-6m0-4h.01M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z',
  chevron:'m9 6 6 6-6 6',
  fullscreen:'M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5',
  minimize:'M4 9h5V4m11 5h-5V4M9 20v-5H4m11 5v-5h5',
  close:'m6 6 12 12M18 6 6 18',
  play:'M8 5.2v13.6L19 12 8 5.2Z',
  pause:'M8 5h2.5v14H8zM14 5h2.5v14H14z',
  stop:'M6 6h12v12H6z',
  previous:'M5 5v14m13-13L8 12l10 6V6Z',
  next:'M19 5v14M6 6l10 6-10 6V6Z',
  restart:'M5.5 9.5A7.4 7.4 0 1 1 5 15M4.5 4v6H10',
  fit:'M8 3H3v5m13-5h5v5M3 16v5h5m8 0h5v-5M9 9h6v6H9z',
  spawn:'M12 21s6-5.3 6-11a6 6 0 1 0-12 0c0 5.7 6 11 6 11zM12 8a2 2 0 1 0 .01 0',
  ruler:'m3 16 13-13 5 5L8 21l-5-5Zm10-9 2 2m-5 1 2 2m-5 1 2 2',
  photo:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM15 2.5 8.5 14M21.5 9H8M18 20l-7-12M9 21.5 15.5 10M2.5 15H16M6 4l7 12',
  capture:'M4 6h4l2-2h4l2 2h4v14H4zM12 9a4 4 0 1 0 .01 0',
  sliders:'M4 7h5m4 0h7M4 17h9m4 0h3M9 4v6m4 4v6',
  search:'M10 3a7 7 0 1 0 0 14 7 7 0 1 0 0-14zM15 15l6 6',
  panel:'M3 4h18v16H3zM15 4v16',
  more:'M5 12h.01M12 12h.01M19 12h.01',
  plus:'M12 5v14M5 12h14',
  eye:'M2 12s4-6 10-6 10 6 10 6-4 6-10 6-10-6-10-6zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6',
  edit:'M4 20l5-1 12-12-5-5L4 14zM13 5l5 5',
  export:'M12 3v12M7 10l5 5 5-5M4 18v3h16v-3',
  keyboard:'M3 6h18v12H3zM6 9h1M10 9h1M14 9h1M18 9h1M6 12h1M10 12h1M14 12h1M18 12h1M7 15h10',
  settings:'M9.8 3h4.4l.6 2.4 2 .9 2.2-1.1 2.2 3.8-1.6 1.8v2.4l1.6 1.8-2.2 3.8-2.2-1.1-2 .9-.6 2.4H9.8l-.6-2.4-2-.9L5 18.8 2.8 15l1.6-1.8v-2.4L2.8 9 5 5.2l2.2 1.1 2-.9L9.8 3ZM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
};
</script>

<template>
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">
    <path :d="lines[name]" :fill="['play','pause','stop'].includes(name) ? 'currentColor' : 'none'" />
  </svg>
</template>
