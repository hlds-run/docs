import { readFileSync, existsSync, globSync } from 'node:fs';
import { dirname, join } from 'node:path';

for (const path of globSync('dist/{guides,reference}/**/index.html')) {
  const html = readFileSync(path, 'utf8');
  const url = new URL(html.match(/<link rel="canonical" href="([^"]+)"/)[1]);
  const route = dirname(path).slice('dist/'.length);
  const base = url.pathname.slice(0, -route.length - 1);
  for (const match of html.matchAll(/<a\s[^>]*?href="([^"]+)"/g)) {
    const target = new URL(match[1], url);
    if (target.origin !== url.origin || !target.pathname.startsWith(base)) continue;
    const local = join('dist', decodeURIComponent(target.pathname.slice(base.length)));
    if (!existsSync(local) && !existsSync(join(local, 'index.html'))) {
      throw new Error(path + ': missing link target ' + target.pathname);
    }
  }
}
