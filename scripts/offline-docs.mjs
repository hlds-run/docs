import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const editorial = new Set(['tutorials', 'guides', 'concepts', 'blog', 'topics', 'tools', 'offline', 'search', 'contributing']);
const assets = new Set(['_astro', 'playground-runtime', 'playground-includes', 'hlds-simulator-runtime', 'offline-assets', 'licenses']);
const prefix = (base, name) => base + name.split('/').map(part => encodeURIComponent(part).replaceAll('%2B', '+')).join('/');

async function filesUnder(dir, relative = '') {
  const files = [];
  for (const entry of await readdir(join(dir, relative), { withFileTypes: true })) {
    const name = relative + entry.name;
    if (entry.isDirectory()) files.push(...await filesUnder(dir, name + '/'));
    else if (entry.isFile()) files.push(name);
  }
  return files;
}

const barePath = path => path.replace(/index\.html$/, '');

export async function makeOfflineManifest(dir, base) {
  const generated = join(dir, 'offline-assets');
  await mkdir(generated, { recursive: true });
  for (const size of [192, 512]) {
    const icon = await sharp(join(dir, 'favicon.png'))
      .resize(Math.round(size * .75), Math.round(size * .75))
      .extend({ top: size / 8, bottom: size / 8, left: size / 8, right: size / 8, background: '#101624' })
      .png().toBuffer();
    await writeFile(join(generated, 'icon-' + size + '.png'), icon);
  }
  const manifest = {
    id: base, name: 'HLDS.run Docs', short_name: 'HLDS Docs',
    description: 'GoldSrc and AMX Mod X developer documentation and tools.',
    start_url: base, scope: base, display: 'standalone', theme_color: '#101624', background_color: '#101624',
    icons: [192, 512].map(size => ({ src: prefix(base, 'offline-assets/icon-' + size + '.png'), sizes: size + 'x' + size, type: 'image/png', purpose: 'any' })),
  };
  await writeFile(join(dir, 'hlds.webmanifest'), JSON.stringify(manifest));

  const core = { id: 'essentials', name: 'Guides, articles and tools', files: [], bytes: 0 };
  const sdks = new Map();
  const search = {};
  const hash = createHash('sha256');
  let all = await filesUnder(dir);
  all = all.sort();
  for (const path of all) {
    const [group, sdk] = path.split('/');
    let pack;
    if (group === 'pagefind') {
      const file = await readFile(join(dir, path));
      search[prefix(base, path)] = file.toString('base64');
      continue;
    }
    const sdkAsset = (group === 'reference' || group === 'source') && sdk && !sdk.includes('.') && path.endsWith('.html');
    if (sdkAsset && path !== 'reference/' + sdk + '/index.html') {
      if (!sdks.has(sdk)) sdks.set(sdk, { id: sdk, name: 'API: ' + sdk, files: [], bytes: 0 });
      pack = sdks.get(sdk);
    } else if (editorial.has(group) || assets.has(group)
      || (sdkAsset && group === 'reference') || ['index.html', 'reference/index.html', '404.html', 'favicon.png', 'hlds.webmanifest', 'docs-analytics.css', 'docs-analytics.mjs'].includes(path)) {
      if (path.startsWith('offline-assets/') && !path.includes('/icon-')) continue;
      if (editorial.has(group) && /\.(?:md|xml)$/.test(path)) continue;
      pack = core;
    }
    if (!pack) continue;
    const { size } = await stat(join(dir, path));
    pack.bytes += size;
    const url = prefix(base, barePath(path));
    pack.files.push(url);
    hash.update(path + '\0' + size + '\0');
  }
  // Pagefind uses thousands of tiny fragments. Fetch one transport bundle,
  // then restore the original assets under their normal URLs in CacheStorage.
  const searchAsset = JSON.stringify(search);
  hash.update(searchAsset);
  const searchPath = 'offline-assets/search.json';
  await writeFile(join(dir, searchPath), searchAsset);
  if (Object.keys(search).length) {
    core.search = prefix(base, searchPath);
    core.bytes += Object.values(search).reduce((total, entry) => total + Buffer.from(entry, 'base64').length, 0);
  }
  hash.update(process.env.GITHUB_SHA ?? (await readFile(join(dir, 'offline/index.html'))));
  const version = hash.digest('hex').slice(0, 20);
  await writeFile(join(dir, 'offline-assets/packs.json'), JSON.stringify({ version, packs: [core, ...sdks.values()] }));
}

export default function offlineDocs() {
  let base;
  return { name: 'hlds-offline-docs', hooks: {
    'astro:config:done': ({ config }) => { base = config.base.replace(/\/$/, '') + '/'; },
    'astro:build:done': ({ dir }) => makeOfflineManifest(fileURLToPath(dir), base),
  } };
}
