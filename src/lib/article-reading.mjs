import { decodeHTMLAttribute, escapeAttribute } from 'entities';
import { select } from 'hast-util-select';
import { toString } from 'hast-util-to-string';
import rehypeParse from 'rehype-parse';
import { minutes } from 'starlight-reading-time/client';
import { unified } from 'unified';
import { remove } from 'unist-util-remove';
import { narrativeDocSections } from './docs-sections.mjs';
import { getCardSection, getSocialCard, readSocialCardDifficulty, readSocialCardTopics } from './social-card.mjs';

const parser = unified().use(rehypeParse, { fragment: true });
const narrativeSections = new Set(narrativeDocSections.map(({ slug }) => slug));
const omittedTags = new Set(['pre', 'script', 'style']);
const clock = '<svg aria-hidden="true" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor"><circle cx="8" cy="8" r="6.25"/><path d="M8 4.5V8l2.5 1.5"/></svg>';

function readingLabel(doc, blog) {
  if (blog) {
    // The blog plugin includes image time and supports editorial overrides.
    // Read its already rendered post label rather than estimating it again.
    const badge = select('.sl-markdown-content > .sl-blog-metadata .sl-blog-metadata-reading-time', doc);
    const label = badge && toString(badge).trim().replace(/^[-–—]\s*/, '');
    return label || undefined;
  }
  const content = select('.sl-markdown-content', doc);
  if (!content || select('[data-has-hero]', doc)) return;
  remove(content, node => node.type === 'element' && (omittedTags.has(node.tagName)
    || Object.hasOwn(node.properties, 'dataOnetagUi')
    || (Array.isArray(node.properties.className) && node.properties.className.includes('expressive-code'))));
  const prose = toString(content);
  if (prose.trim()) return `${minutes(prose, { minMinutes: 1, wordsPerMinute: 220, charsPerMinute: 400 })} min read`;
}

/** Keep the displayed estimate and social metadata in sync, before card rendering. */
export function enhanceArticleReading(html, pathname) {
  const slug = pathname.replace(/^\/|\/$/g, '');
  const [section, entry] = slug.split('/');
  const blog = section === 'blog' && entry && !['tags', 'authors'].includes(entry) && !/^\d+$/.test(entry);
  if (!entry || !blog && !narrativeSections.has(section)) return html;
  const headEnd = html.indexOf('</head>');
  if (headEnd < 0) return html;
  const head = html.slice(0, headEnd);
  const property = name => {
    const value = head.match(new RegExp(`<meta property="${name}" content="([^"]+)"`))?.[1];
    return value && decodeHTMLAttribute(value);
  };
  const title = property('og:title');
  const description = property('og:description');
  const image = property('og:image');
  if (!title || !description || !image) return html;
  const readingTime = readingLabel(parser.parse(html.slice(headEnd + 7)), blog);
  if (!readingTime) return html;
  const card = getSocialCard({
    title, description, readingTime, kind: property('article:tag'),
    topics: readSocialCardTopics(head),
    difficulty: readSocialCardDifficulty(head),
    section: property('article:section') ?? getCardSection(slug),
  });
  const imageUrl = new URL(card.name, image).href;
  const updateAlt = /(<meta (?:name="twitter:image:alt"|property="og:image:alt") content=")[^"]*"/g;
  // Update OG and Twitter from the same head, together with the existing JSON-LD ImageObject.
  const prevAlt = property('og:image:alt');
  const updatePrimaryCaption = prevAlt && JSON.stringify(prevAlt).replace(/</g, '\\u003c');
  let amendedHead = head.replaceAll(image, imageUrl)
    .replace(updateAlt, (_, prefix) => prefix + escapeAttribute(card.alt) + '"');
  if (updatePrimaryCaption) {
    amendedHead = amendedHead.replace('"caption":' + updatePrimaryCaption,
      '"caption":' + JSON.stringify(card.alt).replace(/</g, '\\u003c'));
  }
  const marker = `<meta property="hlds:reading-time" content="${escapeAttribute(readingTime)}">`;
  const tail = html.slice(headEnd);
  return amendedHead + marker + (blog ? tail : tail.replace(
    /<h1\b(?=[^>]*\sid="_top")[^>]*>[\s\S]*?<\/h1>/i,
    titleHeading => `${titleHeading}<p class="article-reading-time" data-onetag-ui data-pagefind-ignore>${clock}<span>${escapeAttribute(readingTime)}</span></p>`,
  ));
}
