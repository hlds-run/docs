import assert from 'node:assert/strict';
import test from 'node:test';
import { satteri } from '@astrojs/markdown-satteri';
import docsMermaid from './docs-mermaid.mjs';

test('Mermaid keeps its Markdown and MDX source without injecting an eager renderer', async () => {
  const update = [];
  const injected = [];
  await docsMermaid().hooks['astro:config:setup']({
    config: {
      root: new URL('../', import.meta.url),
      markdown: { processor: satteri() },
    },
    updateConfig: (config) => update.push(config),
    injectScript: (...args) => injected.push(args),
    logger: { info() {}, warn() {} },
  });

  assert.deepEqual(injected, []);
  const plugin = update.at(-1)?.markdown?.processor?.options?.mdastPlugins?.at(-1);
  assert.equal(plugin?.name, 'astro-mermaid');
  const value = 'flowchart TD\n  A{"a < b"} --> B';
  const node = { lang: 'mermaid', value };
  assert.deepEqual(plugin.code(node, { fileURL: new URL('file:///diagram.md') }), {
    type: 'html',
    value: '<pre class="mermaid">flowchart TD\n  A{&quot;a &lt; b&quot;} --&gt; B</pre>',
  });
  assert.equal(plugin.code(node, { fileURL: new URL('file:///diagram.mdx') }).children[0].value, JSON.stringify(value));
  assert.equal(plugin.code({ lang: 'pawn', value: 'public plugin_init() {}' }), undefined);
});
