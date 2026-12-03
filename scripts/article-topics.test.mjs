import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import test from 'node:test';
import { articleTopics, collectTopics, topicSlug, topicsForArticle, topicUrl } from '../src/lib/article-topics.mjs';

test('all narrative articles have valid, distinct topics; section indexes and API do not', () => {
  const expected = [];
  for (const section of ['tutorials', 'guides', 'concepts']) {
    const directory = fileURLToPath(new URL('../src/content/docs/' + section + '/', import.meta.url));
    for (const file of readdirSync(directory, { recursive: true })) {
      if (!/\.(md|mdx)$/.test(file) || /(^|\/)index\.(md|mdx)$/.test(file)) continue;
      expected.push(section + '/' + file.replace(/\.(md|mdx)$/, ''));
    }
  }
  assert.deepEqual(Object.keys(articleTopics).filter((id) => id !== 'contributing').sort(), expected.sort());
  for (const id of expected) {
    const labels = topicsForArticle(id).map(topicSlug);
    assert.ok(labels.length && labels.every(Boolean), id);
    assert.equal(new Set(labels).size, labels.length, id);
  }
  for (const id of ['', 'tutorials', 'guides', 'concepts', 'reference/amxx/foo', 'blog/post']) {
    assert.deepEqual(topicsForArticle(id), []);
  }
});

test('one topic lists both blog posts and documentation and respects the deployment base', () => {
  const entries = [
    { id: 'concepts/amxx-glossary', data: {} },
    { id: 'tutorials/amxx-before-your-first-plugin', data: {} },
    { id: 'blog/post', data: { tags: ['Documentation', 'documentation'] } },
    { id: 'reference/amxx/foo', data: { tags: ['Documentation'] } },
  ];
  const documentation = collectTopics(entries).find(({ slug }) => slug === 'documentation');
  assert.deepEqual([...documentation.entries].map(({ id }) => id), entries.slice(0, 3).map(({ id }) => id));
  assert.equal(topicUrl('/docs/', documentation.slug), '/docs/topics/documentation/');
  assert.equal(topicUrl('/', documentation.slug), '/topics/documentation/');
  assert.equal(topicUrl('/docs/'), '/docs/topics/');
});
