import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { gzipSync, gunzipSync, inflateSync } from 'node:zlib';
import { amxxHeaderValid, compileJob, compilerArgs, decodeIncludePack, diagnosticFor } from '../public/playground-runtime/compile-job.mjs';
import { goWasiId, loadCompiler, testCompilers } from './playground-test-compilers.mjs';

const getIncludes = async compiler => JSON.parse(gunzipSync(await readFile(
  new URL(`../public/playground-runtime/${compiler.includePack ?? compiler.id}/includes.json.gz`, import.meta.url))));
const compile = (compiler, source, options = {}, files = []) =>
  compileJob({ id: 45, compiler, source, includes: files, options }, { getIncludes, loadCompiler });
const stock = testCompilers[0].id;

test('only allowlisted flags are accepted and diagnostics retain path and line', () => {
  assert.deepEqual(compilerArgs({debug: 3, warningsAsErrors: true, warningOverrides: '203-,204+', tabSize: 8, verbosity: 2}),
    ['plugin.sma', '-i/extra', '-i/include', '-oplugin', '-d3', '-t8', '-v2', '-S4096', '-E', '-w203-', '-w204+']);
  for (const warningOverrides of ['203-,-i/host', '017-', '203-,203+', ' 203- ' + ' '.repeat(205)])
    assert.throws(() => compilerArgs({warningOverrides}), Error);
  assert.throws(() => compilerArgs({debug: '2'}), Error);
  assert.deepEqual(diagnosticFor('/extra/helper.inc(2 -- 4) : fatal error 100: cannot read'),
    {file:'helper.inc',line:4,severity:'fatal error',code:'100',message:'cannot read'});
});

for (const { id, label, supportsWarningsAsErrors } of testCompilers) {
  test(label + ' assembles a real plugin from a bundled include and a custom include', async () => {
    const artifact = await compile(id, '#include <amxmodx>\n#include <helper>\npublic plugin_init() { server_print("%d", helper()); }\n',
      { debug: 2 }, [{name:'helper.inc',source:'stock helper() { return 7; }\n'}]);
    assert.equal(artifact.ok, true, artifact.log.join('\n'));
    const bytes = new Uint8Array(artifact.artifact);
    assert.ok(amxxHeaderValid(bytes));
    const amx = inflateSync(bytes.slice(24));
    assert.equal(amx.readUInt16LE(4), 0xf1e0);
  });

  test(label + ' compiles explicitly included .sma, .h and .i files', async () => {
    const result = await compile(id,
      '#include <amxmodx>\n#include <header.h>\n#include <helper.sma>\n#include <data.i>\npublic plugin_init() { server_print("%d", helper() + more); }\n',
      {}, [
        {name:'helper.sma', source:'stock helper() { return helper_value; }\n'},
        {name:'header.h', source:'#define helper_value 7\n'},
        {name:'data.i', source:'const more = 3;\n'},
      ]);
    assert.ok(result.ok, result.log.join('\n'));
  });

  test(label + ' keeps independent errors and warnings and rejects malformed inputs', async () => {
    const failed = await compile(id, '#include <amxmodx>\npublic plugin_init() { not_found(); }\n');
    assert.equal(failed.ok,false);
    assert.equal(failed.artifact,null);
    assert.ok(failed.diagnostics.some(x => x.code === '017' && x.line === 2));
    for (const { logIndex, ...diagnostic } of failed.diagnostics) {
      assert.equal(Number.isInteger(logIndex), true);
      assert.deepEqual(diagnosticFor(failed.log[logIndex]), diagnostic);
    }
    const fatal = await compile(id, '#include <does_not_exist>\npublic plugin_init() {}\n');
    assert.equal(fatal.artifact,null);
    assert.ok(fatal.diagnostics.some(x => x.code === '100' && x.severity === 'fatal error'));
    const warning = '#include <amxmodx>\npublic plugin_init() { new unused; }\n';
    const allowed = await compile(id,warning);
    assert.ok(allowed.ok && allowed.diagnostics.some(x => x.code === '203' && x.severity === 'warning'), allowed.log.join('\n'));
    const blocked = await compile(id,warning,{warningsAsErrors:true});
    assert.equal(blocked.artifact,null);
    if (supportsWarningsAsErrors === false) {
      assert.match(blocked.log.join('\n'), /does not support.*-E/);
    } else {
      assert.ok(blocked.diagnostics.some(x => x.code === '203' && x.severity === 'error'));
    }
    const silenced = await compile(id,warning,{warningOverrides:'203-'});
    assert.ok(silenced.ok && silenced.diagnostics.length === 0, silenced.log.join('\n'));
  });
}

