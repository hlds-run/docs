// Conservative, dependency-free transformer for the stock AMXX 1.10 ABI.
// Sources: alliedmodders/amxmodx@edfa842 (amxmodx/amxmodx.cpp, format.cpp, CLang.cpp).
const formats = new Map([
  ['server_print', { slot: 0, target: 'LANG_SERVER' }],
  ['client_print', { slot: 2, target: 'LANG_PLAYER' }],
  ['show_hudmessage', { slot: 1, target: 'LANG_PLAYER' }],
]);
// Stock AMXX 1.10 meta_api.cpp dispatches these hooks after map activation
// for normal callers. A plugin (or bot) can still call one early, so the
// generated call retains the original format until registration succeeds.
const lifecycle = new Map([['plugin_cfg', 0], ['client_putinserver', 1]]);
const reserved = new Set([...formats.keys(), 'register_dictionary', 'plugin_init', 'LANG_SERVER', 'LANG_PLAYER']);
export const PAWN_DICTIONARY_MAX_BYTES = 256 * 1024;
const MAX_TOKENS = 24_000;
const MAX_DEPTH = 64;
const MAX_CALLS = 2_000;
const utf8 = new TextEncoder();
const openers = new Set(['(', '[', '{']);
const closes = { ')': '(', ']': '[', '}': '{' };

