<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref } from 'vue';
import { EditorState } from '@codemirror/state';
import { EditorView, lineNumbers } from '@codemirror/view';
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
        lineNumbers(), EditorState.readOnly.of(true), EditorView.editable.of(false),
        EditorView.contentAttributes.of({ tabindex: '0', 'aria-label': props.path, 'aria-readonly': 'true' }),
        EditorView.theme({
          '&': { maxWidth: '100%', border: '1px solid var(--sl-color-gray-5)' },
          '.cm-scroller': { maxHeight: '65vh', overflow: 'auto' },
          '.cm-gutters': { backgroundColor: 'var(--sl-color-gray-6)', color: 'var(--sl-color-text)' },
        }),
      ],
    });
    view = new EditorView({ state, parent: host.value });
    status.value = '';
    if (props.initialLine && props.initialLine >= 1 && props.initialLine <= state.doc.lines) {
      view.dispatch({ effects: EditorView.scrollIntoView(state.doc.line(props.initialLine).from, { y: 'center' }) });
    }
  } catch {
    status.value = 'Unable to load this source file.';
  }
});
onBeforeUnmount(() => view?.destroy());
</script>

<template>
  <p v-if="status" role="status">{{ status }}</p>
  <div ref="host"></div>
</template>
