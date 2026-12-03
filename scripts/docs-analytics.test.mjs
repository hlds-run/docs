import test from 'node:test';
import assert from 'node:assert/strict';
import { analyticsPath, clickAction, startDocsAnalytics } from '../public/docs-analytics.mjs';

const origin = 'https://hlds-run.github.io';
const hud = origin + '/docs/tools/cs16-hud-generator/';

function fixture(href = hud, { stored, gpc, promptOnFirstVisit = true, defaultMode = false, storageBlocked = false } = {}) {
  const values = new Map(stored ? [['hlds-docs.analytics-consent.v1', stored]] : []);
  const events = new Map();
  const elements = [];
  const make = tag => {
    const hooks = new Map();
    const el = { tag, hidden: false, children: [],
      append(...nodes) { this.children.push(...nodes); },
      addEventListener(name, callback) { hooks.set(name, callback); },
      click() { hooks.get('click')?.(); },
      focus() {},
      setAttribute() {},
    };
    elements.push(el);
    return el;
  };
  const doc = { title: 'HUD Generator', referrer: origin + '/docs/?token=private#setup',
    addEventListener(name, callback) { events.set('doc:' + name, callback); },
    head: make('head'), body: make('body'), createElement: make, querySelector() { return null; } };
  const win = {
    navigator: { globalPrivacyControl: gpc },
    location: { href, reload() { this.reloaded = true; } },
    localStorage: { getItem: key => { if(storageBlocked) throw Error('disabled'); return values.get(key) ?? null; }, setItem: (key, val) => values.set(key, val) },
    addEventListener(name, callback) { events.set(name, callback); },
  };
  startDocsAnalytics(win, doc, defaultMode ? undefined : { promptOnFirstVisit });
  return { win, doc, panel: elements.find(el => el.id === 'docs-analytics-preferences'), click: text => elements.find(el => el.textContent === text).click(),
    emit: (name, data) => events.get(name)?.(data) };
}

test('skips nonproduction, search and URLs containing query or share data', () => {
  for (const url of [hud + '#share=private', hud + '?setup=private', origin + '/docs/search/', 'http://localhost:4321/docs/']) {
    assert.equal(analyticsPath(url), null);
    assert.equal(fixture(url, { stored: 'allow' }).doc.head.children.length, 0);
  }
  assert.equal(analyticsPath(hud), hud);
});

test('no Yandex request or goal without consent, including explicit refusal and GPC', () => {
  const first = fixture();
  first.emit('hlds:analytics-goal', { detail: 'hud_share_setup' });
  assert.equal(first.win.ym, undefined);
  assert.equal(first.win.gtag, undefined);
  first.click('Decline');
  assert.equal(first.doc.head.children.length, 0);
  for (const x of [fixture(hud, { stored: 'deny' }), fixture(hud, { stored: 'allow', gpc: true })]) {
    assert.equal(x.doc.head.children.length, 0);
  }
});

test('manual hit has no sensitive URL data and only fixed goal names leave the HUD', () => {
  const x = fixture();
  x.click('Allow analytics');
  assert.equal(x.doc.head.children[0].referrerPolicy, 'no-referrer');
  assert.equal(x.doc.head.children[0].src, 'https://mc.yandex.ru/metrika/tag.js');
  assert.equal(x.doc.head.children[1].src, 'https://www.googletagmanager.com/gtag/js?id=G-YZLLF6RPBH');
  const google = x.win.dataLayer.map(args => [...args]);
  const [, idGoogle, config] = google.find(args => args[0] === 'config');
  assert.equal(idGoogle, 'G-YZLLF6RPBH');
  assert.equal(config.send_page_view, false);
  assert.equal(config.allow_google_signals, false);
  assert.equal(config.page_location, hud);
  assert.equal(config.page_referrer, origin + '/docs/');
  const [[id, init, options], [, hit, page, metadata]] = x.win.ym.a;
  assert.equal(id, 114862825);
  assert.equal(init, 'init');
  assert.equal(options.defer, true);
  for (const prop of ['clickmap', 'trackLinks', 'accurateTrackBounce', 'webvisor', 'ecommerce', 'sendTitle']) {
    assert.equal(options[prop], false);
  }
  assert.equal(hit, 'hit');
  assert.equal(page, hud);
  assert.equal(metadata.referer, origin + '/docs/');
  x.emit('hlds:analytics-goal', { detail: { code: 'not sent' } });
  x.emit('hlds:analytics-goal', { detail: 'hud_copy_pawn' });
  x.emit('hlds:analytics-goal', { detail: 'hud_download_pawn' });
  x.emit('hlds:analytics-goal', { detail: 'hud_share_setup' });
  x.win.location.href += '#private';
  x.emit('hlds:analytics-goal', { detail: 'hud_share_setup' });
  assert.deepEqual(x.win.ym.a.slice(2), [
    [id, 'reachGoal', 'hud_copy_pawn'], [id, 'reachGoal', 'hud_download_pawn'], [id, 'reachGoal', 'hud_share_setup'],
  ]);
});

