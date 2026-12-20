const COUNTER_ID = 114862825;
const GA_ID = 'G-YZLLF6RPBH';
const GA_DENIED = {
  analytics_storage: 'denied', ad_storage: 'denied',
  ad_user_data: 'denied', ad_personalization: 'denied',
};
const STORAGE_KEY = 'hlds-docs.analytics-consent.v1';
const REPLAY_STORAGE_KEY = 'hlds-docs.replay-consent.v1';
const PRIVATE_FIELDS = 'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"]';
const PRIVATE_REPLAY_AREAS = '#starlight__search, starlight-search, .landing-search, astro-island, .markdown-code-editor, .cm-editor, iframe';
// In prompt mode, new visitors must opt in. In default-on mode, prior opt-outs still apply.
const PROMPT_ON_FIRST_VISIT = false;
const DOCS_ORIGIN = 'https://hlds-run.github.io';
const YANDEX_TAG = 'https://mc.yandex.ru/metrika/tag.js';
const YANDEX_OPTIONS = Object.freeze({
  defer: true,
  clickmap: true,
  trackLinks: true,
  trackHash: false,
  accurateTrackBounce: false,
  webvisor: false,
  ecommerce: false,
  sendTitle: false,
});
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
  // The language/tool matcher is also enforced server-side for executable widgets.
  // Never initialize tags inside the Studio local-file workspace, even with prior consent.
  if (/^\/docs\/(?:[a-z]{2,3}(?:-[a-z0-9]{2,8})*\/)?tools\/goldsrc-asset-studio(?:\/|$)/i.test(url.pathname)
    || /^\/docs\/tools\/pawn-dictionary(?:\/|$)/.test(url.pathname)) return null;
  return url.origin + url.pathname;
}

// Replay is limited to the public reading surface, never tools or arbitrary
// routes. A clean inner-tool URL can still contain private in-memory data.
function replayEligible(page) {
  return /^https:\/\/hlds-run\.github\.io\/docs\/(?:$|(?:tutorials|guides|concepts|reference|topics|blog)(?:\/|$))/.test(page);
}

function maskReplayContent(root) {
  for (const field of root.querySelectorAll(PRIVATE_FIELDS)) field.classList.add('ym-disable-keys', 'ym-hide-content');
  for (const area of root.querySelectorAll(PRIVATE_REPLAY_AREAS)) area.classList.add('ym-hide-content');
}

function officialYandexFrame(win, referrer) {
  if (!win.top || win.top === win) return false;
  try {
    const { protocol, hostname } = new URL(referrer);
    return protocol === 'https:' && ([
      'metrika.yandex.ru', 'metrika.yandex.by', 'metrica.yandex.com', 'metrica.yandex.com.tr',
    ].includes(hostname) || hostname === 'webvisor.com' || hostname.endsWith('.webvisor.com'));
  } catch {
    return false;
  }
}

