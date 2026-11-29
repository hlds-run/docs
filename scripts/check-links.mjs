import { readFileSync, existsSync, globSync } from 'node:fs';
import { join } from 'node:path';

const site = new URL(readFileSync('dist/index.html', 'utf8').match(/<link rel="canonical" href="([^"]+)"/)[1]);
const checked = new Set();

for (const path of globSync('dist/{guides,reference}/**/index.html')) {
  const html = readFileSync(path, 'utf8');
  const url = new URL(path.slice('dist/'.length, -'index.html'.length), site);
  for (const match of html.matchAll(/<a\s[^>]*?href="([^"]+)"/g)) {
    const target = new URL(match[1], url);
    if (target.origin !== site.origin || !target.pathname.startsWith(site.pathname) || checked.has(target.pathname)) continue;
    const local = join('dist', decodeURIComponent(target.pathname.slice(site.pathname.length)));
    if (!existsSync(local)) {
      throw new Error(path + ': missing link target ' + target.pathname);
    }
    checked.add(target.pathname);
  }
}
