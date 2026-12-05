import { copyFile, mkdir, readFile, writeFile, access } from 'node:fs/promises';
import { globSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Renderer } from '@takumi-rs/core';
import { decodeHTMLAttribute } from 'entities';
import { getCardSection, getSocialCard, readSocialCardDifficulty, readSocialCardTopics } from '../src/lib/social-card.mjs';

async function mapLimit(items, limit, task) {
  let index = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (index < items.length) await task(items[index++]);
  });
  await Promise.all(workers);
}

export default function socialCards() {
  return { name: 'social-cards', hooks: {
    'astro:build:done': async ({ dir }) => {
      const root = fileURLToPath(dir);
      const cache = '.astro/social-cards';
      await mkdir(cache, { recursive: true });
      await mkdir(join(root, 'og'), { recursive: true });
      const renderer = new Renderer();
      const rendered = new Map();
      const pages = globSync('**/index.html', { cwd: root });
      await mapLimit(pages, Math.max(1, Math.min(8, availableParallelism())), async path => {
        const head = (await readFile(join(root, path), 'utf8')).split('</head>', 1)[0];
        const property = name => {
          const value = head.match(new RegExp(`<meta property="${name}" content="([^"]+)"`))?.[1];
          return value && decodeHTMLAttribute(value);
        };
        const image = property('og:image');
        if (!image) return;
        const { tree, options, name } = getSocialCard({
          title: property('og:title'),
          description: property('og:description'),
          kind: property('article:tag'),
          readingTime: property('hlds:reading-time'),
          topics: readSocialCardTopics(head),
          difficulty: readSocialCardDifficulty(head),
          section: property('article:section') ?? getCardSection(path),
        });
        if (!new URL(image).pathname.endsWith('/og/' + name)) {
          throw new Error(`Social card for ${path} does not match its Open Graph image URL.`);
        }
        const cached = join(cache, name);
        let card = rendered.get(name);
        if (!card) {
          card = (async () => {
            try {
              await access(cached);
            } catch {
              await writeFile(cached, await renderer.render(tree, options));
            }
            await copyFile(cached, join(root, 'og', name));
          })();
          rendered.set(name, card);
        }
        await card;
      });
    },
  } };
}
