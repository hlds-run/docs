import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Renderer } from '@takumi-rs/core';
import { getCardSection, getSocialCard } from '../src/lib/social-card.mjs';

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
