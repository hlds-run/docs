// Build one offline PDF from the static HTML produced by `astro build`.
//
// The book is deliberately assembled from `dist/`, not from the content
// collection: generated reference pages, their stable order and the actual
// published route set are all verified against the production build.
import { createHash } from 'node:crypto';
import { existsSync, globSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, extname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { decodeHTML, escapeAttribute, escapeText } from 'entities';
import { matches, select, selectAll } from 'hast-util-select';
import { toHtml } from 'hast-util-to-html';
import { toString } from 'hast-util-to-string';
import { chromium } from 'playwright';
import rehypeParse from 'rehype-parse';
import { unified } from 'unified';
import { remove } from 'unist-util-remove';
import { visit } from 'unist-util-visit';
import { parse as parseYaml } from 'yaml';
import { narrativeDocSections } from '../src/lib/docs-sections.mjs';

const root = process.cwd();
const dist = join(root, 'dist');
const output = join(dist, 'downloads', 'hlds-run-docs.pdf');
const started = performance.now();

function fail(message) {
  throw new Error('Book export: ' + message);
}

function readCanonical() {
  const html = readFileSync(join(dist, 'index.html'), 'utf8');
  const href = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
  if (!href) fail('dist/index.html has no canonical URL');
  const url = new URL(href);
  return url.pathname.endsWith('/') ? url : new URL(url.href + '/');
}

const site = readCanonical();
const basePath = site.pathname;
const pdfUrl = new URL('downloads/hlds-run-docs.pdf', site).href;

function routeFor(file) {
  if (!file.startsWith('dist/') || !file.endsWith('/index.html')) fail('unexpected page path: ' + file);
  return file.slice('dist/'.length, -'index.html'.length);
}

function publicUrl(route) {
  return new URL(route, site).href;
}

function anchorFor(route) {
  return 'doc-' + Buffer.from(route).toString('base64url');
}

function decodeText(value) {
  return decodeHTML(value.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

function titleFrom(html) {
  const main = html.indexOf('<main');
  if (main === -1) fail('page has no <main>');
  const match = html.slice(main).match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i);
  if (!match) fail('page has no <h1>');
  return decodeText(match[1]);
}

function isRedirect(html) {
  return /<meta\s+http-equiv=["']refresh["']/i.test(html);
}

function classify(route) {
  if (narrativeDocSections.some(({ slug }) => route.startsWith(slug + '/'))) return { part: 'guides', level: 2 };
  if (route === 'reference/') return { part: 'reference', level: 2, kind: 'overview' };
  if (/^reference\/[^/]+\/$/.test(route)) return { part: 'reference', level: 2, kind: 'release' };
  const match = route.match(/^reference\/([^/]+)\/(.*)$/);
  if (!match) fail('unrecognised reference route: ' + route);
  const rest = match[2];
  if (/^[^/]+\/$/.test(rest)) return { part: 'reference', level: 3, kind: 'include' };
  return { part: 'reference', level: 4, kind: 'symbol' };
}

function collectPages() {
  const sections = [...narrativeDocSections.map(({ slug }) => slug), 'reference'];
  const files = globSync('dist/{' + sections.join(',') + '}/**/index.html').sort();
  const pages = [];
  const redirects = [];
  for (const file of files) {
    const html = readFileSync(file, 'utf8');
    const route = routeFor(file);
    if (isRedirect(html)) {
      redirects.push(route);
      continue;
    }
    pages.push({
      file,
      route,
      title: titleFrom(html),
      url: publicUrl(route),
      anchor: anchorFor(route),
      ...classify(route),
    });
  }
  return { pages, redirects };
}

function expectedGuideRoutes() {
  return new Set(narrativeDocSections.flatMap(({ slug }) => {
    const directory = 'src/content/docs/' + slug + '/';
    return [slug + '/', ...globSync(directory + '**/*.{md,mdx}').map(file => slug + '/' + file
      .slice(directory.length).replace(/\.(?:md|mdx)$/, '') + '/')];
  }));
}

function expectedReferenceRoutes() {
  const inventory = JSON.parse(readFileSync('scripts/generated-pages.json', 'utf8'));
  const routes = new Set(['reference/']);
  for (const file of inventory) {
    const path = 'reference/' + file.slice(0, -'.md'.length);
    if (path.endsWith('/index')) {
      routes.add(path.slice(0, -'index'.length));
      continue;
    }
    const parts = path.split('/');
    const name = parts.pop();
    // savePage() renames generated files starting with `_` so Astro does not
    // treat them as private, but the frontmatter keeps the original slug.
    parts.push(name.startsWith('symbol-') ? name.slice('symbol-'.length) : name);
    routes.add(parts.join('/') + '/');
  }

  // The generation inventory owns SDK pages, not editor-maintained reference
  // chapters (for example Game Messages and Pawn lint rules). Read those
  // routes independently from source so the dist coverage check stays strict.
  const sourceRoot = 'src/content/docs/reference';
  const generated = new Set(inventory);
  for (const file of globSync('**/*.{md,mdx}', { cwd: sourceRoot })) {
    if (generated.has(file)) continue;
    const source = readFileSync(join(sourceRoot, file), 'utf8');
    const frontmatter = source.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/)?.[1];
    const slug = frontmatter ? parseYaml(frontmatter)?.slug : undefined;
    const relative = file.replace(/\.(?:md|mdx)$/, '').replace(/(?:^|\/)index$/, '');
    const route = slug ?? (!relative ? 'reference' : `reference/${relative}`);
    if (typeof route !== 'string' || !/^reference(?:\/[^/]+)*\/?$/.test(route)) {
      fail('invalid editorial reference slug: ' + file);
    }
    routes.add(route.replace(/\/$/, '') + '/');
  }
  return routes;
}

function compareSets(label, expected, actual) {
  const missing = [...expected].filter(route => !actual.has(route)).sort();
  const extra = [...actual].filter(route => !expected.has(route)).sort();
  if (missing.length || extra.length) {
    fail(label + ' does not match dist (missing: ' + missing.slice(0, 8).join(', ') +
      (missing.length > 8 ? ', …' : '') + '; unexpected: ' + extra.slice(0, 8).join(', ') +
      (extra.length > 8 ? ', …' : '') + ')');
  }
}

function validateMembership(pages) {
  const byRoute = new Map(pages.map(page => [page.route, page]));
  const guides = pages.filter(page => page.part === 'guides');
  const reference = pages.filter(page => page.part === 'reference');
  compareSets('Guides route set', expectedGuideRoutes(), new Set(guides.map(page => page.route)));
  compareSets('API Reference route set', expectedReferenceRoutes(), new Set(reference.map(page => page.route)));

  return { byRoute, guides, reference };
}

function sortPages(a, b) {
  return a.title.localeCompare(b.title, 'en') || a.route.localeCompare(b.route, 'en');
}

function buildGuides(guides) {
  return narrativeDocSections.flatMap(({ slug, label }) => {
    const overview = guides.find(page => page.route === slug + '/');
    if (!overview) fail('missing ' + label + ' overview');
    return [overview, ...guides.filter(page => page !== overview && page.route.startsWith(slug + '/')).sort(sortPages)];
  });
}

function buildReference(reference) {
  const overview = reference.find(page => page.route === 'reference/');
  if (!overview) fail('missing API Reference overview');
  const releases = [];
  const releaseKeys = [...new Set(reference
    .filter(page => page.kind === 'release')
    .map(page => page.route))].sort((a, b) => a.localeCompare(b, 'en'));

  for (const releaseRoute of releaseKeys) {
    const release = reference.find(page => page.route === releaseRoute);
    const inside = reference.filter(page => page.route.startsWith(releaseRoute));
    const includeRoutes = new Set(inside
      .filter(page => page.kind === 'include')
      .map(page => page.route));
    // Some snapshots (Metamod's meta_api.h) publish symbol pages without a
    // separate include overview. Group those under a synthetic module heading.
    for (const page of inside) {
      if (page.kind !== 'symbol') continue;
      includeRoutes.add(page.route.split('/').slice(0, -2).join('/') + '/');
    }
    const modules = [...includeRoutes].sort((a, b) => a.localeCompare(b, 'en')).map(route => {
      const module = inside.find(page => page.route === route);
      const symbols = inside
        .filter(page => page.kind === 'symbol' && page.route.startsWith(route))
        .sort(sortPages);
      return { route, page: module, symbols };
    });
    const known = new Set([releaseRoute, ...includeRoutes, ...modules.flatMap(module => module.symbols.map(page => page.route))]);
    for (const page of inside) {
      if (!known.has(page.route)) fail('reference page is not in an include: ' + page.route);
    }
    releases.push({ page: release, modules });
  }
  return { overview, releases };
}

function inlineFont(file, family, weight = '100 900') {
  const data = readFileSync(join(root, 'node_modules', file)).toString('base64');
  return `@font-face{font-family:'${family}';font-style:normal;font-weight:${weight};font-display:block;src:url(data:font/woff2;base64,${data}) format('woff2')}`;
}

function inlineImage(src, page) {
  if (!src || src.startsWith('data:')) return src;
  let url;
  try {
    url = new URL(src, page.url);
  } catch {
    return src;
  }
  if (url.origin !== site.origin || !url.pathname.startsWith(basePath)) return url.href;
  const file = join(dist, decodeURIComponent(url.pathname.slice(basePath.length)));
  if (!existsSync(file)) fail(page.route + ': missing image ' + src);
  const mime = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.svg': 'image/svg+xml' }[extname(file).toLowerCase()];
  if (!mime) fail(page.route + ': unsupported image type ' + file);
  return `data:${mime};base64,${readFileSync(file).toString('base64')}`;
}

function rewriteHref(href, page, byRoute) {
  if (!href || /^(?:data|mailto|tel|javascript):/i.test(href)) return href;
  let url;
  try {
    url = new URL(href, page.url);
  } catch {
    return href;
  }
  if (url.origin !== site.origin || !url.pathname.startsWith(basePath)) return url.href;
  const route = decodeURIComponent(url.pathname.slice(basePath.length)).replace(/\/?$/, '/');
  const target = byRoute.get(route);
  if (!target) return url.href;
  const fragment = url.hash ? decodeURIComponent(url.hash.slice(1)) : '';
  return `#${target.anchor}${fragment ? `--${encodeURIComponent(fragment)}` : ''}`;
}

function renderContent(page, byRoute) {
  const html = readFileSync(page.file, 'utf8');
  const tree = unified().use(rehypeParse, { fragment: false }).parse(html);
  const main = select('main[data-pagefind-body]', tree) ?? select('main', tree);
  const content = main && select('.sl-markdown-content', main);
  if (!content) fail(page.route + ': no .sl-markdown-content');

  // The first paragraph of generated reference pages is a site breadcrumb.
  const first = content.children.find(node => node.type === 'element' && node.tagName === 'p');
  if (first && /^API Reference\b/.test(toString(first).trim())) {
    content.children = content.children.filter(node => node !== first);
  }

  remove(content, node => node.type === 'comment' || (node.type === 'element' && matches(
    'script, link, style, noscript, iframe, template, [data-pagefind-filter], .copy, .sl-anchor-link, .sr-only',
    node,
  )));
  remove(content, node => node.type === 'element' && node.tagName === 'p' && !node.properties?.id && !select('img, pre, table, [id]', node) &&
    !toString(node).trim());

  // Print every Tabs panel in order instead of leaving only the active one.
  for (const tabs of selectAll('starlight-tabs', content)) {
    const labels = new Map(selectAll('[role="tab"]', tabs).map(tab =>
      [tab.properties.id, toString(tab).trim()]));
    const panels = tabs.children.filter(node => node.type === 'element' && node.properties?.role === 'tabpanel');
    const children = [];
    panels.forEach((panel, index) => {
      children.push({
        type: 'element',
        tagName: 'p',
        properties: { className: ['book-tab-label'], id: panel.properties.id },
        children: [{ type: 'text', value: labels.get(panel.properties.ariaLabelledBy?.[0]) || `Tab ${index + 1}` }],
      });
      children.push(...panel.children);
    });
    tabs.tagName = 'div';
    tabs.properties = { className: ['book-tabs'] };
    tabs.children = children;
  }

  for (const picture of selectAll('picture', content)) {
    picture.tagName = 'span';
    picture.children = picture.children.filter(node => node.tagName !== 'source');
  }
  for (const image of selectAll('img[src]', content)) {
    const src = inlineImage(String(image.properties.src), page);
    delete image.properties.srcSet;
    delete image.properties.sizes;
    if (src?.startsWith('data:')) {
      image.properties.src = src;
      continue;
    }

    // A book must build without fetching remote screenshots. Keep their
    // descriptions, but do not embed someone else's file or nest a new link
    // inside a linked image. Every chapter already has a link to the web page.
    const alt = String(image.properties.alt ?? '').trim();
    const id = image.properties.id;
    image.tagName = 'span';
    image.properties = id ? { id } : {};
    image.children = [{ type: 'text', value: alt
      ? `[External image: ${alt}. See the online page.]`
      : '[External image. See the online page.]' }];
  }

  visit(content, 'element', node => {
    const id = node.properties?.id;
    if (typeof id === 'string' && id) node.properties.id = `${page.anchor}--${id}`;
    if (/^h[1-6]$/.test(node.tagName)) {
      const level = Math.min(6, page.level + Number(node.tagName[1]) - 1);
      node.tagName = 'h' + level;
    }
  });

  for (const link of selectAll('a[href]', content)) {
    const href = rewriteHref(String(link.properties.href), page, byRoute);
    link.properties.href = href;
    const source = href.match(/^https?:.*?\/source\/([^/]+)\/(.+?)\/(#L[0-9]+(?:-L[0-9]+)?)?$/);
    if (source && href.startsWith(new URL('source/', site).href) && !toString(link).includes(source[2])) {
      const [, sdk, path, lines] = source;
      link.children.push({ type: 'text', value: ` (${sdk} · ${decodeURIComponent(path)}${lines ?? ''})` });
    }
  }

  return `<section class="book-page book-page--${page.kind ?? 'guide'}" data-route="${escapeAttribute(page.route)}">` +
    `<h${page.level} class="book-page-title" id="${page.anchor}">${escapeText(page.title)}</h${page.level}>` +
    toHtml(content) +
    `<p class="book-page-link"><a href="${escapeAttribute(page.url)}">View this page online</a></p>` +
    '</section>';
}

function tocLink(page) {
  return `<li><a href="#${page.anchor}">${escapeText(page.title)}</a></li>`;
}

function moduleAnchor(route) {
  return 'module-' + anchorFor(route);
}

function moduleLabel(route) {
  return route.replace(/\/$/, '').split('/').slice(-2).join('/');
}

function moduleHeading(module) {
  const label = moduleLabel(module.route);
  return `<section class="book-module"><h3 id="${moduleAnchor(module.route)}">${escapeText(label)}</h3>` +
    `<p class="book-module-note">Symbols declared in <code>${escapeText(label.split('/').pop())}</code>.</p></section>`;
}

function buildToc(guides, reference) {
  const items = [];
  items.push('<div class="toc-part"><a href="#part-guides">Tutorials, Guides, and Concepts</a></div>');
  items.push('<ul class="toc-list">' + guides.map(tocLink).join('') + '</ul>');
  items.push('<div class="toc-part"><a href="#part-reference">API Reference</a></div>');
  items.push('<ul class="toc-list">' + tocLink(reference.overview) + '</ul>');
  for (const release of reference.releases) {
    items.push(`<div class="toc-release"><a href="#${release.page.anchor}">${escapeText(release.page.title)}</a></div>`);
    for (const module of release.modules) {
      const label = module.page ? escapeText(module.page.title) : escapeText(moduleLabel(module.route));
      items.push(module.page
        ? `<div class="toc-module"><a href="#${module.page.anchor}">${label}</a></div>`
        : `<div class="toc-module"><a href="#${moduleAnchor(module.route)}">${label}</a></div>`);
      items.push('<ul class="toc-symbols">' + module.symbols.map(tocLink).join('') + '</ul>');
    }
  }
  return '<section class="book-toc"><h1 id="contents">Contents</h1>' + items.join('') + '</section>';
}

function buildCover(pageCount, guideCount, referenceCount) {
  const logo = `data:image/png;base64,${readFileSync(join(root, 'src/assets/hlds-mark.png')).toString('base64')}`;
  return `<section class="book-cover"><img class="cover-logo" src="${logo}" alt="HLDS.run">` +
    '<h1 id="cover">HLDS.run Docs</h1>' +
    '<p class="cover-description">Guides and API reference for GoldSrc server plugins and extensions.</p>' +
    '<dl class="cover-meta">' +
    `<div><dt>Edition</dt><dd>${new Date().toISOString().slice(0, 10)}</dd></div>` +
    `<div><dt>Contents</dt><dd>${pageCount.toLocaleString('en')} pages — ${guideCount} learning and practical pages, ${referenceCount.toLocaleString('en')} API Reference pages</dd></div>` +
    `<div><dt>Online</dt><dd><a href="${escapeAttribute(site.href)}">${escapeText(site.href)}</a></dd></div>` +
    `<div><dt>PDF</dt><dd><a href="${escapeAttribute(pdfUrl)}">${escapeText(pdfUrl)}</a></dd></div>` +
    '</dl></section>';
}

function buildPart(id, kicker, title, description) {
  return `<section class="book-part" id="${id}"><p class="part-kicker">${escapeText(kicker)}</p>` +
    `<h1>${escapeText(title)}</h1><p>${escapeText(description)}</p></section>`;
}

function styles() {
  const inter = inlineFont('@fontsource-variable/inter/files/inter-latin-wght-normal.woff2', 'Book Sans');
  const mono = inlineFont('@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2', 'Book Mono');
  return `${inter}${mono}
${readFileSync(new URL('./book.css', import.meta.url), 'utf8')}
@page{@bottom-left{content:'${site.href}'}}
`;
}

function documentHtml(cover, toc, guidesSection, referenceSection) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">` +
    '<title>HLDS.run Docs — Complete offline reference</title>' +
    '<meta name="author" content="HLDS.run">' +
    '<meta name="description" content="Guides and API reference for GoldSrc server plugins and extensions.">' +
    `<style>${styles()}</style></head><body>${cover}${toc}${guidesSection}${referenceSection}</body></html>`;
}

async function printPdf(html) {
  const temp = mkdtempSync(join(tmpdir(), 'hlds-run-book-'));
  const document = join(temp, 'book.html');
  const stagedPdf = output + '.tmp';
  let browser;
  try {
    writeFileSync(document, html);
    if (process.env.BOOK_HTML_OUT) writeFileSync(process.env.BOOK_HTML_OUT, html);
    browser = await chromium.launch({ args: ['--disable-dev-shm-usage'] });
    const page = await browser.newPage({ javaScriptEnabled: false });
    await page.emulateMedia({ media: 'print' });
    await page.goto(pathToFileURL(document).href, { waitUntil: 'load' });
    const failedImages = await page.evaluate(async () => {
      await document.fonts.ready;
      const anchors = [...document.querySelectorAll('[id]')].map(element => element.id);
      if (new Set(anchors).size !== anchors.length) throw new Error('Duplicate print anchors');
      const brokenLink = [...document.querySelectorAll('a[href^="#"]')].find(link =>
        !document.getElementById(decodeURIComponent(link.hash.slice(1))));
      if (brokenLink) throw new Error('Missing print anchor: ' + brokenLink.getAttribute('href'));
      const decoded = await Promise.all([...document.images].map(async image => {
        try {
          await image.decode();
          return null;
        } catch {
          return image.currentSrc.slice(0, 120);
        }
      }));
      return decoded.filter(src => src !== null);
    });
    if (failedImages.length) fail('could not load images: ' + failedImages.join(', '));

    mkdirSync(dirname(output), { recursive: true });
    const pdf = await page.pdf({
      path: stagedPdf,
      preferCSSPageSize: true,
      printBackground: true,
      outline: true,
      tagged: true,
    });
    if (pdf.length <= 5 || pdf.subarray(0, 5).toString('latin1') !== '%PDF-') fail('invalid or empty PDF');
    renameSync(stagedPdf, output);
    return pdf;
  } finally {
    await browser?.close();
    rmSync(temp, { recursive: true, force: true });
    rmSync(stagedPdf, { force: true });
  }
}

const { pages, redirects } = collectPages();
const { byRoute, guides, reference } = validateMembership(pages);
const guidePages = buildGuides(guides);
const referenceTree = buildReference(reference);
const referencePages = [referenceTree.overview, ...referenceTree.releases.flatMap(release => [
  release.page,
  ...release.modules.flatMap(module => [...(module.page ? [module.page] : []), ...module.symbols]),
])];
if (referencePages.length !== reference.length) fail('reference tree lost pages');
const ordered = [...guidePages, ...referencePages];

console.log(`Book export: ${ordered.length} pages (${guidePages.length} learning and practical pages, ${referencePages.length} API Reference), ` +
  `${redirects.length} redirects skipped`);

const guideHtml = guidePages.map(page => renderContent(page, byRoute)).join('\n');
const referenceHtml = [referenceTree.overview, ...referenceTree.releases.flatMap(release => [
  release.page,
  ...release.modules.flatMap(module => [
    ...(module.page ? [module.page] : [moduleHeading(module)]),
    ...module.symbols,
  ]),
])].map(item => typeof item === 'string' ? item : renderContent(item, byRoute)).join('\n');
const cover = buildCover(ordered.length, guidePages.length, referencePages.length);
const toc = buildToc(guidePages, referenceTree);
const guidesSection = buildPart('part-guides', 'Part I', 'Tutorials, Guides, and Concepts',
  'Learn the basics, complete a task, and understand how GoldSrc server plugins work.') + guideHtml;
const referenceSection = buildPart('part-reference', 'Part II', 'API Reference',
  'Pinned SDK declarations grouped by source file.') + referenceHtml;
const html = documentHtml(cover, toc, guidesSection, referenceSection);
const renderMs = performance.now() - started;
console.log(`Print HTML: ${(Buffer.byteLength(html) / 1024 / 1024).toFixed(1)} MB in ${(renderMs / 1000).toFixed(1)}s`);

const pdfStarted = performance.now();
const pdf = await printPdf(html);
const size = pdf.length;
const pdfMs = performance.now() - pdfStarted;
console.log(`PDF: ${output} (${(size / 1024 / 1024).toFixed(1)} MB) in ${(pdfMs / 1000).toFixed(1)}s`);
console.log(`Total book export time: ${((performance.now() - started) / 1000).toFixed(1)}s`);
console.log('PDF SHA-256: ' + createHash('sha256').update(pdf).digest('hex'));
