import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Renderer } from '@takumi-rs/core';
import { escapeAttribute } from 'entities';
import { getCardSection, getSocialCard, readSocialCardTopics } from '../src/lib/social-card.mjs';

import { enhanceArticleReading } from '../src/lib/article-reading.mjs';

const guide = {
  title: 'Send a delayed AMX Mod X message to the right player',
  description: 'Keep the right player session when a plugin waits for a database or HTTP response.',
  section: 'Guides',
};

test('uses the same section classification for page metadata and build paths', () => {
  for (const [path, expected] of [
    ['', 'GoldSrc documentation'],
    ['guides/recipe/index.html', 'Guides'],
    ['concepts/goldsrc-server-plugin-layers', 'Concepts'],
    ['reference/amxx/amxmodx/server_print', 'API Reference'],
    ['blog/a-post/index.html', 'Blog'],
    ['tools/cs16-hud-generator', 'Tools'],
    ['topics/amx-mod-x', 'Topics'],
  ]) assert.equal(getCardSection(path), expected);
});

test('share image URL is stable and changes when card content changes', () => {
  const name = getSocialCard(guide).name;
  assert.match(name, /^[a-f0-9]{64}\.png$/);
  assert.equal(getSocialCard({ ...guide }).name, name);
  assert.notEqual(getSocialCard({ ...guide, title: 'A new title' }).name, name);
});

test('Takumi renders the landing, guide, and API templates as 1200×630 PNGs', async () => {
  const renderer = new Renderer();
  for (const input of [
    { ...guide, title: 'HLDS.run Docs', section: 'GoldSrc documentation' },
    guide,
    { ...guide, title: 'server_print', kind: 'Native', section: 'AMX Mod X 1.10.0.5490 · amxmodx.inc' },
  ]) {
    const { tree, options, alt } = getSocialCard(input);
    const png = Buffer.from(await renderer.render(tree, options));
    assert.equal(png.toString('hex', 0, 8), '89504e470d0a1a0a');
    assert.equal(png.readUInt32BE(16), 1200);
    assert.equal(png.readUInt32BE(20), 630);
    assert.ok(alt.includes(input.title));
  }
});

test('reading label changes social image hash, alternative text and the visible footer', () => {
  const full = getSocialCard({ ...guide, readingTime: '4 min read' });
  assert.match(full.alt, / · 4 min read$/);
  assert.notEqual(full.name, getSocialCard(guide).name);
  assert.notEqual(full.name, getSocialCard({ ...guide, readingTime: '5 min read' }).name);
  assert.ok(full.tree.children.at(-1).children.some(node => node.text === '4 min read'));
});

const inputPage = ({ title, description, section, topics }, content) => {
  const card = getSocialCard({ title, description, section, topics });
  const marker = topics?.length ? `<meta property="hlds:og-topics" content="${escapeAttribute(JSON.stringify(topics))}">` : '';
  const image = 'https://hlds-run.github.io/docs/og/' + card.name;
  return `<html><head>${marker}<meta property="og:title" content="${title}"><meta property="og:description" content="${description}"><meta property="article:section" content="${section}"><meta property="og:image" content="${image}"><meta property="og:image:alt" content="${escapeAttribute(card.alt)}"><meta name="twitter:image" content="${image}"><meta name="twitter:image:alt" content="${escapeAttribute(card.alt)}"><script type="application/ld+json">${JSON.stringify({ contentUrl: image, caption: card.alt })}</script></head><body><main><h1 id="_top">${title}</h1><div class="sl-markdown-content">${content}</div></main></body></html>`;
};

