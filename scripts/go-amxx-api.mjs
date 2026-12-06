import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseSource } from './pawn.mjs';

const namespace = 'plugins/include';
const autoTags = new Set([null, 'bool']);
const cellType = tag => tag === 'bool' ? 'bool' : tag === 'Float' ? 'float32' : 'int';

function goName(name) {
  return name.split('_').filter(Boolean).map(part => part[0].toUpperCase() + part.slice(1)).join('');
}

function features({ alias, returnTag, parameters }) {
  const result = new Set();
  if (alias) result.add('native-alias');
  if (!autoTags.has(returnTag)) result.add('tagged-result');
  for (const arg of parameters) {
    if (arg.variadic) result.add('variadic');
    if (arg.reference) result.add('by-reference');
    if (arg.dimensions.length) result.add('array-or-buffer');
    if (!autoTags.has(arg.tag)) result.add('tagged-parameter');
    if (arg.default !== null) result.add('pawn-default');
  }
  return [...result].sort();
}

// Only simple explicit/auto-incremented named enums are eligible. Anything
// with conditional members, a custom step or an expression stays unreviewed.
function plainEnumMembers(name, signature) {
  const match = /^enum\s+(\w+)\s*\{([^{}]*)\}\s*;?$/.exec(signature);
  if (!match || match[1] !== name) return null;
  let next = 0;
  const members = {};
  const raw = match[2].trim().replace(/,$/, '').split(',');
  for (const fragment of raw) {
    const member = /^([A-Za-z_]\w*)(?:\s*=\s*(-?(?:0|[1-9]\d*)))?$/.exec(fragment.trim());
    if (!member || Object.hasOwn(members, member[1])) return null;
    const value = member[2] === undefined ? next : Number(member[2]);
    if (!Number.isInteger(value) || value < -2147483648 || value > 2147483647) return null;
    Object.defineProperty(members, member[1], {value, enumerable: true});
    next = value + 1;
  }
  return members;
}

// A machine-readable declaration inventory is not a list of supported calls.
// Untagged results are raw cells. A policy and executable fixtures must prove
// direction, lifetime, native registration, callbacks and higher-level types.
export function buildApiInventory(includeSources, since) {
  const entries = [];
  const diagnostics = [];
  const enumDomains = new Map();
  const literalMacros = new Map();
  for (const [filename, source] of Object.entries(includeSources).sort(([a], [b]) => a < b ? -1 : a === b ? 0 : 1)) {
    const path = namespace + '/' + filename;
    const parsed = parseSource(source, path, 1, { includeCallableShape: true });
    const lines = source.split(/\r?\n/);
    for (const line of lines) {
      // Only a single literal object-like definition can supply a selector.
      // Duplicate, redefined, or undefined names are ambiguous.
      const definition = /^\s*#\s*(define|undef)\s+([A-Za-z_]\w*)(.*)$/.exec(line);
      if (!definition) continue;
      const [, directive, name, body] = definition;
      const id = filename + ':' + name;
      const literal = /^\s+(-?(?:0|[1-9]\d*))\s*(?:\/\/.*)?$/.exec(body);
      const value = literal ? Number(literal[1]) : null;
      literalMacros.set(id, directive === 'define' && !literalMacros.has(id)
        && Number.isInteger(value) && value >= -2147483648 && value <= 2147483647 ? value : null);
    }
    // Keep diagnostics for missed prototypes, not unrelated stocks/enums.
    diagnostics.push(...parsed.diagnostics.filter(d => {
      const line = Number(d.slice(path.length + 1).split(':', 1)[0]);
      return /^\s*(native|forward)\b/.test(lines[line - 1] ?? '');
    }));
    for (const entry of parsed.records) {
      if (entry.kind === 'enum' && entry.name) {
        const id = filename + ':' + entry.name;
        enumDomains.set(id, enumDomains.has(id) ? null : plainEnumMembers(entry.name, entry.signature));
      }
      if (!entry.callable) continue;
      const traits = features(entry.callable);
      const automatic = entry.kind === 'native' && traits.every(t => t === 'pawn-default');
      entries.push({
        id: entry.kind + ':' + filename + ':' + entry.name,
        kind: entry.kind,
        pawnName: entry.name,
        suggestedGoName: goName(entry.name),
        source: entry.location,
        signature: entry.signature,
        ...entry.callable,
        traits,
        candidate: automatic ? 'scalar-native' : entry.kind === 'forward' ? 'forward-policy' : 'adapter-required',
      });
    }
  }
  const names = new Map();
  for (const entry of entries) {
    const group = names.get(entry.suggestedGoName) ?? new Set();
    group.add(entry.pawnName);
    names.set(entry.suggestedGoName, group);
  }
  const ids = new Map();
  for (const entry of entries) ids.set(entry.id, (ids.get(entry.id) ?? 0) + 1);
  for (const entry of entries) {
    if (!/^[A-Za-z][A-Za-z0-9]*$/.test(entry.suggestedGoName) || names.get(entry.suggestedGoName).size > 1 || ids.get(entry.id) > 1) {
      entry.candidate = 'name-or-variant-review';
    }
  }
  return { schemaVersion: 1, sdk: since, entries, diagnostics, enumDomains: Object.fromEntries(enumDomains), literalMacros: Object.fromEntries(literalMacros) };
}

