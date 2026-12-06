import { goAmxxBindings as publishedBindings } from '../src/lib/go-amxx-generated-bindings.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { bindingBacklog, bindingCoverage, buildApiInventory, generateScalarBindings, inventorySummary, readApiInventory } from './go-amxx-api.mjs';

const sdk = process.env.GO_AMXX_SDK_DIR ?? 'sdk/amxx/1.10.0.5490';

test('carries signature provenance without treating Pawn ABI guesses as verified', () => {
  const x = buildApiInventory({ 'demo.inc': `
native bool:matches(value, bool:ignorecase = false);
native Fx:complex(&Float:out, const input[3], output[], const format[] = "a,b", any:...);
native legacy() = replacement;
forward event(const message[], &reason);
stock helper() { return 1; }
` }, { version: 'test-pinned' });
  assert.deepEqual(x.diagnostics, []);
  assert.equal(x.entries.length, 4);
  const [scalar, complex, legacy, event] = x.entries;
  assert.equal(scalar.returnTag, 'bool');
  assert.equal(scalar.parameters[1].default, 'false');
  assert.equal(scalar.source.line, 2);
  assert.equal(scalar.candidate, 'scalar-native');
  assert.equal(complex.returnTag, 'Fx');
  assert.deepEqual(complex.traits, ['array-or-buffer', 'by-reference', 'pawn-default',
    'tagged-parameter', 'tagged-result', 'variadic']);
  assert.equal(complex.parameters[0].reference, true);
  assert.equal(complex.parameters[1].const, true);
  assert.deepEqual(complex.parameters[1].dimensions, ['3']);
  assert.equal(complex.parameters[3].default, '"a,b"');
  assert.equal(legacy.alias, 'replacement');
  assert.equal(event.candidate, 'forward-policy');
});

test('flags name collisions, guarded variants and unsupported declarations', () => {
  const x = buildApiInventory({ 'demo.inc': `
native get_item();
native GetItem();
#if X
forward chosen();
#else
forward chosen(player);
#endif
native broken(@unsupported);
` }, {});
  assert.equal(x.entries.length, 4);
  assert.ok(x.entries.every(e => e.candidate === 'name-or-variant-review'));
  assert.equal(x.diagnostics.length, 1);
  assert.match(x.diagnostics[0], /demo.inc:9: unsupported parameter/);
});

test('inventories the pinned AMXX SDK and checks against an independent declaration census', () => {
  const x = readApiInventory(sdk);
  const root = join(sdk, 'upstream', 'plugins', 'include');
  const expected = [];
  for (const file of readdirSync(root).filter(name => name.endsWith('.inc')).sort()) {
    const source = readFileSync(join(root, file), 'utf8');
    // Count declarations independently of the docs parser and their type grammar.
    const normalized = source.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*|"(?:(?:\^.)|[^"\r\n])*"/g,
      text => text.replace(/[^\r\n]/g, ' '));
    for (const [i, line] of normalized.split('\n').entries()) {
      const match = /^\s*(native|forward)\s+/.exec(line);
      if (match) expected.push(`${file}:${i + 1}:${match[1]}`);
    }
  }
  assert.deepEqual(x.diagnostics, []);
  assert.deepEqual(x.entries.map(e => e.source.path.split('/').at(-1) + ':' + e.source.line + ':' + e.kind).sort(),
    expected.sort());
  assert.equal(x.sdk.revision.length, 40);
  assert.equal(x.entries.find(e => e.pawnName === 'get_user_health').candidate, 'scalar-native');
  assert.equal(x.entries.find(e => e.pawnName === 'get_user_name').candidate, 'adapter-required');
  assert.equal(x.entries.find(e => e.pawnName === 'plugin_init').candidate, 'forward-policy');
  assert.equal(inventorySummary(x).parserDiagnostics, 0);
});

