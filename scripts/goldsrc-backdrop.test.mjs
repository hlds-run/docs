import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { test } from 'node:test';

const source = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

test('above-the-fold GoldSrc art uses a browser-discovered responsive picture', () => {
  const picture = source('src/components/GoldSrcPicture.astro');
  assert.match(picture, /<source media="print, \(forced-colors: active\), \(prefers-reduced-data: reduce\)" srcset=\{transparent\}/);
  assert.match(picture, /<source media="\(min-width: 62rem\)" srcset=\{wide\}/);
  assert.match(picture, /<img src=\{compact\} alt=""[^\n]*fetchpriority="low" decoding="async"/);
  assert.doesNotMatch(picture, /loading="lazy"|<script|data-src/);
  const title = source('src/components/GoldSrcPageBackdrop.astro');
  const landing = source('src/components/DocsHomeHero.astro');
  assert.match(title, /<GoldSrcPicture class="goldsrc-page-backdrop"/);
  assert.match(landing, /<GoldSrcPicture class="hero-gameplay"/);
  assert.doesNotMatch(title + landing, /requestIdleCallback|data-scene-url|data-wide-src/);
});

test('GoldSrc asset URLs are local, external and content-fingerprinted by the build', () => {
  const artworkSource = source('src/lib/goldsrc-art.ts');
  const imports = [...artworkSource.matchAll(/from '\.\.\/(assets\/goldsrc\/[^']+\.webp)\?url&no-inline'/g)];
  assert.equal(new Set(imports.map(([, path]) => path)).size, 10);
  assert.match(artworkSource, /goldsrcHero = \{ wide: montage, compact: counterstrike \}/);
  for (const [, path] of imports) assert.ok(existsSync(new URL('../src/' + path, import.meta.url)), path);
});
