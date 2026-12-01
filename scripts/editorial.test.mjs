import assert from 'node:assert/strict';
import test from 'node:test';
import { editorialSummary } from './editorial.mjs';

test('rebases editorial links from declaration page to file catalog', () => {
  const description = 'See [hook](../../other/Hook/), [example](#example) and [upstream](https://example.com/api).';
  assert.deepEqual(editorialSummary(description, './Symbol/'), {
    html: 'See <a href="../other/Hook/">hook</a>, <a href="./Symbol/#example">example</a> and <a href="https://example.com/api">upstream</a>.',
    plain: 'See hook, example and upstream.',
  });
});

test('escapes HTML and drops unsupported link schemes', () => {
  const description = '<img> [label](javascript:alert(1))';
  assert.deepEqual(editorialSummary(description, './Symbol/'), {
    html: '&lt;img&gt; label', plain: '<img> label',
  });
});
