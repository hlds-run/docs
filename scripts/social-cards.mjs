import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, writeFile, access } from 'node:fs/promises';
import { globSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Renderer } from '@takumi-rs/core';
import { decodeHTML, escapeAttribute } from 'entities';

export default function socialCards() {
  return { name: 'social-cards', hooks: {
    'astro:build:done': async ({ dir }) => {
      const root = fileURLToPath(dir);
      const home = await readFile(join(root, 'index.html'), 'utf8');
      const base = decodeHTML(home.match(/<link rel="canonical" href="([^"]+)"/)[1]);
      const cache = '.astro/social-cards';
      await mkdir(cache, { recursive: true });
      await mkdir(join(root, 'og'), { recursive: true });
      const renderer = new Renderer();
      for (const path of globSync('**/*.html', { cwd: root })) {
        const file = join(root, path);
        const html = await readFile(file, 'utf8');
        const match = html.match(/<meta property="og:title" content="([^"]+)"/);
        if (!match) continue;
        const title = decodeHTML(match[1]);
        const section = path.startsWith('reference/') ? 'API Reference'
          : path.startsWith('guides/') ? 'Guides'
          : 'GoldSrc documentation';
        const brand = 'HLDS.run Docs';
        const caption = title.toLowerCase() === section.toLowerCase() ? 'GoldSrc documentation' : section;
        const tree = {
          type: 'container',
          style: {
            display: 'flex',
            flexDirection: 'column',
            justifyContent: title === brand ? 'center' : 'space-between',
            gap: 24,
            width: '100%',
            height: '100%',
            padding: 64,
            backgroundColor: '#103737',
            color: '#e8fffa',
          },
          children: [
            ...(title === brand ? [] : [
              { type: 'text', text: brand, style: { fontSize: 32, color: '#9ce8db' } },
            ]),
            {
              type: 'text',
              text: title,
              style: { fontSize: 68, fontWeight: 700, overflowWrap: 'anywhere', lineClamp: 3 },
            },
            { type: 'text', text: caption, style: { fontSize: 30, color: '#9ce8db' } },
          ],
        };
        const options = { width: 1200, height: 630 };
        const name = createHash('sha256').update(JSON.stringify([tree, options])).digest('hex') + '.png';
        const cached = join(cache, name);
        try { await access(cached); } catch { await writeFile(cached, await renderer.render(tree, options)); }
        await copyFile(cached, join(root, 'og', name));
        const url = escapeAttribute(new URL('og/' + name, base).href);
        await writeFile(file, html.replace('</head>', '<meta property="og:image" content="' + url + '"></head>'));
      }
    },
  } };
}
