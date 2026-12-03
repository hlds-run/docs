import assert from 'node:assert/strict';
import test from 'node:test';
import { ExpressiveCode, ExpressiveCodeTheme } from 'expressive-code';
import { toHtml } from 'expressive-code/hast';
import light from '@shikijs/themes/github-light';
import dark from '@shikijs/themes/github-dark';
import ecConfig from '../ec.config.mjs';
import palette from '../syntax/pawn-role-colors.json' with { type: 'json' };
import { highlightedSnippet } from '../src/lib/source-highlighting.ts';

const sample = 'public stock const PluginName[] = "const Float:";\nnew Float:ratio = 0.25;\nnew bool:isFull = false;';
const examples = [['public', 'public'], ['stock', 'stock'], ['const', 'const'], ['new', 'declaration'], ['Float', 'typeTag'], ['bool', 'typeTag']];

test('Pawn declaration roles render distinct in static light and dark code blocks', async () => {
  const renderer = new ExpressiveCode({ ...ecConfig, themes: [new ExpressiveCodeTheme(light), new ExpressiveCodeTheme(dark)] });
  const result = await renderer.render({ code: sample, language: 'pawn' });
  const html = toHtml(result.renderedGroupAst).toLowerCase();
  for (const [word, role] of examples) {
    const { light, dark } = palette[role];
    assert.ok(html.includes(`<span style="--0:${light};--1:${dark}">${word.toLowerCase()}</span>`), word);
  }
  assert.ok(html.includes('>0.25</span>'), 'a decimal stays together');
  for (const theme of ['light', 'dark']) {
    assert.equal(new Set(Object.values(palette).map(role => role[theme])).size, Object.keys(palette).length);
  }
});

test('the interactive Pawn tokenizer uses the same palette and leaves string contents alone', async (t) => {
  const prior = globalThis.document;
  t.after(() => { if (prior === undefined) delete globalThis.document; else globalThis.document = prior; });
  globalThis.document = {
    createDocumentFragment: () => ({ children: [], append(value) { this.children.push(value); } }),
    createElement: () => ({ style: {} }),
  };
  const rendered = await highlightedSnippet(sample, 'pawn');
  for (const [word, role] of examples) {
    const { light, dark } = palette[role];
    assert.ok(rendered.children.some(child => child.textContent === word && child.style.color === `light-dark(${light}, ${dark})`), word);
  }
  assert.ok(rendered.children.some(child => child.textContent === '"const Float:"'));
});
