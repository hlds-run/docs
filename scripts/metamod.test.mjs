import test from 'node:test';
import assert from 'node:assert/strict';
import { parseExport } from './metamod.mjs';

import { sdkReleases } from './sdk.mjs';
import { extractRelease } from './extract.mjs';

const extractMetamod = options => extractRelease(sdkReleases().find(release => release.sdk === 'metamod'), options);

test('extracts exact pinned exports and pointer parameter names', () => {
  const records = extractMetamod();
  const [init, query] = ['Meta_Init', 'Meta_Query'].map(name => records.find(record => record.name === name));
  assert.equal(init.signature, 'C_DLLEXPORT void Meta_Init(void);');
  assert.equal(init.location.line, 129);
  assert.deepEqual(query.params.map(item => item.name), ['interfaceVersion', 'plinfo', 'pMetaUtilFuncs']);
  assert.equal(query.signature.split('\n').length, 3);
});
test('reports macro expressions with the original location', () => {
  assert.throws(() => parseExport('C_DLLEXPORT int EXAMPLE(args)(void);', 7, 'meta_api.h'), /meta_api.h:7: unsupported/);
});

test('catalogs plugin lifecycle, hook tables and SDK support headers', () => {
  const diagnostics = [];
  const records = extractMetamod({ report: message => diagnostics.push(message) });
  assert.deepEqual(diagnostics, []);
  const byName = new Map(records.map(record => [record.name, record]));
  for (const [name, kind] of [
    ['Meta_Attach', 'function'], ['Meta_Detach', 'function'], ['GiveFnptrsToDll', 'function'],
    ['GetEngineFunctions_Post', 'function'], ['GetNewDLLFunctions_Post', 'function'],
    ['META_FUNCTIONS', 'type'], ['PLUG_LOADTIME', 'enum'], ['mutil_funcs_t::pfnLogConsole', 'member'],
    ['RETURN_META', 'macro'], ['C_DLLEXPORT', 'macro'],
  ]) assert.equal(byName.get(name)?.kind, kind, name);
  assert.match(byName.get('GiveFnptrsToDll').signature, /^C_DLLEXPORT void WINAPI GiveFnptrsToDll/);
  assert.ok(!byName.has('mutil_funcs_t::pfnHookGameEvent'));
  assert.ok(!byName.has('mm_DispatchSpawn'));
});
