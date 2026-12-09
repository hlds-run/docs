import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { compileJob } from '../public/playground-runtime/compile-job.mjs';

let resolveInspection;
globalThis.self = { postMessage: (result) => resolveInspection(result) };
const { inspectAmxx } = await import('../src/lib/amxx-inspector/runtime.mjs');

async function recover(buffer) {
  const result = new Promise((resolve) => { resolveInspection = resolve; });
  await self.onmessage({ data: { id: 1, buffer } });
  const reply = await result;
  assert.equal(reply.error, undefined);
  return reply.recovery;
}

const compiler = 'amxx-1.10.0.5490';
const getIncludes = async () => JSON.parse(gunzipSync(await readFile(
  new URL(`../public/playground-runtime/${compiler}/includes.json.gz`, import.meta.url))));
const compile = (source) => compileJob({ compiler, source, includes: [], options: { debug: 0 } }, { getIncludes });

test('recovered Inspector timer fixture recompiles without manual includes', async () => {
  const route = await readFile(new URL('../src/pages/hlds-simulator-runtime/%5Basset%5D.ts', import.meta.url), 'utf8');
  const encoded = route.match(/const fixture = Buffer\.from\('([^']+)', 'base64'\)/)?.[1];
  assert.ok(encoded, 'timer route must ship the fixture being tested');
  const sample = Buffer.from(encoded, 'base64');
  const result = await recover(sample);
  assert.equal(result.recovered, 4);
  assert.equal(result.total, 4);
  assert.deepEqual(result.warnings, []);
  assert.match(result.source, /^#include <amxmodx>$/m);
  assert.match(result.source, /^public stock const PluginName\[\] = "Deterministic Task Probe";$/m);
  assert.match(result.source, /^public stock const PluginDescription\[\] = "Replay timers with equal deadlines in a fixed order.";$/m);
  assert.doesNotMatch(result.source, /^#error/m);
  const lines = result.source.split('\n');
  for (const { name, firstLine, lastLine } of result.functions) {
    assert.ok(lines[firstLine - 1].startsWith('public ' + name + '('));
    assert.equal(lines[lastLine - 1], '}');
  }
  const rebuilt = await compile(result.source);
  assert.equal(rebuilt.ok, true, rebuilt.log.join('\n'));
  const original = await inspectAmxx(sample);
  const recompiled = await inspectAmxx(rebuilt.artifact);
  assert.deepEqual(recompiled.publics.map(({ name }) => name), original.publics.map(({ name }) => name));
  assert.deepEqual(recompiled.natives, original.natives);
  assert.deepEqual(recompiled.pubvars.map(({ name }) => name), original.pubvars.map(({ name }) => name));
  const recoveredAgain = await recover(rebuilt.artifact);
  const withoutOffsets = (source) => source.replace(/  \/\/ CODE 0x[a-f0-9]+/g, '');
  assert.equal(withoutOffsets(recoveredAgain.source), withoutOffsets(result.source));
});

test('known Cstrike and Fun calls recover with their matching module headers', async () => {
  const input = await compile(`#include <amxmodx>
#include <cstrike>
#include <fun>
public get_money() { return cs_get_user_money(1); }
public is_invulnerable() { return get_user_godmode(2); }
`);
  assert.equal(input.ok, true, input.log.join('\n'));
  const result = await recover(input.artifact);
  assert.equal(result.recovered, 2);
  assert.match(result.source, /^#include <cstrike>$/m);
  assert.match(result.source, /^#include <fun>$/m);
  assert.doesNotMatch(result.source, /^forward/m);
  const rebuilt = await compile(result.source);
  assert.equal(rebuilt.ok, true, rebuilt.log.join('\n'));
  const a = await inspectAmxx(input.artifact);
  const b = await inspectAmxx(rebuilt.artifact);
  assert.deepEqual(b.natives, a.natives);
  assert.deepEqual(b.publics.map(({ name }) => name), a.publics.map(({ name }) => name));
});

test('verified zero-argument external native stays an external dependency', async () => {
  const input = await compile('native external_provider();\npublic plugin_init() { return external_provider(); }\n');
  assert.equal(input.ok, true, input.log.join('\n'));
  const result = await recover(input.artifact);
  assert.equal(result.recovered, 1);
  assert.match(result.source, /^native external_provider\(\);$/m);
  assert.match(result.source, /return external_provider\(\);/);
  assert.doesNotMatch(result.source, /^#error/m);
  const rebuilt = await compile(result.source);
  assert.equal(rebuilt.ok, true, rebuilt.log.join('\n'));
  assert.deepEqual((await inspectAmxx(rebuilt.artifact)).natives, (await inspectAmxx(input.artifact)).natives);
});

test('untyped external arguments are documented in call order but not fabricated', async () => {
  const input = await compile('native external_provider(id, const name[]);\npublic plugin_init() { return external_provider(19, "hello"); }\n');
  assert.equal(input.ok, true, input.log.join('\n'));
  const result = await recover(input.artifact);
  assert.equal(result.recovered, 0);
  assert.match(result.source, /^#error Incomplete recovery:/m);
  assert.match(result.source, /sysreq\.c.*\(external_provider\)/);
  assert.match(result.source, /argument cells in call order.*: 0x0*13, 0x[0-9a-f]+/);
  assert.doesNotMatch(result.source, /^native external_provider/m);
  // The Emscripten command-line runner records its expected failure in Node.
  const exitCode = process.exitCode;
  try {
    const rebuilt = await compile(result.source);
    assert.equal(rebuilt.ok, false);
    assert.match(rebuilt.log.join('\n'), /Incomplete recovery/);
  } finally {
    process.exitCode = exitCode;
  }
});
