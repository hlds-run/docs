type LinkPreview = { title: string; detail: string; summary?: string; declaration?: string };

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

function readPreview(root: ParentNode, url: URL, fallback: LinkPreview): LinkPreview {
  const title = text(root.querySelector('main h1')) || fallback.title;
  const fragment = cleanHash(url.hash);
  const target = fragment ? root.querySelector('#' + CSS.escape(fragment)) : null;
  const sectionName = url.pathname.slice(base.length).split('/').filter(Boolean)[0];
  const section = ({ reference: 'API reference', tutorials: 'Tutorial', guides: 'Guide', concepts: 'Concept', blog: 'Blog' } as Record<string, string>)[sectionName] ?? 'Documentation';
  const pageDescription = root.querySelector('meta[name="description"]')?.getAttribute('content')?.trim();

  if (target instanceof HTMLTableRowElement) {
    const cells = [...target.cells];
    const headings = [...(target.closest('table')?.tHead?.rows[0]?.cells ?? [])];
    const column = (name: string) => text(cells[headings.findIndex(cell => text(cell) === name)]);
    const [label, kind] = (target.dataset.pagefindTitle ?? '').split(' · ');
    return {
      title: label || text(cells[0]) || fallback.title,
      detail: kind ? kind + ' · ' + title : title,
      summary: column('Description'),
      declaration: column('Declaration'),
    };
  }

  if (sectionName === 'source') {
    return { title, detail: fragment ? 'Source · ' + fragment : 'Source', summary: pageDescription || undefined };
  }

  const heading = target?.matches('h2, h3, h4, h5, h6') ? target
    : target?.matches('span[id^="type-"]') ? target.parentElement?.nextElementSibling?.querySelector('h3') : null;
  if (heading) {
    let next = (heading.closest('.sl-heading-wrapper') ?? heading).nextElementSibling;
    while (next && !next.matches('p, .sl-heading-wrapper, h2, h3, h4, h5, h6')) next = next.nextElementSibling;
    return { title: text(heading), detail: title === text(heading) ? section : title, summary: next?.matches('p') ? text(next) : undefined };
  }

  const kind = root.querySelector('meta[data-pagefind-meta="title[content]"]')?.getAttribute('content')?.split(' · ')[1];
  const code = kind && sectionName === 'reference' ? root.querySelector('main .sl-markdown-content pre code') : null;
  const lines = code?.querySelectorAll('.ec-line .code');
  const declaration = lines?.length ? [...lines].map(text).join(' ').trim() : text(code);
  return { title, detail: kind ? section + ' · ' + kind : section, summary: pageDescription || fallback.summary, declaration };
}

export function mountDocumentLinkPreviews(preview: HTMLElement) {
  if (typeof preview.showPopover !== 'function') return;
  const title = preview.querySelector<HTMLElement>('[data-preview-title]')!;
  const detail = preview.querySelector<HTMLElement>('[data-preview-detail]')!;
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
    summary.textContent = data.summary ?? '';
    summary.hidden = !data.summary || data.summary === data.title;
    declaration.textContent = data.declaration ?? '';
    declaration.hidden = !data.declaration;
    if (!preview.matches(':popover-open')) preview.showPopover();
    position(link);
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
    const fallback = {
      title: text(link) || link.getAttribute('aria-label') || link.querySelector('img')?.alt || url.hostname,
      detail: local ? 'Documentation' : url.hostname,
      summary: elementTitle(link),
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
    if (current === version && active === link) render(link, root ? readPreview(root, url, fallback) : fallback);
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
    window.clearTimeout(timer);
    timer = window.setTimeout(() => void show(link), 280);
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
    } else dismiss();
  }, { capture: true, passive: true });
  window.addEventListener('resize', dismiss, { passive: true });
}