test('generates scalar native and forward descriptors from headers plus grouped policy', () => {
  const x = readApiInventory(sdk);
  const report = generateScalarBindings(x, {
    nativeGroups: [{ fixture: 'player-stats-smoke', symbols: ['amxmodx.inc:get_user_health', 'amxmodx.inc:get_user_deaths'] }],
    forwardGroups: [{ fixture: 'plugin-lifecycle-smoke', result: 'ignored', symbols: ['amxmodx.inc:plugin_pause'] }],
  });
  assert.deepEqual(report.natives.GetUserHealth, { name: 'get_user_health', parameters: ['int'], result: 'int', fixture: 'player-stats-smoke' });
  assert.deepEqual(report.forwards.PluginPause, { name: 'plugin_pause', parameters: [], result: 'ignored', fixture: 'plugin-lifecycle-smoke' });
  assert.throws(() => generateScalarBindings(x, { nativeGroups: [{ fixture: 'bad', symbols: ['amxmodx.inc:get_user_name'] }] }), /Not an unambiguous scalar native/);
  assert.throws(() => generateScalarBindings(x, { forwardGroups: [{ fixture: 'bad', symbols: ['amxmodx.inc:plugin_pause'] }] }), /Explicit forward result policy required/);
  assert.throws(() => generateScalarBindings(x, { forwardGroups: [{ fixture: 'bad', result: 'ignored', symbols: ['amxmodx.inc:client_disconnected'] }] }), /Not an unambiguous scalar forward/);
});

test('the compiled-in API table matches the pinned SDK and policy', () => {
  execFileSync(process.execPath, ['scripts/go-amxx-write-bindings.mjs', '--check'], {
    env: { ...process.env, GO_AMXX_SDK_DIR: sdk },
  });
});

test('the C-string adapter accepts only reviewed unsized const char cells', () => {
  const x = buildApiInventory({ 'example.inc': [
    'native check_read(const name[]);',
    'native copy_write(name[]);',
    'native check_wide(const name[8]);',
    'native check_matrix(const name[][]);',
    'native check_tagged(const Float:name[]);',
    'native check_extra(const name[], limit = 0);',
    'native bool:check_mixed(index, const left[], bool:case_sensitive, const right[]);',
    'native check_byref(const name[], &limit);',
    'native check_variadic(const name[], any:...);',
    'native Float:check_result(const name[]);',
    'native check_too_many(const name[], a, b, c, d, e, f, g, h);',
  ].join('\n') }, {});
  const declaration = name => ({ nativeGroups: [{ fixture: 'fixture', adapter: 'cstring-in', symbols: ['example.inc:' + name] }] });
  assert.deepEqual(generateScalarBindings(x, declaration('check_read')).natives.CheckRead.parameters, ['cstring-in']);
  assert.deepEqual(generateScalarBindings(x, declaration('check_mixed')).natives.CheckMixed.parameters,
    ['int', 'cstring-in', 'bool', 'cstring-in']);
  const withExplicit = declaration('check_extra');
  withExplicit.nativeGroups[0].defaults = 'explicit';
  assert.deepEqual(generateScalarBindings(x, withExplicit).natives.CheckExtra.parameters, ['cstring-in', 'int']);
  for (const name of ['copy_write', 'check_wide', 'check_matrix', 'check_tagged', 'check_extra',
    'check_byref', 'check_variadic', 'check_result', 'check_too_many']) {
    assert.throws(() => generateScalarBindings(x, declaration(name)), /Not an unambiguous scalar native/);
  }
});

