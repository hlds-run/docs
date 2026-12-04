import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

test('reference rows on all three Fakemeta pages have visible direct links', () => {
  for (const [page, count, sample] of [
    ['enum-L41', 81, 'engfunc_vectoyaw'],
    ['enum-L134', 36, 'dllfunc_getgamedescription'],
    ['enum-L398', 131, 'fm_getgamedescription'],
  ]) {
    const markdown = read('src/content/docs/reference/amxx/fakemeta_const/' + page + '.md');
    assert.match(markdown, /class="api-table fakemeta-reference-table"/);
    const rows = [...markdown.matchAll(/<tr id="([^"]+)"[^\n]*?<a class="api-member-permalink" href="#([^"]+)"/g)];
    assert.equal(rows.length, count, page);
    assert.ok(rows.some(([, id]) => id === sample), page);
    assert.ok(rows.every(([, id, target]) => target === id), page);
    assert.equal(new Set(rows.map(([, id]) => id)).size, rows.length, page);
  }
  assert.match(read('src/styles/brand.css'), /\.fakemeta-reference-table tbody th\[scope="row"\]\s*\{\s*font-weight: normal/);
});

test('Fakemeta dispatch is a pinned documentation input, not a new viewer entry', async () => {
  const { sdkReleases, sourcePath } = await import('./sdk.mjs');
  const release = sdkReleases().find(item => item.sdk === 'amxx');
  const dispatch = 'modules/fakemeta/forward.cpp';
  assert.ok(release.documentationSources.includes(dispatch));
  assert.ok(!release.sources.includes(dispatch));
  assert.match(readFileSync(sourcePath(release, dispatch), 'utf8'), /case FM_GetGameDescription:/);
});
