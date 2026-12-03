import { minutes } from 'starlight-reading-time/client';
import { symbolKinds } from '../../scripts/symbol-kinds.mjs';

type SymbolKind = keyof typeof symbolKinds;
type LinkPreview = {
  title: string;
  detail: string;
  summary?: string;
  readingTime?: string;
  declaration?: string;
  kind?: SymbolKind;
  language?: 'pawn' | 'cpp';
};
const kinds = Object.entries(symbolKinds) as [SymbolKind, typeof symbolKinds[SymbolKind]][];
const kindFromLabel = (label?: string) => kinds.find(([, kind]) => kind.label === label)?.[0];

const links = 'main a[href], .right-sidebar-panel a[href]';
const base = import.meta.env.BASE_URL.replace(/\/$/, '');
const pages = new Map<string, Promise<ParentNode | undefined>>();
const text = (element: Element | null | undefined) => element?.textContent?.replace(/\s+/g, ' ').trim() || '';
const elementTitle = (element: Element | null | undefined) => element?.getAttribute('title')?.trim() || '';
const cleanHash = (hash: string) => {
  try {
    return decodeURIComponent(hash.slice(1));
  } catch {
    return hash.slice(1);
  }
};

function isLocalPage(url: URL) {
  return url.origin === location.origin && (url.pathname === base || url.pathname.startsWith(base + '/'));
}

function linkedPage(url: URL) {
  if (url.pathname === location.pathname) return Promise.resolve(document);
  const key = url.origin + url.pathname;
  const cached = pages.get(key);
  if (cached) return cached;
  const page = fetch(key, { mode: 'same-origin', credentials: 'omit', signal: AbortSignal.timeout(5000) })
    .then(async response => {
      if (!response.ok || !response.headers.get('content-type')?.includes('text/html')) return;
      const template = document.createElement('template');
      template.innerHTML = await response.text();
      return template.content;
    })
    .catch(() => undefined);
  pages.set(key, page);
  if (pages.size > 12) pages.delete(pages.keys().next().value!);
  return page;
}

function estimateReadingMinutes(root: ParentNode, path: string[]) {
  // Match the article indicator; do not estimate reading for lists or API entries.
  const [section, article] = path;
  if (!article || !['tutorials', 'guides', 'concepts'].includes(section)) return;

  const content = root.querySelector('.sl-markdown-content');
  if (!content || root.querySelector('[data-has-hero]')) return;
  const prose = content.cloneNode(true) as Element;
  prose.querySelectorAll('[data-onetag-ui], .expressive-code, pre, script, style').forEach(node => node.remove());
  if (!prose.textContent?.trim()) return;
  return minutes(prose.textContent, { minMinutes: 1, wordsPerMinute: 220, charsPerMinute: 400 }) as number;
}

function readPreview(root: ParentNode, url: URL, fallback: LinkPreview): LinkPreview {
  const title = text(root.querySelector('main h1')) || fallback.title;
  const fragment = cleanHash(url.hash);
  const target = fragment ? root.querySelector('#' + CSS.escape(fragment)) : null;
  const path = url.pathname.slice(base.length).split('/').filter(Boolean);
  const [sectionName] = path;
  const section = ({ reference: 'API reference', tutorials: 'Tutorial', guides: 'Guide', concepts: 'Concept', blog: 'Blog' } as Record<string, string>)[sectionName] ?? 'Documentation';
  const source = root.querySelector('[data-pagefind-filter="file[data-file]"]')?.getAttribute('data-file');
  const language = source?.endsWith('.inc') ? 'pawn' : 'cpp';
  const pageDescription = root.querySelector('meta[name="description"]')?.getAttribute('content')?.trim();

  if (target instanceof HTMLTableRowElement) {
    const cells = [...target.cells];
    const headings = [...(target.closest('table')?.tHead?.rows[0]?.cells ?? [])];
    const column = (name: string) => text(cells[headings.findIndex(cell => text(cell) === name)]);
    const [label, kind] = (target.dataset.pagefindTitle ?? '').split(' · ');
    return {
      title: label || text(cells[0]) || fallback.title,
      detail: title,
      kind: kindFromLabel(kind),
      language,
      summary: column('Description'),
      declaration: column('Declaration'),
    };
  }

  if (sectionName === 'source') {
    return { title, detail: fragment ? 'Source · ' + fragment : 'Source', summary: pageDescription || undefined };
  }

  const kindLabel = root.querySelector('meta[data-pagefind-meta="title[content]"]')?.getAttribute('content')?.split(' · ')[1];
  const kind = kindFromLabel(kindLabel);
  const inlineType = target?.matches('span[id^="type-"]');
  const heading = target?.matches('h2, h3, h4, h5, h6') ? target
    : inlineType ? target.parentElement?.nextElementSibling?.querySelector('h3') ?? target.nextElementSibling?.querySelector('h3') : null;
  let code = kind && sectionName === 'reference' ? root.querySelector('main .sl-markdown-content pre code') : null;
  let headingSummary;
  let targetKind = kind;
  if (heading) {
    for (let next = (heading.closest('.sl-heading-wrapper') ?? heading).nextElementSibling;
      next && !next.matches('.sl-heading-wrapper, h2, h3, h4, h5, h6'); next = next.nextElementSibling) {
      if (next.matches('p') && !headingSummary) headingSummary = text(next);
      if (inlineType) targetKind ??= kindFromLabel((next.matches('[data-kind]') ? next : next.querySelector('[data-kind]'))?.getAttribute('data-kind') ?? '');
      if (inlineType && next.matches('.expressive-code')) {
        code = next.querySelector('pre code');
        break;
      }
    }
  }

  const lines = code?.querySelectorAll('.ec-line .code');
  const declaration = lines?.length ? [...lines].map(line => line.textContent?.replace(/\n$/, '') ?? '').join('\n').trimEnd() : text(code);
  const blockLanguage = code?.closest('pre')?.getAttribute('data-language');
  const readingMinutes = estimateReadingMinutes(root, path);
  const readingTime = sectionName === 'blog' && path[1] && !['tags', 'authors'].includes(path[1])
    ? text(root.querySelector('main .sl-markdown-content > .sl-blog-metadata .sl-blog-metadata-reading-time'))
      .replace(/^[-–—]\s*/, '') || undefined
    : readingMinutes === undefined ? undefined : `${readingMinutes} min read`;
  return {
    title: text(heading) || title,
    detail: heading && text(heading) !== title ? title : section,
    summary: headingSummary || pageDescription || fallback.summary,
    readingTime,
    declaration,
    kind: targetKind,
    language: blockLanguage === 'pawn' || blockLanguage === 'cpp' ? blockLanguage : language,
  };
}

