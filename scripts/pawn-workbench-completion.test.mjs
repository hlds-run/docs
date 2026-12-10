import assert from 'node:assert/strict';
import test from 'node:test';
import { CompletionContext } from '@codemirror/autocomplete';
import { EditorState } from '@codemirror/state';
import { pawnEditorCompletion } from '../src/lib/pawn-workbench-editor.ts';
import { codeHighlighting } from '../src/lib/source-highlighting.ts';

const extensions = await codeHighlighting('pawn');
const complete = pawnEditorCompletion(() => ({
  project: ['local/helpers'],
  packages: ['reapi', 'amxmodx'],
}));

function completion(marked, explicit = false) {
  const pos = marked.indexOf('¦');
  assert.notEqual(pos, -1);
  const state = EditorState.create({ doc: marked.replace('¦', ''), extensions });
  return complete(new CompletionContext(state, pos, explicit));
}

test('include names complete from the typed path in actual include directives', () => {
  for (const [source, typed] of [
    ['  #include <re¦>', 're'],
    ['#tryinclude "local/he¦"', 'local/he'],
    ['#include "¦"', ''],
  ]) {
    const result = completion(source);
    assert.equal(result.from, source.indexOf('¦') - typed.length, source);
    assert.equal(result.options.find(option => option.label === 'local/helpers').detail, 'Project file');
    assert.equal(result.options.find(option => option.label === 'reapi').detail, 'Enabled include package');
    assert.equal(result.options.filter(option => option.label === 'amxmodx').length, 1);
  }
});

test('include-like text in comments and Pawn strings does not trigger suggestions', () => {
  for (const source of [
    '// #include <rea¦',
    '/* example\n  #include <rea¦\n*/',
    '/** example\n  #tryinclude "rea¦"\n*/',
    'server_print("#include <rea¦");',
  ]) {
    assert.equal(completion(source, true), null, source);
  }
});

test('Pawn directives, state machine keywords, switch defaults and modern AMXX timers are suggested', () => {
  for (const [source, expected] of [
    ['    #def¦', '#define'],
    ['    #inc¦', '#include'],
    ['switch (mode) {\n  def¦', 'default'],
    ['    sta¦', 'state'],
    ['    size¦', 'sizeof'],
    ['    set_task_e¦', 'set_task_ex'],
  ]) {
    const result = completion(source);
    assert.ok(result.options.some(option => option.label === expected), expected);
  }
});
