export const docsSections = [
  { slug: 'tutorials', label: 'Tutorials' },
  { slug: 'guides', label: 'Guides' },
  { slug: 'concepts', label: 'Concepts' },
  { slug: 'reference', label: 'API Reference' },
];

export const narrativeDocSections = docsSections.filter(({ slug }) => slug !== 'reference');

/** @param {string} pathname @param {string} base */
export function getDocsSection(pathname, base) {
  const [prefix] = pathname.slice(base.replace(/\/$/, '').length)
    .replace(/^\/(?:(?:zen-mode|presentation-mode)\/)?/, '').split('/', 1);
  return docsSections.find(({ slug }) => slug === (prefix === 'source' ? 'reference' : prefix));
}
