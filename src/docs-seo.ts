import { getCollection } from 'astro:content';
import { defineRouteMiddleware, type StarlightRouteData } from '@astrojs/starlight/route-data';
import { escapeText } from 'entities';
import type { BreadcrumbList, Graph, ImageObject, Organization, TechArticle, Thing, WebPage, WebSite } from 'schema-dts';
import { symbolKinds } from '../scripts/symbol-kinds.mjs';
import { difficultyForArticle, topicsForArticle } from './lib/article-topics.mjs';
import { narrativeDocSections } from './lib/docs-sections.mjs';
import { getRouteSlug, isIndexableRoute } from './lib/seo-routes.mjs';
import { toolCatalog, toolsDescription } from './lib/tool-catalog.mjs';
import { getCardSection, getSocialCard, normalizeSocialCardTopics } from './lib/social-card.mjs';

type HeadEntry = StarlightRouteData['head'][number];
const base = import.meta.env.BASE_URL.replace(/\/$/, '');
const siteDescription = 'Developer documentation for GoldSrc server plugins and extensions.';
let pageTitles: Promise<Map<string, string>> | undefined;

async function loadPageTitles() {
  const entries = await getCollection('docs', ({ data }) => !data.draft);
  return new Map(entries.map(({ id, data }) => [id, data.title]));
}

