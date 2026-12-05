import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import remarkParse from 'remark-parse';
import { unified } from 'unified';
import { visit } from 'unist-util-visit';
import { amxxHeaderValid, compileJob } from '../public/playground-runtime/compile-job.mjs';
import { DEFAULT_COMPILER } from '../public/playground-runtime/registry.mjs';
import { decodeWorkspace } from '../src/lib/playground-share.mjs';
import remarkPlayground from './remark-playground.mjs';

const renderer = base => unified().use(remarkParse).use(remarkPlayground, { base });
const testBase = '/goldsrc-docs/';
const tutorials = new URL('../src/content/docs/tutorials/', import.meta.url);

function renderedLinks(tree) {
  const links = [];
  visit(tree, 'link', node => {
    if (node.children[0]?.value === 'Open in Playground') links.push(node.url);
  });
  return links;
}

test('place an accessible link only after an opted-in fence, preserving existing code metadata', async () => {
  const engine = renderer(testBase);
  const title = 'title="sample.sma" note="1: First line."';
  const code = 'public plugin_init() {}';
  const tree = await engine.run(engine.parse(`~~~pawn playground ${title}\n${code}\n~~~\n\n~~~pawn\nserver_print("Fragment");\n~~~\n\n~~~bash\n./amxxpc --help\n~~~`));

  assert.deepEqual(tree.children.map(node => node.type), ['code', 'paragraph', 'code', 'code']);
  assert.equal(tree.children[0].meta, title);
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
        includes, options: workspace.options,
      }, { getIncludes });
      assert.ok(result.ok, `${filename}\n${result.log.join('\n')}`);
      assert.ok(amxxHeaderValid(new Uint8Array(result.artifact)), filename);
      assert.deepEqual(result.diagnostics.map(({ severity, code }) => [severity, code]),
        filename === 'amxx-fix-first-compiler-warning.md' ? [['warning', '203']] : [], filename);
    }
  }
  assert.ok(count > 0, "tutorial suite has compilable examples");
});