test('the C-string output adapter consumes a writable buffer and byte capacity', () => {
  const x = buildApiInventory({ 'example.inc': [
    'native get_mapname(name[], len);',
    'native get_user_name(index, name[], len);',
    'native get_user_info(index, const key[], name[], len);',
    'native invalid_input(index, key[], name[], len);',
    'native sized_input(const key[8], name[], len);',
    'native bool:check_tag(name[], len);',
    'native wrong_order(len, name[]);',
    'native wrong_direction(const name[], len);',
    'native wrong_size(name[32], len);',
    'native wrong_length(name[], &len);',
  ].join('\n') }, {});
  const group = { fixture: 'fixture', adapter: 'cstring-out', result: 'written-byte-count' };
  const bind = (name, overrides = {}) => generateScalarBindings(x, { nativeGroups: [{ ...group, symbols: ['example.inc:' + name], ...overrides }] });
  assert.deepEqual(bind('get_mapname', { goNames: { 'example.inc:get_mapname': 'GetMapName' } }).natives.GetMapName, {
    name: 'get_mapname', parameters: [], fixture: 'fixture', result: 'string', adapter: 'cstring-out',
  });
  assert.deepEqual(bind('get_user_name').natives.GetUserName.parameters, ['int']);
  assert.throws(() => bind('get_mapname', { result: 'bool' }), /Not an unambiguous scalar native/);
  assert.throws(() => bind('get_mapname', { goNames: { 'example.inc:get_user_name': 'GetUserName' } }), /no symbol/);
  assert.deepEqual(bind('get_user_info').natives.GetUserInfo.parameters, ['int', 'cstring-in']);
  for (const name of ['invalid_input', 'sized_input', 'check_tag', 'wrong_order', 'wrong_direction', 'wrong_size', 'wrong_length']) {
    assert.throws(() => bind(name), /Not an unambiguous scalar native/);
  }
});

test('reviewed forward projections retain only an ABI-safe scalar prefix', () => {
  const x = readApiInventory(sdk);
  const group = { fixture: 'player-departure', adapter: 'scalar-prefix', keep: 1, result: 'ignored', symbols: ['amxmodx.inc:client_disconnected'] };
  const bind = overrides => generateScalarBindings(x, { forwardGroups: [{ ...group, ...overrides }] });
  assert.deepEqual(bind().forwards.ClientDisconnected, {
    name: 'client_disconnected', parameters: ['int'], fixture: 'player-departure', result: 'ignored', pawnArity: 4,
  });
  assert.deepEqual(bind({ keep: 2 }).forwards.ClientDisconnected.parameters, ['int', 'bool']);
  for (const keep of [0, -1, 1.5, 3, 4, 5]) {
    assert.throws(() => bind({ keep }), /Not an unambiguous scalar forward/);
  }
  assert.throws(() => bind({ result: 'bool' }), /Explicit forward result policy required/);
});

test('borrowed forward text requires an ignored-result, read-only string policy', () => {
  const x = buildApiInventory({ 'example.inc': [
    'forward ready(index, const auth[]);',
    'forward removed(index, bool:drop, const message[]);',
    'forward mutable(index, message[]);',
    'forward fixed(index, const text[8]);',
    'forward bool:decision(const message[]);',
    'forward too_wide(const text[], a, b, c, d, e, f, g, h);',
  ].join('\n') }, {});
  const bind = (id, result = 'ignored') => generateScalarBindings(x, {
    forwardGroups: [{ fixture: 'borrowed', adapter: 'cstring-forward', result, symbols: ['example.inc:' + id] }],
  });
  assert.deepEqual(bind('ready').forwards.Ready.parameters, ['int', 'string']);
  assert.deepEqual(bind('removed').forwards.Removed.parameters, ['int', 'bool', 'string']);
  for (const id of ['mutable', 'fixed', 'decision', 'too_wide']) assert.throws(() => bind(id), /Not an unambiguous scalar forward/);
  assert.throws(() => bind('ready', 'bool'), /Explicit forward result policy required/);
});

