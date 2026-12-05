<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import PlaygroundIcon from './PlaygroundIcon.vue';

type Token = { text: string; kind: 'program' | 'file' | 'flag'; help: string };
const props = defineProps<{ tokens: Token[] }>();
const command = computed(() => props.tokens.map(token => token.text).join(' '));
const hovered = ref<number>();
const focused = ref<number>();
const pinned = ref<number>();
const notice = ref('');
const active = computed(() => props.tokens[hovered.value ?? focused.value ?? pinned.value ?? -1]);
watch(command, () => { notice.value = ''; hovered.value = focused.value = pinned.value = undefined; });

async function copyCommand() {
  try {
    await navigator.clipboard.writeText(command.value);
    notice.value = 'Command copied.';
  } catch {
    notice.value = 'Could not copy automatically. Select and copy the command.';
  }
}
</script>

<template>
  <div class="pg-command-block" @keydown.esc="pinned = focused = hovered = undefined">
    <div class="pg-command-header">
      <strong>Equivalent command</strong>
      <button type="button" aria-label="Copy compiler command" @click="copyCommand"><PlaygroundIcon name="copy" />Copy</button>
    </div>
    <pre class="pg-shell" aria-label="Bash command"><code><template v-for="(token, index) in tokens" :key="index"><template v-if="index">{{ ' ' }}</template><button type="button" class="pg-token" :data-kind="token.kind" :aria-label="token.text + ': ' + token.help" @pointerenter="hovered = $event.pointerType === 'mouse' ? index : undefined" @pointerleave="hovered = undefined" @focus="focused = index" @blur="focused = undefined" @click="pinned = pinned === index ? undefined : index">{{ token.text }}</button></template></code></pre>
    <p class="pg-command-help" aria-live="polite">
      <template v-if="active"><code>{{ active.text }}</code> {{ active.help }}</template>
      <template v-else>Hover, focus or tap an argument for details. <code>/extra</code> and <code>/include</code> are browser paths; replace them with your local include directories to run the command locally.</template>
    </p>
    <span v-if="notice" class="pg-copy-status" role="status">{{ notice }}</span>
  </div>
</template>

<style scoped>
.pg-command-block { min-width: 0; border: 1px solid var(--sl-color-gray-5); border-radius: .45rem; background: var(--sl-color-bg-nav); margin-top: .65rem; }
.pg-command-header { display: flex; padding: .25rem .55rem; min-height: 2.45rem; align-items: center; justify-content: space-between; gap: .6rem; font-size: .83rem; }
.pg-command-header button { display: inline-flex; align-items: center; gap: .3rem; padding: .25rem .65rem; color: var(--sl-color-white); background: var(--sl-color-bg); border: 1px solid var(--sl-color-gray-4); border-radius: .3rem; font: inherit; cursor: pointer; min-height: 2rem; }
.pg-shell { margin: 0; padding: .65rem; overflow-x: auto; font-size: .87rem; background: var(--sl-color-bg); }
.pg-token { border: 0; border-radius: .15rem; background: transparent; padding: 0; cursor: help; font: inherit; user-select: text; }
.pg-token[data-kind="program"] { color: light-dark(#834b04, #f1bd76); font-weight: 650; }
.pg-token[data-kind="file"] { color: light-dark(#176441, #91d6aa); }
.pg-token[data-kind="flag"] { color: light-dark(#7041a0, #cfaff4); }
.pg-token:is(:hover, :focus-visible), .pg-command-header button:focus-visible { outline: 1px solid var(--sl-color-text-accent); outline-offset: 2px; }
.pg-command-help { min-height: 3.4em; margin: 0; padding: .42rem .65rem; color: var(--sl-color-gray-2); font-size: .82rem; overflow-wrap: anywhere; }
.pg-copy-status { display: block; padding: 0 .65rem .45rem; font-size: .82rem; }
</style>
