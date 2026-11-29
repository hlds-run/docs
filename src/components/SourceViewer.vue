<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref } from 'vue';
import { foldedRanges, unfoldEffect } from '@codemirror/language';
import { openSearchPanel } from '@codemirror/search';
import { EditorSelection, StateEffect, StateField } from '@codemirror/state';
import { Decoration, EditorView } from '@codemirror/view';
import { codeHighlighting, createCodeViewer } from '../lib/code-viewer';
import { loadSource } from '../lib/source';

type SourceRange = { first: number; last: number };

const setLinkedRange = StateEffect.define<SourceRange | null>();
const linkedLineMark = Decoration.line({ class: 'cm-linked-line' });
const linkedLines = StateField.define({
  create: () => Decoration.none,
  update(value, transaction) {
    for (const effect of transaction.effects) {
      if (!effect.is(setLinkedRange)) continue;
      if (!effect.value) return Decoration.none;
      const { first, last } = effect.value;
      const marks = [];
      for (let number = first; number <= last; number++) {
        marks.push(linkedLineMark.range(transaction.state.doc.line(number).from));
      }
      return Decoration.set(marks);
    }
    return value;
  },
  provide: field => EditorView.decorations.from(field),
});

const props = defineProps<{ sdk: string; version: string; path: string; initialLine?: number }>();
const host = ref<HTMLElement>();
const status = ref('Loading source…');
const ready = ref(false);
const linkStatus = ref('');
let view: EditorView | undefined;
let linkedRange: SourceRange | null = null;

onMounted(async () => {
  try {
    const language = props.path.endsWith('.inc') ? 'pawn' : 'cpp';
    const [text, highlighting] = await Promise.all([loadSource(props), codeHighlighting(language)]);
    if (!host.value) return;
    if (!text) {
      status.value = 'This source file is empty.';
      return;
    }
    view = createCodeViewer(host.value, text, props.path, [highlighting, linkedLines]);
    ready.value = true;
    followRange();
    window.addEventListener('hashchange', followRange);
  } catch {
    status.value = 'Unable to load this source file.';
  }
});
function followRange(event?: HashChangeEvent) {
  if (!view) return;
  const hash = window.location.hash;
  const match = /^#L([1-9]\d*)(?:-L([1-9]\d*))?$/.exec(hash);
  const first = hash.startsWith('#L') ? Number(match?.[1]) : hash ? undefined : props.initialLine;
  const last = match?.[2] ? Number(match[2]) : first;
  const { doc } = view.state;
  if (first === undefined || last === undefined ||
      !Number.isSafeInteger(first) || !Number.isSafeInteger(last) || first < 1 || last < first || last > doc.lines) {
    status.value = first === undefined ? '' : 'This line or range is outside the available source.';
    linkedRange = null;
    view.dispatch({ effects: setLinkedRange.of(null) });
    return;
  }
  status.value = '';
  linkedRange = { first, last };
  const from = doc.line(first).from;
  const to = doc.line(last).to;
  const effects: StateEffect<unknown>[] = [setLinkedRange.of(linkedRange)];
  foldedRanges(view.state).between(from, to, (start, end) => {
    effects.push(unfoldEffect.of({ from: start, to: end }));
  });
  effects.push(EditorView.scrollIntoView(EditorSelection.range(to, from), { y: 'center' }));
  view.dispatch({
    selection: event && !view.state.selection.main.empty ? undefined : { anchor: from },
    effects,
  });
}

function findInFile() {
  if (view) openSearchPanel(view);
}

async function copyLineLink() {
  if (!view) return;
  const { doc, selection } = view.state;
  const { from, to, empty } = selection.main;
  const first = doc.lineAt(from).number;
  const last = empty ? first : doc.lineAt(to - 1).number;
  const range = empty && linkedRange?.first === first ? linkedRange : { first, last };
  const url = new URL(window.location.href);
  url.hash = range.first === range.last ? `L${range.first}` : `L${range.first}-L${range.last}`;
  window.location.hash = url.hash;
  try {
    await navigator.clipboard.writeText(url.href);
    linkStatus.value = 'Link copied.';
  } catch {
    linkStatus.value = 'Link is in the address bar.';
  }
}

onBeforeUnmount(() => {
  window.removeEventListener('hashchange', followRange);
  view?.destroy();
});
</script>

<template>
  <div class="source-viewer not-content">
    <p v-if="status" role="status">{{ status }}</p>
    <div v-if="ready" class="source-actions">
      <button type="button" @click="findInFile">Find in file</button>
      <button type="button" title="Copy a link to the current line or selection" @click="copyLineLink">Copy line link</button>
      <span role="status">{{ linkStatus }}</span>
    </div>
    <div ref="host"></div>
  </div>
</template>

<style scoped>
.source-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin-block: 0.75rem 0.5rem;
}
.source-actions button {
  border: 1px solid var(--sl-color-gray-5);
  border-radius: 0.375rem;
  padding: 0.25rem 0.625rem;
  background: var(--sl-color-bg-nav);
  color: var(--sl-color-text);
  cursor: pointer;
  font: inherit;
  font-size: var(--sl-text-sm);
}
.source-actions button:hover {
  border-color: var(--sl-color-text-accent);
}
.source-actions span {
  font-size: var(--sl-text-sm);
}
</style>
