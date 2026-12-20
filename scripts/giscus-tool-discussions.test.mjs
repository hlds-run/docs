import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const source = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const footer = source('src/components/Footer.astro');
const discussion = source('src/components/PageDiscussion.astro');
const script = /<script is:inline[^>]*>([\s\S]*?)<\/script>/.exec(discussion)[1];

function page(href, { protectWorkspace = true, term = 'docs/tools/pawn-playground', intersect = true } = {}) {
  const links = [];
  const fallback = { hidden: true };
  const status = { textContent: '' };
  const listeners = new Map();
  const observers = [];
  const container = {
    append: node => links.push(node),
    replaceChildren: () => { links.length = 0; },
    closest: () => ({}),
  };
  const location = new URL(href);
  class IntersectionObserver {
    constructor(callback, config) { this.callback = callback; this.config = config; observers.push(this); }
    disconnect() { this.closed = true; }
    observe() {}
  }
  class MutationObserver { observe() {} disconnect() {} }
  const window = {
    ...(intersect ? { IntersectionObserver } : {}),
    addEventListener: (event, listener) => listeners.set(event, listener),
    setTimeout: () => 1,
    clearTimeout: () => {},
  };
  const document = {
    querySelector: key => ({ '#discussion': container, '#discussion-status': status, '#discussion-fallback': fallback })[key],
    createElement: () => ({ dataset: {}, addEventListener: () => {} }),
    documentElement: { dataset: { theme: 'dark' } },
  };
  runInNewContext(script, { URL, URLSearchParams, AbortController, MutationObserver, IntersectionObserver, window, document, location, term, protectWorkspace });
  return { links, fallback, status, location, observers, listeners };
}

test('Playground and HUD keep distinct stable terms using the same discussions component', () => {
  assert.match(footer, /protectWorkspace = discussionId === 'tools\/pawn-playground'/);
  assert.match(footer, /const term = entry\.data\.discussion \?\? `docs\/\$\{discussionId\}`/);
  assert.match(footer, /discussionsHidden = !discussionId \|\| \['index', 'search', 'tools\/pawn-dictionary'\]\.includes\(discussionId\)/);
  assert.match(footer, /<PageDiscussion \{term\} \{protectWorkspace\} \/>/);
  for (const [path, protectWorkspace] of [['pawn-playground', true], ['cs16-hud-generator', false]]) {
    const term = 'docs/tools/' + path;
    const state = page('https://hlds-run.github.io/' + term + '/', { term, protectWorkspace });
    assert.equal(state.links.length, 0);
    assert.equal(state.observers[0].config.rootMargin, '0px 0px 300px 0px');
    state.observers[0].callback([{ isIntersecting: true }]);
    const [client] = state.links;
    assert.equal(client.src, 'https://giscus.app/client.js');
    assert.equal(client.referrerPolicy, 'no-referrer');
    assert.equal(client.dataset.term, term);
    assert.equal(client.dataset.mapping, 'specific');
  }
});

test('Studio disables the comments component server-side, irrespective of optional vendor forcing', () => {
  assert.match(footer, /studioWorkspace = isAssetStudioPath\(Astro.url.pathname.slice\(base.length\)\)/);
  assert.match(footer, /!discussionsHidden && !studioWorkspace && <PageDiscussion/);
});

test('workspace-bearing, file, insecure, and credential URLs never initialize Giscus', () => {
  for (const href of [
    'https://hlds-run.github.io/docs/tools/pawn-playground/#workspace=1.encoded-source',
    'https://hlds-run.github.io/docs/tools/pawn-playground/?giscus=token#workspace=1.encoded-source',
    'file:///docs/tools/pawn-playground/index.html',
    'http://hlds-run.github.io/docs/tools/pawn-playground/',
    'https://user:pass@hlds-run.github.io/docs/tools/pawn-playground/',
  ]) {
    for (const intersect of [false, true]) {
      const state = page(href, { intersect });
      assert.equal(state.links.length, 0, href);
      assert.equal(state.observers.length, 0, href);
      assert.equal(state.fallback.hidden, false, href);
    }
  }
  assert.match(discussion, /<noscript><p><a href=\{discussions\} rel="noreferrer">/);
});

test('lazy callback rechecks a workspace fragment added before intersection without a hashchange event', () => {
  const state = page('https://hlds-run.github.io/docs/tools/pawn-playground/');
  state.location.hash = 'workspace=1.encoded-source';
  state.observers[0].callback([{ isIntersecting: true }]);
  assert.equal(state.links.length, 0);
  assert.equal(state.fallback.hidden, false);
});

test('a same-document workspace navigation tears down an initialized widget', () => {
  const state = page('https://hlds-run.github.io/docs/tools/pawn-playground/?giscus=token');
  assert.equal(state.links.length, 1);
  state.location.hash = 'workspace=1.encoded-source';
  state.listeners.get('hashchange')();
  assert.equal(state.links.length, 0);
  assert.equal(state.fallback.hidden, false);
});
