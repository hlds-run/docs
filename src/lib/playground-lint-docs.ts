import { syntaxTree } from '@codemirror/language';
import type { EditorState, Extension } from '@codemirror/state';
import { EditorView, hoverTooltip, keymap } from '@codemirror/view';

const suppressionHelp = {
  'pawnlint-disable-file': 'Suppresses the named rules for this file. Put it in the header before code or preprocessor directives.',
  'pawnlint-disable-next-line': 'Suppresses the named rules on the next physical line only.',
} as const;

export function pawnLintDocsHref(base: string, anchor?: string) {
  return `${base.replace(/\/$/, '')}/reference/pawn-lint/${anchor ? '#' + encodeURIComponent(anchor) : ''}`;
}

export function pawnLintSuppressionTarget(state: EditorState, position: number) {
  const line = state.doc.lineAt(position);
  const match = /^(\s*)\/\/(\s*)(pawnlint-disable-(?:file|next-line))(?=\s|$)/.exec(line.text);
  if (!match) return null;
  const commentFrom = line.from + match[1].length;
  // Match a real standalone line comment, not text in a string or block comment.
  const comment = syntaxTree(state).resolveInner(commentFrom, 1);
  if (comment.name !== 'lineComment' || comment.from !== commentFrom) return null;
  const directive = match[3] as keyof typeof suppressionHelp;
  return { directive, from: commentFrom, to: comment.to };
}

export function playgroundLintDocs(base: string): Extension {
  return [
    hoverTooltip((view, position, side) => {
      const match = pawnLintSuppressionTarget(view.state, position);
      if (!match || position < match.from || (position === match.from && side < 0)
          || position > match.to || (position === match.to && side > 0)) return null;
      return {
        pos: match.from,
        end: match.to,
        above: true,
        create(view) {
          const doc = view.dom.ownerDocument;
          const dom = doc.createElement('div');
          dom.className = 'cm-pawnlint-docs';
          const explanation = doc.createElement('div');
          explanation.textContent = suppressionHelp[match.directive] + ' List rule IDs and add a reason after --.';
          const link = doc.createElement('a');
          link.href = pawnLintDocsHref(base, match.directive);
          link.target = '_blank';
          link.rel = 'noopener noreferrer';
          link.textContent = 'Read suppression examples (opens in a new tab)';
          dom.append(explanation, link);
          return { dom };
        },
      };
    }),
    keymap.of([{ key: 'F12', run(view) {
      const match = pawnLintSuppressionTarget(view.state, view.state.selection.main.head);
      if (!match) return false;
      view.dom.ownerDocument.defaultView?.open(pawnLintDocsHref(base, match.directive), '_blank', 'noopener,noreferrer');
      return true;
    } }]),
    EditorView.baseTheme({
      '.cm-pawnlint-docs': { maxWidth: 'min(28rem, 80vw)', padding: '.45rem .6rem', lineHeight: '1.4' },
      '.cm-pawnlint-docs a': { display: 'inline-block', marginTop: '.2rem', color: 'var(--sl-color-text-accent)', textDecoration: 'underline' },
    }),
  ];
}