async function readSourcePreview(root: ParentNode, url: URL, link: HTMLAnchorElement, fallback: LinkPreview): Promise<LinkPreview> {
  const preview = readPreview(root, url, fallback);
  const target = /^L(\d+)(?:-L(\d+))?$/i.exec(cleanHash(url.hash));
  const source = root.querySelector<HTMLElement>('[data-preview-source-path]');
  const { previewSourceSdk: sdk, previewSourceVersion: version, previewSourcePath: path } = source?.dataset ?? {};
  if (!target || !sdk || !version || !path) return preview;

  const first = Number(target[1]);
  const last = Number(target[2] ?? target[1]);
  if (first < 1 || last < first || !Number.isSafeInteger(last)) return preview;
  const file = path.split('/').at(-1) ?? path;
  const detail = file + (last === first ? ':' + first : ':' + first + '–' + last);
  const context = document.querySelector<HTMLElement>('[data-declaration-file]');
  const row = link.closest<HTMLTableRowElement>('.api-table tr[id][data-pagefind-title]');
  if (row) {
    const currentUrl = new URL(location.href);
    currentUrl.hash = row.id;
    Object.assign(preview, readPreview(document, currentUrl, fallback));
  } else if (context?.dataset.declarationFile === path &&
    /:(\d+)(?:–\d+)?$/.exec(context.dataset.declarationLocation ?? '')?.[1] === target[1]) {
    const currentUrl = new URL(location.href);
    currentUrl.hash = '';
    Object.assign(preview, readPreview(document, currentUrl, fallback));
  }

  try {
    const { loadSource } = await import('./source');
    const lines = (await loadSource({ sdk, version, path })).split(/\r?\n/);
    const excerpt = lines.slice(first - 1, Math.min(last, first + 3)).join('\n').trimEnd();
    return { ...preview, detail, declaration: excerpt || preview.declaration, language: path.endsWith('.inc') ? 'pawn' : 'cpp' };
  } catch {
    return { ...preview, detail };
  }
}

