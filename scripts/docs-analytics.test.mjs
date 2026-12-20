import test from 'node:test';
import assert from 'node:assert/strict';
import { isAssetStudioPath } from '../src/lib/private-workspace.mjs';
import { analyticsPath, clickAction, startDocsAnalytics } from '../public/docs-analytics.mjs';

const origin = 'https://hlds-run.github.io';
const hud = origin + '/docs/tools/cs16-hud-generator/';

function fixture(href = hud, { stored, gpc, promptOnFirstVisit = true, defaultMode = false, storageBlocked = false, frameReferrer, article, replay, dnt } = {}) {
  const values = new Map(stored ? [['hlds-docs.analytics-consent.v1', stored]] : []);
  if (replay) values.set('hlds-docs.replay-consent.v1', replay);
  const events = new Map();
  const on = (name, callback) => events.set(name, [...(events.get(name) ?? []), callback]);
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
  const masked = new Set();
  const doc = { querySelectorAll: () => [{ classList: { add: (...classes) => classes.forEach(name => masked.add(name)) } }], title: 'HUD Generator', referrer: frameReferrer ?? (origin + '/docs/?token=private#setup'),
    addEventListener(name, callback) { on('doc:' + name, callback); },
    head: make('head'), body: make('body'), createElement: make, querySelector(selector) { return selector === '.sl-markdown-content' ? article : null; } };
  const win = {
    navigator: { globalPrivacyControl: gpc, doNotTrack: dnt },
    MutationObserver: class { observe() {} disconnect() {} },
    top: frameReferrer ? {} : undefined, innerHeight: 800,
    location: { href, pathname: new URL(href).pathname, reload() { this.reloaded = true; } },
    localStorage: { getItem: key => { if(storageBlocked) throw Error('disabled'); return values.get(key) ?? null; }, setItem: (key, val) => values.set(key, val) },
    addEventListener(name, callback) { on(name, callback); },
  };
  startDocsAnalytics(win, doc, defaultMode ? undefined : { promptOnFirstVisit });
  return { win, doc, masked, panel: elements.find(el => el.id === 'docs-analytics-preferences'), click: text => elements.find(el => el.textContent === text).click(),
    emit: (name, data) => (events.get(name) ?? []).forEach(callback => callback(data)) };
}

test('skips nonproduction, search and URLs containing query or share data', () => {
  for (const url of [hud + '#share=private', hud + '?setup=private', origin + '/docs/search/', origin + '/docs/tools/pawn-dictionary/', 'http://localhost:4321/docs/']) {
    assert.equal(analyticsPath(url), null);
    assert.equal(fixture(url, { stored: 'allow' }).doc.head.children.length, 0);
  }
  assert.equal(analyticsPath(hud), hud);
});

