import assert from 'node:assert/strict';
import { glob, readFile, readdir } from 'node:fs/promises';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { ExpressiveCode } from 'expressive-code';
import { toHtml } from 'hast-util-to-html';
import { gunzipSync } from 'node:zlib';
import remarkParse from 'remark-parse';
import { unified } from 'unified';
import { visit } from 'unist-util-visit';
import { amxxHeaderValid, compileJob } from '../public/playground-runtime/compile-job.mjs';
import { DEFAULT_COMPILER } from '../public/playground-runtime/registry.mjs';
import { decodeWorkspace } from '../src/lib/playground-share.mjs';
import remarkPlayground, { playgroundCodeAction } from './remark-playground.mjs';

const renderer = base => unified().use(remarkParse).use(remarkPlayground, { base });
const testBase = '/goldsrc-docs/';
const tutorials = new URL('../src/content/docs/tutorials/', import.meta.url);

function renderedLinks(tree) {
  const links = [];
  visit(tree, 'code', node => {
    const match = /(?:^|\s)playground-workspace="([^"]+)"/.exec(node.meta ?? '');
    if (match) links.push(match[1]);
  });
  return links;
}

test('attach a workspace only to an opted-in fence, preserving existing code metadata', async () => {
  const engine = renderer(testBase);
  const title = 'title="sample.sma" note="1: First line."';
  const code = 'public plugin_init() {}';
  const tree = await engine.run(engine.parse(`~~~pawn playground ${title}\n${code}\n~~~\n\n~~~pawn\nserver_print("Fragment");\n~~~\n\n~~~bash\n./amxxpc --help\n~~~`));

  assert.deepEqual(tree.children.map(node => node.type), ['code', 'code', 'code']);
  assert.ok(tree.children[0].meta.startsWith(title + ' '));
  assert.equal(renderedLinks(tree).length, 1);
  const [url] = renderedLinks(tree);
  assert.match(url, /^\/goldsrc-docs\/tools\/pawn-playground\/#workspace=1\./);
  assert.deepEqual(await decodeWorkspace(new URL(url, 'https://test.invalid').hash), {
    compiler: DEFAULT_COMPILER, files: [{ name: 'plugin.sma', source: code + '\n' }], options: {},
  });
  const invalid = '~~~bash playground title="bad.sma"\necho hello\n~~~';
  await assert.rejects(engine.run(engine.parse(invalid)), /complete Pawn fence/);
  const root = renderer('/');
  assert.match(renderedLinks(await root.run(root.parse(`~~~pawn playground ${title}\n${code}\n~~~`)))[0], /^\/tools\/pawn-playground\//);
});

test('attach pinned include packages without displaying their metadata', async () => {
  const engine = renderer(testBase);
  const input = pins => `~~~pawn playground title="sample.sma" include-packages="${pins}"\npublic plugin_init() {}\n~~~`;
  const tree = await engine.run(engine.parse(input('amxxeasyhttp@1.5.0 environmentvariables@0.0.2')));
  assert.doesNotMatch(tree.children[0].meta, /include-packages/);
  const [href] = renderedLinks(tree);
  assert.deepEqual((await decodeWorkspace(new URL(href, 'https://test.invalid').hash)).options, {
    includePackages: [{ id: 'amxxeasyhttp', version: '1.5.0' }, { id: 'environmentvariables', version: '0.0.2' }],
  });
  for (const invalid of ['', '../path@1.0', 'reapi@1 reapi@2', 'ReApi@1.0']) {
    await assert.rejects(engine.run(engine.parse(input(invalid))), /include-packages/);
  }
});

async function packageHeaders(pins = []) {
  const includes = [];
  for (const { id, version } of pins) {
    const sdk = new URL(`../sdk/${id}/${version}/`, import.meta.url);
    const manifest = JSON.parse(await readFile(new URL('manifest.json', sdk), 'utf8'));
    assert.equal(manifest.sdk, id);
    assert.equal(manifest.version, version);
    const root = new URL('upstream/', sdk);
    const paths = new Set((manifest.files ?? []).filter(path => path.endsWith('.inc')));
    for (const pattern of manifest.globs ?? []) {
      for await (const path of glob(pattern, { cwd: fileURLToPath(root) })) {
        if (path.endsWith('.inc')) paths.add(path);
      }
    }
    assert.ok(paths.size > 0, `No pinned package headers for ${id}@${version}`);
    for (const path of paths) {
      includes.push({ name: basename(path), source: await readFile(new URL(path, root), 'utf8') });
    }
  }
  return includes;
}

test('put the Playground link and native copy button in the same title bar', async () => {
  const renderer = new ExpressiveCode({ plugins: [playgroundCodeAction()], shiki: false });
  const href = '/docs/tools/pawn-playground/#workspace=1.sample';
  const base = { code: 'public plugin_init() {}', language: 'pawn' };
  const rendered = await renderer.render({ ...base, meta: `title="sample.sma" playground-workspace="${href}"` });
  const html = toHtml(rendered.renderedGroupAst);
  assert.match(html, /<figcaption[^>]*>.*class="copy playground-code-actions".*<button.*<a[^>]*aria-label="Open in Playground".*<\/figcaption>/s);
  assert.ok(html.includes(`href="${href}"`));
  assert.doesNotMatch(toHtml((await renderer.render(base)).renderedGroupAst), /playground-code-action/);
  await assert.rejects(renderer.render({ ...base, meta: 'title="sample.sma" playground-workspace="javascript:alert(1)"' }), /Invalid Playground workspace URL/);
});

test('all complete tutorial Pawn fences compile from their actual links and only the warning exercise warns', async () => {
  const engine = renderer('/docs/');
  const getIncludes = async compiler => JSON.parse(gunzipSync(await readFile(new URL(
    `../public/playground-runtime/${compiler.includePack ?? compiler.id}/includes.json.gz`, import.meta.url))));
  let count = 0;

  for (const filename of (await readdir(tutorials)).filter(name => name.endsWith('.md')).sort()) {
    const source = await readFile(new URL(filename, tutorials), 'utf8');
    const tree = engine.parse(source);
    const blocks = [];
    visit(tree, 'code', node => {
      if (node.lang === 'pawn' && /(?:^|\s)title="[^"]+\.sma"/.test(node.meta ?? '')) {
        blocks.push(node.value + '\n');
      }
    });
    const links = renderedLinks(await engine.run(tree, filename));
    assert.equal(links.length, blocks.length, filename);
    for (const [index, href] of links.entries()) {
      const workspace = await decodeWorkspace(new URL(href, 'https://test.invalid').hash);
      const [entry, ...includes] = workspace.files;
      assert.equal(entry.source, blocks[index], filename);
      const result = await compileJob({
        id: ++count, compiler: workspace.compiler, source: entry.source,
        includes: [...includes, ...await packageHeaders(workspace.options.includePackages)], options: workspace.options,
      }, { getIncludes });
      assert.ok(result.ok, `${filename}\n${result.log.join('\n')}`);
      assert.ok(amxxHeaderValid(new Uint8Array(result.artifact)), filename);
      assert.deepEqual(result.diagnostics.map(({ severity, code }) => [severity, code]),
        filename === 'amxx-fix-first-compiler-warning.md' ? [['warning', '203']] : [], filename);
    }
  }
  assert.ok(count > 0, "tutorial suite has compilable examples");
});
