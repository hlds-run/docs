import { decodeHTMLAttribute } from 'entities';
import { globSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const dist = 'dist';
const root = join(dist, 'index.html');
// The view-modes plugin generates secondary copies; validate the canonical pages.
const generatedViewModes = ['zen-mode/**', 'presentation-mode/**'];

// Match complete tags, taking care not to scan comments, scripts or styles
// as markup, or treat a quoted value containing ">" as the end of a tag.
const markup = /<!--[\s\S]*?-->|<(script|style)\b(?:[^>"']|"[^"]*"|'[^']*')*>[\s\S]*?<\/\1\s*>|<([a-z][\w:-]*)(?=[\s/>])((?:[^>"']|"[^"]*"|'[^']*')*)>/gi;
const attributes = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>\x60]+)))?/g;

function* tags(html) {
  for (const [, , tag, raw] of html.matchAll(markup)) {
    if (!tag || (!/^(?:a|link)$/i.test(tag) && !/\sid(?:\s|=)/i.test(raw))) continue;
    const attrs = new Map();
    for (const [, name, double, single, bare] of raw.matchAll(attributes)) {
      const key = name.toLowerCase();
      if (!attrs.has(key)) attrs.set(key, decodeHTMLAttribute(double ?? single ?? bare ?? ''));
    }
    yield [tag.toLowerCase(), attrs];
  }
}

function inspect(html) {
  const anchors = new Set();
  const links = new Set();
  for (const [tag, attrs] of tags(html)) {
    if (attrs.has('id')) anchors.add(attrs.get('id'));
    if (tag !== 'a') continue;
    if (attrs.has('name')) anchors.add(attrs.get('name'));
    if (attrs.has('href')) links.add(attrs.get('href'));
  }
  return { anchors, links };
}

const canonical = [...tags(readFileSync(root, 'utf8'))].find(
  ([tag, attrs]) => tag === 'link' && attrs.get('rel') === 'canonical'
)?.[1].get('href');
if (!canonical) throw new Error(`${root}: missing canonical URL`);
const site = new URL(canonical);
const base = site.pathname.replace(/\/$/, '');

const targets = new Map();
const anchors = new Map();
const issues = [];

function resolveTarget(pathname) {
  if (targets.has(pathname)) return targets.get(pathname);
  const relative = decodeURIComponent(pathname.slice(base.length));
  if (relative.split('/').some(part => part === '.' || part === '..' || part.includes('\\'))) {
    throw new URIError('Invalid local path');
  }
  const local = join(dist, relative);
  const stat = statSync(local, { throwIfNoEntry: false });
  let result = null;
  if (stat?.isFile() && !pathname.endsWith('/')) {
    result = local;
  } else if (stat?.isDirectory()) {
    const index = join(local, 'index.html');
    if (statSync(index, { throwIfNoEntry: false })?.isFile()) result = index;
  }
  targets.set(pathname, result);
  return result;
}

for (const relative of globSync('**/*.html', { cwd: dist, exclude: generatedViewModes })) {
  const path = join(dist, relative);
  const pagePath = relative.replaceAll('\\', '/').replace(/(^|\/)index\.html$/, '$1');
  const url = new URL(pagePath, site);
  const page = inspect(readFileSync(path, 'utf8'));
  if (!anchors.has(path)) anchors.set(path, page.anchors);
  for (const href of page.links) {
    try {
      const target = new URL(href, url);
      if (target.origin !== site.origin) continue;
      if (target.pathname !== base && !target.pathname.startsWith(base + '/')) {
        issues.push(path + ': link outside the site base ' + target.pathname);
        continue;
      }
      const local = resolveTarget(target.pathname);
      if (!local) {
        issues.push(path + ': missing link target ' + target.pathname + target.hash);
        continue;
      }
      if (!local.endsWith('.html') || !target.hash) continue;
      const fragment = decodeURIComponent(target.hash.slice(1).split(':~:', 1)[0]);
      // Source Viewer consumes line hashes in the client rather than emitting IDs in HTML.
      if (!fragment || (target.pathname.startsWith(base + '/source/') && /^L[1-9]\d*(?:-L[1-9]\d*)?$/.test(fragment))) continue;
      // Playground decodes versioned workspace fragments in the client.
      // Keep checking the route and do not exempt arbitrary anchors on it.
      if (target.pathname === base + '/tools/pawn-playground/' &&
          fragment.length <= 9_999 && /^workspace=1\.[A-Za-z0-9_-]+$/.test(fragment)) continue;
      if (!anchors.has(local)) anchors.set(local, inspect(readFileSync(local, 'utf8')).anchors);
      if (!anchors.get(local).has(fragment) && fragment.toLowerCase() !== 'top') {
        issues.push(path + ': missing link anchor ' + target.pathname + target.hash);
      }
    } catch (error) {
      if (!(error instanceof TypeError || error instanceof URIError)) throw error;
      issues.push(path + ': invalid link ' + JSON.stringify(href));
    }
  }
}

if (issues.length) {
  console.error([...new Set(issues)].join('\n'));
  process.exitCode = 1;
}
