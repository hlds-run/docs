import { history, historyKeymap, standardKeymap } from '@codemirror/commands';
import { foldGutter, foldKeymap } from '@codemirror/language';
import { search, searchKeymap } from '@codemirror/search';
import { EditorState, type Extension } from '@codemirror/state';
import { EditorView, drawSelection, keymap, lineNumbers } from '@codemirror/view';
import { codeReferenceTheme, codeSymbolReferences, type CodeSymbolReference } from './code-symbol-references';
export type { CodeSymbolReference } from './code-symbol-references';

interface CodeViewerOptions {
  editable?: boolean;
  onChange?: (text: string) => void;
  symbolReferences?: readonly CodeSymbolReference[];
}

export { codeHighlighting } from './source-highlighting';

export function createCodeViewer(parent: HTMLElement, doc: string, label: string, extensions: Extension[],
  lineGutter = lineNumbers(), options: CodeViewerOptions = {}) {
  const editable = options.editable === true;
  return new EditorView({
    parent,
    state: EditorState.create({
      doc,
      extensions: [
        extensions, lineGutter, foldGutter(), search({ top: true }),
        ...(options.symbolReferences?.length ? [codeSymbolReferences(options.symbolReferences), codeReferenceTheme] : []),
        EditorState.readOnly.of(!editable), EditorView.editable.of(editable),
        ...(editable ? [history(), EditorView.updateListener.of(update => {
          if (update.docChanged) options.onChange?.(update.state.doc.toString());
        })] : []),
        drawSelection(), keymap.of([...searchKeymap, ...foldKeymap, ...(editable ? historyKeymap : []), ...standardKeymap]),
        EditorView.contentAttributes.of({ tabindex: '0', 'aria-label': label, 'aria-readonly': String(!editable) }),
        EditorView.theme({
          '&': { border: '1px solid var(--sl-color-gray-5)', borderRadius: '0.5rem', overflow: 'hidden' },
          '.cm-scroller': {
            maxHeight: 'min(76dvh, 52rem)', overflow: 'auto', fontFamily: 'var(--__sl-font-mono)',
            fontSize: '0.875rem', lineHeight: '1.5',
          },
          '.cm-content': { paddingBlock: '0.5rem', cursor: 'text' },
          '.cm-line': { paddingInline: '0.75rem' },
          '.cm-linked-line': { backgroundColor: 'var(--sl-color-accent-low)' },
          '.cm-panels': { backgroundColor: 'var(--sl-color-bg-nav)', color: 'var(--sl-color-text)' },
          '.cm-textfield, .cm-button': {
            background: 'var(--sl-color-bg)', color: 'var(--sl-color-text)', borderColor: 'var(--sl-color-gray-5)',
          },
          '.cm-searchMatch': { backgroundColor: 'light-dark(#fff1a8, #635022)' },
          '.cm-searchMatch.cm-searchMatch-selected': { backgroundColor: 'light-dark(#ffcc6b, #80551b)' },
          '.cm-gutters': {
            backgroundColor: 'var(--sl-color-bg-nav)', color: 'var(--sl-color-gray-3)', borderColor: 'var(--sl-color-gray-5)',
          },
          '.cm-lineNumbers .cm-gutterElement': { paddingInline: '0.5rem' },
          '.cm-foldGutter span[title]': { cursor: 'pointer' },
          '.cm-foldPlaceholder': {
            backgroundColor: 'var(--sl-color-bg-nav)', color: 'var(--sl-color-text)', borderColor: 'var(--sl-color-gray-5)',
          },
          '&.cm-focused': { outline: '2px solid var(--sl-color-text-accent)', outlineOffset: '2px' },
          '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground': {
            background: 'color-mix(in srgb, var(--sl-color-text-accent) 32%, transparent)',
          },
          '.cm-cursor': { borderLeftColor: 'var(--sl-color-text)' },
        }),
      ],
    }),
  });
}