export function readApiInventory(sdkDirectory) {
  const manifest = JSON.parse(readFileSync(join(sdkDirectory, 'manifest.json'), 'utf8'));
  const root = join(sdkDirectory, 'upstream', namespace);
  const input = Object.fromEntries(readdirSync(root).filter(name => name.endsWith('.inc')).sort().map(name =>
    [name, readFileSync(join(root, name), 'utf8')]));
  if (!Object.keys(input).length) throw new Error('No pinned AMXX .inc files: initialize the AMXX SDK submodule.');
  return buildApiInventory(input, { version: manifest.version, revision: manifest.revision, repository: manifest.repository });
}

function bindingShape(entry, kind, group, enumDomains = {}, literalMacros = {}) {
  const traits = entry?.traits ?? [];
  const params = entry?.parameters ?? [];
  const isCStringInput = p => p.const && p.tag === null && !p.reference && !p.variadic
    && p.dimensions.length === 1 && p.dimensions[0] === '';
  const cString = kind === 'native' && group.adapter === 'cstring-in';
  const cStringEligible = entry?.candidate === 'adapter-required'
    && params.length <= 8 && params.some(isCStringInput) && autoTags.has(entry.returnTag)
    && params.every(p => (!p.reference && !p.variadic)
      && (p.default === null || group.defaults === 'explicit')
      && (p.dimensions.length === 0 ? autoTags.has(p.tag) : isCStringInput(p)))
    && traits.every(trait => trait === 'array-or-buffer'
      || (trait === 'pawn-default' && group.defaults === 'explicit'));
  const cStringOut = kind === 'native' && group.adapter === 'cstring-out';
  const cleanCell = p => p && p.tag === null && !p.reference && !p.variadic && p.default === null;
  const buffer = params.at(-2);
  const capacity = params.at(-1);
  const inputCells = params.slice(0, -2);
  const cStringOutEligible = entry?.candidate === 'adapter-required'
    && traits.length === 1 && traits[0] === 'array-or-buffer'
    && entry.returnTag === null && params.length >= 2 && params.length <= 8 && group.result === 'written-byte-count'
    && cleanCell(buffer) && !buffer.const && buffer.dimensions.length === 1 && buffer.dimensions[0] === ''
    && cleanCell(capacity) && !capacity.dimensions.length
    && inputCells.every(p => cleanCell(p) && (!p.dimensions.length || isCStringInput(p)));
  const forwardPrefix = kind === 'forward' && group.adapter === 'scalar-prefix';
  const visibleParams = forwardPrefix ? params.slice(0, group.keep) : params;
  const forwardPrefixEligible = entry?.candidate === 'forward-policy' && !entry.alias
    && Number.isInteger(group.keep) && group.keep > 0 && group.keep < params.length && group.keep <= 8
    && !params.some(p => p.variadic)
    && visibleParams.every(p => autoTags.has(p.tag) && !p.reference && p.default === null && !p.dimensions.length);
  const forwardCString = kind === 'forward' && group.adapter === 'cstring-forward';
  const forwardCStringEligible = entry?.candidate === 'forward-policy' && !entry.alias
    && params.length <= 8 && params.some(isCStringInput) && entry.returnTag === null
    && params.every(p => (!p.reference && !p.variadic && p.default === null)
      && (p.dimensions.length === 0 ? autoTags.has(p.tag) : isCStringInput(p)));
  // A Float tag is transportable as a 32-bit cell, but is not an int.
  // Never apply this adapter to by-ref, arrays, defaults not called out
  // explicitly, custom tags or aliased declarations.
  const float32 = kind === 'native' && group.adapter === 'float32';
  const isFloatCell = tag => tag === 'Float' || autoTags.has(tag);
  const enumSelector = kind === 'native' && group.adapter === 'float32-enum';
  const selectorTag = typeof group.enum === 'string' ? group.enum.split(':').at(-1) : null;
  const selectorDomain = selectorTag && !isFloatCell(selectorTag) && Object.hasOwn(enumDomains, group.enum) ? enumDomains[group.enum] : null;
  // Pawn may accept both a reviewed enum tag and the untagged cell.
  // Admit only this exact union, with opt-in, and keep the enum's value check.
  const isSelectorTag = tag => tag === selectorTag || (group.allowUntaggedSelector === true
    && typeof tag === 'string' && tag.replace(/\s/g, '') === '{' + selectorTag + ',_}');
  const selectorParams = params.map((p, index) => isSelectorTag(p.tag) ? index : -1).filter(index => index >= 0);
  const selectorIndex = selectorParams[0];
  const enumSelectorEligible = entry?.candidate === 'adapter-required'
    && !entry.alias && params.length <= 8 && isFloatCell(entry.returnTag)
    && params.some(p => p.tag === 'Float') && selectorParams.length === 1 && selectorDomain
    && entry.id.split(':')[1] === group.enum.split(':')[0]
    && group.defaults === 'explicit'
    && (params[selectorIndex].default === null || Object.hasOwn(selectorDomain, params[selectorIndex].default))
    && params.every(p => !p.reference && !p.variadic && !p.dimensions.length && (isFloatCell(p.tag) || isSelectorTag(p.tag)));
  const float32Eligible = entry?.candidate === 'adapter-required'
    && !entry.alias && params.length <= 8 && isFloatCell(entry.returnTag)
    && (entry.returnTag === 'Float' || params.some(p => p.tag === 'Float'))
    && params.every(p => !p.reference && !p.variadic && (p.dimensions.length ? isCStringInput(p) : isFloatCell(p.tag))
      && (p.default === null || group.defaults === 'explicit'));
  // The compiler only passes the address of an owned int local. Shape is
  // not proof that the native writes synchronously or leaves it unchanged
  // on failure: require a reviewed fixture and an explicit lifetime policy.
  const intRefs = kind === 'native' && group.adapter === 'int-refs';
  const intRefsEligible = entry?.candidate === 'adapter-required'
    && !entry.alias && params.length <= 8 && group.borrow === 'call-only-out'
    && (group.result === undefined || group.result === 'bool') && entry.returnTag === null
    && traits.length === 1 && traits[0] === 'by-reference'
    && params.every(p => p.tag === null && !p.variadic && p.default === null
      && !p.dimensions.length && (!p.reference || !p.const));
  // Some read-only text natives report a byte offset through a single
  // synchronous Pawn ref. The caller must pass the optional ref explicitly.
  const textOffsetOut = kind === 'native' && group.adapter === 'text-offset-out';
  const textOffsetOutEligible = entry?.candidate === 'adapter-required'
    && !entry.alias && params.length >= 2 && params.length <= 8 && group.borrow === 'call-only-out'
    && group.defaults === 'explicit' && group.result === undefined
    && (entry.returnTag === null || entry.returnTag === 'Float') && isCStringInput(params[0])
    && params.filter(p => p.reference).length === 1
    && params.slice(1).every(p => p.tag === null && !p.variadic && !p.dimensions.length
      && (p.reference ? !p.const && p.default === '0' : true));
  const floatVectorIn = kind === 'native' && group.adapter === 'float-vector-in';
  const floatVectorInEligible = entry?.candidate === 'adapter-required'
    && !entry.alias && group.borrow === 'call-only-in' && group.result === undefined
    && entry.returnTag === 'Float' && params.length > 0 && params.length <= 8
    && params.every(p => p.const && p.tag === 'Float' && !p.reference && !p.variadic && p.default === null
      && p.dimensions.length === 1 && p.dimensions[0] === '3');
  const floatVectorOut = kind === 'native' && group.adapter === 'float-vector-out';
  const selectorMacros = group.selectorMacros;
  const outputSelector = Array.isArray(selectorMacros) && selectorMacros.length > 0
    && new Set(selectorMacros).size === selectorMacros.length
    && selectorMacros.every(id => typeof id === 'string' && id.startsWith(entry?.id.split(':')[1] + ':') && Number.isInteger(literalMacros[id]))
    ? { index: 1, values: selectorMacros.map(id => literalMacros[id]) } : null;
  const isFloatVector = p => p && p.tag === 'Float' && !p.reference && !p.variadic && p.default === null
    && p.dimensions.length === 1 && p.dimensions[0] === '3';
  const floatVectorOutEligible = entry?.candidate === 'adapter-required'
    && !entry.alias && group.borrow === 'call-only-in-out' && group.result === 'bool'
    && entry.returnTag === null && isFloatVector(params[0]) && params[0].const
    && isFloatVector(params.at(-1)) && !params.at(-1).const
    && (params.length === 2 ? selectorMacros === undefined
      : params.length === 3 && outputSelector && cleanCell(params[1]) && !params[1].dimensions.length);
  const fixedArrayOut = kind === 'native' && group.adapter === 'fixed-int-array-out';
  const fixedArrayIndex = group.array?.index;
  const fixedArrayCells = group.array?.cells;
  const fixedArrayOutEligible = entry?.candidate === 'adapter-required'
    && !entry.alias && params.length <= 8 && group.borrow === 'call-only-out'
    && entry.returnTag === null && (group.result === undefined || group.result === 'bool')
    && Number.isInteger(fixedArrayIndex) && fixedArrayIndex >= 0 && fixedArrayIndex < params.length
    && Number.isInteger(fixedArrayCells) && fixedArrayCells > 0 && fixedArrayCells <= 32
    && typeof group.array?.dimension === 'string' && group.array.dimension.length > 0
    && (!/^\d+$/.test(group.array.dimension) || Number(group.array.dimension) === fixedArrayCells)
    && params.every((p, index) => {
      if (p.variadic || p.tag !== null || (p.default !== null && group.defaults !== 'explicit')) return false;
      if (index === fixedArrayIndex)
        return !p.reference && !p.const && p.default === null
          && p.dimensions.length === 1 && p.dimensions[0] === group.array.dimension;
      if (p.reference) return !p.const && !p.dimensions.length && p.default === null;
      return !p.dimensions.length || isCStringInput(p);
    });
  const cvarHandleFind = kind === 'native' && group.adapter === 'cvar-handle-find';
  const cvarHandleRead = kind === 'native' && group.adapter === 'cvar-handle-read';
  const cvarHandlePolicy = !entry?.alias && group.lifetime === 'server-owned' && params.length === 1
    && entry?.id.split(':')[1] === 'cvars.inc' && group.result === undefined;
  const cvarHandleFindEligible = cvarHandlePolicy && entry?.returnTag === null
    && entry.pawnName === 'get_cvar_pointer' && isCStringInput(params[0]) && params[0].default === null;
  const cvarHandleReadEligible = cvarHandlePolicy && isFloatCell(entry?.returnTag)
    && entry.pawnName.startsWith('get_pcvar_') && params[0].name === 'pcvar'
    && cleanCell(params[0]) && !params[0].dimensions.length;
  const cvarHandleText = kind === 'native' && group.adapter === 'cvar-handle-text';
  const cvarHandleSet = kind === 'native' && group.adapter === 'cvar-handle-set';
  const cvarAccessBase = !entry?.alias && group.lifetime === 'server-owned' && entry?.returnTag === null
    && entry?.id.split(':')[1] === 'cvars.inc' && cleanCell(params[0]) && !params[0].dimensions.length && params[0].name === 'pcvar';
  const cvarHandleTextEligible = cvarAccessBase && params.length === 3 && group.result === 'written-byte-count'
    && entry.pawnName === 'get_pcvar_string'
    && cleanCell(buffer) && !buffer.const && buffer.dimensions.length === 1 && buffer.dimensions[0] === ''
    && cleanCell(capacity) && !capacity.dimensions.length;
  const cvarHandleSetEligible = cvarAccessBase && params.length === 2 && group.result === 'bool'
    && /^set_pcvar_(?:bool|num|float|string)$/.test(entry.pawnName)
    && (isCStringInput(params[1]) || (isFloatCell(params[1].tag) && !params[1].dimensions.length
      && !params[1].reference && !params[1].variadic))
    && params[1].default === null;
  const cvarHandleBounds = kind === 'native' && group.adapter === 'cvar-handle-bounds';
  const boundsGet = entry?.pawnName === 'get_pcvar_bounds';
  const boundsSet = entry?.pawnName === 'set_pcvar_bounds';
  const boundsEligible = !entry?.alias && entry?.id.split(':')[1] === 'cvars.inc'
    && group.enum === 'cvars.inc:CvarBounds' && selectorDomain && selectorIndex === 1 && selectorParams.length === 1
    && group.lifetime === 'server-owned' && group.borrow === 'call-only-out' && group.result === 'bool'
    && cleanCell(params[0]) && !params[0].dimensions.length && params[0].name === 'pcvar'
    && !params[1].reference && !params[1].variadic && !params[1].dimensions.length && params[1].default === null
    && ((boundsGet && entry.returnTag === 'bool' && params.length === 3 && params[2].tag === 'Float'
      && params[2].reference && !params[2].const && !params[2].variadic && !params[2].dimensions.length && params[2].default === null)
      || (boundsSet && entry.returnTag === null && group.defaults === 'explicit' && params.length === 4
        && params[2].tag === 'bool' && params[2].default === null && params[3].tag === 'Float'
        && [params[2], params[3]].every(p => !p.reference && !p.variadic && !p.dimensions.length)));
  const scalarEligible = group.adapter === undefined
    && entry?.candidate === (kind === 'native' ? 'scalar-native' : 'forward-policy')
    && params.length <= 8 && (kind === 'native' || entry.returnTag === null)
    && traits.every(trait => kind === 'native' && trait === 'pawn-default' && group.defaults === 'explicit');
  const eligible = Boolean(entry && entry.kind === kind
    && (cString ? cStringEligible : cStringOut ? cStringOutEligible : forwardPrefix ? forwardPrefixEligible : forwardCString ? forwardCStringEligible : float32 ? float32Eligible : enumSelector ? enumSelectorEligible : intRefs ? intRefsEligible : textOffsetOut ? textOffsetOutEligible : floatVectorIn ? floatVectorInEligible : floatVectorOut ? floatVectorOutEligible : fixedArrayOut ? fixedArrayOutEligible : cvarHandleFind ? cvarHandleFindEligible : cvarHandleRead ? cvarHandleReadEligible : cvarHandleText ? cvarHandleTextEligible : cvarHandleSet ? cvarHandleSetEligible : cvarHandleBounds ? boundsEligible : scalarEligible));
  return { eligible, cStringOut, forwardCString, forwardPrefix, float32, intRefs, textOffsetOut, floatVectorIn, floatVectorOut, fixedArrayOut, cvarHandleFind, cvarHandleRead, cvarHandleText, cvarHandleSet, cvarHandleBounds, enumSelector: floatVectorOut && floatVectorOutEligible ? outputSelector : ((enumSelector && enumSelectorEligible) || (cvarHandleBounds && boundsEligible)) ? { index: selectorIndex, values: Object.values(selectorDomain) } : null, pawnArity: params.length,
    parameters: eligible ? (floatVectorOut ? (params.length === 2 ? ['float32-vector-in', 'float32-vector-out'] : ['float32-vector-in', 'enum-selector', 'float32-vector-out']) : floatVectorIn ? params.map(() => 'float32-vector-in') : (cStringOut || cvarHandleText ? inputCells : visibleParams).map((p, index) => cvarHandleRead || ((cvarHandleText || cvarHandleSet || cvarHandleBounds) && index === 0) ? 'cvar-handle' : cvarHandleFind ? 'cstring-in' : (enumSelector || cvarHandleBounds) && index === selectorIndex ? 'enum-selector' : fixedArrayOut && index === fixedArrayIndex ? 'int-array-out:' + fixedArrayCells
      : cvarHandleBounds && p.reference ? 'float32-out' : (intRefs || textOffsetOut || fixedArrayOut) && p.reference ? 'int-out' : isCStringInput(p) && (cString || cStringOut || forwardCString || float32 || textOffsetOut || fixedArrayOut || cvarHandleSet)
      ? (forwardCString ? 'string' : 'cstring-in') : cellType(p.tag))) : [] };
}

