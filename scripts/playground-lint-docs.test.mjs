import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { PAWN_LINT_RULES } from '../public/playground-runtime/pawn-tools/manifest.mjs';
import { EditorState } from '@codemirror/state';
import { codeHighlighting } from '../src/lib/source-highlighting.ts';
import { pawnLintDocsHref, pawnLintSuppressionTarget } from '../src/lib/playground-lint-docs.ts';

test('lint docs links preserve base paths and stable rule IDs', () => {
  assert.equal(pawnLintDocsHref('/docs/', 'amxx.literal-format'), '/docs/reference/pawn-lint/#amxx.literal-format');
  assert.equal(pawnLintDocsHref('', 'pawnlint-disable-file'), '/reference/pawn-lint/#pawnlint-disable-file');
  assert.equal(pawnLintDocsHref('/docs'), '/docs/reference/pawn-lint/');
});

test('suppression help recognizes both standalone line comment directives, not imitations', async () => {
  const doc = [
    '\t// pawnlint-disable-file amxx.literal-format -- verified upstream',
    '/*',
    '// pawnlint-disable-file amxx.literal-format -- not a line comment inside a block',
    '*/',
    'new message[] = "// pawnlint-disable-next-line not a comment";',
    'new x; // pawnlint-disable-next-line not standalone',
    '// ordinary comment about pawnlint-disable-next-line',
    '// pawnlint-disable-next-line-typo style.todo-comment -- no directive',
    '  //\tpawnlint-disable-next-line style.todo-comment -- tracked separately',
  ].join('\n');
  const state = EditorState.create({ doc, extensions: await codeHighlighting('pawn') });
  const targets = Array.from({ length: state.doc.lines }, (_, index) => {
    const line = state.doc.line(index + 1);
    return pawnLintSuppressionTarget(state, line.from + line.text.indexOf('pawnlint') + 1)?.directive ?? null;
  });
  assert.deepEqual(targets, ['pawnlint-disable-file', null, null, null, null, null, null, null, 'pawnlint-disable-next-line']);
  const target = pawnLintSuppressionTarget(state, 20);
  assert.equal(state.doc.sliceString(target.from, target.to), doc.split('\n')[0].trimStart());
});

test('reference documents every Playground rule and suppression target exactly once', async () => {
  const source = await readFile(new URL('../src/content/docs/reference/pawn-lint.mdx', import.meta.url), 'utf8');
  const ids = [...source.matchAll(/<h[23] id="([^"]+)">/g)].map(match => match[1]);
  const expected = [...PAWN_LINT_RULES.map(rule => rule.id), 'suppressions',
    'pawnlint-disable-file', 'pawnlint-disable-next-line', 'pawnlint.suppression'];
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual([...ids].sort(), expected.sort());
});