test('identify the original diagnostic log row for an editable include', async () => {
  const result = await compile(stock,
    '#include <amxmodx>\n#include <helper>\npublic plugin_init() { helper(); }\n',
    {}, [{ name: 'helper.inc', source: '// helper file\nstock helper() { unknown_native(); }\n' }]);
  assert.equal(result.ok, false);
  const issue = result.diagnostics.find(diagnostic => diagnostic.file === 'helper.inc' && diagnostic.code === '017');
  assert.equal(issue?.line, 2, result.log.join('\n'));
  assert.match(result.log[issue.logIndex], /helper\.inc\(2\).*error 017/);
});

test('the official AMXX SDK declarations match the selected release', async () => {
  const versions = [['amxx-1.8.2',182], ['amxx-1.8.3-dev+5201',183], ['amxx-1.9.0.5303',190]];
  for (const [id, numeric] of versions) {
    const result = await compile(id, `#include <amxmodx>
#if AMXX_VERSION_NUM != ${numeric}
#error Wrong SDK
#endif
public plugin_init() {}
`);
    assert.ok(result.ok, result.log.join('\n'));
  }
  const usesPrintEx = '#include <amxmodx>\n#include <message_stocks>\npublic plugin_init() { client_printex(0, print_chat, "hello"); }\n';
  const legacy = await compile('amxx-1.8.2', usesPrintEx);
  assert.equal(legacy.ok, false);
  assert.ok(legacy.diagnostics.some(x => x.code === '017' && x.message.includes('client_printex')), legacy.log.join('\n'));
  const current = await compile('amxx-1.9.0.5303', usesPrintEx);
  assert.ok(current.ok, current.log.join('\n'));
});

test('include names cannot overwrite SDK files, escape the workspace, or exceed the storage budget', async () => {
  for (const name of ['../foo.inc','/abs.inc','AmxModX.inc','project/../test.inc','Plugin.SMA','space .h','.hidden','d..x','ctl\x01.i']) {
    const r = await compile(stock,'public plugin_init() {}\n',{},[{name,source:'\n'}]);
    assert.equal(r.artifact,null);
    assert.match(r.log.join('\n'),/include name|filename/i);
  }
  const huge = await compile(stock,'é'.repeat(550000));
  assert.equal(huge.artifact,null);
  assert.match(huge.log.join('\n'),/1 MiB/);
});

test('include pack works served raw or already decoded by HTTP', async () => {
  const raw = new TextEncoder().encode('{"test.inc":"stock test() {}"}');
  const expected = { 'test.inc': 'stock test() {}' };
  assert.deepEqual(await decodeIncludePack(raw), expected);
  assert.deepEqual(await decodeIncludePack(gzipSync(raw)), expected);
});

test('compile a selected nested Pawn script with its own SDK include folder and local headers', async () => {
  const entry = 'scripting/cstrike/file.sma';
  const files = [
    { name: 'plugin.sma', source: '// Unselected starter.' },
    { name: 'scripting/include/project.inc', source: '#define FROM_PROJECT 14\n' },
    { name: 'scripting/cstrike/ui/main.inc', source: '#include "../shared.inc"\nstock helper() { return FROM_PROJECT + FROM_LOCAL; }\n' },
    { name: 'scripting/cstrike/shared.inc', source: '#define FROM_LOCAL 17\n' },
  ];
  files[2].source += 'stock missing() { bad_native(); }\n';
  const error = await compileJob({ entry, source: '#include <project>\n#include "ui/main"\npublic plugin_init() { missing(); }\n',
    includes: files, compiler: stock }, { getIncludes, loadCompiler });
  assert.equal(error.diagnostics.find(diagnostic => diagnostic.code === '017')?.file, 'scripting/cstrike/ui/main.inc', error.log.join('\n'));
  files[2].source = files[2].source.slice(0, files[2].source.lastIndexOf('stock missing'));
  for (const compiler of testCompilers) {
    const source = '#include <amxmodx>\n#include <project>\n#include "ui/main"\npublic plugin_init() { server_print("%d", helper()); }\n';
    const result = await compileJob({ entry, source, includes: files, compiler: compiler.id }, { getIncludes, loadCompiler });
    assert.ok(result.ok, compiler.id + ': ' + result.log.join('\n'));
  }

});

