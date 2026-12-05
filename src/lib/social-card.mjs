import { createHash } from 'node:crypto';
import { decodeHTMLAttribute } from 'entities';
import { difficultyLevels, isDifficulty } from './article-topics.mjs';
import { docsSections } from './docs-sections.mjs';

/** @type {Record<string, string>} */
const badgeColors = {
  Native: '#bddeff',
  Forward: '#e3c5ff',
  Stock: '#9ae7c5',
  Constant: '#fcd496',
  Enum: '#d8e88c',
  Macro: '#ffc6ae',
  Function: '#9ee5f5',
  Public: '#ffbddd',
  Operator: '#d0ceff',
  Variable: '#c4d9ca',
};

// Keep the OG badge aligned with the article badge's dark-theme colors.
const difficultyPalette = {
  Beginner: { color: '#b8d1c5', backgroundColor: '#2a3330', borderColor: '#52655c' },
  Intermediate: { color: '#dfceb0', backgroundColor: '#39332a', borderColor: '#665c48' },
  Advanced: { color: '#dfc3ce', backgroundColor: '#3a2f34', borderColor: '#6b535e' },
};

// Match the docs' dark forum palette, orange brand mark and blue hero accent.
const palette = {
  page: '#0a101a',
  panel: '#151e28',
  line: '#2a394f',
  grid: '#203047',
  accent: '#7795f1',
  orange: '#f28c4c',
  heading: '#f3f5fc',
  text: '#c5cddd',
  label: '#a3b2cc',
};

/** @param {string} slug */
export function getCardSection(slug) {
  const section = slug.split('/', 1)[0];
  return docsSections.find(entry => entry.slug === section)?.label
    ?? ({ blog: 'Blog', tools: 'Tools', topics: 'Topics' }[section] || 'GoldSrc documentation');
}

/** @returns {import('@takumi-rs/core').ContainerNode[]} */
function grid() {
  const vertical = Array.from({ length: 10 }, (_, index) => ({
    type: /** @type {const} */ ('container'),
    style: { position: 'absolute', zIndex: 0, top: 0, right: index * 36, width: 1, height: 630, backgroundColor: palette.grid },
    children: [],
  }));
  const horizontal = Array.from({ length: 18 }, (_, index) => ({
    type: /** @type {const} */ ('container'),
    style: { position: 'absolute', zIndex: 0, right: 0, top: index * 36, width: 324, height: 1, backgroundColor: palette.grid },
    children: [],
  }));
  return [...vertical, ...horizontal];
}

/** Read the same topic input during post-processing and image generation. */
export function readSocialCardTopics(head) {
  const value = head.match(/<meta property="hlds:og-topics" content="([^"]+)"/)?.[1];
  if (!value) return [];
  const labels = JSON.parse(decodeHTMLAttribute(value));
  return Array.isArray(labels) ? labels.filter(label => typeof label === 'string') : [];
}

/** Read the serialized editorial level before both reading-time rewriting and PNG rendering. */
export function readSocialCardDifficulty(head) {
  const marker = head.match(/<meta property="hlds:og-difficulty" content="([^"]+)"/)?.[1];
  const level = marker && decodeHTMLAttribute(marker);
  return level && isDifficulty(level) ? level : undefined;
}

/** @returns {import('@takumi-rs/core').ContainerNode} */
function difficultyBadge(level) {
  const style = difficultyPalette[level];
  const rank = difficultyLevels.indexOf(level) + 1;
  return {
    type: 'container',
    style: {
      display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0,
      padding: '9px 14px', borderRadius: 8,
      border: `1px solid ${style.borderColor}`, backgroundColor: style.backgroundColor,
    },
    children: [
      {
        type: 'container',
        style: { display: 'flex', alignItems: 'flex-end', gap: 3, height: 16 },
        children: [6, 11, 16].map((height, index) => ({
          type: 'container',
          style: { width: 4, height, borderRadius: 1, backgroundColor: index < rank ? style.color : style.borderColor },
          children: [],
        })),
      },
      { type: 'text', text: level, style: { fontSize: 20, fontWeight: 700, color: style.color } },
    ],
  };
}

