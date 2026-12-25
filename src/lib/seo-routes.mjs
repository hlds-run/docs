import { blockWallhackRedirects } from './block-wallhack-redirects.mjs';
import { tutorialRedirects } from './tutorial-redirects.mjs';

/** @param {string} pathname @param {string} base */
export function getRouteSlug(pathname, base) {
  return decodeURIComponent(pathname.slice(base.replace(/\/$/, '').length)).replace(/^\/|\/$/g, '');
}

/** @param {string} slug */
export function isIndexableRoute(slug) {
  return !/^(?:404(?:\.html)?|search|source|zen-mode|presentation-mode)(?:\/|$)/.test(slug)
    && !Object.hasOwn(tutorialRedirects, slug)
    && !Object.hasOwn(blockWallhackRedirects, slug);
}
