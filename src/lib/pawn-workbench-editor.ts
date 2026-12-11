import { autocompletion, closeBrackets, closeBracketsKeymap, type CompletionContext } from '@codemirror/autocomplete';
import { bracketMatching, indentService, syntaxTree } from '@codemirror/language';
import { lintGutter, lintKeymap } from '@codemirror/lint';
import { highlightSelectionMatches } from '@codemirror/search';
import { EditorState, type Extension } from '@codemirror/state';
import { highlightActiveLine, highlightActiveLineGutter } from '@codemirror/view';
import { amxxEditorFunctions } from './pawn-editor-functions.mjs';
import { pawnToolColumn } from './playground-pawn-tools-settings.mjs';
import type { PawnLintFinding } from './playground-pawn-tools.mjs';

const coreIncludes = ['amxmodx', 'amxmisc', 'cstrike', 'engine', 'fakemeta', 'fun', 'hamsandwich', 'sqlx', 'xs'];
const pawnWords = [
  'assert', 'break', 'case', 'char', 'const', 'continue', 'default', 'defined', 'do',
  'else', 'enum', 'exit', 'for', 'forward', 'goto', 'if', 'native', 'new',
  'operator', 'public', 'return', 'sizeof', 'sleep', 'state', 'static', 'stock',
  'switch', 'tagof', 'while',
];
const pawnDirectiveOptions = [
  'assert', 'define', 'else', 'elseif', 'emit', 'endif', 'endinput', 'endscript', 'error',
  'file', 'if', 'include', 'line', 'pragma', 'tryinclude', 'undef',
].map(name => ({
  label: '#' + name, type: 'keyword', detail: 'Pawn directive',
  apply: ['else', 'endif', 'endinput', 'endscript'].includes(name) ? '#' + name : '#' + name + ' ',
}));
const amxxCallbacks = ['plugin_init', 'plugin_precache'];

export function pawnEditorCompletion(includes?: () => { project: readonly string[]; packages: readonly string[]; sdk?: readonly string[]; sdkFunctions?: readonly string[] }) {
  return (context: CompletionContext) => {
    const line = context.state.doc.lineAt(context.pos);
    const prefix = context.state.sliceDoc(line.from, context.pos);
    const token = syntaxTree(context.state).resolveInner(context.pos, -1).name;
    if (token === 'blockComment' || token === 'lineComment' || token === 'annotation' || token === 'deprecatedTag') return null;

    // A quoted include name is highlighted as a string, so check the directive
    // before suppressing ordinary string completions.
    const include = /^[ \t]*#(?:try)?include[ \t]+[<"]([a-z0-9_./-]*)$/i.exec(prefix);
    if (include) {
      const from = context.pos - include[1].length;
      const extra = includes?.();
      const names = [
        ...(extra?.project ?? []).map(label => ({ label, type: 'namespace', detail: 'Project file' })),
        ...(extra?.packages ?? []).map(label => ({ label, type: 'namespace', detail: 'Enabled include package' })),
        ...(extra?.sdk ?? coreIncludes).map(label => ({ label, type: 'namespace', detail: 'AMX Mod X include' })),
      ];
      const seen = new Set<string>();
      const options = names.filter(({ label }) => {
        const key = label.toLowerCase();
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      return { from, options, validFor: /^[a-z0-9_./-]*$/i };
    }
    if (token === 'string' || token === 'formatSpecifier') return null;
    const directive = /^([ \t]*)#[a-z_]*$/i.exec(prefix);
    if (directive) {
      return { from: line.from + directive[1].length, options: pawnDirectiveOptions, validFor: /^#[a-z_]*$/i };
    }
    const word = context.matchBefore(/\w+/);
    if (!word && !context.explicit) return null;
    return { from: word?.from ?? context.pos, options: [
      ...pawnWords.map(label => ({ label, type: 'keyword' })),
      ...[...amxxCallbacks, ...(includes?.().sdkFunctions ?? amxxEditorFunctions)].map(label => ({ label, type: 'function', detail: 'AMX Mod X' })),
    ], validFor: /^\w*$/ };
  };
}

export const pawnEditingKeymap = [...closeBracketsKeymap, ...lintKeymap];

export function pawnEditingExtensions(completion = pawnEditorCompletion()): Extension {
  return [
    EditorState.languageData.of(() => [{ commentTokens: { line: '//', block: { open: '/*', close: '*/' } } }]),
    autocompletion({ override: [completion], defaultKeymap: true }), closeBrackets(), bracketMatching(),
    indentService.of((context, position) => {
      const line = context.state.doc.lineAt(position);
      if (!/\{[ \t]*$/.test(line.text.slice(0, position - line.from))) return null;
      return context.lineIndent(line.from) + context.unit;
    }),
    highlightActiveLine(), highlightActiveLineGutter(), highlightSelectionMatches(), lintGutter(),
  ];
}

export function pawnLintRange(state: EditorState, finding: Pick<PawnLintFinding, 'start' | 'end'>) {
  const { start, end } = finding;
  if (start.line < 1 || start.line > state.doc.lines) return;
  const line = state.doc.line(start.line);
  const toLine = state.doc.line(Math.min(state.doc.lines, Math.max(start.line, end.line)));
  const from = line.from + pawnToolColumn(line.text, start.column);
  const to = Math.max(from, toLine.from + pawnToolColumn(toLine.text, end.column));
  return { from, to };
}