function diagnosticPage(href, fromViewer) {
  const url = new URL(href);
  if (!url.search) return fromViewer ? analyticsPath(href) : null;
  if (url.hash) return null;
  const params = [...url.searchParams];
  const values = new Map(params);
  const known = params.length === values.size && params.every(([key, value]) => {
    if (key === '_ym_debug') return /^(1|2)$/.test(value);
    if (!fromViewer) return false;
    if (key === '_ym_status-check') return value === String(COUNTER_ID);
    if (key === '_ym_lang') return /^(ru|en|tr|be)$/.test(value);
    if (key === '_ym_app-version') return /^\d{1,5}(?:\.\d{1,5}){0,3}$/.test(value);
    return false;
  });
  return known && (values.has('_ym_debug') || values.has('_ym_status-check'))
    ? analyticsPath(url.origin + url.pathname) : null;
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
  const mapPreview = diagnosticPage(location.href, officialYandexFrame(win, doc.referrer));
  const page = mapPreview || analyticsPath(location.href);
  if (!page) return;

  const stored = () => {
    try { return win.localStorage.getItem(STORAGE_KEY); } catch { return undefined; }
  };
  const readReplayConsent = () => {
    try { return win.localStorage.getItem(REPLAY_STORAGE_KEY); } catch { return undefined; }
  };
  let consent = stored();
  let replayConsent = readReplayConsent();
  const canOfferReplay = !mapPreview && replayEligible(page);
  const permitsReplay = () => canOfferReplay && replayConsent === 'allow' && permitsAnalytics();
  let replayActive = false;
  let replayObserver;
  const permitsAnalytics = () => consent === 'allow' || (consent === null && !promptOnFirstVisit);
  let active = false;
  const lastActions = new Map();
  const startedForms = new WeakSet();
  const isSearchForm = form => form?.matches?.('.pagefind-ui__form, .landing-search');


  function limitNativeCollection(event) {
    const target = event.target;
    target?.closest?.(PRIVATE_FIELDS)?.classList?.add('ym-disable-clickmap', 'ym-disable-keys');
    // The vendor's native link collector can include href and link text.
    // Keep only public HTTP(S) links without query strings or setup fragments.
    const link = target?.closest?.('a[href]');
    if (!link || link.classList?.contains('ym-disable-tracklink')) return;
    try {
      const url = new URL(link.href, page);
      if (['http:', 'https:'].includes(url.protocol) && !url.search
        && !/^#(?:h\d+=|hud-v|.*[?=&])/i.test(url.hash)
        && !link.closest('.hud-tool, #starlight__search, .docs-analytics-panel')) return;
    } catch { /* Malformed URLs are not tracked either. */ }
    link.classList?.add('ym-disable-tracklink');
  }
  doc.addEventListener('click', limitNativeCollection, { capture: true });
  doc.addEventListener('focusin', limitNativeCollection, { capture: true });

  function setupYandex(options) {
    if (typeof win.ym !== 'function') {
      win.ym = (...args) => { (win.ym.a ||= []).push(args); };
      win.ym.l = Date.now();
    }
    win.ym(COUNTER_ID, 'init', options);
  }

  function loadTag(src) {
    const script = doc.createElement('script');
    script.src = src;
    script.async = true;
    script.referrerPolicy = 'no-referrer';
    doc.head.append(script);
  }

  // Let the official viewer detect the counter without recording test interactions.
  if (mapPreview) {
    if (permitsAnalytics()) {
      setupYandex({ ...YANDEX_OPTIONS, clickmap: false, trackLinks: false });
      loadTag(YANDEX_TAG);
    }
    return;
  }

  function enable() {
    if (active || !permitsAnalytics() || analyticsPath(location.href) !== page) return;
    active = true;
    replayActive = permitsReplay() && typeof win.MutationObserver === 'function';
    if (replayActive) {
      maskReplayContent(doc);
      replayObserver = new win.MutationObserver(() => maskReplayContent(doc));
      replayObserver.observe(doc.body, { childList: true, subtree: true });
    }
    setupYandex({ ...YANDEX_OPTIONS, webvisor: replayActive });
    const referer = safeReferrer(doc.referrer);
    win.ym(COUNTER_ID, 'hit', page, { title: doc.title, referer });
    loadTag(YANDEX_TAG);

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
    replayActive = false;
    replayObserver?.disconnect();
    replayObserver = undefined;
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
  const noticeText = 'Yandex Metrica and Google Analytics measure visits and site actions; Metrica also builds click and link maps. Optional session replay and form interaction analytics on documentation pages require separate permission. Field values and browser tools are excluded from replay.';
  function updateNotice() {
    notice.textContent = permitsAnalytics() ? noticeText + ' Analytics is enabled.' : 'Allow optional analytics? ' + noticeText;
  }
  updateNotice();
  const actions = doc.createElement('div');
  actions.className = 'docs-analytics-actions';
  const replayButton = button(permitsReplay() ? 'Disable session replay' : 'Allow session replay', () => {
    const next = permitsReplay() ? 'deny' : 'allow';
    try {
      win.localStorage.setItem(REPLAY_STORAGE_KEY, next);
      replayConsent = next;
    } catch { return; }
    if (next === 'deny') disable();
    location.reload();
  });
  replayButton.hidden = !canOfferReplay || !permitsAnalytics();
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
    if (next === 'deny') {
      replayConsent = 'deny';
      try { win.localStorage.setItem(REPLAY_STORAGE_KEY, 'deny'); } catch { /* Remain off in this document. */ }
    }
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
    replayButton.hidden = !canOfferReplay || !permitsAnalytics();
    replayButton.textContent = permitsReplay() ? 'Disable session replay' : 'Allow session replay';
    updateNotice();
    if (next === 'deny' && wasActive) {
      disable();
      if (stored() === 'deny') location.reload();
    } else {
      enable();
    }
  }

  actions.append(reject, accept, replayButton);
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
  doc.addEventListener('input', event => {
    if (!event.isTrusted) return;
    const field = event.target?.closest?.(PRIVATE_FIELDS);
    const form = field?.form ?? field?.closest?.('form');
    if (!form || startedForms.has(form)) return;
    startedForms.add(form);
    track(isSearchForm(form) ? 'docs_search_start' : 'docs_form_start');
  }, { capture: true });
  doc.addEventListener('invalid', event => {
    if (!event.isTrusted) return;
    const form = event.target?.form;
    if (form && !isSearchForm(form)) track('docs_form_validation_error');
  }, { capture: true });
  doc.addEventListener('submit', event => {
    if (!event.isTrusted) return;
    const form = event.target;
    if (form) startedForms.delete(form);
    track(isSearchForm(form) ? 'docs_search_submit' : 'docs_form_submit');
  }, { capture: true });
  win.addEventListener('storage', (event) => {
    if (event.key === REPLAY_STORAGE_KEY) {
      replayConsent = event.newValue;
      replayButton.textContent = permitsReplay() ? 'Disable session replay' : 'Allow session replay';
      if (replayActive && replayConsent !== 'allow') {
        disable();
        enable();
      }
      return;
    }
    if (event.key !== STORAGE_KEY || event.newValue === 'allow') return;
    disable();
    consent = event.newValue;
    reject.textContent = 'Decline';
    accept.textContent = 'Allow analytics';
    replayButton.hidden = !canOfferReplay || !permitsAnalytics();
    updateNotice();
  });
  win.addEventListener('hashchange', () => {
    if (!replayActive) return;
    const url = new URL(location.href);
    if (url.search || /[=/?&]/.test(url.hash) || url.hash.length > 100) disable();
  });
  enable();

  const article = doc.querySelector('.sl-markdown-content');
  if (article && /^\/docs\/(?:tutorials|guides|concepts|blog)\/.+/.test(location.pathname)) {
    const thresholds = [25, 50, 75, 90];
    const reported = new Set();
    function observeReading() {
      if (!active || analyticsPath(location.href) !== page) return;
      const rect = article.getBoundingClientRect();
      if (rect.height < win.innerHeight * 1.25) return;
      const percent = 100 * (win.innerHeight - rect.top) / rect.height;
      for (const mark of thresholds) {
        if (percent >= mark && !reported.has(mark)) {
          reported.add(mark);
          track('docs_article_scroll_' + mark, false);
        }
      }
    }
    win.addEventListener('scroll', observeReading, { passive: true });
  }
}

if (typeof window !== 'undefined') startDocsAnalytics(window, document);