test('rejects project paths where a file would also be a folder', async () => {
  const failed = await compile(stock, 'public plugin_init() {}\n', {}, [
    { name: 'scripting/helpers.inc', source: '' }, { name: 'scripting/helpers.inc/other.inc', source: '' },
  ]);
  assert.equal(failed.ok, false);
  assert.match(failed.log.join('\n'), /conflict/);
});

test('Go WASI and stock AMXX emit identical d0 bytes for a plugin', { skip: !testCompilers.some(c => c.id === goWasiId) }, async () => {
  const source = '#include <amxmodx>\npublic plugin_init() { server_print("bytecode parity"); }\n';
  const [reference, candidate] = await Promise.all([stock, goWasiId].map(id => compile(id, source, {debug:0})));
  assert.equal(reference.ok, true, reference.log.join('\n'));
  assert.equal(candidate.ok, true, candidate.log.join('\n'));
  assert.deepEqual(new Uint8Array(candidate.artifact), new Uint8Array(reference.artifact));
});

test('the starter exports modern plugin metadata and fails on AMX Mod X 1.8.2', async () => {
  const component = await readFile(new URL('../vendor/pawn-playground/src/components/PawnPlayground.vue', import.meta.url), 'utf8');
  const source = component.match(/const starter = `([^\x60]+)`;/)?.[1];
  assert.ok(source);
  const fields = {
    PluginName: 'Hello Pawn',
    PluginVersion: '1.0',
    PluginAuthor: 'Playground',
    PluginURL: 'https://hlds-run.github.io/docs/',
    PluginDescription: 'Print a greeting in the server console.',
  };
  for (const { id } of testCompilers) {
    const result = await compile(id, source, { debug: 0 });
    if (id === 'amxx-1.8.2') {
      assert.equal(result.ok, false);
      assert.equal(result.artifact, null);
      assert.ok(result.diagnostics.some(item => item.code === '056'), result.log.join('\n'));
      continue;
    }
    assert.ok(result.ok, result.log.join('\n'));
    assert.equal(result.diagnostics.length, 0, id);
    const amx = inflateSync(new Uint8Array(result.artifact).slice(24));
    const data = amx.readUInt32LE(16);
    const exported = {};
    for (let at = amx.readUInt32LE(44); at < amx.readUInt32LE(48); at += 8) {
      const offset = amx.readUInt32LE(at + 4);
      const name = amx.subarray(offset, amx.indexOf(0, offset)).toString();
      if (!Object.hasOwn(fields, name)) continue;
      const start = data + amx.readUInt32LE(at);
      const values = [];
      for (let i = start; i <= amx.length - 4; i += 4) {
        const cell = amx.readUInt32LE(i);
        if (!cell) break;
        values.push(cell);
      }
      exported[name] = Buffer.from(values).toString();
    }
    assert.deepEqual(exported, fields, id);
  }
  const comparison = component.match(/title: 'Check API compatibility'.*?source: `([^\x60]+)`/s)?.[1];
  assert.ok(comparison);
  const old = await compile('amxx-1.8.2', comparison);
  assert.equal(old.ok, false);
  assert.ok(old.diagnostics.some(item => item.code === '017' && item.message.includes('client_printex')), old.log.join('\n'));
  assert.ok(old.diagnostics.every(item => item.code !== '056'), old.log.join('\n'));
  const newer = await compile('amxx-1.9.0.5303', comparison);
  assert.ok(newer.ok, newer.log.join('\n'));
});
