import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const checkLinks = fileURLToPath(new URL('./check-links.mjs', import.meta.url));

function check(t, pages) {
  const cwd = mkdtempSync(join(tmpdir(), 'hlds-check-links-'));
  t.after(() => rmSync(cwd, { force: true, recursive: true }));
  const files = {
    'index.html': '<link href="https://hlds-run.github.io/docs/" rel="canonical">',
    ...pages,
  };
  for (const [path, content] of Object.entries(files)) {
    const file = join(cwd, 'dist', path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, content);
  }
  const result = spawnSync(process.execPath, [checkLinks], { cwd, encoding: 'utf8' });
  assert.ifError(result.error);
  return result;
}

test('resolves base-relative files, HTML IDs and named anchors', (t) => {
  const result = check(t, {
    'guides/index.html': `
      <a href='../reference/#A%26B'>Reference</a>
      <a href="../reference/?x=1&amp;y=2#old-name">Named anchor</a>
      <a HREF=#same>Same page</a><p ID='same'></p>
      <a href="../source/foo.inc/#L1-L2">Source viewer</a>
      <a href="../notice.txt">Plain text</a>
      <a href="../reference/#:~:text=pinned">Text fragment</a>
      <a href="#top">Browser top fragment</a>
      <a href="https://example.test/not-fetched#unknown">External</a>
      <a href="mailto:hi@example.test">Email</a>
      <!-- <a href="./not-a-link">Comment</a> -->
      <script>const text = '<a href="./not-a-link">Script</a>';</script>
      <style>.sample::after { content: '<a href="./not-a-link">Styles</a>'; }</style>
    `,
    'reference/index.html': '<h2 title="x > y" id="A&amp;B">Symbol</h2><a name=old-name></a>',
    'source/foo.inc/index.html': '<h1>Source file</h1>',
    'notice.txt': 'License',
    'zen-mode/guides/index.html': '<a href="./invalid-copy">Generated clone</a>',
    'presentation-mode/guides/index.html': '<a href="./invalid-copy">Generated clone</a>',
  });
  assert.equal(result.status, 0, result.stderr);
});

test('rejects nonexistent pages, incorrect base paths, and distinct missing fragments on one page', (t) => {
  const result = check(t, {
    'guides/index.html': `
      <a href="../reference/#present">Valid fragment comes first</a>
      <a href="../reference/#gone">Removed fragment</a>
      <a href="../reference/?version=1#also-gone">Another removed fragment</a>
      <a href="#not-here">Removed local fragment</a>
      <a href="../removed/">Removed page</a>
      <a href="/reference/">Wrong GitHub Pages base</a>
      <a href="../empty/">Directory without index</a>
      <a href="../reference/#%ZZ">Malformed encoding</a>
    `,
    'reference/index.html': '<h2 id=present>Symbol</h2>',
    'empty/notice.txt': 'Not an index',
  });
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /guides[\\/]index\.html: missing link anchor \/docs\/reference\/#gone/);
  assert.match(result.stderr, /missing link anchor \/docs\/reference\/#also-gone/);
  assert.match(result.stderr, /missing link anchor \/docs\/guides\/#not-here/);
  assert.match(result.stderr, /missing link target \/docs\/removed\//);
  assert.match(result.stderr, /link outside the site base \/reference\//);
  assert.match(result.stderr, /missing link target \/docs\/empty\//);
  assert.match(result.stderr, /invalid link "\.\.\/reference\/#%ZZ"/);
});