function summarize(value: unknown) {
  if (typeof value !== 'string') return '';
  const text = value.trim().replace(/\s+/g, ' ').replace(/`([^`]+)`/g, '$1');
  if (text.length <= 180) return text;
  const end = text.lastIndexOf(' ', 179);
  return text.slice(0, end > 0 ? end : 179).trimEnd() + '…';
}

function setHead(head: HeadEntry[], tag: HeadEntry['tag'], attrs: NonNullable<HeadEntry['attrs']>, content?: string) {
  const current = head.findIndex(entry =>
    entry.tag === tag && Object.entries(attrs).every(([key, value]) =>
      key === 'content' || entry.attrs?.[key] === value));
  const entry = { tag, attrs, content };
  if (current === -1) head.push(entry);
  else head[current] = entry;
}

export const onRequest = defineRouteMiddleware(async ({ locals, site, url }) => {
  const route = locals.starlightRoute;
  const { head, lang, siteTitle, entry: { data } } = route;
  const slug = getRouteSlug(url.pathname, base);
  const meta = (name: string, content: string) => setHead(head, 'meta', { name, content });
  const og = (property: string, content: string) => setHead(head, 'meta', { property, content });
  if (!site) return;
  const home = new URL(`${base}/`, site);

  const indexable = isIndexableRoute(slug);
  if (!indexable) {
    meta('robots', 'noindex, follow');
    const mode = /^(?:zen-mode|presentation-mode)(?:\/|$)/.exec(slug);
    if (mode) {
      const target = url.pathname.slice(base.length + mode[0].length + 1).replace(/^\/+/, '');
      const canonical = new URL(target, home).href;
      const link = head.find(entry => entry.tag === 'link' && entry.attrs?.rel === 'canonical');
      if (link?.attrs) link.attrs.href = canonical;
      og('og:url', canonical);
    }
    if (slug !== 'search') return;
  }

  const canonical = head.find(entry => entry.tag === 'link' && entry.attrs?.rel === 'canonical')?.attrs?.href;
  if (typeof canonical !== 'string') return;
  const titles = await (import.meta.env.DEV ? loadPageTitles() : (pageTitles ??= loadPageTitles()));
  const segments = slug.split('/');
  const reference = segments[0] === 'reference';
  const release = reference ? titles.get(segments.slice(0, 2).join('/')) : undefined;
  const attrs = data.sidebar.attrs;
  const kindKey = String(attrs['data-symbol-kind'] ?? '');
  const kind = Object.hasOwn(symbolKinds, kindKey)
    ? symbolKinds[kindKey as keyof typeof symbolKinds].label
    : undefined;
  const title = data.title;
  const file = kind ? segments.at(-2) : undefined;
  const location = typeof attrs['data-symbol-location'] === 'string' ? attrs['data-symbol-location'] : undefined;
  const lines = location?.split(':').at(-1);
  const section = [release, file].filter(Boolean).join(' · ') || getCardSection(slug);
  const article = Boolean(kind) || segments.length > 1 && narrativeDocSections.some(({ slug }) => slug === segments[0]);
  const difficulty = difficultyForArticle(slug);
  const articleKeywords = segments[0] === 'blog' ? data.tags ?? [] : topicsForArticle(slug);
  const topics = normalizeSocialCardTopics(articleKeywords);
  const tool = Object.hasOwn(toolCatalog, segments[1]) && segments[0] === 'tools'
    ? toolCatalog[segments[1] as keyof typeof toolCatalog] : undefined;
  const description = (slug === 'tools' ? toolsDescription : tool?.[1]) || data.description?.trim() || summarize(attrs['data-symbol-summary']) ||
    (kind ? `${kind} reference for ${title} in ${location ?? file} (${release}).`
      : release ? segments.length === 2 ? `Browse the ${release} API reference by header, declaration, and symbol.`
      : `Browse ${title} declarations in the ${release} API reference.`
      : siteDescription);
  const sourceLabel = lines?.includes('–') ? location : kind ? titles.get(segments.slice(0, -1).join('/')) ?? file : undefined;
  const headTitle = [...new Set([title, sourceLabel, release, reference && segments.length > 1 ? 'API Reference' : undefined, siteTitle]
    .filter(Boolean))].join(' | ');
  const { name, alt, options: { width, height } } = getSocialCard({ title, description, kind, difficulty, topics, section: article ? section : getCardSection(slug) });
  const image = new URL(`og/${name}`, home).href;

  setHead(head, 'title', {}, escapeText(headTitle));
  meta('description', description);
  if (indexable) meta('robots', 'max-image-preview:large');
  og('og:description', description);
  og('og:type', article ? 'article' : 'website');
  if (lang === 'en') og('og:locale', 'en_US');
  og('og:image', image);
  og('og:image:type', 'image/png');
  og('og:image:width', String(width));
  og('og:image:height', String(height));
  og('og:image:alt', alt);
  if (article) og('article:section', section);
  if (kind) og('article:tag', kind);
  if (topics.length) og('hlds:og-topics', JSON.stringify(topics));
  if (difficulty) og('hlds:og-difficulty', difficulty);
  meta('twitter:title', title);
  meta('twitter:description', description);
  meta('twitter:image', image);
  meta('twitter:image:alt', alt);

  const publisherId = `${home.href}#publisher`;
  const websiteId = `${home.href}#website`;
  const pageId = `${canonical}#webpage`;
  const articleId = `${canonical}#article`;
  const imageId = `${canonical}#image`;
  const breadcrumbId = `${canonical}#breadcrumb`;
  const publisher: Organization = { '@type': 'Organization', '@id': publisherId, name: 'HLDS.run', url: 'https://hlds.run/' };
  const website: WebSite = {
    '@type': 'WebSite', '@id': websiteId, url: home.href, name: siteTitle,
    description: siteDescription, inLanguage: lang, publisher: { '@id': publisherId },
  };
  const trail = [{ name: siteTitle, item: home.href }];
  for (let length = 1; length < segments.length; length++) {
    const parent = segments.slice(0, length).join('/');
    const name = parent === 'tools' ? 'Tools' : parent === 'topics' ? 'Topics'
      : parent === 'reference' ? 'API Reference' : titles.get(parent);
    if (name) trail.push({ name, item: new URL(`${parent}/`, home).href });
  }
  if (slug) trail.push({ name: title, item: canonical });
  if (indexable && slug) locals.docsBreadcrumbs = trail;
  const breadcrumbs: BreadcrumbList | undefined = slug ? {
    '@type': 'BreadcrumbList', '@id': breadcrumbId,
    itemListElement: trail.map(({ name, item }, i) => ({ '@type': 'ListItem', position: i + 1, name, item, url: item })),
  } : undefined;
  const page: WebPage = {
    '@type': slug === 'search' ? 'SearchResultsPage' : !article && slug ? 'CollectionPage' : 'WebPage', '@id': pageId, url: canonical,
    name: title, description, inLanguage: lang, keywords: articleKeywords.length ? articleKeywords.join(', ') : undefined, isPartOf: { '@id': websiteId },
    breadcrumb: breadcrumbs && { '@id': breadcrumbId },
    mainEntity: article ? { '@id': articleId } : undefined,
    primaryImageOfPage: { '@id': imageId },
  };
  const primaryImage: ImageObject = {
    '@type': 'ImageObject', '@id': imageId, contentUrl: image, width: `${width} px`, height: `${height} px`, caption: alt,
  };
  const nodes: Thing[] = [publisher, website, page, primaryImage];
  if (breadcrumbs) nodes.push(breadcrumbs);
  if (article) {
    const technicalArticle: TechArticle = {
      '@type': 'TechArticle', '@id': articleId, headline: title, description, inLanguage: lang,
      mainEntityOfPage: { '@id': pageId }, publisher: { '@id': publisherId },
      image: { '@id': imageId }, articleSection: section, keywords: kind,
    };
    nodes.push(technicalArticle);
  }
  const graph: Graph = { '@context': 'https://schema.org', '@graph': nodes };
  head.push({
    tag: 'script',
    attrs: { type: 'application/ld+json' },
    content: JSON.stringify(graph).replace(/</g, '\\u003c'),
  });
});