test('withdrawal unloads the counter and prevents future events', () => {
  const x = fixture(hud, { stored: 'allow' });
  x.click('Analytics preferences');
  x.click('Disable analytics');
  x.emit('hlds:analytics-goal', { detail: 'hud_copy_pawn' });
  assert.deepEqual(x.win.ym.a.at(-1), [114862825, 'destruct']);
  assert.equal(x.win.location.reloaded, true);
});

test('navigation, search, code and forms emit fixed action names without DOM contents', () => {
  const x = fixture(hud, { stored: 'allow' });
  assert.equal(clickAction({ closest: selector => selector === '.docs-sections a' }), 'docs_nav_section');
  x.emit('doc:click', { isTrusted: true, target: { closest: selector => selector === '.docs-sections a', href: 'private' } });
  x.emit('doc:focusin', { isTrusted: true, target: { matches: () => true, value: 'private search' } });
  x.emit('doc:submit', { isTrusted: true, target: { matches: () => false, value: 'private form' } });
  const expected = ['docs_nav_section', 'docs_search_focus', 'docs_form_submit'];
  assert.deepEqual(x.win.ym.a.slice(2).map(args => args[2]), expected);
  const googleEvents = x.win.dataLayer.map(args => [...args]).filter(args => args[0] === 'event');
  assert.deepEqual(googleEvents.map(args => args[1]), ['page_view', ...expected]);
  assert.ok(!JSON.stringify(googleEvents).includes('private'));
  assert.ok(!JSON.stringify(x.win.ym.a).includes('private'));
});

test('default-on does not show a banner, fabricate an opt-in, or ignore a prior choice', () => {
  const x = fixture(hud, { defaultMode: true });
  assert.equal(x.panel.hidden, true);
  assert.equal(x.doc.head.children.length, 2);
  assert.equal(x.win.localStorage.getItem('hlds-docs.analytics-consent.v1'), null);
  const [, , settings] = [...x.win.dataLayer.find(args => args[0] === 'consent')];
  assert.equal(settings.analytics_storage, undefined);
  assert.equal(settings.ad_storage, 'denied');

  x.click('Analytics preferences');
  assert.equal(x.panel.hidden, false);
  x.click('Disable analytics');
  assert.equal(x.win.localStorage.getItem('hlds-docs.analytics-consent.v1'), 'deny');
  for (const flags of [{ stored: 'deny' }, { gpc: true }, { storageBlocked: true }]) {
    const blocked = fixture(hud, { defaultMode: true, ...flags });
    assert.equal(blocked.doc.head.children.length, 0);
  }
});

test('enabling the first-visit prompt requires a real opt-in from new visitors', () => {
  const first = fixture(hud, { promptOnFirstVisit: true });
  assert.equal(first.panel.hidden, false);
  assert.equal(first.doc.head.children.length, 0);
  first.click('Allow analytics');
  assert.equal(first.panel.hidden, true);
  assert.equal(first.doc.head.children.length, 2);
  for (const stored of ['allow', 'deny']) {
    const saved = fixture(hud, { stored, promptOnFirstVisit: true });
    assert.equal(saved.panel.hidden, true);
    assert.equal(saved.doc.head.children.length, stored === 'allow' ? 2 : 0);
  }
});