test('each configured runtime binding references an actual Go Lab fixture', async () => {
  const [{ goAmxxBindings }, { goAmxxExamples }] = await Promise.all([
    import('../src/lib/go-amxx-generated-bindings.mjs'), import('../src/lib/go-amxx-examples.mjs'),
  ]);
  assert.deepEqual(Object.keys(goAmxxBindings.nativeReference), Object.keys(goAmxxBindings.natives));
  const inventory = readApiInventory(sdk);
  const declarations = new Map(inventory.entries.filter(row => row.kind === 'native').map(row => [row.id, row]));
  for (const [go, spec] of Object.entries(goAmxxBindings.natives)) {
    const { include, parameters } = goAmxxBindings.nativeReference[go];
    const declaration = declarations.get('native:' + include + '.inc:' + spec.name);
    assert.ok(declaration, go + ' reference route');
    assert.deepEqual(parameters, declaration.parameters.slice(0, spec.parameters.length).map(p => p.name));
  }
  const ids = new Set(goAmxxExamples.map(example => example.id));
  for (const [name, spec] of [...Object.entries(goAmxxBindings.natives), ...Object.entries(goAmxxBindings.forwards)]) {
    assert.ok(ids.has(spec.fixture), name + ' fixture: ' + spec.fixture);
  }
});

test('reports generated admissions separately from declarations and actionable pending shapes', () => {
  const inventory = buildApiInventory({ 'example.inc': [
    'native scalar(index);',
    'native text_out(buffer[], capacity);',
    'forward ready();',
    'forward has_payload(index, data[]);',
  ].join('\n') }, { version: 'pinned' });
  const result = bindingCoverage(inventory, {
    nativeGroups: [{ fixture: 'check', symbols: ['example.inc:scalar'] }],
    forwardGroups: [{ fixture: 'check', result: 'ignored', symbols: ['example.inc:ready'] }],
  });
  assert.deepEqual(result.counts, { native: { declarations: 2, inPolicy: 1 }, forward: { declarations: 2, inPolicy: 1 } });
  assert.deepEqual(result.configuredByAdapter, { 'native:scalar': 1, 'forward:scalar': 1 });
  assert.deepEqual(result.unconfiguredByShape, { 'native:adapter-required': 1, 'forward:forward-policy': 1 });
  assert.deepEqual(result.rows[0], { id: 'native:example.inc:scalar', candidate: 'scalar-native',
    go: 'Scalar', adapter: 'scalar', fixture: 'check', status: 'in-generated-policy' });
  assert.equal(result.rows.at(-1).status, 'outside-generated-policy');
});

test('coverage totals partition the pinned declarations without conflating API and language coverage', () => {
  const policy = JSON.parse(readFileSync('metadata/go-amxx-scalar-policy.json', 'utf8'));
  const inventory = readApiInventory(sdk);
  const result = bindingCoverage(inventory, policy);
  assert.deepEqual(publishedBindings.coverage, result.counts);
  assert.equal(Object.keys(publishedBindings.natives).length, result.counts.native.inPolicy);
  assert.equal(Object.keys(publishedBindings.forwards).length, result.counts.forward.inPolicy);
  assert.equal(result.rows.length, inventory.entries.length);
  for (const kind of ['native', 'forward']) {
    assert.equal(result.counts[kind].declarations, inventory.entries.filter(row => row.kind === kind).length);
    assert.equal(result.counts[kind].inPolicy, result.rows.filter(row => row.id.startsWith(kind + ':') && row.status === 'in-generated-policy').length);
    assert.ok(result.counts[kind].inPolicy > 0);
  }
  const sum = group => Object.values(group).reduce((total, count) => total + count, 0);
  assert.equal(sum(result.configuredByAdapter) + sum(result.unconfiguredByShape), result.rows.length);
});


