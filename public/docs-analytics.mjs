const COUNTER_ID = 114862825;
const GA_ID = 'G-YZLLF6RPBH';
const GA_DENIED = {
  analytics_storage: 'denied', ad_storage: 'denied',
  ad_user_data: 'denied', ad_personalization: 'denied',
};
const STORAGE_KEY = 'hlds-docs.analytics-consent.v1';
// In prompt mode, new visitors must opt in. In default-on mode, prior opt-outs still apply.
const PROMPT_ON_FIRST_VISIT = false;
const DOCS_ORIGIN = 'https://hlds-run.github.io';
const HUD_GOALS = new Set(['hud_copy_pawn', 'hud_download_pawn', 'hud_share_setup']);
const CLICK_ACTIONS = [
  ['button[data-open-modal]', 'docs_search_open'],
  ['#starlight__search a.pagefind-ui__result-link', 'docs_search_result'],
  ['.search-options button, .search-examples button', 'docs_search_option'],
  ['.search-page-link a', 'docs_search_full_page'],
  ['.expressive-code .copy button, .markdown-code-editor [data-copy-code], .workbench button[data-copy]', 'docs_code_copy_click'],
  ['.cm-foldGutter [title], .cm-foldGutter button', 'docs_code_fold_click'],
  ['.hud-tool button[aria-label="Fullscreen preview"]', 'hud_fullscreen_preview'],
  ['.hud-tool .hud-add', 'hud_add_layer'],
  ['.hud-tool .hud-timeline-transport button[aria-label="Play effects"]', 'hud_play'],
  ['.hud-tool .hud-speed-button', 'hud_speed_click'],
  ['.hud-tool .hud-reset', 'hud_reset_open'],
  ['.hud-tool .hud-preview-jump', 'hud_export_open'],
  ['.atlas-hero a, .quick-path a', 'docs_home_cta'],
  ['.pagination-links a', 'docs_pagination'],
  ['.docs-sections summary', 'docs_nav_more'],
  ['.docs-sections a', 'docs_nav_section'],
  ['#starlight__sidebar a', 'docs_nav_sidebar'],
  ['starlight-toc a, mobile-starlight-toc a', 'docs_nav_on_this_page'],
  ['.docs-footer a', 'docs_nav_footer'],
  ['a[download]', 'docs_file_download_click'],
  ['main a', 'docs_article_link'],
];
const DEBOUNCE_MS = 250;

export function clickAction(element) {
  if (!element || typeof element.closest !== 'function') return null;
  for (const [selector, name] of CLICK_ACTIONS) {
    if (element.closest(selector)) return name;
  }
  return null;
}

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