// Generate the executable ABI descriptors only for declarations adopted by a
// reviewed policy. No checked-in copies of signatures or arities are needed.
export function generateScalarBindings(inventory, { nativeGroups = [], forwardGroups = [] }) {
  const claimed = new Set();
  const byId = new Map(inventory.entries.map(entry => [entry.id, entry]));
  function select(kind, groups) {
    return groups.flatMap(group => {
      if (!group.fixture || !Array.isArray(group.symbols) || !group.symbols.length) throw new Error('ABI groups need a fixture and symbols');
      for (const id of Object.keys(group.goNames ?? {})) {
        if (!group.symbols.includes(id)) throw new Error('Go name override has no symbol: ' + id);
      }
      return group.symbols.map(id => {
        const entry = byId.get(kind + ':' + id);
        const { eligible, parameters, pawnArity, cStringOut, forwardCString, forwardPrefix, float32, intRefs, textOffsetOut, floatVectorIn, floatVectorOut, fixedArrayOut, enumSelector, cvarHandleFind, cvarHandleRead, cvarHandleText, cvarHandleSet, cvarHandleBounds } = bindingShape(entry, kind, group, inventory.enumDomains, inventory.literalMacros);
        if (!eligible) {
          throw new Error('Not an unambiguous scalar ' + kind + ': ' + id);
        }
        const go = Object.hasOwn(group.goNames ?? {}, id) ? group.goNames[id] : entry.suggestedGoName;
        if (typeof go !== 'string' || !/^[A-Z][A-Za-z0-9]*$/.test(go)) throw new Error('Invalid Go binding name: ' + id);
        if (claimed.has(go)) throw new Error('Duplicate Go binding: ' + go);
        claimed.add(go);
        const spec = { name: entry.pawnName, parameters, fixture: group.fixture };
        if (cStringOut || cvarHandleText) {
          spec.result = 'string';
          spec.adapter = cvarHandleText ? 'cvar-handle-text' : 'cstring-out';
        }
        else if (kind === 'native') {
          if (group.result !== undefined && group.result !== 'bool') throw new Error('Unsupported native result policy: ' + id);
          if (float32 && group.result !== undefined && entry.returnTag !== null) throw new Error('Cannot override a tagged float32 ABI result: ' + id);
          spec.result = cvarHandleFind ? 'cvar-handle' : group.result ?? cellType(entry.returnTag);
          if (float32) spec.adapter = 'float32';
          if (intRefs) spec.adapter = 'int-refs';
          if (textOffsetOut) spec.adapter = 'text-offset-out';
          if (floatVectorIn) spec.adapter = 'float-vector-in';
          if (floatVectorOut) spec.adapter = 'float-vector-out';
          if (fixedArrayOut) spec.adapter = 'fixed-int-array-out';
          if (cvarHandleFind || cvarHandleRead || cvarHandleSet) spec.adapter = group.adapter;
          if (enumSelector) { spec.adapter = cvarHandleBounds ? 'cvar-handle-bounds' : floatVectorOut ? 'float-vector-out' : 'float32-enum'; spec.enumSelector = enumSelector; }
        }
        else {
          // Most untagged Pawn forwards do not promise a meaningful result.
          // Return-valued engine dispatch needs its own explicit policy.
          if (group.result !== 'ignored' || entry.returnTag !== null) throw new Error('Explicit forward result policy required: ' + id);
          spec.result = 'ignored';
          if (forwardPrefix) spec.pawnArity = pawnArity;
          if (forwardCString) spec.adapter = 'cstring-forward';
        }
        return [go, spec];
      });
    });
  }
  return { natives: Object.fromEntries(select('native', nativeGroups)), forwards: Object.fromEntries(select('forward', forwardGroups)) };
}