test('backlog sorts unbound declarations into reviewed-shape candidates and adapters still needed', () => {
  const x = buildApiInventory({ 'demo.inc': [
    'native live(value);',
    'native query(value = 0);',
    'native compare(const a[], const b[], count = 0);',
    'native lookup(const key[], output[], limit);',
    'native uncertain(any:...);',
    'native ref(&output);',
    'native wide(a, b, c, d, e, f, g, h, i);',
    'forward got_text(index, const input[]);',
    'forward decision(index, reason[]);',
  ].join('\n') }, { version: 'test-pinned' });
  const result = bindingBacklog(x, {
    nativeGroups: [{ fixture: 'live-check', symbols: ['demo.inc:live'] }],
  });
  assert.deepEqual(result.shapeMatchesNeedingSemanticReview.map(row => [row.id, row.family, row.defaultPolicy]), [
    ['native:demo.inc:query', 'native:scalar', 'explicit-arguments'],
    ['native:demo.inc:compare', 'native:cstring-in', 'explicit-arguments'],
    ['native:demo.inc:lookup', 'native:cstring-out', 'none'],
    ['native:demo.inc:ref', 'native:int-refs', 'none'],
    ['forward:demo.inc:got_text', 'forward:cstring-forward', 'none'],
  ]);
  assert.deepEqual(result.noExistingFullAdapter.map(row => row.id), [
    'native:demo.inc:uncertain', 'native:demo.inc:wide', 'forward:demo.inc:decision',
  ]);
  assert.equal(result.shapeMatchesNeedingSemanticReview[2].source.line, 4);
  assert.equal(Object.values(result.groups).reduce((a,b) => a+b, 0), x.entries.length - 1);
});

test('pinned backlog accounts for each unadmitted declaration exactly once', () => {
  const policy = JSON.parse(readFileSync('metadata/go-amxx-scalar-policy.json', 'utf8'));
  const x = readApiInventory(sdk);
  const c = bindingCoverage(x, policy);
  const result = bindingBacklog(x, policy);
  const pending = [...result.shapeMatchesNeedingSemanticReview, ...result.noExistingFullAdapter].map(row => row.id).sort();
  assert.deepEqual(pending, c.rows.filter(r => r.status === 'outside-generated-policy').map(r => r.id).sort());
  assert.equal(pending.length, Object.values(result.groups).reduce((a,b) => a+b, 0));
});

test('float32 descriptors preserve the exact Pawn cell types without activating bindings', () => {
  const x = buildApiInventory({ 'example.inc': [
    'native Float:read_time();',
    'native Float:run_op(Float:left, right, bool:compare = false);',
    'native int_result(Float:value);',
    'native other_tag(Float:value, Handle:handle);',
    'native wrong_ref(&Float:value);',
    'native wrong_shape(const Float:values[3]);',
    'native wrong_variadic(Float:value, any:...);',
    'native Float:alias() = read_time;',
    'native unrelated(value);',
    'native Float:by_name(const variable[]);',
  ].join('\n') }, {});
  const bind = (id, opts) => generateScalarBindings(x, {
    nativeGroups: [{ fixture: 'test only', adapter: 'float32', symbols: ['example.inc:' + id], ...opts }],
  });
  assert.deepEqual(bind('read_time').natives.ReadTime, {
    name: 'read_time', parameters: [], fixture: 'test only', result: 'float32', adapter: 'float32',
  });
  assert.deepEqual(bind('run_op', { defaults: 'explicit' }).natives.RunOp.parameters, ['float32', 'int', 'bool']);
  assert.equal(bind('int_result').natives.IntResult.result, 'int');
  for (const id of ['run_op', 'other_tag', 'wrong_ref', 'wrong_shape', 'wrong_variadic', 'alias', 'unrelated']) {
    assert.throws(() => bind(id), /Not an unambiguous scalar native/);
  }
  assert.throws(() => bind('read_time', { result: 'bool' }), /Cannot override a tagged float32 ABI result/);
  assert.deepEqual(generateScalarBindings(x, {}), { natives: {}, forwards: {} });
  assert.deepEqual(bind('by_name').natives.ByName.parameters, ['cstring-in']);
  const candidates = bindingBacklog(x, {}).shapeMatchesNeedingSemanticReview.filter(row => row.family === 'native:float32');
  assert.deepEqual(candidates.map(row => [row.goName, row.defaultPolicy]), [
    ['ReadTime', 'none'], ['RunOp', 'explicit-arguments'], ['IntResult', 'none'], ['ByName', 'none'],
  ]);
});

