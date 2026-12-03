import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import test from 'node:test';
import { articleDifficulty, articleTopics, difficultyForArticle, difficultyLevels, collectTopics, topicSlug, topicsForArticle, topicUrl } from '../src/lib/article-topics.mjs';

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
  assert.deepEqual(difficultyLevels, ['Beginner', 'Intermediate', 'Advanced']);
  assert.deepEqual(Object.values(articleDifficulty).flat().sort(), expected.sort(), 'one difficulty per article');
  for (const id of expected) {
    assert.ok(difficultyLevels.includes(difficultyForArticle(id)), id);
    const labels = topicsForArticle(id).map(topicSlug);
    assert.ok(labels.length && labels.every(Boolean), id);
    assert.equal(new Set(labels).size, labels.length, id);
  }
  for (const id of ['', 'tutorials', 'guides', 'concepts', 'reference/amxx/foo', 'blog/post']) {
    assert.deepEqual(topicsForArticle(id), []);
    assert.equal(difficultyForArticle(id), undefined);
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

test('difficulty levels are browsable through the same topic collection', () => {
  const entries = [
    { id: 'tutorials/amxx-first-plugin', data: {} },
    { id: 'guides/amxx-read-cvars-after-configs', data: {} },
    { id: 'concepts/goldsrc-call-path-into-pawn', data: {} },
    { id: 'blog/post', data: { tags: ['News'] } },
  ];
  const topics = collectTopics(entries);
  for (const level of difficultyLevels) {
    const topic = topics.find(({ label }) => label === level);
    assert.deepEqual([...topic.entries], entries.filter(({ id }) => difficultyForArticle(id) === level));
    assert.equal(topicUrl('/docs/', topic.slug), '/docs/topics/' + level.toLowerCase() + '/');
  }
});
