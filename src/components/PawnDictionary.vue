<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import {
  extractPawnDictionary, PAWN_DICTIONARY_MAX_BYTES, type PawnDictionaryResult,
} from '../lib/pawn-dictionary.mjs';

const example = '#include <amxmodx>\n\npublic plugin_init()\n{\n    register_plugin("Welcome", "1.0", "Example");\n    server_print("Welcome to the server!");\n    server_print("Players online: %d", get_playersnum());\n}\n\npublic client_putinserver(id)\n{\n    client_print(id, print_chat, "Welcome to the server!");\n}\n';

const source = ref('');
const fileName = ref('plugin.sma');
const language = ref('en');
const includeOtherFunctions = ref(false);
const result = ref<PawnDictionaryResult | null>(null);
const notice = ref('');
const tab = ref<'source' | 'dictionary'>('dictionary');
const reading = ref(false);
const diagnostics = computed(() => result.value?.skipped.slice(0, 100) ?? []);
watch([source, fileName, language, includeOtherFunctions], () => { result.value = null; notice.value = ''; tab.value = 'dictionary'; }, { flush: 'sync' });

function loadExample() {
  source.value = example;
  fileName.value = 'welcome.sma';
  language.value = 'en';
  includeOtherFunctions.value = false;
  notice.value = 'Example loaded. Select Extract to preview the result.';
}
async function loadFile(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  input.value = '';
  if (!/\.sma$/i.test(file.name)) { notice.value = 'Choose a .sma file.'; return; }
  if (file.size > PAWN_DICTIONARY_MAX_BYTES) { notice.value = 'Choose a file up to 256 KiB.'; return; }
  reading.value = true;
  try {
    source.value = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(await file.arrayBuffer());
    fileName.value = file.name;
    notice.value = 'File opened locally. Select Extract to preview the result.';
  } catch {
    notice.value = 'Could not read the file. Save it as UTF-8 and retry.';
  } finally { reading.value = false; }
}
function extract() {
  result.value = extractPawnDictionary(source.value, { file: fileName.value, language: language.value.trim().toLowerCase(), includeOtherFunctions: includeOtherFunctions.value });
  tab.value = 'dictionary';
  notice.value = result.value.changes
    ? result.value.entries.length + ' dictionary entries · ' + result.value.changes + ' call sites updated' + (result.value.skipped.length ? ' · ' + result.value.skipped.length + ' left unchanged' : '')
    : 'No dictionary generated. Your source is unchanged.';
}
function download(kind: 'source' | 'dictionary') {
  if (!result.value?.changes) return;
  const href = URL.createObjectURL(new Blob([result.value[kind]], { type: 'text/plain;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = href;
  link.download = kind === 'dictionary' ? result.value.filename : (fileName.value.replace(/\.sma$/i, '').replace(/[^a-z0-9._-]+/ig, '_').slice(0, 80) || 'plugin') + '.localized.sma';
  link.click();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}
</script>

<template>
  <div class="dict-tool not-content ym-hide-content ym-disable-keys ym-disable-clickmap" data-clarity-mask="True">
    <div class="dict-controls">
      <label>Open a local .sma file
        <input type="file" accept=".sma,text/plain" :disabled="reading" @change="loadFile">
      </label>
      <button type="button" class="dict-secondary" :disabled="reading" @click="loadExample">Load example</button>
    </div>
    <div class="dict-controls">
      <label>Plugin filename <input v-model="fileName" type="text" maxlength="100" autocomplete="off" spellcheck="false"></label>
      <label>Source language <input v-model="language" type="text" maxlength="2" autocomplete="off" spellcheck="false" class="lang-field"></label>
    </div>
    <label class="dict-check">
      <input v-model="includeOtherFunctions" type="checkbox">
      Include other functions (only if their messages run after <code>plugin_init</code>)
    </label>
    <div class="dict-editors">
      <label class="dict-pane">Original Pawn source
        <textarea v-model="source" placeholder="Paste your .sma source here" spellcheck="false" autocomplete="off" autocapitalize="off" :disabled="reading"></textarea>
      </label>
      <div class="dict-pane">
        <div class="dict-switch" role="group" aria-label="Preview">
          <button type="button" class="dict-secondary" :aria-pressed="tab === 'dictionary'" @click="tab = 'dictionary'">Dictionary</button>
          <button type="button" class="dict-secondary" :aria-pressed="tab === 'source'" @click="tab = 'source'">Rewritten Pawn</button>
        </div>
        <textarea readonly spellcheck="false" :aria-label="tab === 'dictionary' ? 'Generated AMXX dictionary' : 'Rewritten Pawn source'"
          :placeholder="tab === 'dictionary' ? 'Extracted dictionary entries will appear here' : 'Rewritten code will appear here'"
          :value="result?.changes ? result[tab] : ''"></textarea>
      </div>
    </div>
    <div class="dict-controls">
      <button type="button" class="dict-primary" :disabled="!source.trim() || reading" @click="extract">Extract dictionary</button>
      <button type="button" class="dict-secondary" :disabled="!result?.changes" @click="download('dictionary')">Download dictionary</button>
      <button type="button" class="dict-secondary" :disabled="!result?.changes" @click="download('source')">Download rewritten .sma</button>
    </div>
    <p v-if="notice" class="dict-status" role="status">{{ notice }}</p>
    <p v-if="result?.changes" class="dict-status">Dictionary file: <code>{{ result.filename }}</code></p>
    <details v-if="diagnostics.length" class="dict-notes" :open="!result?.changes">
      <summary>Why calls or files were skipped ({{ result?.skipped.length }})</summary>
      <ul><li v-for="({ line, message }, index) in diagnostics" :key="index">{{ line ? 'Line ' + line + ': ' : '' }}{{ message }}</li></ul>
      <p v-if="(result?.skipped.length ?? 0) > diagnostics.length">Showing the first {{ diagnostics.length }} reasons.</p>
    </details>
  </div>
</template>

<style scoped>
.dict-tool { display: grid; gap: .85rem; border: 1px solid var(--sl-color-gray-5); background: var(--sl-color-bg-nav); border-radius: .55rem; padding: 1rem; }
.dict-controls, .dict-switch { display: flex; flex-wrap: wrap; align-items: end; gap: .55rem; }
.dict-controls label { display: grid; gap: .25rem; font-size: .85rem; }
.dict-controls :is(input, button), .dict-switch button { min-height: 2rem; }
.dict-controls input, textarea { color: var(--sl-color-white); background: var(--sl-color-bg); border: 1px solid var(--sl-color-gray-5); border-radius: .3rem; padding: .3rem .5rem; }
.lang-field { width: 4.5rem; }
.dict-check { width: fit-content; font-size: .9rem; }
.dict-editors { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .75rem; }
.dict-pane { display: grid; grid-template-rows: 2rem 1fr; min-width: 0; align-items: center; gap: .35rem; font-size: .88rem; font-weight: 600; }
textarea { min-height: 20rem; width: 100%; height: 100%; font: .85rem/1.5 var(--sl-font-mono); resize: vertical; }
button { border: 1px solid var(--sl-color-gray-4); border-radius: .3rem; padding: .25rem .65rem; cursor: pointer; font: inherit; }
button:disabled { opacity: .58; cursor: not-allowed; }
.dict-primary { background: var(--sl-color-text-accent); color: var(--sl-color-bg); font-weight: 700; }
.dict-secondary { color: var(--sl-color-text); background: var(--sl-color-bg); }
.dict-secondary[aria-pressed="true"] { color: var(--sl-color-accent-high); background: var(--sl-color-accent-low); border-color: var(--sl-color-text-accent); font-weight: 600; }
:where(button, input, textarea):focus-visible { outline: 2px solid var(--sl-color-text-accent); outline-offset: 2px; }
.dict-status, .dict-notes { margin: 0; font-size: .9rem; }
.dict-notes { color: var(--sl-color-gray-2); }
.dict-notes summary { cursor: pointer; }
@media (max-width: 48rem) {
  .dict-editors { grid-template-columns: 1fr; }
  textarea { min-height: 14rem; }
}
</style>
