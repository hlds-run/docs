import { symbolKinds } from '../../scripts/symbol-kinds.mjs';

export type SearchState = {
  query: string;
  scope: string;
  matchCase: boolean;
  wholeWord: boolean;
  includeFiles: string;
  excludeFiles: string;
  kinds: string[];
};

export type SearchElements = {
  examples: HTMLElement;
  controls: HTMLElement;
  fileFilters: HTMLElement;
  pageLink?: HTMLElement | null;
};

export type SearchSetupOptions = {
  initial?: Partial<SearchState>;
  mountControls?: boolean;
  mountExamples?: boolean;
  onChange?: (state: SearchState) => void;
  pageUrl?: (state: SearchState) => string;
};

function searchInput(root: HTMLElement) {
  return root.querySelector<HTMLInputElement>('input.pagefind-ui__search-input');
}

function scopeSelect(controls: HTMLElement) {
  return controls.querySelector<HTMLSelectElement>('select');
}

function fileInput(fileFilters: HTMLElement, name: string) {
  return fileFilters.querySelector<HTMLInputElement>(`input[data-file-filter="${name}"]`);
}

function checkedKinds(root: HTMLElement) {
  return [...root.querySelectorAll<HTMLInputElement>('input.pagefind-ui__filter-checkbox[name="kind"]:checked')]
    .map(input => input.value);
}

export function readSearchState(root: HTMLElement, controls: HTMLElement, fileFilters: HTMLElement): SearchState {
  return {
    query: searchInput(root)?.value ?? '',
    scope: scopeSelect(controls)?.value ?? 'all',
    matchCase: root.dataset.matchCase === 'true',
    wholeWord: root.dataset.wholeWord === 'true',
    includeFiles: fileInput(fileFilters, 'includeFiles')?.value ?? '',
    excludeFiles: fileInput(fileFilters, 'excludeFiles')?.value ?? '',
    kinds: checkedKinds(root),
  };
}

export function searchParams(state: SearchState) {
  const params = new URLSearchParams();
  const query = state.query.trim();
  if (query) params.set('q', query);
  if (state.scope !== 'all') params.set('scope', state.scope);
  if (state.matchCase) params.set('case', '1');
  if (state.wholeWord) params.set('word', '1');
  if (state.includeFiles.trim()) params.set('include', state.includeFiles.trim());
  if (state.excludeFiles.trim()) params.set('exclude', state.excludeFiles.trim());
  for (const kind of state.kinds) params.append('kind', kind);
  return params;
}

export function searchUrl(base: string, state: SearchState) {
  const params = searchParams(state).toString();
  return `${base.replace(/\/$/, '')}/search/${params ? '?' + params : ''}`;
}

/** Apply URL or saved state to the controls without dispatching events. */
export function applySearchState(
  root: HTMLElement,
  controls: HTMLElement,
  fileFilters: HTMLElement,
  state: Partial<SearchState>,
) {
  if (state.scope !== undefined) {
    const select = scopeSelect(controls);
    if (select) {
      select.value = state.scope;
      if (select.value !== state.scope) select.value = 'all';
      root.dataset.searchScope = select.value;
      select.title = 'Search in · ' + (select.selectedOptions[0]?.textContent ?? 'All documentation');
    }
  }
  for (const name of ['matchCase', 'wholeWord'] as const) {
    const value = state[name];
    if (value === undefined) continue;
    root.dataset[name] = String(value);
    controls.querySelector(`button[data-option="${name}"]`)?.setAttribute('aria-pressed', String(value));
  }
  for (const name of ['includeFiles', 'excludeFiles'] as const) {
    const value = state[name];
    if (value === undefined) continue;
    root.dataset[name] = value;
    const input = fileInput(fileFilters, name);
    if (input) input.value = value;
  }
  const more = controls.querySelector<HTMLButtonElement>('.search-more');
  const filtered = Boolean(root.dataset.includeFiles?.trim() || root.dataset.excludeFiles?.trim());
  more?.toggleAttribute('data-filtered', filtered);
  if (filtered) {
    fileFilters.hidden = false;
    more?.setAttribute('aria-expanded', 'true');
  }
  if (state.query !== undefined) {
    const input = searchInput(root);
    if (input) input.value = state.query;
  }
}

export function setSearchQuery(root: HTMLElement, term: string) {
  const input = searchInput(root);
  if (!input) return false;
  input.value = term;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  return true;
}

/**
 * Wire the shared search controls to the Pagefind UI rendered inside `root`.
 * The modal and the dedicated search page use the same adapter and filters,
 * so both can share this behaviour.
 */