export function startDocsAnalytics(win, doc, { promptOnFirstVisit = PROMPT_ON_FIRST_VISIT } = {}) {
  const { navigator, location } = win;
  if (navigator.globalPrivacyControl === true || navigator.doNotTrack === '1' || win.doNotTrack === '1') return;
  const page = analyticsPath(location.href);
  if (!page) return;

  const stored = () => {
    try { return win.localStorage.getItem(STORAGE_KEY); } catch { return undefined; }
  };
  let consent = stored();
  const permitsAnalytics = () => consent === 'allow' || (consent === null && !promptOnFirstVisit);
  let active = false;
  const lastActions = new Map();

  function loadTag(src) {
    const script = doc.createElement('script');
    script.src = src;
    script.async = true;
    script.referrerPolicy = 'no-referrer';
    doc.head.append(script);
  }

  function enable() {
    if (active || !permitsAnalytics() || analyticsPath(location.href) !== page) return;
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
    const referer = safeReferrer(doc.referrer);
    win.ym(COUNTER_ID, 'hit', page, { title: doc.title, referer });
    loadTag('https://mc.yandex.ru/metrika/tag.js');

    win.dataLayer ||= [];
    if (typeof win.gtag !== 'function') win.gtag = function () { win.dataLayer.push(arguments); };
    win[`ga-disable-${GA_ID}`] = false;
    const privacy = { ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' };
    // Default-on is a site setting, not a stored user opt-in.
    win.gtag('consent', 'default', consent === 'allow' ? { ...privacy, analytics_storage: 'granted' } : privacy);
    win.gtag('js', new Date());
    win.gtag('config', GA_ID, {
      send_page_view: false,
      allow_google_signals: false,
      allow_ad_personalization_signals: false,
      page_location: page,
      page_referrer: referer,
    });
    win.gtag('event', 'page_view', {
      send_to: GA_ID, page_location: page, page_title: doc.title, page_referrer: referer,
    });
    loadTag(`https://www.googletagmanager.com/gtag/js?id=${GA_ID}`);
  }

  function disable() {
    if (!active) return;
    active = false;
    win[`ga-disable-${GA_ID}`] = true;
    win.gtag('consent', 'update', GA_DENIED);
    win.ym(COUNTER_ID, 'destruct');
  }

  function track(name, dedupe = true) {
    if (!active || !permitsAnalytics() || analyticsPath(location.href) !== page) return;
    const now = Date.now();
    if (dedupe && now - (lastActions.get(name) ?? -Infinity) < DEBOUNCE_MS) return;
    lastActions.set(name, now);
    win.ym(COUNTER_ID, 'reachGoal', name);
    win.gtag('event', name, { send_to: GA_ID, page_location: page });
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
  panel.hidden = !promptOnFirstVisit || consent !== null;
  const notice = doc.createElement('p');
  const noticeText = 'Yandex Metrica and Google Analytics measure visits and site actions. They do not record sessions, search text, form values, or HUD content.';
  function updateNotice() {
    notice.textContent = permitsAnalytics() ? noticeText + ' Analytics is enabled.' : 'Allow optional analytics? ' + noticeText;
  }
  updateNotice();
  const actions = doc.createElement('div');
  actions.className = 'docs-analytics-actions';
  const settings = button('Analytics preferences', () => {
    panel.hidden = !panel.hidden;
    settings.setAttribute('aria-expanded', String(!panel.hidden));
    if (!panel.hidden) reject.focus();
  });
  settings.className = 'docs-analytics-settings';
  settings.setAttribute('aria-controls', 'docs-analytics-preferences');
  settings.setAttribute('aria-expanded', String(!panel.hidden));
  panel.id = 'docs-analytics-preferences';
  const accept = button('Allow analytics', () => changeConsent('allow'));
  const reject = button('Decline', () => changeConsent('deny'));
  if (permitsAnalytics()) {
    reject.textContent = 'Disable analytics';
    accept.textContent = 'Keep analytics enabled';
  }

  function changeConsent(next) {
    const wasActive = active;
    consent = next;
    try { win.localStorage.setItem(STORAGE_KEY, next); }
    catch {
      // If the choice cannot persist, keep metrics off rather than re-enable on reload.
      if (next === 'allow') consent = 'deny';
    }
    panel.hidden = true;
    settings.setAttribute('aria-expanded', 'false');
    settings.focus();
    reject.textContent = permitsAnalytics() ? 'Disable analytics' : 'Decline';
    accept.textContent = permitsAnalytics() ? 'Keep analytics enabled' : 'Allow analytics';
    updateNotice();
    if (next === 'deny' && wasActive) {
      disable();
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
    if (page.endsWith('/tools/cs16-hud-generator/') && HUD_GOALS.has(detail)) track(detail, false);
  });
  doc.addEventListener('click', event => {
    if (!event.isTrusted) return;
    const name = clickAction(event.target);
    if (name) track(name);
  }, { capture: true });
  doc.addEventListener('focusin', event => {
    if (!event.isTrusted || !event.target?.matches?.('#starlight__search .pagefind-ui__search-input')) return;
    if (!lastActions.has('docs_search_focus')) track('docs_search_focus');
  });
  doc.addEventListener('change', event => {
    if (!event.isTrusted) return;
    if (event.target?.matches?.('.hud-tool select, .hud-tool input[type="checkbox"]')) {
      track('hud_option_change');
    } else if (event.target?.matches?.('#starlight__search input[type="checkbox"], #starlight__search select')) {
      track('docs_search_option');
    }
  });
  doc.addEventListener('submit', event => {
    if (!event.isTrusted) return;
    track(event.target?.matches?.('.pagefind-ui__form, .landing-search') ? 'docs_search_submit' : 'docs_form_submit');
  }, { capture: true });
  win.addEventListener('storage', (event) => {
    if (event.key !== STORAGE_KEY || event.newValue === 'allow') return;
    disable();
    consent = event.newValue;
    reject.textContent = 'Decline';
    accept.textContent = 'Allow analytics';
    updateNotice();
  });
  enable();
}

if (typeof window !== 'undefined') startDocsAnalytics(window, document);
