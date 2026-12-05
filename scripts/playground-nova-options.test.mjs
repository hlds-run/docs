import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { gunzipSync, inflateSync } from 'node:zlib';
import { compileJob } from '../public/playground-runtime/compile-job.mjs';
import { novaOptionTokens } from '../public/playground-runtime/nova-options.mjs';

const stock = 'amxx-1.10.0.5490';
const source = '#include <amxmodx>\npublic plugin_init() { server_print("test"); }\n';
const compile = (source, nova, options = {}, compiler = 'nova') => compileJob(
  { compiler, source, options: { nova, ...options }, includes: [] },
  { getIncludes: async entry => JSON.parse(gunzipSync(await readFile(
    new URL(`../public/playground-runtime/${entry.includePack ?? entry.id}/includes.json.gz`, import.meta.url),
  ))) },
);
const AMXX_HEADER_BYTES = 24;
const AMX_FLAGS_OFFSET = 8;
const AMX_FLAG_COMPACT = 0x04;

test('Nova extra options accept only declared switches and enum values', () => {
  assert.deepEqual(novaOptionTokens(), []);
  assert.deepEqual(novaOptionTokens({
    traceIncludes: true, estimateStack: true, compactEncoding: 'enabled',
    semicolons: 'required', parentheses: 'optional',
  }).map(({ text }) => text), ['-h', '-sui+', '-C+', '-;+', '-(-']);
  for (const invalid of [null, [], { flags: ['-p/host'] }, { traceIncludes: 'true' },
    { compactEncoding: '-C+ -l' }, { semicolons: '-i/tmp' }, { parentheses: true }, { amxLimit: 256 }]) {
    assert.throws(() => novaOptionTokens(invalid), /Invalid Nova compiler options/);
  }
});

test('Nova compiles .amxx with real include tracing, stack estimate and compact bytecode', async () => {
  const enabled = await compile(source, { traceIncludes: true, estimateStack: true, compactEncoding: 'enabled' }, { verbosity: 2 });
  const lines = enabled.log.join('\n');
  assert.equal(enabled.ok, true, lines);
  assert.match(lines, /Note: including file: \/include\/amxmodx\.inc/);
  assert.match(lines, /estimated max\. usage=\d+ cells \(\d+ bytes\)/);
  assert.equal(inflateSync(Buffer.from(enabled.artifact).subarray(AMXX_HEADER_BYTES)).readUInt16LE(AMX_FLAGS_OFFSET) &
    AMX_FLAG_COMPACT, AMX_FLAG_COMPACT);
  const disabled = await compile(source, { compactEncoding: 'disabled' });
  assert.equal(disabled.ok, true, disabled.log.join('\n'));
  assert.equal(inflateSync(Buffer.from(disabled.artifact).subarray(AMXX_HEADER_BYTES)).readUInt16LE(AMX_FLAGS_OFFSET) &
    AMX_FLAG_COMPACT, 0);
});

test('Nova syntax switches actually enforce or permit optional syntax', async () => {
  const testOptions = [
    { key: 'semicolons', src: '#include <amxmodx>\npublic plugin_init() {\n server_print("test")\n}\n', code: '001' },
    { key: 'parentheses', src: '#include <amxmodx>\npublic plugin_init() { server_print "test"; }\n', code: '076' },
  ];
  for (const { key, src, code } of testOptions) {
    const required = await compile(src, { [key]: 'required' });
    assert.equal(required.ok, false, required.log.join('\n'));
    assert.equal(required.artifact, null);
    assert.ok(required.diagnostics.some(x => x.code === code), required.log.join('\n'));
    const optional = await compile(src, { [key]: 'optional' });
    assert.equal(optional.ok, true, optional.log.join('\n'));
  }
});

test('Nova-only option object is rejected when a stock build is selected', async () => {
  const result = await compile(source, { traceIncludes: true }, {}, stock);
  assert.equal(result.ok, false);
  assert.equal(result.artifact, null);
  assert.match(result.log.join('\n'), /Nova/);
});