export function mountDocumentLinkPreviews(preview: HTMLElement) {
  if (typeof preview.showPopover !== 'function') return;
  const title = preview.querySelector<HTMLElement>('[data-preview-title]')!;
  const detail = preview.querySelector<HTMLElement>('[data-preview-detail]')!;
  const reading = preview.querySelector<HTMLElement>('[data-preview-reading-time]')!;
  const badge = preview.querySelector<HTMLElement>('[data-preview-kind]')!;
  const badgeIcon = preview.querySelector<HTMLElement>('[data-preview-kind-icon]')!;
  const badgeLabel = preview.querySelector<HTMLElement>('[data-preview-kind-label]')!;
  const summary = preview.querySelector<HTMLElement>('[data-preview-summary]')!;
  const declaration = preview.querySelector<HTMLElement>('[data-preview-declaration]')!;
  let active: HTMLAnchorElement | undefined;
  let timer: number;
  let version = 0;

  const linkAt = (target: EventTarget | null) => {
    const link = target instanceof Element ? target.closest<HTMLAnchorElement>(links) : null;
    return link && /^https?:$/.test(link.protocol) && !link.matches('.sl-anchor-link, [download]') ? link : null;
  };

  function dismiss() {
    window.clearTimeout(timer);
    version++;
    if (active) {
      const ids = (active.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(id => id && id !== preview.id);
      if (ids.length) active.setAttribute('aria-describedby', ids.join(' '));
      else active.removeAttribute('aria-describedby');
    }
    active = undefined;
    if (preview.matches(':popover-open')) preview.hidePopover();
  }

  function render(link: HTMLAnchorElement, data: LinkPreview) {
    title.textContent = data.title;
    detail.textContent = data.detail;
    reading.hidden = !data.readingTime;
    reading.textContent = data.readingTime ?? '';
    const kind = data.kind && symbolKinds[data.kind];
    badge.hidden = !kind;
    badgeIcon.textContent = kind ? kind.letter : '';
    badgeIcon.className = kind ? 'symbol-kind symbol-kind--' + data.kind : '';
    badgeLabel.textContent = kind ? kind.label : '';
    summary.textContent = data.summary ?? '';
    summary.hidden = !data.summary || data.summary === data.title;
    declaration.textContent = data.declaration ?? '';
    declaration.hidden = !data.declaration;
    if (!preview.matches(':popover-open')) preview.showPopover();
    position(link);

    if (data.declaration && data.language) {
      const current = version;
      const { declaration: code, language } = data;
      void import('./source-highlighting').then(({ highlightedSnippet }) => highlightedSnippet(code, language))
        .then(fragment => {
          if (current !== version || active !== link) return;
          declaration.replaceChildren(fragment);
          position(link);
        }).catch(() => undefined);
    }
  }

  function position(link: HTMLAnchorElement) {
    const box = link.getBoundingClientRect();
    const width = preview.offsetWidth;
    const height = preview.offsetHeight;
    const below = box.bottom + height + 10 <= innerHeight;
    preview.style.left = Math.max(8, Math.min(box.left, innerWidth - width - 8)) + 'px';
    preview.style.top = Math.max(8, Math.min(below ? box.bottom + 8 : box.top - height - 8, innerHeight - height - 8)) + 'px';
  }

  async function show(link: HTMLAnchorElement) {
    if (active === link) return;
    dismiss();
    const current = version;
    const url = new URL(link.href);
    const local = isLocalPage(url);
    const authorName = text(link.querySelector('.sl-blog-author-name'));
    const authorRole = text(link.querySelector('.sl-blog-author-title'));
    const fallback = {
      title: link.getAttribute('aria-label') || authorName || text(link) || link.querySelector('img')?.alt || url.hostname,
      detail: link.dataset.linkPreviewDetail || (local ? 'Documentation' : url.hostname),
      summary: authorRole || elementTitle(link),
    };
    active = link;
    const previous = link.getAttribute('aria-describedby');
    link.setAttribute('aria-describedby', previous ? previous + ' ' + preview.id : preview.id);
    // Only read same-origin HTML. Files and external links use their label and destination.
    if (!local || /\.[^/]+$/.test(url.pathname)) {
      render(link, fallback);
      return;
    }
    const root = await linkedPage(url);
    if (current !== version || active !== link) return;
    const source = url.pathname.startsWith(base + '/source/');
    const data = root ? (source ? await readSourcePreview(root, url, link, fallback) : readPreview(root, url, fallback)) : fallback;
    if (current === version && active === link) render(link, data);
  }

  function dismissSoon() {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      if (!active?.matches(':focus-visible')) dismiss();
    }, 140);
  }

  document.addEventListener('pointerover', event => {
    const link = linkAt(event.target);
    if (!link || event.pointerType === 'touch' || link === linkAt(event.relatedTarget)) return;
    if (active && active !== link) dismiss();
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      if (link.matches(':hover')) void show(link);
    }, 280);
  });
  document.addEventListener('pointerout', event => {
    const link = linkAt(event.target);
    if (link && link !== linkAt(event.relatedTarget)) dismissSoon();
  });
  preview.addEventListener('pointerenter', () => window.clearTimeout(timer));
  preview.addEventListener('pointerleave', dismissSoon);
  document.addEventListener('focusin', event => {
    const link = linkAt(event.target);
    if (link?.matches(':focus-visible')) void show(link);
  });
  document.addEventListener('focusout', event => {
    if (active?.contains(event.target as Node)) dismiss();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') dismiss();
  });
  window.addEventListener('scroll', event => {
    if (event.target === preview) return;
    if (active?.matches(':focus-visible')) {
      if (preview.matches(':popover-open')) position(active);
    } else if (active) dismiss();
  }, { capture: true, passive: true });
  window.addEventListener('resize', dismiss, { passive: true });
}
