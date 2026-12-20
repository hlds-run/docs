export const GOLD_SRC_FGD_LIMITS = Object.freeze({ chars: 512 * 1024, tokens: 100_000, classes: 768, inheritedKeys: 120_000, inheritedOptions: 250_000 });
const kindNames = new Map([
  ['baseclass', 'base'], ['solidclass', 'solid'], ['pointclass', 'point'],
  ['npcclass', 'npc'], ['keyframeclass', 'keyframe'], ['moveclass', 'move'], ['filterclass', 'filter'],
]);
const previewKeys = new Set(['studio', 'sprite', 'iconsprite']);
const delimiters = '@=():[],+';
const lower = value => String(value).toLowerCase();

function tokenize(text) {
  const tokens = [];
  let i = 0, line = 1;
  function add(value, kind) {
    if (tokens.length === GOLD_SRC_FGD_LIMITS.tokens) throw Error('FGD token limit exceeded.');
    tokens.push({ value, kind, line });
  }
  while (i < text.length) {
    const c = text[i];
    if (/\s|\uFEFF/u.test(c)) { if (c === '\n') line++; i++; continue; }
    if (text.startsWith('//', i)) {
      i = text.indexOf('\n', i + 2);
      if (i < 0) break;
      continue;
    }
    if (text.startsWith('/*', i)) {
      const end = text.indexOf('*/', i + 2);
      if (end < 0) throw Error('Unclosed FGD comment.');
      while (i < end + 2) { if (text[i] === '\n') line++; i++; }
      continue;
    }
    if (delimiters.includes(c)) { add(c, 'symbol'); i++; continue; }
    if (c === '"') {
      let value = '', done = false;
      i++;
      while (i < text.length) {
        const next = text[i++];
        if (next === '"') { done = true; break; }
        if (next === '\\' && ['"', '\\'].includes(text[i])) value += text[i++];
        else { value += next; if (next === '\n') line++; }
      }
      if (!done) throw Error('Unclosed FGD string near line ' + line + '.');
      add(value, 'string');
      continue;
    }
    const start = i++;
    while (i < text.length && !/\s/u.test(text[i]) && !delimiters.includes(text[i])
      && text[i] !== '"' && !text.startsWith('//', i) && !text.startsWith('/*', i)) i++;
    add(text.slice(start, i), 'word');
  }
  return tokens;
}

