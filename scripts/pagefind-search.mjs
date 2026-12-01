import * as pagefind from './pagefind-core.js';

export * from './pagefind-core.js';

const basePath = new URL('.', import.meta.url).href;
export const options = (config = {}) => pagefind.options({ basePath, ...config });
await options();

let indexedFilters;
const allFilters = () => indexedFilters ??= pagefind.filters();
function visibleFilters({ symbol, scope, area, sdk, file, ...visible } = {}) {
  return visible;
}
export async function filters() {
  return visibleFilters(await allFilters());
}

function searchOptions(options, match) {
  const { kind, ...filters } = options?.filters ?? {};
  const selection = document.getElementById('starlight__search')?.dataset.searchScope;
  const area = selection === 'guides' || selection === 'api' ? { area: selection }
    : selection?.startsWith('sdk/') ? { sdk: selection.slice(4) } : {};
  // The default UI passes checked values as an array, which Pagefind treats as AND.
  const kinds = Array.isArray(kind) && kind.length > 1
    ? { any: kind.map(value => ({ kind: value })) }
    : kind ? { kind } : {};
  return { ...options, filters: { all: [filters, kinds, area, match ?? {}] } };
}

const anySymbol = names => ({ any: names.map(symbol => ({ symbol })) });

function searchMode() {
  const state = document.getElementById('starlight__search')?.dataset;
  return {
    matchCase: state?.matchCase === 'true',
    wholeWord: state?.wholeWord === 'true',
    includeFiles: state?.includeFiles,
    excludeFiles: state?.excludeFiles,
  };
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function filePatterns(value) {
  return (value ?? '').split(',').map(part => part.trim().replaceAll('\\', '/').replace(/^\.\//, ''))
    .filter(Boolean).map(part => {
      const glob = part.split(/(\*\*\/|\*\*|\*|\?)/).map(token => {
        if (token === '**/') return '(?:.*/)?';
        if (token === '**') return '.*';
        if (token === '*') return '[^/]*';
        if (token === '?') return '[^/]';
        return escapeRegex(token);
      }).join('');
      const prefix = part.includes('/') ? '^' : '(?:^|/)';
      const suffix = part.endsWith('/') ? '' : '(?:/|$)';
      return new RegExp(prefix + glob + suffix);
    });
}

async function fileOptions(options, mode) {
  const include = filePatterns(mode.includeFiles);
  const exclude = filePatterns(mode.excludeFiles);
  if (!include.length && !exclude.length) return options ?? {};
  const { file } = await allFilters();
  const paths = Object.keys(file ?? {});
  const matches = patterns => paths.filter(path => patterns.some(pattern => pattern.test(path)));
  const included = matches(include);
  if (include.length && !included.length) return null;
  const excluded = matches(exclude);
  const all = [...(options?.filters?.all ?? [])];
  if (included.length) all.push({ any: included.map(file => ({ file })) });
  if (excluded.length) all.push({ none: excluded.map(file => ({ file })) });
  return { ...options, filters: { ...options?.filters, all } };
}

async function prepareQuery(term, mode) {
  let normalized = term?.trim().normalize('NFC').replace(/[“”]/g, '"') ?? '';
  if (!/[\p{L}\p{N}]/u.test(normalized)) return { term: null };
  if (mode.wholeWord && !/^".+"$/.test(normalized)) normalized = `"${normalized}"`;

  const identifier = /^(?:"(\w+)"|(\w+))$/.exec(normalized);
  if (!identifier) {
    // The English index can drop non-ASCII characters and match the remaining text.
    const unicodeTerms = (normalized.match(/[\p{L}\p{M}\p{N}_]+/gu) ?? [])
      .filter(word => /[^\x00-\x7f]/.test(word));
    return { term: normalized, unicodeTerms };
  }

  const [, quoted, bare] = identifier;
  const needle = (quoted ?? bare).toLowerCase();
  const { symbol } = await allFilters();
  if (Object.hasOwn(symbol ?? {}, needle)) {
    return { term: normalized, preferred: { symbol: needle } };
  }
  if (!bare || !bare.includes('_') || !/[a-z0-9]/i.test(bare)) return { term: normalized };

  const names = Object.keys(symbol ?? {}).filter(name => name.includes(needle));
  if (!names.length) return { term: `"${bare}"`, typo: mode.matchCase ? undefined : needle };
  const boundaries = names.filter(name => name.startsWith(needle) || name.endsWith(needle));
  return {
    // Search for the identifier component so Pagefind supplies hit positions and excerpts.
    // The symbol filter keeps partial matches relevant and the file search adds line trees.
    term: bare.split('_').sort((a, b) => b.length - a.length)[0],
    fragment: bare,
    match: anySymbol(names),
    preferred: anySymbol(boundaries.length ? boundaries : names),
  };
}

function editDistance(left, right) {
  const rows = [Array.from({ length: right.length + 1 }, (_, index) => index)];
  for (let i = 1; i <= left.length; i++) {
    const row = [i];
    for (let j = 1; j <= right.length; j++) {
      const cost = Number(left[i - 1] !== right[j - 1]);
      row[j] = Math.min(row[j - 1] + 1, rows[i - 1][j] + 1, rows[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && left[i - 1] === right[j - 2] && left[i - 2] === right[j - 1]) {
        row[j] = Math.min(row[j], rows[i - 2][j - 2] + 1);
      }
    }
    rows.push(row);
  }
  return rows.at(-1).at(-1);
}

async function similarSymbols(needle) {
  const parts = needle.split('_');
  if (parts.length < 2 || parts.some(part => part.length < 3)) return [];
  const { symbol } = await allFilters();
  // Require all but one component to match. The last component may be a prefix.
  return Object.keys(symbol ?? {}).flatMap(name => {
    const words = name.split('_');
    if (words.length < parts.length) return [];
    let edits = 0;
    let remainder = words.slice(parts.length).join('_').length;
    for (const [index, part] of parts.entries()) {
      const word = words[index];
      if (word === part) continue;
      if (index === parts.length - 1 && part.length >= 4 && word.startsWith(part)) {
        remainder += word.length - part.length;
        continue;
      }
      const limit = part.length >= 4 ? 2 : 1;
      if (edits || Math.abs(part.length - word.length) > limit) return [];
      edits = editDistance(part, word);
      if (edits > limit) return [];
    }
    return [{ name, edits, remainder }];
  }).sort((a, b) => a.edits - b.edits || a.remainder - b.remainder || a.name.localeCompare(b.name))
    .map(({ name }) => name);
}

async function rankSimilarResults(result, names) {
  const ranks = new Map(names.map((name, index) => [name, index]));
  const hits = await Promise.all(result.results.map(async hit => {
    const data = await hit.data();
    const rank = Math.min(...(data.filters.symbol ?? []).map(name => ranks.get(name) ?? Infinity));
    return { hit, rank, source: Number(data.filters.scope?.includes('source-line') ?? false) };
  }));
  result.results = hits.sort((a, b) => a.rank - b.rank || a.source - b.source).map(({ hit }) => hit);
}

function literalPattern(value, { matchCase, wholeWord }) {
  const escaped = escapeRegex(value).replace(/\s+/g, '\\s+');
  const pattern = wholeWord ? `(?<![\\p{L}\\p{M}\\p{N}_])${escaped}(?![\\p{L}\\p{M}\\p{N}_])` : escaped;
  return new RegExp(pattern, matchCase ? 'u' : 'iu');
}

function matchingText(data, patterns) {
  if (!patterns.every(pattern => pattern.test(data.content) || pattern.test(data.meta.title ?? ''))) return null;

  const words = data.content.split(/[^\S\uFEFF]+/);
  const anchors = data.anchors.filter(anchor => anchor.title || /^h\d$/i.test(anchor.element));
  const sections = [{ id: '', location: 0, title: data.meta.title }, ...anchors];
  const subResults = sections.flatMap((section, i) => {
    const text = words.slice(section.location, sections[i + 1]?.location).join(' ');
    const matches = patterns.flatMap(pattern => [...text.matchAll(new RegExp(pattern, pattern.flags + 'g'))]);
    if (!matches.length) return [];
    const match = matches.sort((a, b) => a.index - b.index)[0];
    const start = Math.max(0, match.index - 48);
    const end = match.index + match[0].length;
    const escape = value => value.replace(/[&<>]/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[character]);
    const excerpt = (start ? '…' : '') + escape(text.slice(start, match.index))
      + '<mark>' + escape(match[0]) + '</mark>' + escape(text.slice(end, end + 100))
      + (end + 100 < text.length ? '…' : '');
    return [{
      title: section.title || section.text,
      url: section.id && section.id !== '_top' ? `${data.url.split('#')[0]}#${encodeURIComponent(section.id)}` : data.url,
      locations: matches.map(hit => hit.index),
      excerpt,
    }];
  });
  return { ...data, excerpt: subResults[0]?.excerpt ?? data.excerpt, sub_results: subResults };
}

async function inspectHits(hits, inspect) {
  const accepted = [];
  // Pagefind loads fragments on demand. Bound concurrent fetches when checking the original text.
  for (let start = 0; start < hits.length; start += 16) {
    const batch = await Promise.all(hits.slice(start, start + 16).map(async hit => {
      const data = inspect(await hit.data());
      return data && { ...hit, data: async () => ({ ...data, sub_results: data.sub_results.map(entry => ({ ...entry })) }) };
    }));
    accepted.push(...batch.filter(Boolean));
  }
  return accepted;
}

function countKinds(results) {
  return Promise.all(results.map(hit => hit.data())).then(records => {
    const counts = {};
    for (const record of records) {
      for (const kind of record.filters.kind ?? []) counts[kind] = (counts[kind] ?? 0) + 1;
    }
    return counts;
  });
}

async function sourceTrees(files, lines, pattern) {
  const records = new Map();
  const fileHits = await inspectHits(files, data => {
    const branches = data.sub_results.filter(entry => pattern.test(entry.anchor?.text ?? entry.plain_excerpt));
    return branches.length ? { ...data, sub_results: branches } : null;
  });
  for (const hit of fileHits) {
    const data = await hit.data();
    records.set(data.url, data);
  }
  const lineHits = await inspectHits(lines, data => pattern.test(data.content) && data);
  for (const hit of lineHits) {
    const data = await hit.data();
    const [url] = data.url.split('#');
    const [, file, line] = /^(.*?) · (Line .+)$/.exec(data.meta.title);
    const root = records.get(url) ?? { ...data, url, meta: { ...data.meta, title: file }, sub_results: [] };
    root.sub_results.push({ url: data.url, title: line, excerpt: data.excerpt, locations: data.locations });
    records.set(url, root);
  }
  return [...records].map(([url, data]) => ({
    id: 'source:' + url,
    data: async () => ({
      ...data,
      sub_results: data.sub_results.map(branch => ({ ...branch })).sort((a, b) =>
        Number(a.url.split('#L')[1]) - Number(b.url.split('#L')[1])),
    }),
  }));
}

export async function search(term, options) {
  const mode = searchMode();
  options = await fileOptions(options, mode);
  const query = options ? await prepareQuery(term, mode) : { term: null };
  const opts = searchOptions(options, query.match);
  const { kind, ...otherFilters } = options?.filters ?? {};
  const [regular, preferred, withoutKind, files, lines] = await Promise.all([
    query.term ? pagefind.search(query.term, opts) : { results: [] },
    query.preferred && pagefind.search(null, searchOptions(options, query.preferred)),
    query.term && kind?.length && pagefind.search(query.term, searchOptions({ ...options, filters: otherFilters }, query.match)),
    query.fragment && !kind?.length && pagefind.search(query.term, searchOptions(options, { scope: 'source-file' })),
    query.fragment && pagefind.search(null, searchOptions(options, { all: [query.match, { scope: 'source-line' }] })),
  ]);
  let result = regular;
  let unfiltered = withoutKind;

  if (query.typo && !(unfiltered || result).results.length) {
    const names = await similarSymbols(query.typo);
    if (names.length) {
      const match = anySymbol(names);
      [result, unfiltered] = await Promise.all([
        pagefind.search(null, searchOptions(options, match)),
        kind?.length && pagefind.search(null, searchOptions({ ...options, filters: otherFilters }, match)),
      ]);
      await rankSimilarResults(result, names);
    }
  }

  if (preferred) {
    const order = new Map(preferred.results.map(({ id }, i) => [id, query.fragment ? 0 : i]));
    result.results.sort((a, b) => (order.get(a.id) ?? order.size) - (order.get(b.id) ?? order.size));
  }

  let counts = (unfiltered || result).filters?.kind;
  if (query.term && (mode.matchCase || mode.wholeWord || query.unicodeTerms?.length)) {
    const phrase = /^"(.+)"$/.exec(query.fragment ?? query.term);
    const parts = phrase ? [phrase[1]]
      : mode.matchCase ? (query.fragment ?? query.term).split(/\s+/) : query.unicodeTerms;
    const patterns = parts.map(value => literalPattern(value, { matchCase: mode.matchCase, wholeWord: Boolean(phrase) }));
    const check = hits => inspectHits(hits, data => {
      if (mode.matchCase || mode.wholeWord) return matchingText(data, patterns);
      const { content, meta } = data;
      return patterns.every(pattern => pattern.test(content.normalize('NFC')) || pattern.test(meta.title?.normalize('NFC') ?? '')) && data;
    });
    result.results = await check(result.results);
    counts = await countKinds(unfiltered ? await check(unfiltered.results) : result.results);
  }
  if (lines) {
    const pattern = literalPattern(query.fragment, mode);
    const lineIds = new Set(lines.results.map(hit => hit.id));
    const trees = await sourceTrees(files?.results ?? [], result.results.filter(hit => lineIds.has(hit.id)), pattern);
    result.results = result.results.filter(hit => !lineIds.has(hit.id));
    // Keep the most relevant declarations visible together with a source file on the first page.
    result.results.splice(3, 0, ...trees.slice(0, 1));
    result.results.push(...trees.slice(1));
  }

  const visible = visibleFilters(result.filters);
  const { kind: indexedKinds } = await filters();
  if (indexedKinds) {
    visible.kind = Object.fromEntries(Object.keys(indexedKinds).map(label => [label, counts?.[label] ?? 0]));
  }
  result.filters = visible;
  result.totalFilters = visibleFilters(result.totalFilters);
  return result;
}

export async function preload(term, options) {
  const mode = searchMode();
  options = await fileOptions(options, mode);
  if (!options) return;
  const query = await prepareQuery(term, mode);
  if (query.term) return pagefind.preload(query.term, searchOptions(options, query.match));
}