export function inventorySummary({ entries, diagnostics }) {
  const totals = {};
  for (const { kind, candidate } of entries) {
    totals[kind] = (totals[kind] ?? 0) + 1;
    totals[candidate] = (totals[candidate] ?? 0) + 1;
  }
  return { ...totals, parserDiagnostics: diagnostics.length };
}

// Track generated policy admission, not runtime conformance (nor full
// Go compatibility). Legacy manually lowered calls are not counted here.
export function bindingCoverage(inventory, policy) {
  const descriptor = generateScalarBindings(inventory, policy);
  const byID = new Map(inventory.entries.map(row => [row.id, row]));
  const configured = new Map();
  for (const [kind, groups, bindings] of [
    ['native', policy.nativeGroups ?? [], descriptor.natives],
    ['forward', policy.forwardGroups ?? [], descriptor.forwards],
  ]) {
    for (const group of groups) {
      for (const symbol of group.symbols) {
        const id = kind + ':' + symbol;
        const row = byID.get(id);
        const go = Object.hasOwn(group.goNames ?? {}, symbol) ? group.goNames[symbol] : row.suggestedGoName;
        configured.set(id, { go, adapter: group.adapter ?? 'scalar', fixture: bindings[go].fixture });
      }
    }
  }
  const counts = { native: { declarations: 0, inPolicy: 0 }, forward: { declarations: 0, inPolicy: 0 } };
  const unconfiguredByShape = {};
  const configuredByAdapter = {};
  const rows = inventory.entries.map(row => {
    counts[row.kind].declarations++;
    const binding = configured.get(row.id);
    if (binding) {
      counts[row.kind].inPolicy++;
      const family = row.kind + ':' + binding.adapter;
      configuredByAdapter[family] = (configuredByAdapter[family] ?? 0) + 1;
    } else {
      const family = row.kind + ':' + row.candidate;
      unconfiguredByShape[family] = (unconfiguredByShape[family] ?? 0) + 1;
    }
    return { id: row.id, candidate: row.candidate, ...(binding ?? {}),
      status: binding ? 'in-generated-policy' : 'outside-generated-policy' };
  });
  return { schemaVersion: 1, sdk: inventory.sdk, counts, configuredByAdapter, unconfiguredByShape, rows };
}

