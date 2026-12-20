import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadPawnToolSettings, pawnToolDefaults, normalizePawnToolSettings, formatPawnOptions, pawnFormatChange, pawnToolColumn }
  from '../src/lib/playground-pawn-tools-settings.mjs';

test('live lint is on by default and preserves only an explicit opt-out', () => {
  assert.deepEqual(normalizePawnToolSettings(null), pawnToolDefaults);
  const strict = normalizePawnToolSettings({ style: 'strict', indent: 'tabs', width: '2', braces: 'space' });
  assert.equal(strict.style, 'strict');
  assert.equal(strict.width, '2'); // Restore the preference when the user switches back.
  assert.deepEqual(formatPawnOptions(strict), { style: 'strict' });
  assert.equal(normalizePawnToolSettings({}).liveLint, true);
  assert.equal(normalizePawnToolSettings({ liveLint: 'false' }).liveLint, true);
  assert.equal(normalizePawnToolSettings({ liveLint: false }).liveLint, false);
  assert.deepEqual(normalizePawnToolSettings({ style: 'wat', indent: 'tabs', width: 999, todo: 'warn', scope: 'workspace' }),
    { ...pawnToolDefaults, indent: 'tabs', scope: 'workspace' });
  assert.deepEqual(formatPawnOptions({ ...pawnToolDefaults, style: 'stock-tabs', indent: 'spaces', width: '2', braces: 'space' }),
    { style: 'stock-tabs', indent: 'spaces', width: 2, braces: 'space' });
});

test('lint settings accept only the rules and severities described by the actual engine', () => {
  const manifest = [
    { id: 'scope.unused-private-stock', title: 'Unused stock', defaultSeverity: 'warning' },
    { id: 'tags.repeated-cast', title: 'Repeated cast', defaultSeverity: 'off' },
  ];
  const result = normalizePawnToolSettings({
    rules: { 'scope.unused-private-stock': 'quiet', 'tags.repeated-cast': 'error', 'unknown': 'error' },
  }, manifest);
  assert.deepEqual(result.rules, { 'scope.unused-private-stock': 'warning', 'tags.repeated-cast': 'error' });
  assert.deepEqual(normalizePawnToolSettings(JSON.parse(JSON.stringify(result)), manifest), result);
});

test('formatting emits no edit for identical source and one small undoable change otherwise', () => {
  assert.equal(pawnFormatChange('unchanged', 'unchanged'), null);
  assert.deepEqual(pawnFormatChange('a  b\n', 'a b\n'), { from: 2, to: 3, insert: '' });
  assert.deepEqual(pawnFormatChange('x😀y', 'x😃y'), { from: 1, to: 3, insert: '😃' });
  for (const [before, after] of [['', 'hi'], ['hi', ''], ['x😀y', 'z😀y'], ['👩‍🔬', '👨‍🔬'], ['🐈 a', '🐈  b']]) {
    const { from, to, insert } = pawnFormatChange(before, after);
    assert.equal(before.slice(0, from) + insert + before.slice(to), after);
  }
});

test('diagnostic columns convert to UTF-16 without entering an incomplete code point', () => {
  const line = 'aé🐱\u044fz';
  assert.deepEqual([1, 2, 3, 4, 5, 8, 10, 11, 99].map(col => pawnToolColumn(line, col)),
    [0, 1, 1, 2, 2, 4, 5, 6, 6]);
});

test('complexity settings persist valid thresholds and use safe defaults', () => {
  const configured = normalizePawnToolSettings({ complexityMax: 0, complexityVariant: 'modified' });
  assert.equal(configured.complexityMax, 0);
  assert.equal(configured.complexityVariant, 'modified');
  assert.deepEqual(normalizePawnToolSettings(JSON.parse(JSON.stringify(configured))), configured);
  for (const invalid of [-1, 0.5, '7', 0x8000_0000, null, '']) {
    assert.equal(normalizePawnToolSettings({ complexityMax: invalid }).complexityMax, 20);
  }
  assert.equal(normalizePawnToolSettings({ complexityVariant: 'other' }).complexityVariant, 'classic');
});

import { PAWN_LINT_RULES } from '../public/playground-runtime/pawn-tools/manifest.mjs';

test('strict default enables every rule at warning or error', () => {
  const clean = loadPawnToolSettings(null, PAWN_LINT_RULES);
  assert.equal(clean.lintSettingsVersion, 2);
  assert.equal(clean.liveLint, true);
  assert.equal(Object.keys(clean.rules).length, PAWN_LINT_RULES.length);
  assert.ok(Object.values(clean.rules).every(rule => ['warning', 'error'].includes(rule)));
  assert.equal(clean.rules['amxx.missing-literal-callback'], 'error');
  assert.equal(clean.rules['flow.cyclomatic-complexity'], 'warning');
});

test('legacy defaults migrate while explicit preferences survive', () => {
  const current = loadPawnToolSettings({
    liveLint: false, complexityMax: 12, scope: 'workspace', style: 'strict',
    rules: { 'style.todo-comment': 'off', 'amxx.literal-format': 'off', 'amxx.empty-array-read': 'info' },
  }, PAWN_LINT_RULES);
  assert.equal(current.rules['style.todo-comment'], 'warning'); // v1 default, not known to be chosen
  assert.equal(current.rules['amxx.literal-format'], 'off'); // v1 override
  assert.equal(current.rules['amxx.empty-array-read'], 'info');
  assert.deepEqual([current.liveLint, current.complexityMax, current.scope, current.style], [false, 12, 'workspace', 'strict']);
  const saved = { ...current, rules: { ...current.rules, 'style.todo-comment': 'off' } };
  assert.deepEqual(loadPawnToolSettings(JSON.parse(JSON.stringify(saved)), PAWN_LINT_RULES), saved);
});