export function normalizeSocialCardTopics(topics = []) {
  const seen = new Set();
  return topics.map(label => label.trim().replace(/\s+/g, ' ')).filter(label => {
    const key = label.normalize('NFKC').toLowerCase();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** @returns {import('@takumi-rs/core').ContainerNode[]} */
function topicRow(labels) {
  if (!labels.length) return [];
  const display = labels.slice(0, 3);
  const remaining = labels.length - display.length;
  return [{
    type: 'container',
    style: { position: 'relative', zIndex: 1, display: 'flex', alignItems: 'center', gap: 12, minHeight: 40 },
    children: [...display, ...(remaining ? [`+${remaining}`] : [])].map(label => ({
      type: 'text',
      text: label,
      style: {
        maxWidth: 292, flexShrink: 0, fontSize: 22, fontWeight: 650, lineClamp: 1,
        overflowWrap: 'anywhere', padding: '7px 14px', borderRadius: 16,
        border: `1px solid ${palette.line}`, backgroundColor: palette.panel, color: palette.label,
      },
    })),
  }];
}

/** @param {{ title: string, description: string, kind?: string, section: string, readingTime?: string, topics?: string[], difficulty?: string }} card */
export function getSocialCard({ title, description, kind, section, readingTime, topics, difficulty }) {
  const level = !kind && difficulty && isDifficulty(difficulty) && Object.hasOwn(difficultyPalette, difficulty) ? difficulty : undefined;
  const labels = normalizeSocialCardTopics(topics);
  const home = title === 'HLDS.run Docs';
  const compact = title.length > 64;
  /** @type {import('@takumi-rs/core').TextNode} */
  const sectionBadge = {
    type: 'text',
    text: kind ? kind.toUpperCase() : section.toUpperCase(),
    style: {
      maxWidth: 450,
      fontSize: 22,
      fontWeight: 700,
      lineClamp: 1,
      padding: '9px 16px',
      border: `1px solid ${palette.line}`,
      borderRadius: 8,
      backgroundColor: palette.panel,
      color: kind ? badgeColors[kind] ?? palette.accent : palette.label,
    },
  };
  /** @type {import('@takumi-rs/core').ContainerNode} */
  const tree = {
    type: 'container',
    style: {
      display: 'flex',
      flexDirection: 'column',
      justifyContent: 'space-between',
      position: 'relative',
      width: '100%',
      height: '100%',
      padding: '56px 66px 54px',
      borderTop: `7px solid ${palette.accent}`,
      backgroundColor: palette.page,
      color: palette.heading,
    },
    children: [
      ...grid(),
      {
        type: 'container',
        style: { position: 'relative', zIndex: 1, display: 'flex', justifyContent: 'space-between', alignItems: 'center', minHeight: 47 },
        children: [
          {
            type: 'container',
            style: { display: 'flex', alignItems: 'center', gap: 12 },
            children: [
              { type: 'text', text: 'hlds_run', style: { fontSize: 33, fontWeight: 800, color: palette.orange } },
              { type: 'text', text: 'Docs', style: { fontSize: 29, fontWeight: 700 } },
            ],
          },
          level ? {
            type: 'container',
            style: { display: 'flex', alignItems: 'center', gap: 12 },
            children: [difficultyBadge(level), sectionBadge],
          } : sectionBadge,
        ],
      },
      {
        type: 'container',
        style: {
          position: 'relative', zIndex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center',
          gap: 16, minHeight: 310, padding: '25px 32px 28px',
          backgroundColor: palette.panel, border: `1px solid ${palette.line}`, borderRadius: 14,
        },
        children: [
          {
            type: 'text',
            text: home ? 'GoldSrc documentation' : title,
            style: {
              fontSize: home ? 74 : compact ? 53 : 65,
              lineHeight: 1.08, fontWeight: 800, overflowWrap: 'anywhere', lineClamp: 2,
            },
          },
          {
            type: 'text',
            text: description,
            style: { fontSize: compact ? 29 : 31, lineHeight: 1.23, color: palette.text, overflowWrap: 'anywhere', lineClamp: 3 },
          },
        ],
      },
      ...topicRow(labels),
      {
        type: 'container',
        style: { position: 'relative', zIndex: 1, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 24 },
        children: [
          { type: 'text', text: 'GOLDSRC  /  OPEN DOCUMENTATION', style: { fontSize: 21, fontWeight: 750, color: palette.accent } },
          ...((kind || readingTime) ? [{
            type: /** @type {const} */ ('text'),
            text: kind ? section : readingTime ?? '',
            style: { fontSize: 21, fontWeight: 650, color: palette.label, lineClamp: 1, maxWidth: 530 },
          }] : []),
        ],
      },
    ],
  };
  const options = { width: 1200, height: 630 };
  const name = createHash('sha256').update(JSON.stringify([tree, options])).digest('hex') + '.png';
  const alt = [title, kind, section, level && `Difficulty: ${level}`, readingTime, labels.length && `Topics: ${labels.slice(0, 3).join(', ')}${labels.length > 3 ? ` (+${labels.length - 3})` : ''}`].filter(Boolean).join(' · ');
  return { tree, options, name, alt };
}
