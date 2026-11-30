import * as pagefind from './pagefind-core.js';

export * from './pagefind-core.js';

const basePath = new URL('.', import.meta.url).href;
export const options = (config = {}) => pagefind.options({ basePath, ...config });
await options();

let indexedFilters;
const allFilters = () => indexedFilters ??= pagefind.filters();
export async function filters() {
  const { symbol, ...visible } = await allFilters();
  return visible;
}

function searchOptions(options, match) {
  const { kind, ...filters } = options?.filters ?? {};
  // The default UI passes checked values as an array, which Pagefind treats as AND.
  const kinds = Array.isArray(kind) && kind.length > 1
    ? { any: kind.map(value => ({ kind: value })) }
    : kind ? { kind } : {};
  return { ...options, filters: { all: [filters, kinds, match ?? {}] } };
}

const anySymbol = names => ({ any: names.map(symbol => ({ symbol })) });

async function prepareQuery(term) {
  const normalized = term?.trim().replace(/[“”]/g, '"') ?? null;
  const identifier = /^(?:"(\w+)"|(\w+))$/.exec(normalized ?? '');
  if (!identifier) return { term: normalized };

  const [, quoted, bare] = identifier;
  const needle = (quoted ?? bare).toLowerCase();
  const { symbol } = await allFilters();
  if (Object.hasOwn(symbol ?? {}, needle)) {
    return { term: normalized, preferred: { symbol: needle } };
  }
  if (!bare || !bare.includes('_') || !/[a-z0-9]/i.test(bare)) return { term: normalized };

  // Pagefind completes words from the start. Match fragments anywhere in a declaration name.
  const names = Object.keys(symbol ?? {}).filter(name => name.includes(needle));
  if (!names.length) return { term: `"${bare}"` };
  const boundaries = names.filter(name => name.startsWith(needle) || name.endsWith(needle));
  return {
    term: null,
    match: anySymbol(names),
    preferred: boundaries.length && boundaries.length < names.length ? anySymbol(boundaries) : undefined,
  };
}

export async function search(term, options) {
  const query = await prepareQuery(term);
  const opts = searchOptions(options, query.match);
  const { kind, ...otherFilters } = options?.filters ?? {};
  const [result, preferred, unfiltered] = await Promise.all([
    pagefind.search(query.term, opts),
    query.preferred && pagefind.search(null, searchOptions(options, query.preferred)),
    kind?.length && pagefind.search(query.term, searchOptions({ ...options, filters: otherFilters }, query.match)),
  ]);

  if (preferred) {
    const order = new Map(preferred.results.map(({ id }, i) => [id, i]));
    result.results.sort((a, b) => (order.get(a.id) ?? Infinity) - (order.get(b.id) ?? Infinity));
  }

  const { symbol, ...visible } = result.filters ?? {};
  const { symbol: allSymbols, ...totals } = result.totalFilters ?? {};
  const { kind: indexedKinds } = await filters();
  if (indexedKinds) {
    const counts = (unfiltered || result).filters?.kind;
    visible.kind = Object.fromEntries(Object.keys(indexedKinds).map(label => [label, counts?.[label] ?? 0]));
  }
  result.filters = visible;
  result.totalFilters = totals;
  return result;
}

export async function preload(term, options) {
  const query = await prepareQuery(term);
  return pagefind.preload(query.term, searchOptions(options, query.match));
}
