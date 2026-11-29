<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref } from 'vue';
import { standardKeymap } from '@codemirror/commands';
import { EditorState, StateEffect, StateField } from '@codemirror/state';
import { Decoration, EditorView, drawSelection, keymap, lineNumbers } from '@codemirror/view';
import { loadSource } from '../lib/source';
import { sourceHighlighting } from '../lib/source-highlighting';

const linkLine = StateEffect.define<number | null>();
const linkedLineMark = Decoration.line({ class: 'cm-linked-line' });
const linkedLine = StateField.define({
  create: () => Decoration.none,
  update(value, transaction) {
    for (const effect of transaction.effects) {
      if (effect.is(linkLine)) {
        return effect.value === null ? Decoration.none : Decoration.set(linkedLineMark.range(effect.value));
      }
    }
    return value;
  },
  provide: field => EditorView.decorations.from(field),
});

const props = defineProps<{ sdk: string; version: string; path: string; initialLine?: number }>();
const host = ref<HTMLElement>();
const status = ref('Loading source…');
let view: EditorView | undefined;

onMounted(async () => {
  try {
    const [text, highlighting] = await Promise.all([loadSource(props), sourceHighlighting(props.path)]);
    if (!host.value) return;
    if (!text) {
      status.value = 'This source file is empty.';
      return;
    }
    const state = EditorState.create({
      doc: text,
      extensions: [
        highlighting, linkedLine, lineNumbers(),
        EditorState.readOnly.of(true), EditorView.editable.of(false),
        drawSelection(), keymap.of(standardKeymap),
        EditorView.contentAttributes.of({ tabindex: '0', 'aria-label': props.path, 'aria-readonly': 'true' }),
        EditorView.theme({
          '&': { border: '1px solid var(--sl-color-gray-5)', borderRadius: '0.5rem', overflow: 'hidden' },
          '.cm-scroller': { maxHeight: 'min(76dvh, 52rem)', overflow: 'auto', fontFamily: 'var(--__sl-font-mono)', fontSize: '0.875rem', lineHeight: '1.5' },
          '.cm-content': { paddingBlock: '0.5rem', cursor: 'text' },
          '.cm-line': { paddingInline: '0.75rem' },
          '.cm-linked-line': { backgroundColor: 'var(--sl-color-accent-low)' },
          '.cm-gutters': { backgroundColor: 'var(--sl-color-bg-nav)', color: 'var(--sl-color-gray-3)', borderColor: 'var(--sl-color-gray-5)' },
          '.cm-lineNumbers .cm-gutterElement': { paddingInline: '0.5rem' },
          '&.cm-focused': { outline: '2px solid var(--sl-color-text-accent)', outlineOffset: '2px' },
          '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground': {
            background: 'color-mix(in srgb, var(--sl-color-text-accent) 32%, transparent)',
          },
          '.cm-cursor': { borderLeftColor: 'var(--sl-color-text)' },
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
function followLine(event?: HashChangeEvent) {
  if (!view) return;
  const hash = window.location.hash;
  const line = hash.startsWith('#L') ? Number(/^#L([1-9]\d*)$/.exec(hash)?.[1]) : hash ? undefined : props.initialLine;
  if (line === undefined || !Number.isSafeInteger(line) || line < 1 || line > view.state.doc.lines) {
    status.value = line === undefined ? '' : 'This line is outside the available source.';
    view.dispatch({ effects: linkLine.of(null) });
    return;
  }
  status.value = '';
  const from = view.state.doc.line(line).from;
  view.dispatch({
    selection: event ? undefined : { anchor: from },
    effects: [linkLine.of(from), EditorView.scrollIntoView(from, { y: 'center' })],
  });
}
onBeforeUnmount(() => {
  window.removeEventListener('hashchange', followLine);
  view?.destroy();
});
</script>

<template>
  <div class="source-viewer not-content">
    <p v-if="status" role="status">{{ status }}</p>
    <div ref="host"></div>
  </div>
</template>
