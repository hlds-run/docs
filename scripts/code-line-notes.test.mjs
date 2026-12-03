import { test } from 'node:test';
import assert from 'node:assert/strict';
import codeLineNotes from './code-line-notes.mjs';

test('line notes are available in static markup before code tools load', () => {
  const { hooks } = codeLineNotes();
  const codeBlock = {
    getLines: () => ['line one', 'line two', 'line three'],
    metaOptions: {
      list: () => [{ kind: 'string', value: '2-3: Keep the fallback readable.' }],
      getInteger: () => 10,
    },
  };
  hooks.preprocessMetadata({ codeBlock });
  const render = (lineIndex, className = ['ec-line']) => {
    const properties = { className };
    hooks.postprocessRenderedLine({ codeBlock, lineIndex, renderData: { lineAst: { properties } } });
    return properties;
  };
  assert.deepEqual(render(0), { className: ['ec-line'] });
  assert.deepEqual(render(1), {
    className: ['ec-line', 'mark'],
    dataLineNote: 'Keep the fallback readable.',
    title: 'Keep the fallback readable.',
  });
  assert.deepEqual(render(2, ['ec-line', 'ins']).className, ['ec-line', 'ins']);

  const renderedBlockAst = { children: [] };
  hooks.postprocessRenderedBlockGroup({ renderedGroupContents: [{ codeBlock, renderedBlockAst }] });
  const [details] = renderedBlockAst.children;
  assert.equal(details.tagName, 'details');
  assert.equal(details.children[0].children[0].value, 'Line notes');
  assert.equal(details.children[1].children[0].children[0].children[0].value, 'Lines 11–12');
});
