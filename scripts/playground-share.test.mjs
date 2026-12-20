import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { test } from 'node:test';
import { gzipSync } from 'node:zlib';
import { decodeWorkspace, encodeWorkspace } from '../src/lib/playground-share.mjs';

const workspace = {
  files: [
    { name: 'plugin.sma', source: '#include <amxmodx>\n#include <helper.sma>\n// \u041f\u0440\u0438\u0432\u0435\u0442, \u043c\u0438\u0440; 日本語 ☃\n' },
    { name: 'helper.sma', source: 'stock test() { return 7; }\n' },
    { name: 'functions.inc', source: '/* + / = & # ? % */\n' },
    { name: 'legacy.h', source: '#define LEGACY 1\n' },
    { name: 'prefix.i', source: '#define PREFIX 1\n' },
  ],
  compiler: 'amxx-1.8.3-dev+5201',
  options: { debug: 2, tabSize: 4, warningOverrides: '203-,204+', nova: { flags: ['safe'], optimize: true } },
  tabs: ['plugin.sma', 'functions.inc'],
  active: 'functions.inc',
};
const pack = text => '#workspace=1.' + gzipSync(text).toString('base64url');

test('workspace fragment carries Unicode files, options and open tabs without a query string', async () => {
  const fragment = await encodeWorkspace(workspace);
  assert.match(fragment, /^#workspace=1\.[A-Za-z0-9_-]+$/);
  const url = new URL(fragment, 'https://example.test/docs/tools/pawn-playground/');
  assert.equal(url.search, '');
  assert.deepEqual(await decodeWorkspace(url.hash), workspace);
});

test('accepts empty draft and an absent tab state', async () => {
  const input = { files: [{ name: 'plugin.sma', source: '' }], compiler: 'nova', options: {} };
  assert.deepEqual(await decodeWorkspace(await encodeWorkspace(input)), input);
  assert.equal(await decodeWorkspace('#compiler-output'), null);
  assert.equal(await decodeWorkspace(''), null);
});

test('rejects invalid gzip, invalid version and invalid UTF-8 before parsing JSON', async () => {
  for (const hash of ['#workspace=', '#workspace=1.', '#workspace=1.%FF', '#workspace=1.bm90LWd6aXA', pack('{'), pack(Buffer.from([0xff]))]) {
    await assert.rejects(decodeWorkspace(hash), /Invalid Playground workspace link/);
  }
  await assert.rejects(decodeWorkspace('#workspace=2.something'), /unsupported format version/);
});

test('rejects capped URL, expanded payload and source size', async () => {
  await assert.rejects(decodeWorkspace('#workspace=1.' + 'A'.repeat(10_000)), /too large/);
  const payload = JSON.stringify({ ...workspace, ignored: 'x'.repeat(1024 * 1024) });
  assert.ok(pack(payload).length < 10_000, 'Test exercises the decoded cap, not encoded cap');
  await assert.rejects(decodeWorkspace(pack(payload)), /too large/);
  const files = [{ name: 'plugin.sma', source: '\u044f'.repeat(260 * 1024) }];
  await assert.rejects(encodeWorkspace({ ...workspace, files }), /too large/);
  const highEntropy = [{ name: 'plugin.sma', source: randomBytes(10_000).toString('base64url') }];
  await assert.rejects(encodeWorkspace({ ...workspace, files: highEntropy, active: undefined, tabs: undefined }), /too large/);
});

test('rejects path traversal, duplicates, unknown tabs and unsafe option records', async () => {
  const entry = workspace.files[0];
  const invalidFiles = [
    [{ name: 'other.sma', source: '' }],
    [entry, { name: '../config.inc', source: '' }],
    [entry, { name: 'a', source: '' }, { name: 'a/b.inc', source: '' }],
    [entry, { name: 'a..b.inc', source: '' }],
    [entry, { name: 'has a space.h', source: '' }],
    [entry, { name: 'PLUGIN.sma', source: '' }],
    [entry, { name: 'a.inc', source: '\0' }],
    [entry, { name: 'Helpers/x.inc', source: '' }, { name: 'helpers/y.inc', source: '' }],
  ];
  for (const files of invalidFiles) {
    await assert.rejects(decodeWorkspace(pack(JSON.stringify({ ...workspace, files, active: undefined, tabs: undefined }))), /Invalid/);
  }
  await assert.rejects(encodeWorkspace({ ...workspace, active: 'helper.sma' }), /Invalid/);
  await assert.rejects(encodeWorkspace({ ...workspace, tabs: ['plugin.sma', 'ghost.inc'] }), /Invalid/);
  const unsafe = JSON.stringify(workspace).replace('"debug":2', '"__proto__":{"polluted":true}');
  await assert.rejects(decodeWorkspace(pack(unsafe)), /Invalid/);
  assert.equal({}.polluted, undefined);
});

test('a small workspace link restores nested files, the selected build entry and empty folders', async () => {
  const nested = {
    ...workspace,
    files: [workspace.files[0], { name: 'scripting/main.sma', source: '' }, { name: 'scripting/include/main.inc', source: '' }],
    folders: ['scripting/empty'],
    entry: 'scripting/main.sma', tabs: ['plugin.sma', 'scripting/main.sma'], active: 'scripting/main.sma',
  };
  assert.deepEqual(await decodeWorkspace(await encodeWorkspace(nested)), nested);
  await assert.rejects(encodeWorkspace({ ...nested, entry: 'scripting/include/main.inc' }), /Invalid/);
  await assert.rejects(encodeWorkspace({ ...nested, folders: ['scripting/main.sma'] }), /Invalid/);
});