test('Studio excludes analytics in default-on, previously allowed and diagnostic sessions', () => {
  for (const path of [
    '/tools/goldsrc-asset-studio', '/tools/goldsrc-asset-studio/',
    '/ru/tools/goldsrc-asset-studio/', '/zh-Hans/tools/goldsrc-asset-studio/editor/',
    '/pt-BR/tools/goldsrc-asset-studio/',
  ]) {
    assert.equal(isAssetStudioPath(path), true);
    for (const suffix of ['', '?_ym_status-check=114862825', '?_ym_debug=1', '#map-workshop']) {
      const url = origin + '/docs' + path + suffix;
      assert.equal(analyticsPath(url), null);
      for (const stored of [undefined, 'allow']) {
        const { win, doc } = fixture(url, { stored, defaultMode:true, frameReferrer:'https://metrika.yandex.ru/map/' });
        assert.equal(doc.head.children.length, 0, url);
        assert.equal(win.ym, undefined);
        assert.equal(win.gtag, undefined);
      }
    }
  }
  for (const path of ['/tools/', '/tools/goldsrc-asset-studio-guide/', '/ru/tools/goldsrc-asset-studio-other/']) {
    assert.equal(isAssetStudioPath(path), false);
    const url = origin + '/docs' + path;
    assert.equal(analyticsPath(url), url);
    assert.equal(fixture(url, { defaultMode: true }).doc.head.children.length, 2);
  }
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
  assert.equal(options.clickmap, true);
  assert.equal(options.trackLinks, true);
  for (const prop of ['trackHash', 'accurateTrackBounce', 'webvisor', 'ecommerce', 'sendTitle']) {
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

test('official report iframe / diagnostic identify only this counter without sending a pageview or loading GA', () => {
  const ref = 'https://metrika.yandex.ru/map/';
  const debug = fixture(hud + '?_ym_debug=2', { stored:'allow' });
  assert.equal(debug.doc.head.children.length, 1);
  assert.deepEqual(debug.win.ym.a.map(a => a[1]), ['init']);
  for (const path of [hud, hud + '?_ym_status-check=114862825&_ym_lang=ru']) {
    const x = fixture(path, { stored:'allow', frameReferrer:ref });
    assert.equal(x.doc.head.children.length, 1);
    assert.deepEqual(x.win.ym.a.map(a => a[1]), ['init']);
    assert.equal(x.win.ym.a[0][2].clickmap, false);
    assert.equal(x.win.gtag, undefined);
  }
  for(const path of [hud + '?_ym_status-check=13', hud + '?_ym_debug=2&private=secret', hud + '?_ym_debug=2#private']) {
    assert.equal(fixture(path, { stored:'allow', frameReferrer:ref }).doc.head.children.length, 0);
  }
  assert.equal(fixture(hud + '?_ym_status-check=114862825', { stored:'allow', frameReferrer:'https://metrika.yandex.ru.invalid/' }).doc.head.children.length, 0);
});

test('form events do not include field, label, validation message or values', () => {
  const x = fixture(hud, { stored:'allow' });
  const form = { matches: () => false, label:'private label' };
  const field = { form, name:'private name', value:'private value', validationMessage:'private message' };
  const trusted = { isTrusted:true, target:{ closest: () => field, form } };
  x.emit('doc:input', trusted);
  x.emit('doc:input', trusted);
  x.emit('doc:invalid', trusted);
  x.emit('doc:submit', { isTrusted:true, target:form });
  assert.deepEqual(x.win.ym.a.slice(2).map(args => args[2]), ['docs_form_start','docs_form_validation_error','docs_form_submit']);
  assert.ok(!JSON.stringify(x.win.ym.a).includes('private'));
  assert.ok(!JSON.stringify(x.win.dataLayer).includes('private'));
});

test('guards private input clicks and outbound URLs containing arbitrary data', () => {
  const x = fixture(hud, {stored:'allow'});
  const classes = new Set();
  const field = { classList:{ add(...names) { names.forEach(name => classes.add(name)); } } };
  x.emit('doc:focusin', {target:{closest: selector => selector.startsWith('input,') ? field : null}});
  assert.deepEqual([...classes], ['ym-disable-clickmap','ym-disable-keys']);
  for (const href of ['https://example.com/?token=secret', 'https://example.com/#h2=secret', 'mailto:test@example.com', 'https://example.com/path']) {
    let blocked = false;
    const link = { href, closest:() => null, classList:{ contains:() => false, add() { blocked = true; } } };
    x.emit('doc:click', {isTrusted:true,target:{closest:selector => selector === 'a[href]' ? link : null}});
    assert.equal(blocked, !href.endsWith('/path'));
  }
});

test('reading milestones report fixed values once per reading page', () => {
  let top = 100;
  const x = fixture(origin + '/docs/guides/example/', {
    stored:'allow',
    article:{getBoundingClientRect: () => ({ top, height:2800 })},
  });
  for (const offset of [100, 0, -600, -1450, -1950, -2300]) {
    top = offset;
    x.emit('scroll');
  }
  assert.deepEqual(x.win.ym.a.slice(2).map(args => args[2]), [25,50,75,90].map(mark => 'docs_article_scroll_' + mark));
});

test('Webvisor requires its own opt-in and masks user-entered content', () => {
  const page = origin + '/docs/guides/example/';
  const key = 'hlds-docs.replay-consent.v1';
  const x = fixture(page, { stored: 'allow' });
  assert.equal(x.win.ym.a[0][2].webvisor, false);
  x.click('Allow session replay');
  assert.equal(x.win.localStorage.getItem(key), 'allow');
  assert.equal(x.win.location.reloaded, true);

  const y = fixture(page, { stored: 'allow', replay: 'allow' });
  assert.equal(y.win.ym.a[0][2].webvisor, true);
  assert.deepEqual([...y.masked].sort(), ['ym-disable-keys', 'ym-hide-content']);
  y.click('Disable session replay');
  assert.equal(y.win.localStorage.getItem(key), 'deny');
  assert.deepEqual(y.win.ym.a.at(-1), [114862825, 'destruct']);
});

test('Webvisor is never enabled in tools, diagnostic viewers, search, or private routes', () => {
  const flags = { stored: 'allow', replay: 'allow' };
  const page = origin + '/docs/guides/example/';
  for (const url of [hud, origin + '/docs/tools/', origin + '/docs/tools/pawn-playground/', page + '?_ym_debug=2']) {
    assert.equal(fixture(url, flags).win.ym.a[0][2].webvisor, false);
  }
  for (const url of [origin + '/docs/search/', page + '#share=private', page + '?sample=private']) {
    assert.equal(fixture(url, flags).win.ym, undefined);
  }
  for (const prefs of [{ gpc: true }, { dnt: '1' }, { stored: 'deny' }]) {
    assert.equal(fixture(page, { ...flags, ...prefs }).win.ym, undefined);
  }
});