function scan(source) {
  const tokens = [];
  const stack = [];
  let pos = 0;
  let line = 1;
  let depth = 0;
  let includeEnd = -1;
  const macroNames = new Set();
  const fail = (message) => ({ problem: { line, message } });
  while (pos < source.length) {
    const start = pos;
    const ch = source[pos++];
    if (ch === '\n') { line++; continue; }
    if (/\s/u.test(ch)) continue;
    if (source.startsWith('//', start)) {
      while (pos < source.length && source[pos] !== '\n') pos++;
      continue;
    }
    if (source.startsWith('/*', start)) {
      const end = source.indexOf('*/', pos + 1);
      if (end < 0) return fail('Unclosed block comment.');
      while (pos < end + 2) if (source[pos++] === '\n') line++;
      continue;
    }
    if (ch === '#') {
      const end = source.indexOf('\n', pos);
      pos = end < 0 ? source.length : end;
      const directive = source.slice(start, pos).trim();
      if (/\\$/.test(directive)) return fail('Multiline preprocessor directives are not supported.');
      if (/^#\s*include\s+<amxmodx>(?:[ \t]*\/\/.*)?$/.test(directive)) {
        if (includeEnd >= 0 || tokens.length) return fail('Put the stock <amxmodx> include before any Pawn code.');
        includeEnd = end + 1;
      }
      else if (/^#\s*pragma\s+semicolon\s+[01](?:[ \t]*\/\/.*)?$/.test(directive)) { /* does not change call binding */ }
      else {
        const define = /^#\s*define\s+([A-Za-z_]\w*)[ \t]+(?:-?(?:\d+(?:\.\d+)?|0[xX][\dA-Fa-f]+)|"(?:\^[^\r\n]|[^"^\r\n])*")(?:[ \t]*\/\/.*)?$/.exec(directive);
        if (includeEnd < 0 || !define || reserved.has(define[1]) || define[1].startsWith('_')) return fail('Only the stock <amxmodx> include, simple constants, and #pragma semicolon are supported. This directive could change which function runs.');
        macroNames.add(define[1]);
      }
      continue;
    }
    let kind = 'symbol';
    if (ch === '"' || ch === "'") {
      kind = ch === '"' ? 'string' : 'character';
      let closed = false;
      while (pos < source.length) {
        const part = source[pos++];
        if (part === '\r' || part === '\n') break;
        if (part === ch) { closed = true; break; }
        if (part === '^') {
          if (pos >= source.length || /[\r\n]/.test(source[pos])) break;
          pos++;
        }
      }
      if (!closed) return fail('Unclosed or multiline literal.');
    } else if (/[A-Za-z_@]/.test(ch)) {
      kind = 'identifier';
      while (pos < source.length && /[\w@]/.test(source[pos])) pos++;
    }
    if (tokens.length === MAX_TOKENS) return fail('Source is too complex for this extractor.');
    const token = { kind, text: source.slice(start, pos), start, end: pos, line, depth, match: -1 };
    const index = tokens.push(token) - 1;
    if (kind !== 'symbol') continue;
    if (openers.has(ch)) {
      if (stack.length === MAX_DEPTH) return fail('Source nesting exceeds the extractor limit.');
      stack.push(index);
      if (ch === '{') depth++;
    } else if (Object.hasOwn(closes, ch)) {
      const begin = stack.pop();
      if (begin === undefined || tokens[begin].text !== closes[ch]) return fail('Unbalanced delimiters.');
      tokens[begin].match = index;
      token.match = begin;
      if (ch === '}') depth--;
    }
  }
  if (stack.length) return fail('Unbalanced delimiters.');
  return { tokens, includeEnd, macroNames };
}

function argumentsOf(tokens, open) {
  const end = tokens[open].match;
  const spans = [];
  let begin = open + 1;
  for (let i = begin; i < end; i++) {
    if (tokens[i].match > i) { i = tokens[i].match; continue; }
    if (tokens[i].text === ',') { spans.push([begin, i]); begin = i + 1; }
  }
  if (begin !== end || spans.length) spans.push([begin, end]);
  return spans;
}

function safeValue(raw, count) {
  if (!raw.trim() || raw !== raw.trim() || /["';=\\\[\]\u0000-\u001f\u007f]|\/\/|\/\*|\*(?:\/)/u.test(raw)) {
    return 'Literal is empty or contains whitespace or punctuation that can change in a dictionary.';
  }
  if (/\^(?![nt])/u.test(raw)) return 'Only ^n and ^t escapes are supported in extracted literals.';
  if (utf8.encode(raw).length > 500) return 'Dictionary value exceeds 500 UTF-8 bytes.';
  let consumed = 0;
  for (let i = 0; i < raw.length; i++) {
    if (raw[i] !== '%') continue;
    if (raw[i + 1] === '%') { i++; continue; }
    const match = /^%[-0]?\d{0,3}(?:\.\d{1,3})?[cdiuxXfs]/.exec(raw.slice(i));
    if (!match) return 'Already localized or unsupported format specifier.';
    consumed++;
    i += match[0].length - 1;
  }
  return count === consumed ? null : 'Format placeholders and supplied arguments do not match.';
}

function hash(value) {
  let result = 0x811c9dc5;
  for (const byte of utf8.encode(value)) result = Math.imul(result ^ byte, 0x01000193);
  return (result >>> 0).toString(16).toUpperCase().padStart(8, '0');
}

export function dictionaryFilename(sourceName = 'plugin.sma') {
  const stem = String(sourceName).replace(/\.sma$/i, '').toLowerCase().replace(/[^a-z0-9_-]+/g, '_').slice(0, 40);
  return 'dict_' + (stem.match(/[a-z0-9]/) ? stem : 'plugin') + '.txt';
}

export function extractPawnDictionary(source, { file = 'plugin.sma', language = 'en', includeOtherFunctions = false } = {}) {
  const filename = dictionaryFilename(file);
  const none = (line, message) => ({ source, dictionary: '', filename, entries: [], changes: 0, skipped: [{ line, message }] });
  if (!/^[a-z]{2}$/.test(language)) return none(0, 'Use a two-letter lowercase language code.');
  if (utf8.encode(source).length > PAWN_DICTIONARY_MAX_BYTES) return none(0, 'Source exceeds 256 KiB.');
  if (source.includes('\0') || /[\r](?!\n)/.test(source)) return none(0, 'Use UTF-8 text with LF or CRLF line endings.');
  if (/\\[\t ]*\r?$/m.test(source)) return none(0, 'Line continuations require manual review.');
  const { tokens, includeEnd, macroNames, problem } = scan(source);
  if (problem) return none(problem.line, problem.message);
  if (includeEnd < 0) return none(0, 'Add #include <amxmodx> to identify the stock AMX Mod X functions.');
  const candidates = [];
  const init = [];
  const callbacks = [];
  for (const [i, token] of tokens.entries()) {
    if (token.kind !== 'identifier') continue;
    if (token.text === '__LINE__') return none(token.line, 'This source uses __LINE__; inserting a registration would change its value.');
    if (lifecycle.has(token.text) && !macroNames.has(token.text) && token.depth === 0 &&
        tokens[i - 1]?.text === 'public' && tokens[i + 1]?.text === '(') {
      const close = tokens[i + 1].match;
      const body = tokens[close + 1];
      const count = lifecycle.get(token.text);
      if (body?.text === '{' && close === i + 2 + count &&
          (count === 0 || tokens[i + 2].kind === 'identifier')) {
        callbacks.push({ from: body.end, to: tokens[body.match].start });
      }
    }
    if (!reserved.has(token.text)) continue;
    if (token.text === 'register_dictionary') return none(token.line, 'This plugin already uses register_dictionary. Merge entries manually to avoid conflicts.');
    if (token.text === 'plugin_init') {
      if (token.depth !== 0 || tokens[i - 1]?.text !== 'public' || tokens[i + 1]?.text !== '(' || tokens[i + 2]?.text !== ')' || tokens[i + 3]?.text !== '{') continue;
      init.push({ brace: tokens[i + 3], end: tokens[tokens[i + 3].match].start });
    } else if (formats.has(token.text)) {
      if (token.depth === 0) return none(token.line, 'Could not prove that ' + token.text + ' resolves to the stock native.');
      if (tokens[i + 1]?.text === '(' && tokens[i - 1]?.text !== '.') candidates.push([i, token]);
    } else return none(token.line, 'Existing language target identifiers require manual review to avoid shadowing or rewriting localized code.');
  }
  if (init.length !== 1) return none(0, 'A single public plugin_init() body is required to register the dictionary.');
  if (candidates.length > MAX_CALLS) return none(0, 'This source has too many candidate calls.');
  const newline = source.includes('\r\n') ? '\r\n' : '\n';
  const skipped = [], edits = [], entries = [];
  const usedKeys = new Set(), byValue = new Map();
  const names = new Set(macroNames);
  for (const token of tokens) if (token.kind === 'identifier') names.add(token.text);
  const flagBase = 'g_PawnDictionaryReady';
  let ready = flagBase;
  for (let j = 2; names.has(ready); j++) ready = flagBase + '_' + j;
  let needsGuard = false;
  for (const [index, [i, token]] of candidates.entries()) {
    const guarded = token.start < init[0].brace.end || token.start >= init[0].end;
    if (guarded && !includeOtherFunctions && !callbacks.some(body => token.start >= body.from && token.start < body.to)) {
      skipped.push({ line: token.line, message: token.text + ': outside a recognized AMX Mod X callback; enable Include other functions to extract with an original-text fallback.' });
      continue;
    }
    const callEnd = tokens[tokens[i + 1].match].end;
    const nextCandidate = candidates[index + 1]?.[1];
    if (guarded && nextCandidate && nextCandidate.start < callEnd) {
      skipped.push({ line: token.line, message: token.text + ': contains another supported call; the outer call was left unchanged to avoid overlapping edits.' });
      continue;
    }
    const { slot, target } = formats.get(token.text);
    const args = argumentsOf(tokens, i + 1);
    const span = args[slot];
    const literal = span && span[1] === span[0] + 1 ? tokens[span[0]] : null;
    const raw = literal?.kind === 'string' ? literal.text.slice(1, -1) : null;
    const reason = raw === null ? 'Format is not a single literal string.' : args.some(([from, to]) => from === to) ? 'Missing argument.' : safeValue(raw, args.length - slot - 1);
    if (reason) { skipped.push({ line: token.line, message: token.text + ': ' + reason }); continue; }
    let key = byValue.get(raw);
    if (!key) {
      const prefix = filename.slice(5, -4).toUpperCase();
      const base = 'ML_' + prefix + '_' + hash(raw);
      key = base;
      for (let j = 2; usedKeys.has(key); j++) key = base + '_' + j;
      usedKeys.add(key);
      byValue.set(raw, key);
      entries.push({ key, value: raw, line: literal.line });
    }
    const replacement = '"%L", ' + target + ', "' + key + '"';
    if (guarded) {
      const originalCall = source.slice(token.start, callEnd);
      const localizedCall = source.slice(token.start, literal.start) + replacement + source.slice(literal.end, callEnd);
      // The parenthesized conditional evaluates only one native call, keeps
      // the original result, and works inside assignments and expressions.
      edits.push({ from: token.start, to: callEnd, value: '(' + ready + ' ? ' + localizedCall + ' : ' + originalCall + ')' });
      needsGuard = true;
    } else edits.push({ from: literal.start, to: literal.end, value: replacement });
  }
  const changes = edits.length;
  if (!changes) return { source, dictionary: '', filename, entries, changes, skipped };
  const insertion = init[0].brace.end;
  const next = source.slice(insertion);
  const indent = /^[^\S\r\n]*(?:\r?\n)([\t ]+)(?=\S)/.exec(next)?.[1] ?? '    ';
  const spaceAfter = /^[\t ]*(?:\r?\n)/.test(next) ? '' : newline + indent;
  const register = 'register_dictionary("' + filename + '")';
  // CLang returns 1 for a successful merge, -1 if already cached, and 0
  // on open/parse failure. Only the startup hook adds the registration.
  const registration = needsGuard ? ready + ' = (' + register + ' != 0)' : register;
  if (needsGuard) edits.push({ from: includeEnd, to: includeEnd, value: 'new bool:' + ready + ';' + newline + newline });
  edits.push({ from: insertion, to: insertion, value: newline + indent + registration + ';' + spaceAfter });
  edits.sort((a, b) => a.from - b.from);
  let rewritten = '';
  let cursor = 0;
  for (const edit of edits) {
    rewritten += source.slice(cursor, edit.from) + edit.value;
    cursor = edit.to;
  }
  rewritten += source.slice(cursor);
  const dictionary = '[' + language + ']' + newline + entries.map(({ key, value }) => key + ' = ' + value).join(newline) + newline;
  return { source: rewritten, dictionary, filename, entries, changes, skipped };
}