export function setupSearch(root: HTMLElement, elements: SearchElements, options: SearchSetupOptions = {}) {
  const { examples, controls, fileFilters } = elements;
  const buttons = examples.querySelectorAll('button');
  const openedFilters = new WeakSet<HTMLDetailsElement>();
  const kinds = new Map(Object.entries(symbolKinds)
    .map(([kind, { label, letter }]) => [label, { kind, letter }] as const));
  const kindBadge = (kind: { kind: string; letter: string }, label: string) => {
    const badge = document.createElement('span');
    badge.className = 'symbol-kind symbol-kind--' + kind.kind;
    badge.setAttribute('aria-hidden', 'true');
    badge.title = label;
    badge.textContent = kind.letter;
    return badge;
  };

  let ready = false;
  let mountedControls = false;
  let mountedPageLink = false;
  let selectedKinds = new Set(options.initial?.kinds ?? []);
  const pageLinkAnchor = elements.pageLink?.querySelector('a') ?? null;
  const read = () => ({ ...readSearchState(root, controls, fileFilters), kinds: [...selectedKinds] });
  const notify = () => {
    const state = read();
    if (pageLinkAnchor && options.pageUrl) pageLinkAnchor.href = options.pageUrl(state);
    if (ready) options.onChange?.(state);
  };

  const updateExamples = () => {
    const input = searchInput(root);
    examples.hidden = Boolean(input?.value.trim());
    input?.setAttribute('aria-describedby', 'search-hint');
    for (const button of buttons) button.disabled = !input;
    const drawer = root.querySelector('.pagefind-ui__drawer');
    if (drawer && options.mountControls && !mountedControls) {
      drawer.before(controls, fileFilters);
      if (options.mountExamples) drawer.before(examples);
      mountedControls = true;
    }
    if (drawer && elements.pageLink && !mountedPageLink) {
      drawer.before(elements.pageLink);
      mountedPageLink = true;
    }
  };

  const highlightTitles = () => {
    if (!CSS.highlights) return;
    const matchingCase = root.dataset.matchCase === 'true';
    const query = searchInput(root)?.value.trim().replace(/^["“](.+)["”]$/, '$1');
    const term = matchingCase ? query : query?.toLowerCase();
    if (!term || !/^\w+$/.test(term)) {
      CSS.highlights.delete('search-title-match');
      return;
    }
    const matches = new Highlight();
    const wholeWord = root.dataset.wholeWord === 'true'
      ? new RegExp(`(?<![\\p{L}\\p{M}\\p{N}_])${term}(?![\\p{L}\\p{M}\\p{N}_])`, 'u') : null;
    for (const link of root.querySelectorAll('.pagefind-ui__result-link')) {
      const text = link.firstChild;
      if (!(text instanceof Text)) continue;
      const title = matchingCase ? text.data : text.data.toLowerCase();
      const start = wholeWord ? title.search(wholeWord) : title.indexOf(term);
      if (start === -1) continue;
      const range = new Range();
      range.setStart(text, start);
      range.setEnd(text, start + term.length);
      matches.add(range);
    }
    CSS.highlights.set('search-title-match', matches);
  };

  const decorateTitles = () => {
    for (const link of root.querySelectorAll('.pagefind-ui__result-link')) {
      const text = link.firstChild;
      if (!(text instanceof Text)) continue;
      const parts = text.data.split(' · ');
      const index = parts.findIndex((part, index) => index > 0 && kinds.has(part));
      if (index === -1) continue;
      const [label] = parts.splice(index, 1);
      link.setAttribute('aria-label', text.data);
      text.data = parts.join(' · ');
      link.querySelector('.symbol-kind')?.remove();
      link.append(kindBadge(kinds.get(label)!, label));
    }
    const base = import.meta.env.BASE_URL.replace(/\/$/, '');
    for (const link of root.querySelectorAll<HTMLAnchorElement>('.pagefind-ui__result-inner > .pagefind-ui__result-title > .pagefind-ui__result-link')) {
      const [section, sdk, version, ...path] = new URL(link.href).pathname.slice(base.length + 1).split('/').filter(Boolean);
      const project = controls.querySelector<HTMLOptionElement>(`option[value="sdk/${sdk}"]`)?.textContent;
      const existing = link.querySelector('.search-project');
      if (section !== 'reference' || !project || !version || !path.length) {
        existing?.remove();
        continue;
      }
      const context = `${project} ${version}`;
      if (existing?.textContent === context) continue;
      existing?.remove();
      const badge = document.createElement('span');
      badge.className = 'search-project';
      badge.textContent = context;
      link.append(badge);
      const label = link.getAttribute('aria-label');
      if (label) link.setAttribute('aria-label', label + ' · ' + context);
    }
  };

  const refreshSearch = () => {
    const input = searchInput(root);
    const value = input?.value;
    if (!input || !value?.trim()) return;
    // Pagefind's input binding only searches again when its value changes.
    input.value = '';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    queueMicrotask(() => {
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
  };

  root.addEventListener('input', event => {
    if (!(event.target instanceof HTMLInputElement) || !event.target.matches('input.pagefind-ui__search-input')) return;
    updateExamples();
    highlightTitles();
    notify();
  });
  root.addEventListener('change', event => {
    if (!(event.target instanceof HTMLInputElement) || !event.target.matches('input.pagefind-ui__filter-checkbox[name="kind"]')) return;
    selectedKinds = new Set(checkedKinds(root));
    notify();
  });
  root.addEventListener('click', event => {
    if (event.target instanceof Element && event.target.closest('.pagefind-ui__search-clear')) {
      searchInput(root)?.focus();
      queueMicrotask(() => {
        updateExamples();
        notify();
      });
    } else {
      queueMicrotask(updateExamples);
    }
  });
  new MutationObserver(() => {
    updateExamples();
    decorateTitles();
    highlightTitles();
    for (const panel of root.querySelectorAll<HTMLDetailsElement>('.pagefind-ui__filter-block')) {
      if (openedFilters.has(panel)) continue;
      panel.open = true;
      openedFilters.add(panel);
    }
    for (const input of root.querySelectorAll<HTMLInputElement>('input.pagefind-ui__filter-checkbox[name="kind"]')) {
      const label = input.labels?.[0];
      const kind = kinds.get(input.value);
      if (!label || !kind) continue;
      input.closest('.pagefind-ui__filter-value')?.toggleAttribute('data-no-matches',
        /\(0\)\s*$/.test(label.textContent ?? ''));
      const existing = label.querySelector('.symbol-kind');
      if (existing?.classList.contains('symbol-kind--' + kind.kind)) continue;
      existing?.remove();
      label.prepend(kindBadge(kind, input.value));
    }
  }).observe(root, { childList: true, characterData: true, subtree: true });

  const scope = scopeSelect(controls);
  scope?.addEventListener('change', () => {
    root.dataset.searchScope = scope.value;
    scope.title = 'Search in · ' + (scope.selectedOptions[0]?.textContent ?? 'All documentation');
    refreshSearch();
    notify();
  });
  const more = controls.querySelector<HTMLButtonElement>('.search-more');
  more?.addEventListener('click', () => {
    fileFilters.hidden = !fileFilters.hidden;
    more.setAttribute('aria-expanded', String(!fileFilters.hidden));
  });
  for (const input of fileFilters.querySelectorAll<HTMLInputElement>('input[data-file-filter]')) {
    input.addEventListener('input', () => {
      root.dataset[input.dataset.fileFilter!] = input.value;
      more?.toggleAttribute('data-filtered', Boolean(root.dataset.includeFiles?.trim() || root.dataset.excludeFiles?.trim()));
      refreshSearch();
      notify();
    });
  }
  controls.addEventListener('click', event => {
    const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>('button[data-option]') : null;
    if (!button?.dataset.option) return;
    const active = String(button.getAttribute('aria-pressed') !== 'true');
    button.setAttribute('aria-pressed', active);
    root.dataset[button.dataset.option] = active;
    refreshSearch();
    notify();
  });
  examples.addEventListener('click', event => {
    if (!(event.target instanceof HTMLButtonElement)) return;
    const input = searchInput(root);
    if (!input || !event.target.dataset.query) return;
    input.value = event.target.dataset.query;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.focus();
  });

  if (options.initial) applySearchState(root, controls, fileFilters, options.initial);
  updateExamples();
  if (pageLinkAnchor && options.pageUrl) pageLinkAnchor.href = options.pageUrl(read());
  ready = true;

  return {
    resetFilters() {
      selectedKinds.clear();
      applySearchState(root, controls, fileFilters, {
        scope: 'all', matchCase: false, wholeWord: false, includeFiles: '', excludeFiles: '',
      });
      refreshSearch();
      notify();
    },
    state: read,
    refreshSearch,
    setQuery: (term: string) => setSearchQuery(root, term),
  };
}
