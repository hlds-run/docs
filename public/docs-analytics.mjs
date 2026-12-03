const COUNTER_ID = 114862825;
const STORAGE_KEY = 'hlds-docs.analytics-consent.v1';
const DOCS_ORIGIN = 'https://hlds-run.github.io';
const GOALS = new Set(['hud_copy_pawn', 'hud_download_pawn', 'hud_share_setup']);

export function analyticsPath(href) {
  const url = new URL(href);
  if (url.origin !== DOCS_ORIGIN || !url.pathname.startsWith('/docs/') || url.search || url.hash) return null;
  // Search can change the address in the same document without a page reload.
  if (/^\/docs\/search(?:\/|$)/.test(url.pathname)) return null;
  return url.origin + url.pathname;
}

function safeReferrer(raw) {
  if (!raw) return '';
  try {
    const url = new URL(raw);
    if (!['http:', 'https:'].includes(url.protocol)) return '';
    return url.origin === DOCS_ORIGIN ? url.origin + url.pathname : url.origin + '/';
  } catch {
    return '';
  }
}

export function startDocsAnalytics(win, doc) {
  const { navigator, location } = win;
  if (navigator.globalPrivacyControl === true || navigator.doNotTrack === '1' || win.doNotTrack === '1') return;
  const page = analyticsPath(location.href);
  if (!page) return;

  const stored = () => {
    try { return win.localStorage.getItem(STORAGE_KEY); } catch { return null; }
  };
  let consent = stored();
  let active = false;
  function enable() {
    if (active || consent !== 'allow' || analyticsPath(location.href) !== page) return;
    if (typeof win.ym !== 'function') {
      win.ym = (...args) => { (win.ym.a ||= []).push(args); };
      win.ym.l = Date.now();
    }
    active = true;
    win.ym(COUNTER_ID, 'init', {
      defer: true,
      clickmap: false,
      trackLinks: false,
      accurateTrackBounce: false,
      webvisor: false,
      ecommerce: false,
      sendTitle: false,
    });
    win.ym(COUNTER_ID, 'hit', page, { title: doc.title, referer: safeReferrer(doc.referrer) });

    const script = doc.createElement('script');
    script.src = 'https://mc.yandex.ru/metrika/tag.js';
    script.async = true;
    script.referrerPolicy = 'no-referrer';
    doc.head.append(script);
  }

  function button(label, tap) {
    const control = doc.createElement('button');
    control.type = 'button';
    control.textContent = label;
    control.addEventListener('click', tap);
    return control;
  }
  const panel = doc.createElement('section');
  panel.className = 'docs-analytics-panel';
  panel.setAttribute('aria-label', 'Analytics preferences');
  panel.hidden = consent === 'allow' || consent === 'deny';
  const notice = doc.createElement('p');
  notice.textContent = 'Allow optional Yandex Metrica analytics? It measures page visits and selected HUD actions. It does not record your session or HUD content.';
  const actions = doc.createElement('div');
  actions.className = 'docs-analytics-actions';
  const settings = button('Analytics preferences', () => {
    panel.hidden = !panel.hidden;
    if (!panel.hidden) reject.focus();
  });
  settings.className = 'docs-analytics-settings';
  settings.setAttribute('aria-controls', 'docs-analytics-preferences');
  panel.id = 'docs-analytics-preferences';
  const accept = button('Allow analytics', () => changeConsent('allow'));
  const reject = button('Decline', () => changeConsent('deny'));
  if (active || consent === 'allow') reject.textContent = 'Disable analytics';

  function changeConsent(next) {
    const wasActive = active;
    consent = next;
    try { win.localStorage.setItem(STORAGE_KEY, next); }
    catch {
      // If the choice cannot persist, keep metrics off rather than re-enable on reload.
      if (next === 'allow') consent = 'deny';
    }
    panel.hidden = true;
    settings.focus();
    reject.textContent = consent === 'allow' ? 'Disable analytics' : 'Decline';
    if (next === 'deny' && wasActive) {
      active = false;
      win.ym(COUNTER_ID, 'destruct');
      if (stored() === 'deny') location.reload();
    } else {
      enable();
    }
  }

  actions.append(reject, accept);
  panel.append(notice, actions);
  (doc.querySelector('.docs-footer-base') || doc.body).append(settings);
  doc.body.append(panel);
  win.addEventListener('hlds:analytics-goal', ({ detail }) => {
    if (!active || consent !== 'allow' || analyticsPath(location.href) !== page ||
        !page.endsWith('/tools/hud-generator/') || !GOALS.has(detail)) return;
    win.ym(COUNTER_ID, 'reachGoal', detail);
  });
  win.addEventListener('storage', (event) => {
    if (event.key !== STORAGE_KEY || event.newValue === 'allow') return;
    if (active) {
      active = false;
      win.ym(COUNTER_ID, 'destruct');
    }
    consent = event.newValue;
    reject.textContent = 'Decline';
  });
  enable();
}

if (typeof window !== 'undefined') startDocsAnalytics(window, document);