test('integer outputs need an explicit review of lifetime, direction and result', () => {
  const inventory = buildApiInventory({ 'example.inc': [
    'native read_output(index, &first, &second);',
    'native wrong_ref(&Float:value);',
    'native const_ref(const &value);',
    'native optional_ref(&value = 0);',
    'native buffer_ref(&value, output[]);',
    'native alias_ref(&value) = read_output;',
  ].join('\n') }, {});
  const bind = (id, opts) => generateScalarBindings(inventory, {
    nativeGroups: [{ fixture: 'docs-fixture', adapter: 'int-refs', symbols: ['example.inc:' + id], ...opts }],
  });
  const policy = { borrow: 'call-only-out', result: 'bool' };
  assert.deepEqual(bind('read_output', policy).natives.ReadOutput, {
    name: 'read_output', parameters: ['int', 'int-out', 'int-out'], fixture: 'docs-fixture', result: 'bool', adapter: 'int-refs',
  });
  for (const id of ['wrong_ref', 'const_ref', 'optional_ref', 'buffer_ref', 'alias_ref']) {
    assert.throws(() => bind(id, policy), /Not an unambiguous scalar native/);
  }
  assert.throws(() => bind('read_output', { result: 'bool' }), /Not an unambiguous scalar native/);
  assert.deepEqual(generateScalarBindings(inventory, {}), { natives: {}, forwards: {} });
  const candidates = bindingBacklog(inventory, {}).shapeMatchesNeedingSemanticReview;
  assert.deepEqual(candidates.filter(row => row.family === 'native:int-refs').map(row => row.goName), ['ReadOutput']);
});

test('fixed output arrays require a reviewed extent, explicit defaults and call-only ownership', () => {
  const x = buildApiInventory({ 'example.inc': [
    'native check(cells[MAX_SLOTS], &count, const flags[] = "");',
    'native input(const cells[MAX_SLOTS], &count, const flags[] = "");',
    'native unsized(cells[], &count, const flags[] = "");',
  ].join('\n') }, { version: 'pinned' });
  const bind = (id, patch = {}) => generateScalarBindings(x, { nativeGroups: [{
    fixture: 'roster', adapter: 'fixed-int-array-out', borrow: 'call-only-out', defaults: 'explicit',
    array: { index: 0, dimension: 'MAX_SLOTS', cells: 32 }, symbols: ['example.inc:' + id], ...patch,
  }] });
  assert.deepEqual(bind('check').natives.Check.parameters, ['int-array-out:32', 'int-out', 'cstring-in']);
  for (const [id, patch] of [['input', {}], ['unsized', {}], ['check', { borrow: 'retained' }], ['check', { defaults: undefined }],
    ['check', { array: { index: 0, dimension: 'MAX_SLOTS', cells: 0 } }], ['check', { array: { index: 1, dimension: 'MAX_SLOTS', cells: 32 } }]]) {
    assert.throws(() => bind(id, patch), /Not an unambiguous scalar native/);
  }
  assert.match(readFileSync(sdk + '/upstream/plugins/include/amxconst.inc', 'utf8'), /^#define MAX_PLAYERS 32\b/m,
    'a change to the SDK player-array extent needs a new adapter review');
});

test('numeric enum choices are extracted from SDK definitions and pinned to the correct tag', () => {
  const good = 'enum unit { radians = 0, degrees, grades };\nnative Float:measure(Float:value, unit:mode=radians);';
  const binding = source => generateScalarBindings(buildApiInventory({'test.inc': source}, {}), { nativeGroups: [{
    fixture: 'measure', adapter: 'float32-enum', enum: 'test.inc:unit', defaults: 'explicit', symbols: ['test.inc:measure'],
  }] });
  assert.deepEqual(binding(good).natives.Measure.enumSelector, { index: 1, values: [0, 1, 2] });
  for (const bad of [good.replace('enum unit', 'enum unit (+=2)'), good.replace('radians = 0', 'radians = 07'),
    good.replace('mode=radians', 'mode=missing'), good.replace('unit:mode', 'Unknown:mode'),
    good + '\nenum unit { again };', good.replace('degrees,', 'degrees = 2+3,')]) {
    assert.throws(() => binding(bad), /Not an unambiguous scalar native/);
  }
});

