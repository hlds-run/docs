<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref } from 'vue';
import { foldedRanges, unfoldEffect } from '@codemirror/language';
import { openSearchPanel } from '@codemirror/search';
import { EditorSelection, StateEffect, StateField } from '@codemirror/state';
import { Decoration, EditorView, GutterMarker, gutter } from '@codemirror/view';
import { codeHighlighting, createCodeViewer } from '../lib/code-viewer';
import { loadSource, type SourceReference } from '../lib/source';

type SourceRange = { first: number; last: number };

class LineLink extends GutterMarker {
  constructor(readonly number: number) { super(); }

  eq(other: LineLink) { return this.number === other.number; }

  toDOM(view: EditorView) {
    const link = view.dom.ownerDocument.createElement('a');
    link.href = `${window.location.pathname}#L${this.number}`;
    link.textContent = String(this.number);
    link.title = `Copy link to line ${this.number}`;
    link.tabIndex = -1;
    return link;
  }
}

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

const props = defineProps<{
  sdk: string;
  version: string;
  path: string;
  language: 'pawn' | 'cpp';
  initialLine?: number;
  references?: SourceReference[];
}>();
const host = ref<HTMLElement>();
const status = ref('Loading source…');
const linkStatus = ref('');
const referenceHref = ref<string>();
let view: EditorView | undefined;
let linkedRange: SourceRange | null = null;
let anchorLine: number | undefined;
let choosingRange = false;

const sourceLineNumbers = gutter({
  class: 'cm-lineNumbers cm-source-lineNumbers',
  initialSpacer: editor => new LineLink(editor.state.doc.lines),
  lineMarker: (editor, line) => new LineLink(editor.state.doc.lineAt(line.from).number),
  domEventHandlers: {
    click(editor, line, event) {
      if (!(event instanceof MouseEvent) || event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey) return false;
      if (!(event.target instanceof HTMLAnchorElement)) return false;
      const number = editor.state.doc.lineAt(line.from).number;
      const start = event.shiftKey || choosingRange ? anchorLine ?? number : number;
      anchorLine = start;
      choosingRange = !event.shiftKey && !choosingRange;
      void copyRange({ first: Math.min(start, number), last: Math.max(start, number) });
      return true;
    },
  },
});

onMounted(async () => {
  try {
    const [text, highlighting] = await Promise.all([loadSource(props), codeHighlighting(props.language)]);
    if (!host.value) return;
    if (!text) {
      status.value = 'This source file is empty.';
      return;
    }
    view = createCodeViewer(host.value, text, props.path, [
      highlighting,
      linkedLines,
      EditorView.domEventHandlers({
        keydown(event, editor) {
          if (event.code !== 'KeyL' || !event.altKey || !event.shiftKey || event.ctrlKey || event.metaKey) return false;
          return copySelectedLines(editor);
        },
      }),
      EditorView.contentAttributes.of({
        'aria-keyshortcuts': 'Alt+Shift+L',
        'aria-description': 'Use Alt+Shift+L to copy a link to the current or selected lines.',
      }),
    ], sourceLineNumbers);
    followRange();
    window.addEventListener('hashchange', followRange);
    window.addEventListener('keydown', findInFile);
  } catch {
    status.value = 'Unable to load this source file.';
  }
});
function followRange() {
  if (!view) return;
  const hash = window.location.hash;
  const match = /^#L([1-9]\d*)(?:-L([1-9]\d*))?$/.exec(hash);
  const first = hash.startsWith('#L') ? Number(match?.[1]) : hash ? undefined : props.initialLine;
  const last = match?.[2] ? Number(match[2]) : first;
  const { doc } = view.state;
  choosingRange = false;
  if (first === undefined || last === undefined ||
      !Number.isSafeInteger(first) || !Number.isSafeInteger(last) || first < 1 || last < first || last > doc.lines) {
    status.value = first === undefined ? '' : 'This line or range is outside the available source.';
    anchorLine = undefined;
    linkedRange = null;
    referenceHref.value = undefined;
    view.dispatch({ effects: setLinkedRange.of(null) });
    return;
  }
  anchorLine = first;
  showRange({ first, last }, true);
}

