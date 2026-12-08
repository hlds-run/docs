import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { compileJob } from '../public/playground-runtime/compile-job.mjs';
import { loadCompiler, testCompilers } from './playground-test-compilers.mjs';
import { dictionaryFilename, extractPawnDictionary } from '../src/lib/pawn-dictionary.mjs';

const plugin = (body, ending = '', header = '#include <amxmodx>') =>
  header + '\npublic plugin_init()\n{\n' + body + '\n}\n' + ending;
const extract = extractPawnDictionary;

test('rewrites allowlisted natives, preserving formatting arguments and deduping identical values', () => {
  const src = plugin('    server_print("Ready %d", max(1, 2));\n    client_print(0, print_chat, "Ready %d", 3);\n    show_hudmessage(0, "One^nTwo %% %.2f", 1.0);');
  const out = extract(src, { file: 'demo.sma' });
  assert.equal(out.changes, 3);
  assert.equal(out.entries.length, 2);
  assert.equal(out.skipped.length, 0);
  assert.match(out.source, /register_dictionary\("dict_demo\.txt"\);/);
  const [first, second] = out.entries;
  assert.ok(out.source.includes('server_print("%L", LANG_SERVER, "' + first.key + '", max(1, 2));'));
  assert.ok(out.source.includes('client_print(0, print_chat, "%L", LANG_PLAYER, "' + first.key + '", 3);'));
  assert.ok(out.source.includes('show_hudmessage(0, "%L", LANG_PLAYER, "' + second.key + '", 1.0);'));
  assert.equal(out.dictionary, '[en]\n' + first.key + ' = Ready %d\n' + second.key + ' = One^nTwo %% %.2f\n');
  assert.equal(extract(out.source).changes, 0);
  assert.equal(extract(src.replace('max(1, 2)', 'max(2, 3)'), { file: 'demo.sma' }).entries[0].key, first.key);
});

test('rejects uncertain formats and leaves unrelated strings untouched', () => {
  const src = plugin('    register_plugin("Hello", "1.0", "Someone");\n    // server_print("fake");\n    /* show_hudmessage(0, "fake"); */\n    server_print("%L", "en", "KEY");\n    server_print(msg);\n    server_print("invalid %s");\n    server_print("a;comment");\n    server_print("a^1color");\n    server_print(" a deliberate space");\n    server_print("ready");');
  const out = extract(src);
  assert.equal(out.changes, 1);
  assert.equal(out.skipped.length, 6);
  assert.equal(out.entries[0].value, 'ready');
  assert.ok(out.source.includes('register_plugin("Hello", "1.0", "Someone")'));
  assert.ok(out.source.includes('// server_print("fake")'));
  assert.ok(out.source.includes('server_print("%L", "en", "KEY")'));
});

test('rejects ambiguous SDK, macros, conditionals, registrations, unsupported file shape, and invalid input', () => {
  for (const src of [
    plugin('server_print("Hello");', '', '#include <amxmodx>\n#include <other>'),
    plugin('server_print("Hello");', '', '#include <amxmodx>\n#define server_print replacement'),
    plugin('server_print("Hello");', '', '#include <amxmodx>\n#if 0\n#endif'),
    plugin('server_print("Hello");', '', '#define _amxmodx_included 1\n#include <amxmodx>'),
    plugin('server_print("Hello");\nregister_dictionary("foreign.txt");'),
    plugin('new LANG_PLAYER = 10;\nclient_print(0, print_chat, "Hello");'),
    plugin('server_print("Hello");\nserver_print("%d", __LINE__);'),
    plugin('server_print("Hello");\n/*'),
    plugin('server_print("Hello");', '', ''),
    '#include <amxmodx>\npublic main() {server_print("Hello");}',
    plugin('server_print("Hello");') + '\0',
    '#include <amxmodx>\n' + ' '.repeat(262145),
  ]) {
    const out = extract(src);
    assert.equal(out.source, src);
    assert.equal(out.changes, 0);
    assert.equal(out.dictionary, '');
    assert.equal(out.skipped.length, 1, out.skipped.map(x => x.message));
  }
  assert.equal(extract(plugin('server_print("Hello");'), { language: '[en]' }).changes, 0);
  assert.equal(dictionaryFilename('..\u0000/../test.sma'), 'dict__test.txt');
});

test('other function rewriting requires an opt-in and CRLF/UTF-8 are preserved', () => {
  const src = plugin('    server_print("Готово");', 'public show(id) { client_print(id, print_chat, "Привет %s", "Pawn"); }\n').replaceAll('\n', '\r\n');
  const safe = extract(src, { language: 'ru' });
  assert.equal(safe.changes, 1);
  assert.match(safe.skipped[0].message, /outside plugin_init/);
  const all = extract(src, { language: 'ru', includeOtherFunctions: true });
  assert.equal(all.changes, 2);
  assert.ok(all.dictionary.startsWith('[ru]\r\n'));
  assert.ok(all.dictionary.includes('Привет %s\r\n'));
  assert.doesNotMatch(all.source, /(?<!\r)\n/);
});

test('original and rewritten fixture compile with pinned stock AMXX 1.10', async () => {
  const id = testCompilers[0].id;
  assert.equal(id, 'amxx-1.10.0.5490');
  const source = plugin('    server_print("Ready %d", get_playersnum());\n    client_print(0, print_chat, "Hello");\n    show_hudmessage(0, "Readiness 100%%");');
  const out = extract(source);
  const getIncludes = async compiler => JSON.parse(gunzipSync(await readFile(
    new URL('../public/playground-runtime/' + (compiler.includePack ?? compiler.id) + '/includes.json.gz', import.meta.url))));
  for (const [revision, input] of Object.entries({ original: source, rewritten: out.source })) {
    const result = await compileJob({ id: 45, compiler: id, source: input, options: {}, includes: [] }, { getIncludes, loadCompiler });
    assert.ok(result.ok, revision + ': ' + result.log.join('\n'));
    assert.equal(result.diagnostics.length, 0);
  }
});