test('opaque ConVar adapters require reviewed server-owned provenance', () => {
  const source = 'native get_cvar_pointer(const name[]);\nnative get_pcvar_num(pcvar);\nnative get_pcvar_ref(&pcvar);';
  const x = buildApiInventory({'cvars.inc': source, 'other.inc': source}, {});
  const bind = (adapter, id, fields = {}) => generateScalarBindings(x, { nativeGroups: [{
    fixture: 'handle', adapter, lifetime: 'server-owned', symbols: [id], ...fields,
  }] }).natives;
  assert.equal(bind('cvar-handle-find', 'cvars.inc:get_cvar_pointer').GetCvarPointer.result, 'cvar-handle');
  assert.deepEqual(bind('cvar-handle-read', 'cvars.inc:get_pcvar_num').GetPcvarNum.parameters, ['cvar-handle']);
  for (const [adapter, id, opts] of [['cvar-handle-find', 'other.inc:get_cvar_pointer', {}],
    ['cvar-handle-read', 'cvars.inc:get_pcvar_ref', {}],
    ['cvar-handle-read', 'cvars.inc:get_pcvar_num', { lifetime: 'local' }]]) {
    assert.throws(() => bind(adapter, id, opts), /Not an unambiguous scalar native/);
  }
});

test('ConVar text and setters use a server-owned handle and a reviewed pointer signature', () => {
  const x = buildApiInventory({'cvars.inc': [
    'native get_pcvar_string(pcvar, output[], size);',
    'native set_pcvar_string(pcvar, const input[]);',
    'native set_pcvar_flags(pcvar, flags);',
  ].join('\n')}, {});
  const bind = (adapter, id, result) => generateScalarBindings(x, { nativeGroups: [{
    fixture: 'handle', adapter, lifetime: 'server-owned', result, symbols: ['cvars.inc:' + id],
  }] }).natives;
  assert.deepEqual(bind('cvar-handle-text', 'get_pcvar_string', 'written-byte-count').GetPcvarString.parameters, ['cvar-handle']);
  assert.deepEqual(bind('cvar-handle-set', 'set_pcvar_string', 'bool').SetPcvarString.parameters, ['cvar-handle', 'cstring-in']);
  assert.throws(() => bind('cvar-handle-set', 'set_pcvar_flags', 'bool'), /Not an unambiguous scalar native/);
});

test('server smoke script embeds syntactically valid JavaScript modules', () => {
  const script = readFileSync(new URL('./go-amxx-hlds-smoke.sh', import.meta.url), 'utf8');
  const sections = [...script.matchAll(/^node --input-type=module(?: [^\n]+)? <<'([A-Z_]+)'\n([\s\S]*?)^\1$/gm)];
  const starts = [...script.matchAll(/^node --input-type=module(?: [^\n]+)? <<'[A-Z_]+'$/gm)];
  assert.ok(starts.length > 0, 'expected embedded modules');
  assert.equal(sections.length, starts.length, 'all module heredocs must close');
  for (const [, marker, code] of sections) {
    assert.doesNotThrow(() => execFileSync(process.execPath, ['--check', '--input-type=module'], {input: code, stdio: ['pipe', 'pipe', 'pipe']}), marker);
  }
});

