import assert from 'node:assert/strict';
import test from 'node:test';
import { getRouteSlug, isIndexableRoute } from '../src/lib/seo-routes.mjs';
import { blockWallhackRedirects } from '../src/lib/block-wallhack-redirects.mjs';
import { tutorialRedirects } from '../src/lib/tutorial-redirects.mjs';

test('sitemaps exclude all legacy redirects but retain every canonical destination', () => {
  const aliases = { ...tutorialRedirects, ...blockWallhackRedirects };
  assert.equal(Object.keys(blockWallhackRedirects).length, 22);
  for (const [previous, destination] of Object.entries(aliases)) {
    assert.equal(isIndexableRoute(getRouteSlug('/docs/' + previous + '/', '/docs')), false, previous);
    assert.equal(isIndexableRoute(getRouteSlug('/docs/' + destination + '/', '/docs')), true, destination);
  }
  assert.equal(isIndexableRoute('guides/block-wallhack-staging'), true);
  assert.equal(isIndexableRoute('reference/amxx/amxmodx/client_disconnect'), true);
  assert.equal(isIndexableRoute(''), true);
});