// Suggest by shape only. Never produce an admission policy or infer
// ownership, module availability, side effects, or semantic return values.
export function bindingBacklog(inventory, policy) {
  const coverage = bindingCoverage(inventory, policy);
  const review = [];
  const needsAdapter = [];
  const groups = {};
  const profiles = {
    native: [
      ['scalar', { defaults: 'explicit' }],
      ['cstring-in', { adapter: 'cstring-in', defaults: 'explicit' }],
      ['cstring-out', { adapter: 'cstring-out', result: 'written-byte-count' }],
      ['float32', { adapter: 'float32', defaults: 'explicit' }],
      ['int-refs', { adapter: 'int-refs', borrow: 'call-only-out' }],
    ],
    forward: [
      ['scalar', { result: 'ignored' }],
      ['cstring-forward', { adapter: 'cstring-forward', result: 'ignored' }],
    ],
  };
  const admitted = new Set(coverage.rows.filter(row => row.status === 'in-generated-policy').map(row => row.id));
  for (const entry of inventory.entries) {
    if (admitted.has(entry.id)) continue;
    const hint = profiles[entry.kind].find(([, profile]) => bindingShape(entry, entry.kind, profile).eligible);
    const row = { id: entry.id, goName: entry.suggestedGoName, source: entry.source,
      signature: entry.signature, traits: entry.traits };
    if (hint) {
      const [adapter] = hint;
      const defaultPolicy = entry.traits.includes('pawn-default') ? 'explicit-arguments' : 'none';
      const family = entry.kind + ':' + adapter;
      groups[family] = (groups[family] ?? 0) + 1;
      review.push({ ...row, family, defaultPolicy });
    } else {
      const family = entry.kind + ':' + (entry.candidate === 'name-or-variant-review' ? 'name-or-variant-review'
        : entry.traits.length ? entry.traits.join('+') : 'arity-review');
      groups[family] = (groups[family] ?? 0) + 1;
      needsAdapter.push({ ...row, family });
    }
  }
  return { schemaVersion: 1, sdk: coverage.sdk, groups: Object.fromEntries(Object.entries(groups).sort(([a], [b]) => a < b ? -1 : a === b ? 0 : 1)),
    shapeMatchesNeedingSemanticReview: review, noExistingFullAdapter: needsAdapter };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const directory = process.argv.slice(2).find(arg => !arg.startsWith('--')) ?? 'sdk/amxx/1.10.0.5490';
  const inventory = readApiInventory(directory);
  const policyFile = process.argv.find(arg => arg.startsWith('--bindings='))?.slice('--bindings='.length);
  const coverage = process.argv.includes('--coverage');
  const backlog = process.argv.includes('--backlog');
  if ((coverage || backlog) && !policyFile) throw new Error('--coverage and --backlog require --bindings=path/to/policy.json');
  const policy = policyFile ? JSON.parse(readFileSync(policyFile, 'utf8')) : undefined;
  const output = backlog ? bindingBacklog(inventory, policy) : coverage ? bindingCoverage(inventory, policy)
    : policy ? generateScalarBindings(inventory, policy)
      : process.argv.includes('--summary') ? inventorySummary(inventory) : inventory;
  console.log(JSON.stringify(output, null, 2));
  if (inventory.diagnostics.length) process.exitCode = 1;
}
