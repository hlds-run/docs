import { syntaxTree } from '@codemirror/language';
import { StateEffect, type EditorState, type Extension } from '@codemirror/state';
import { Decoration, EditorView, ViewPlugin, keymap, type ViewUpdate } from '@codemirror/view';
import { includeToken, resolveInclude } from './playground-include-navigation.mjs';

type Sources = Record<string, string | null>;
type File = { name: string };
export type PlaygroundIncludeDestination = { kind: 'local'; name: string } | { kind: 'source'; href: string };
type Destination = PlaygroundIncludeDestination;

export function playgroundIncludeTarget(state: EditorState, row: number, files: readonly File[],
  sources: Sources, active: string, entry: string, position?: number) {
  const line = state.doc.line(row);
  const token = includeToken(line.text);
  if (!token || (position !== undefined && (position < token.from || position > token.to))) return null;
  // A directive-looking line inside a multi-line Pawn comment is just text.
  const directive = syntaxTree(state).resolveInner(line.from + line.text.indexOf('#'), 1);
  if (directive.name !== 'meta') return null;
  const destination = resolveInclude(token, files, sources, active, entry);
  return destination && { from: line.from + token.from, to: line.from + token.to, destination };
}

const refresh = StateEffect.define<null>();

export function refreshIncludeNavigation(view?: EditorView) {
  view?.dispatch({ effects: refresh.of(null) });
}

export function playgroundIncludeNavigation(
  files: () => readonly File[],
  sources: Sources,
  open: (destination: Destination) => void,
  context: () => { active: string; entry: string },
): Extension {
  function targetAt(state: EditorState, row: number, position?: number) {
    const { active, entry } = context();
    return playgroundIncludeTarget(state, row, files(), sources, active, entry, position);
  }

  function marks(view: EditorView) {
    return Decoration.set(view.visibleRanges.flatMap(({ from, to }) => {
      const first = view.state.doc.lineAt(from).number;
      const last = view.state.doc.lineAt(to).number;
      const ranges = [];
      for (let row = first; row <= last; row++) {
        const match = targetAt(view.state, row);
        if (!match || match.from < from || match.to > to) continue;
        const text = match.destination.kind === 'local' ? 'Open project file' : 'Open source in a new tab';
        ranges.push(Decoration.mark({
          class: 'cm-playground-include',
          attributes: { title: `Ctrl/⌘+click or F12: ${text}` },
        }).range(match.from, match.to));
      }
      return ranges;
    }), true);
  }

  return [
    ViewPlugin.fromClass(class {
      decorations;
      constructor(view: EditorView) { this.decorations = marks(view); }
      update(update: ViewUpdate) {
        if (update.docChanged || update.viewportChanged || syntaxTree(update.startState) !== syntaxTree(update.state)
            || update.transactions.some(tr => tr.effects.some(effect => effect.is(refresh)))) {
          this.decorations = marks(update.view);
        }
      }
    }, { decorations: plugin => plugin.decorations }),
    EditorView.domEventHandlers({
      mousedown(event, view) {
        if (event.button !== 0 || (!event.ctrlKey && !event.metaKey) || !(event.target instanceof Element)
            || !event.target.closest('.cm-playground-include')) return false;
        const position = view.posAtCoords({ x: event.clientX, y: event.clientY }, false);
        if (position === null) return false;
        const line = view.state.doc.lineAt(position);
        const match = targetAt(view.state, line.number, position - line.from);
        if (!match) return false;
        event.preventDefault();
        open(match.destination);
        return true;
      },
    }),
    keymap.of([{ key: 'F12', run(view) {
      const line = view.state.doc.lineAt(view.state.selection.main.head);
      const match = targetAt(view.state, line.number);
      if (!match) return false;
      open(match.destination);
      return true;
    } }]),
    EditorView.baseTheme({
      '.cm-playground-include': {
        textDecoration: 'underline dotted',
        textUnderlineOffset: '0.2em',
        textDecorationColor: 'var(--sl-color-text-accent)',
      },
      '.cm-playground-include:hover': { cursor: 'pointer', textDecorationStyle: 'solid' },
    }),
  ];
}
