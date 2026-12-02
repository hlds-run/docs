import { createHash } from 'node:crypto';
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

/** @param {string} slug */
export function getCardSection(slug) {
  return docsSections.find(section => section.slug === slug.split('/', 1)[0])?.label ?? 'GoldSrc documentation';
}

/** @param {{ title: string, description: string, kind?: string, section: string }} card */
export function getSocialCard({ title, description, kind, section }) {
  const brand = 'HLDS.run Docs';
  /** @type {import('@takumi-rs/core').ContainerNode} */
  const tree = {
    type: 'container',
    style: {
      display: 'flex',
      flexDirection: 'column',
      justifyContent: 'space-between',
      width: '100%',
      height: '100%',
      padding: '48px 68px',
      borderTop: '12px solid #4fd6bd',
      backgroundColor: '#103737',
      color: '#f1fffb',
    },
    children: [
      {
        type: 'container',
        style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', minHeight: 50 },
        children: [
          { type: 'text', text: title === brand ? 'HALF-LIFE DEDICATED SERVERS' : brand, style: { fontSize: 32, fontWeight: 700, color: '#9ce8db' } },
          ...(kind ? [{
            type: /** @type {const} */ ('text'),
            text: kind.toUpperCase(),
            style: {
              fontSize: 30,
              fontWeight: 800,
              padding: '9px 22px',
              borderRadius: 10,
              backgroundColor: badgeColors[kind] ?? '#adede1',
              color: '#102b2b',
            },
          }] : []),
        ],
      },
      {
        type: 'container',
        style: { display: 'flex', flexDirection: 'column', gap: 22 },
        children: [
          {
            type: 'text',
            text: title,
            style: { fontSize: 68, lineHeight: 1.08, fontWeight: 800, overflowWrap: 'anywhere', lineClamp: 2 },
          },
          {
            type: 'text',
            text: description,
            style: { fontSize: 34, lineHeight: 1.24, color: '#cde6df', overflowWrap: 'anywhere', lineClamp: 3 },
          },
        ],
      },
      {
        type: 'text',
        text: section,
        style: { fontSize: 28, fontWeight: 700, color: '#9ce8db', lineClamp: 1 },
      },
    ],
  };
  const options = { width: 1200, height: 630 };
  const name = createHash('sha256').update(JSON.stringify([tree, options])).digest('hex') + '.png';
  const alt = [title, kind, section].filter(Boolean).join(' · ');
  return { tree, options, name, alt };
}
