import { PagefindUI } from '@pagefind/default-ui';
import { pagefindUserConfig } from 'virtual:starlight/pagefind-config';
import { searchParams, setSearchQuery, setupSearch, type SearchElements, type SearchState } from './search-ui';

export function setupSearchPage(root: HTMLElement, elements: SearchElements, strip: boolean) {
  const { controls } = elements;
  const params = new URLSearchParams(location.search);
  const select = controls.querySelector<HTMLSelectElement>('select');
  const requestedScope = params.get('scope') ?? 'all';
  const scope = select && [...select.options].some(option => option.value === requestedScope) ? requestedScope : 'all';
  const initial: SearchState = {
    query: params.get('q') ?? '',
    scope,
    matchCase: params.get('case') === '1',
    wholeWord: params.get('word') === '1',
    includeFiles: params.get('include') ?? '',
    excludeFiles: params.get('exclude') ?? '',
    kinds: params.getAll('kind'),
  };

  const stripTrailingSlash = (path: string) => path.replace(/(.)\/(#.*)?$/, '$1$2');
  const formatUrl = strip ? stripTrailingSlash : (path: string) => path;
  const ui = new PagefindUI({
    ...pagefindUserConfig,
    element: root,
    baseUrl: import.meta.env.BASE_URL,
    bundlePath: import.meta.env.BASE_URL.replace(/\/$/, '') + '/pagefind/',
    showImages: false,
    showSubResults: true,
    pageSize: 10,
    focusOnSlash: true,
    processResult: (result: { url: string; sub_results: Array<{ url: string }> }) => {
      result.url = formatUrl(result.url);
      result.sub_results = result.sub_results.map(sub => ({ ...sub, url: formatUrl(sub.url) }));
    },
  });

  let restoring = true;
  const reset = controls.querySelector<HTMLButtonElement>('.reset-filters')!;
  const showReset = (state: SearchState) => {
    reset.hidden = !(state.scope !== 'all' || state.matchCase || state.wholeWord ||
      state.includeFiles || state.excludeFiles || state.kinds.length);
  };
  showReset(initial);
  const search = setupSearch(root, elements, {
    initial,
    mountExamples: true,
    onChange: state => {
      showReset(state);
      if (restoring) return;
      const url = new URL(location.href);
      url.search = searchParams(state).toString();
      if (url.href !== location.href) history.replaceState(history.state, '', url);
    },
  });

  if (initial.kinds.length) ui.triggerFilters({ kind: initial.kinds });
  if (initial.query) setSearchQuery(root, initial.query);
  restoring = false;

  reset.addEventListener('click', () => {
    ui.triggerFilters({});
    search.resetFilters();
    root.querySelector<HTMLInputElement>('.pagefind-ui__search-input')?.focus();
  });

  window.addEventListener('keydown', event => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      root.querySelector<HTMLInputElement>('input.pagefind-ui__search-input')?.focus();
    }
  });
}
