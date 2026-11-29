<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref } from 'vue';
import { EditorState } from '@codemirror/state';
import { EditorView, highlightActiveLine, lineNumbers } from '@codemirror/view';
import { loadSource } from '../lib/source';

const props = defineProps<{ sdk: string; version: string; path: string; initialLine?: number }>();
const host = ref<HTMLElement>();
const status = ref('Loading source…');
let view: EditorView | undefined;

onMounted(async () => {
  try {
    const text = await loadSource(props);
    if (!host.value) return;
    if (!text) {
      status.value = 'This source file is empty.';
      return;
    }
    const state = EditorState.create({
      doc: text,
      extensions: [
        lineNumbers(), highlightActiveLine(), EditorState.readOnly.of(true), EditorView.editable.of(false),
        EditorView.contentAttributes.of({ tabindex: '0', 'aria-label': props.path, 'aria-readonly': 'true' }),
        EditorView.theme({
          '&': { maxWidth: '100%', border: '1px solid var(--sl-color-gray-5)' },
          '.cm-scroller': { maxHeight: '65vh', overflow: 'auto' },
          '.cm-activeLine': { backgroundColor: 'var(--sl-color-accent-low)' },
          '.cm-gutters': { backgroundColor: 'var(--sl-color-gray-6)', color: 'var(--sl-color-text)' },
        }),
      ],
    });
    view = new EditorView({ state, parent: host.value });
    status.value = '';
    followLine();
    window.addEventListener('hashchange', followLine);
  } catch {
    status.value = 'Unable to load this source file.';
  }
});
function followLine() {
  if (!view) return;
  const hash = window.location.hash;
  const line = hash ? Number(/^#L([1-9]\d*)$/.exec(hash)?.[1]) : props.initialLine;
  if (line === undefined) return;
  if (!Number.isSafeInteger(line) || line < 1 || line > view.state.doc.lines) {
    status.value = 'This line is outside the available source.';
    return;
  }
  status.value = '';
  const from = view.state.doc.line(line).from;
  view.dispatch({ selection: { anchor: from }, effects: EditorView.scrollIntoView(from, { y: 'center' }) });
}
onBeforeUnmount(() => {
  window.removeEventListener('hashchange', followLine);
  view?.destroy();
});
</script>

<template>
  <p v-if="status" role="status">{{ status }}</p>
  <div ref="host"></div>
</template>