function showRange(range: SourceRange, scroll: boolean) {
  if (!view) return;
  status.value = '';
  linkedRange = range;
  const { first, last } = range;
  referenceHref.value = props.references?.find(reference => reference.first <= first && reference.last >= last)?.href;
  const { doc, selection } = view.state;
  const from = doc.line(first).from;
  const to = doc.line(last).to;
  const effects: StateEffect<unknown>[] = [setLinkedRange.of(linkedRange)];
  foldedRanges(view.state).between(from, to, (start, end) => {
    effects.push(unfoldEffect.of({ from: start, to: end }));
  });
  if (scroll) effects.push(EditorView.scrollIntoView(EditorSelection.range(to, from), { y: 'center' }));
  view.dispatch({
    selection: selection.main.empty ? { anchor: from } : undefined,
    effects,
  });
}

function findInFile(event: KeyboardEvent) {
  if (!view || event.defaultPrevented || event.altKey || event.shiftKey ||
      !(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'f') return;
  if (document.querySelector('dialog[open]')) return;
  if (openSearchPanel(view)) event.preventDefault();
}

function copySelectedLines(editor: EditorView) {
  const { doc, selection } = editor.state;
  const { from, to, empty } = selection.main;
  const first = doc.lineAt(from).number;
  const last = empty ? first : doc.lineAt(to - 1).number;
  const range = empty && linkedRange?.first === first ? linkedRange : { first, last };
  anchorLine = range.first;
  choosingRange = false;
  void copyRange(range);
  return true;
}

async function copyRange(range: SourceRange) {
  const url = new URL(window.location.href);
  url.hash = range.first === range.last ? `L${range.first}` : `L${range.first}-L${range.last}`;
  if (window.location.hash !== url.hash) history.pushState(history.state, '', url.hash);
  url.search = '';
  showRange(range, false);
  try {
    await navigator.clipboard.writeText(url.href);
    linkStatus.value = 'Link copied.';
  } catch {
    linkStatus.value = 'Link is in the address bar.';
  }
}

onBeforeUnmount(() => {
  window.removeEventListener('hashchange', followRange);
  window.removeEventListener('keydown', findInFile);
  view?.destroy();
});
</script>

<template>
  <div class="source-viewer not-content">
    <div class="source-viewer-meta">
      <p v-if="status" class="source-viewer-status" role="status">{{ status }}</p>
      <a v-else-if="referenceHref" :href="referenceHref">← Back to API reference</a>
    </div>
    <span class="source-link-status" role="status">{{ linkStatus }}</span>
    <div ref="host" class="source-viewer-host"></div>
  </div>
</template>

<style scoped>
.source-viewer {
  --source-viewer-height: min(76dvh, 52rem);
}
.source-viewer-meta {
  min-block-size: 1.5em;
  line-height: 1.5;
  margin-block-end: 0.75rem;
}
.source-viewer-status {
  margin: 0;
}
.source-viewer-host {
  /* Match the scroller and its border before the lazy source file is loaded. */
  min-block-size: calc(var(--source-viewer-height) + 2px);
}
.source-viewer-host :deep(.cm-scroller) {
  max-block-size: var(--source-viewer-height);
}
@media (max-width: 49.999rem) {
  .source-viewer-meta {
    padding-inline: var(--sl-content-pad-x);
  }
}
.source-viewer :deep(.cm-source-lineNumbers a) {
  display: block;
  color: inherit;
  text-decoration: none;
}
.source-viewer :deep(.cm-source-lineNumbers a:hover) {
  color: var(--sl-color-text-accent);
  text-decoration: underline;
}
.source-link-status {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}
</style>