/** Parse untrusted GoldSrc FGD as data only. Includes are ignored; no I/O takes place. */
export function parseGoldSrcFgd(text) {
  if (typeof text !== 'string' || text.length > GOLD_SRC_FGD_LIMITS.chars) throw Error('FGD text is too large or invalid.');
  const tokens = tokenize(text);
  let i = 0;
  const raw = new Map(), rawBases = new Map(), warnings = new Set();
  const warn = msg => { if (warnings.size < 80) warnings.add(msg); };
  const at = value => tokens[i]?.kind === 'symbol' && tokens[i].value === value;
  const take = value => at(value) ? !!tokens[i++] : false;
  function data() {
    if (!tokens[i] || tokens[i].kind === 'symbol') return null;
    let value = tokens[i++].value;
    while (at('+') && tokens[i+1]?.kind === 'string') { i++; value += tokens[i++].value; }
    return value;
  }
  function attributes() {
    const result = [];
    for (let n = 0; n < 3 && take(':'); n++) result.push(data() ?? '');
    return result;
  }
  function parens() {
    const args = [];
    if (!take('(')) return args;
    let depth = 1;
    while (i < tokens.length && !at('@') && depth > 0) {
      if (take('(')) depth++;
      else if (take(')')) depth--;
      else {
        const token = tokens[i++];
        if (depth === 1 && token.kind !== 'symbol') args.push(token.value);
      }
    }
    return args;
  }
  function options() {
    const result = [];
    if (!take('[')) return result;
    while (i < tokens.length && !at(']') && !at('@')) {
      const value = data();
      if (value === null) { i++; continue; }
      const [label, rawDefault, description = ''] = attributes();
      if (label !== undefined) result.push({ value, label, defaultEnabled: rawDefault === '1', description });
      else warn('Skipped malformed FGD option near line ' + (tokens[i]?.line ?? '?') + '.');
    }
    take(']');
    return result;
  }
  function keys() {
    const result = new Map();
    if (!take('[')) return result;
    while (i < tokens.length && !at(']') && !at('@')) {
      let name = data();
      if (name === null) { i++; continue; }
      // Some FGD dialects additionally define input/output fields.
      let io = null;
      if (['input','output'].includes(lower(name)) && !at('(') && tokens[i]?.kind !== 'symbol') {
        io = lower(name);
        name = data();
      }
      if (!at('(')) continue;
      const type = lower(parens()[0] ?? '');
      const readOnly = lower(tokens[i]?.value) === 'readonly';
      if (readOnly) i++;
      const [displayName = name, defaultValue = null, description = ''] = attributes();
      const items = take('=') ? options() : [];
      const id = lower(name);
      const previous = result.get(id);
      const alternateTypes = previous ? [...new Set([previous.type, ...previous.alternateTypes])].filter(item => item !== type) : [];
      result.set(id, { name, type, displayName, defaultValue, description, options: items, alternateTypes, readOnly, io });
    }
    take(']');
    return result;
  }
  while (i < tokens.length) {
    if (!take('@')) { i++; continue; }
    const tag = lower(data() ?? '');
    if (tag === 'include') {
      warn('External FGD includes were ignored; no files or URLs were opened.');
      continue;
    }
    const kind = kindNames.get(tag);
    if (!kind) continue;
    const bases = [], preview = {};
    while (i < tokens.length && !at('=') && !at('@')) {
      const clause = lower(data() ?? '');
      if (!at('(')) { if (tokens[i]?.kind === 'symbol' && !at('=') && !at('@')) i++; continue; }
      const args = parens();
      if (clause === 'base') bases.push(...args);
      else if (previewKeys.has(clause)) preview[clause] = args[0] ?? null;
    }
    if (!take('=')) continue;
    const name = data();
    if (!name) continue;
    const [description = ''] = attributes();
    const id = lower(name);
    const definitions = kind === 'base' ? rawBases : raw;
    if (!definitions.has(id) && raw.size + rawBases.size === GOLD_SRC_FGD_LIMITS.classes) throw Error('FGD class limit exceeded.');
    definitions.set(id, { name, kind, description, bases, keys: keys(), preview });
  }
  const classes = new Map(), resolved = new Map(), path = new Set();
  let total = 0, inheritedOptions = 0;
  function mergeKey(target, id, key) {
    const old = target.get(id);
    if (old === key) return;
    if (old?.type === 'flags' && key.type === 'flags') {
      const options = new Map(old.options.map(option => [option.value, option]));
      for (const option of key.options) options.set(option.value, option);
      target.set(id, { ...key, options: Array.from(options.values()) });
    } else target.set(id, key);
  }
  function resolve(item) {
    if (resolved.has(item)) return resolved.get(item);
    if (path.has(item) || path.size >= 32) { warn('Skipped cyclic or deep FGD inheritance at ' + item.name + '.'); return null; }
    path.add(item);
    const fields = new Map(), preview = {};
    for (const base of item.bases) {
      const id = lower(base);
      const definition = rawBases.get(id) ?? raw.get(id);
      if (!definition) { warn('Unknown FGD base: ' + base + '.'); continue; }
      const inherited = resolve(definition);
      if (!inherited) continue;
      for (const [key, value] of inherited.keys) mergeKey(fields, key, value);
      Object.assign(preview, inherited.preview);
    }
    for (const [key, value] of item.keys) mergeKey(fields, key, value);
    Object.assign(preview, item.preview);
    path.delete(item);
    total += fields.size;
    for (const field of fields.values()) inheritedOptions += field.options.length;
    if (total > GOLD_SRC_FGD_LIMITS.inheritedKeys || inheritedOptions > GOLD_SRC_FGD_LIMITS.inheritedOptions) throw Error('FGD inherited metadata limit exceeded.');
    const result = { ...item, keys: fields, preview };
    resolved.set(item, result);
    return result;
  }
  for (const [id, base] of rawBases) if (!raw.has(id)) classes.set(id, resolve(base));
  for (const [id, item] of raw) classes.set(id, resolve(item));
  return { classes, warnings: [...warnings] };
}

export const REGAMEDLL_FGD_REVISION = '781a68ae1c6fb652cf4fbc894970b4fb4dde19f9';
export const REGAMEDLL_FGD_URL = 'https://raw.githubusercontent.com/rehlds/ReGameDLL_CS/' + REGAMEDLL_FGD_REVISION
  + '/regamedll/extra/Toolkit/GameDefinitionFile/regamedll-cs.fgd';

/** Fetch the one public, pinned catalog only. No BSP, local metadata or custom URL is sent. */
export async function fetchPinnedReGameDllFgd(signal, fetcher = fetch) {
  const request = AbortSignal.any([AbortSignal.timeout(8000), ...(signal ? [signal] : [])]);
  const response = await fetcher(REGAMEDLL_FGD_URL, {
    signal: request, mode: 'cors', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
  });
  const maxBytes = GOLD_SRC_FGD_LIMITS.chars;
  if (!response.ok || !response.body) throw Error('Could not read the upstream ReGameDLL definitions.');
  if (Number(response.headers.get('content-length')) > maxBytes) {
    await response.body.cancel();
    throw Error('Upstream FGD is too large.');
  }
  const reader = response.body.getReader(), chunks = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) throw Error('Upstream FGD is too large.');
      chunks.push(value);
    }
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return parseGoldSrcFgd(decodeGoldSrcFgd(bytes));
}

export function decodeGoldSrcFgd(bytes) {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch { return new TextDecoder('windows-1252').decode(bytes); }
}

export function goldSrcFgdMarkerSprite(entity, definition) {
  if (!definition || definition.kind === 'solid' || definition.kind === 'base') return null;
  const model = entity?.fields?.find(([key]) => lower(key) === 'model')?.[1];
  const candidate = (definition.preview.sprite === null ? model : definition.preview.sprite)
    || definition.preview.iconsprite || '';
  // Paths are hints for caller-approved local assets, never URLs or filesystem lookups.
  const path = String(candidate).replace(/\\/g, '/');
  if (path.length > 256 || !/^sprites\/(?:[A-Za-z0-9_() -]+\/)*[A-Za-z0-9_.() -]+\.spr$/i.test(path)) return null;
  if (path.split('/').some(part => part === '..' || part === '.')) return null;
  return path;
}