test('editorial documents share one server-rendered reading label across page and social image', () => {
  const page = inputPage(guide, `<p>${'word '.repeat(450)}</p><figure class="expressive-code"><pre>${'ignored '.repeat(900)}</pre></figure>`);
  const result = enhanceArticleReading(page, '/guides/some-recipe/');
  assert.match(result, /class="article-reading-time"[^>]*>.*<span>2 min read<\/span>/);
  assert.match(result, /<meta property="hlds:reading-time" content="2 min read">/);
  const card = getSocialCard({ ...guide, readingTime: '2 min read' });
  assert.equal(result.split(card.name).length - 1, 3); // OG, Twitter and JSON-LD
  assert.equal(result.split('Guides · 2 min read').length - 1, 3);
  assert.equal(enhanceArticleReading(page, '/reference/'), page);
  assert.equal(enhanceArticleReading(page, '/reference/amxx/server_print/'), page);
  assert.equal(enhanceArticleReading(page, '/guides/'), page);
});

test('blog image uses the rendered post estimate, without a duplicate badge on the post', () => {
  const blog = { ...guide, section: 'Blog' };
  const page = inputPage(blog, '<div class="sl-blog-metadata not-content"><span class="sl-blog-metadata-reading-time">— 8 min read</span></div><p>Short content.</p>');
  const enhanced = enhanceArticleReading(page, '/blog/post/');
  assert.match(enhanced, /<meta property="hlds:reading-time" content="8 min read">/);
  assert.ok(enhanced.includes(getSocialCard({ ...blog, readingTime: '8 min read' }).name));
  assert.doesNotMatch(enhanced, /class="article-reading-time"/);
  assert.equal(enhanceArticleReading(page, '/blog/2/'), page);
  assert.equal(enhanceArticleReading(page, '/blog/tags/topic/'), page);
  const missing = inputPage(blog, '<p>Draft metadata missing.</p>');
  assert.equal(enhanceArticleReading(missing, '/blog/post/'), missing);
});

test('topic pills use real labels, stable order and a compact overflow count', () => {
  const topics = ['Pawn', '  HTTP & SQL ', 'pawn', 'Engine hooks', 'Diagnostics', 'Networking', ''];
  const card = getSocialCard({ ...guide, topics });
  assert.deepEqual(card.tree.children.at(-2).children.map(node => node.text), ['Pawn', 'HTTP & SQL', 'Engine hooks', '+2']);
  assert.match(card.alt, /Topics: Pawn, HTTP & SQL, Engine hooks \(\+2\)$/);
  assert.notEqual(card.name, getSocialCard(guide).name);
  assert.equal(getSocialCard({ ...guide, topics: [' ', ''] }).name, getSocialCard(guide).name);
});

test('topics survive HTML decoding and the reading-time rewrite of every image reference', () => {
  const topicGuide = { ...guide, topics: ['C++', 'Engine "ABI" & hooks'] };
  const page = inputPage(topicGuide, '<p>Read the engine headers to verify the contract.</p>');
  assert.deepEqual(readSocialCardTopics(page), topicGuide.topics);
  const enhanced = enhanceArticleReading(page, '/guides/test/');
  const card = getSocialCard({ ...topicGuide, readingTime: '1 min read' });
  assert.equal(enhanced.split(card.name).length - 1, 3);
  assert.ok(enhanced.includes(escapeAttribute(card.alt)));
});

test('Takumi renders long topic pills on a long article card', async () => {
  const topics = [
    'Extraordinarily long and unwieldy title for a category of documentation',
    'Interoperability and reverse source mapping between GoldSrc engine layers',
    'Practical debugging techniques and frequently asked developer questions',
    'Pawn',
  ];
  const { tree, options } = getSocialCard({
    ...guide, title: 'A practical method for following multiplayer game callbacks and understanding their return values',
    description: 'Learn how the original game implementation, the AMX Mod X bridge and your Pawn plugin each handle callbacks, return values, mutable parameters and post-hook observations.',
    readingTime: '18 min read', topics,
  });
  const png = Buffer.from(await new Renderer().render(tree, options));
  assert.equal(png.readUInt32BE(16), 1200);
  assert.equal(png.readUInt32BE(20), 630);
});
