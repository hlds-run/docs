import { readFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  STOCK_PAWN_TOOLS_SDK, STOCK_PAWN_TOOLS_CLOSURE, STOCK_PAWN_TOOLS_HOOK_CLOSURE, normalizeStockContext, resolveStockEvidence,
} from '../public/playground-runtime/pawn-tools/stock-resolver.mjs';

const pack = await readFile(new URL('../public/playground-runtime/amxx-1.10.0.5490/includes.json.gz', import.meta.url));
const raw = gunzipSync(pack);
const files = [{ path: 'script/plugin.sma', source: '#include <amxmodx>\npublic plugin_init() {\nreturn 1\n}\n' }];
const sdkContext = {
  compiler: STOCK_PAWN_TOOLS_SDK, entry: 'script/plugin.sma', workspacePaths: ['other/owned.inc', 'script/plugin.sma'],
  compilerOptions: { defines: '', warningsAsErrors: false, debug: 1, tabSize: 4, warningOverrides: '', stackCells: 4096, verbosity: 1 },
};
const request = { action: 'format', files, sdkContext };

test('only exact stock workspace context is eligible; missing inventory or custom flags yield no proof', () => {
  assert.deepEqual(normalizeStockContext(sdkContext, files), sdkContext);
  for (const context of [
    { ...sdkContext, compiler: 'nova' },
    { ...sdkContext, noExternalSymbols: true },
    { ...sdkContext, url: 'https://other.invalid' },
    { ...sdkContext, compiler: 'go-amxx-wasi-0.2.0' },
    { ...sdkContext, compilerOptions: { defines: 'FLAG=1' } },
    { ...sdkContext, compilerOptions: { defines: '', prefix: 'anything' } },
    { ...sdkContext, compilerOptions: { defines: '', extraIncludes: ['elsewhere'] } },
    { ...sdkContext, compilerOptions: {} },
    { ...sdkContext, workspacePaths: ['not-the-target.sma'] },
    { ...sdkContext, workspacePaths: [...sdkContext.workspacePaths, 'script/Plugin.sma'] },
    { ...sdkContext, workspacePaths: [...sdkContext.workspacePaths, 'nested/include/CellArray.p'] },
    { ...sdkContext, workspacePaths: [...sdkContext.workspacePaths, 'include/AmxModX.inc'] },
    { ...sdkContext, workspacePaths: [...sdkContext.workspacePaths, 'nested/DEFAULT.INC.PAWN'] },
  ]) assert.equal(normalizeStockContext(context, files), undefined, JSON.stringify(context));
});

test('formats with actual SHA256 evidence and lints with exactly the same 26 raw SDK buffers', async () => {
  const calls = [];
  const fetcher = async (url, opts) => { calls.push([url.pathname, opts]); return new Response(pack); };
  const formatted = await resolveStockEvidence(request, { fetcher });
  assert.equal(formatted.entry, sdkContext.entry);
  assert.deepEqual(formatted.workspacePaths, sdkContext.workspacePaths);
  assert.deepEqual(Object.keys(formatted.digests), STOCK_PAWN_TOOLS_CLOSURE);
  assert.equal(formatted.digests['amxmodx.inc'], '62e8fd16d3ae8ca14ea7e273aecfe5646d39b47789c3a2a17fb1a10d6e00ec12');
  assert.equal(formatted.digests['amxmodx_version.inc'], 'aa6dfb159939696b44a405ae175b262ee66933ca90905f7489c308d89a188e4d');
  assert.equal(Object.hasOwn(formatted, 'includes'), false);
  assert.equal(Object.hasOwn(formatted, 'noExternalSymbols'), false);
  assert.deepEqual(calls.map(([path, opts]) => [path.split('/').slice(-2).join('/'), opts]), [
    ['amxx-1.10.0.5490/includes.json.gz', { credentials: 'omit', redirect: 'error' }],
  ]);
  const linted = await resolveStockEvidence({ ...request, action: 'lint' }, { fetcher: async () => new Response(raw) });
  assert.equal(linted.entry, sdkContext.entry);
  assert.equal(linted.noExternalSymbols, true);
  assert.deepEqual(Object.keys(linted.includes), STOCK_PAWN_TOOLS_CLOSURE);
  assert.equal(Object.hasOwn(linted, 'digests'), false);
  assert.deepEqual(linted.includes['amxmodx_version.inc'], JSON.parse(raw)['amxmodx_version.inc']);
});

test('missing files, default prefixes, invalid archive or insufficient context stay conservative', async () => {
  const noFetch = { fetcher: () => { throw new Error('unexpected network request'); } };
  const stub = { fetcher: async () => new Response('missing', { status: 404 }) };
  assert.equal(await resolveStockEvidence({ ...request, sdkContext: { ...sdkContext, compiler: 'nova', url: 'https://other.invalid' } }, noFetch), undefined);
  assert.equal(await resolveStockEvidence({ ...request, files: [{ ...files[0], source: '#include "private.inc"' }] }, noFetch), undefined);
  assert.equal(await resolveStockEvidence({ ...request, files: [{ path: 'other/owned.inc', source: files[0].source }] }, noFetch), undefined);
  assert.equal(await resolveStockEvidence(request, stub), undefined);
  assert.equal(await resolveStockEvidence(request, { fetcher: async () => new Response(new Uint8Array(2 * 1024 * 1024 + 1)) }), undefined);
  for (const mutate of [
    json => { json['default.inc'] = '#define PREFIX 1'; },
    json => { delete json['core.inc']; },
    json => { json['core.inc'] = '\ud83d'; },
    json => { json['nested/core.inc'] = 'alien'; },
  ]) {
    const json = JSON.parse(raw);
    mutate(json);
    assert.equal(await resolveStockEvidence(request, { fetcher: async () => new Response(JSON.stringify(json)) }), undefined);
  }
});

test('only lint can request the additional verified Fakemeta and Ham SDK headers', async () => {
  const withHook = [{...files[0], source: files[0].source + '\n#include <fakemeta>\n'}];
  const hookOnly = [{...files[0], source: '#include <hamsandwich>\n'}];
  const fetcher = async () => new Response(pack);
  for (const files of [withHook, hookOnly]) {
    const linted = await resolveStockEvidence({ ...request, files, action: 'lint' }, { fetcher });
    assert.deepEqual(Object.keys(linted.includes), STOCK_PAWN_TOOLS_HOOK_CLOSURE);
  }
  const formatted = await resolveStockEvidence({...request, files: withHook}, { fetcher });
  assert.deepEqual(Object.keys(formatted.digests), STOCK_PAWN_TOOLS_CLOSURE);
  assert.equal(await resolveStockEvidence({...request, files: hookOnly}, { fetcher }), undefined);
  assert.equal(normalizeStockContext({...sdkContext,
    workspacePaths: [...sdkContext.workspacePaths, 'local/HAM_Const.PAWN']}, files), undefined);
});