test('union-tag enum selectors require explicit opt-in and still use the SDK enum values', () => {
  const sources = tag => ({ 'sample.inc': 'enum unit { radians = 0, degrees }\nnative Float:measure(Float:value, ' + tag + ':mode);' });
  const policy = { nativeGroups: [{ fixture: 'measure', adapter: 'float32-enum', enum: 'sample.inc:unit', defaults: 'explicit', symbols: ['sample.inc:measure'] }] };
  const entry = buildApiInventory(sources('{unit,_}'), {version: 'pinned'});
  assert.throws(() => generateScalarBindings(entry, policy), /Not an unambiguous scalar native/);
  policy.nativeGroups[0].allowUntaggedSelector = true;
  const { natives } = generateScalarBindings(entry, policy);
  assert.deepEqual(natives.Measure.enumSelector, {index: 1, values: [0, 1]});
  assert.throws(() => generateScalarBindings(buildApiInventory(sources('{unit,Float,_}'), {version: 'pinned'}), policy), /Not an unambiguous scalar native/);
});

test('fixed float-vector inputs require a read-only three-cell signature and call-only policy', () => {
  const definition = signature => buildApiInventory({'vec.inc': 'native Float:measure(' + signature + ');'}, {version: 'pinned'});
  const group = {fixture: 'length', adapter: 'float-vector-in', borrow: 'call-only-in', symbols: ['vec.inc:measure']};
  const policy = {nativeGroups: [group]};
  assert.deepEqual(generateScalarBindings(definition('const Float:xyz[3]'), policy).natives.Measure.parameters, ['float32-vector-in']);
  for (const shape of ['Float:xyz[3]', 'const Float:xyz[]', 'const Float:xyz[4]', 'const xyz[3]']) {
    assert.throws(() => generateScalarBindings(definition(shape), policy), /Not an unambiguous scalar native/);
  }
  assert.throws(() => generateScalarBindings(definition('const Float:xyz[3]'),
    {nativeGroups: [{...group, borrow: 'persistent'}]}), /Not an unambiguous scalar native/);
});

test('AMXX vector-output bindings reject ambiguous macro selectors and mutable inputs', () => {
  const declaration = 'native basis(const Float:angles[3], direction, Float:output[3]);';
  const macros = '#define FWD 1\n#define RIGHT 2\n#define UP 3\n';
  const path = 'vec.inc';
  const inventory = source => buildApiInventory({[path]: source}, {version: 'pinned'});
  const policy = {nativeGroups: [{fixture: 'basis', adapter: 'float-vector-out', borrow: 'call-only-in-out',
    result: 'bool', selectorMacros: ['vec.inc:FWD', 'vec.inc:RIGHT', 'vec.inc:UP'], symbols: ['vec.inc:basis']}]};
  const spec = generateScalarBindings(inventory(macros + declaration), policy).natives.Basis;
  assert.deepEqual(spec.parameters, ['float32-vector-in', 'enum-selector', 'float32-vector-out']);
  assert.deepEqual(spec.enumSelector, {index: 1, values: [1, 2, 3]});
  for (const bad of [macros + '#undef UP\n' + declaration, macros.replace('UP 3', 'UP (3)') + declaration,
    macros + '#define RIGHT 2\n' + declaration, macros + declaration.replace('const Float:', 'Float:')]) {
    assert.throws(() => generateScalarBindings(inventory(bad), policy), /Not an unambiguous scalar native/);
  }
});

test('literal output array extent cannot diverge from the declared storage size', () => {
  const x = buildApiInventory({ 'example.inc': 'native read_origin(index, point[3], mode = 0);' }, {});
  const bind = cells => generateScalarBindings(x, { nativeGroups: [{
    fixture: 'origin', adapter: 'fixed-int-array-out', borrow: 'call-only-out', defaults: 'explicit', result: 'bool',
    array: { index: 1, dimension: '3', cells }, symbols: ['example.inc:read_origin'],
  }] });
  assert.deepEqual(bind(3).natives.ReadOrigin.parameters, ['int', 'int-array-out:3', 'int']);
  assert.equal(bind(3).natives.ReadOrigin.result, 'bool');
  assert.throws(() => bind(2), /Not an unambiguous scalar native/);
});
