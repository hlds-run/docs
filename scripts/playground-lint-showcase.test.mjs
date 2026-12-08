import { access, readFile } from 'node:fs/promises';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gunzipSync } from 'node:zlib';
import { pawnLintShowcaseComplexity } from "../src/lib/playground-pawn-tools-settings.mjs";
import { amxxHeaderValid, compileJob } from '../public/playground-runtime/compile-job.mjs';
import { PAWN_LINT_RULES, PAWN_TOOLS_RUNTIME_DIR, PAWN_TOOLS_WASM } from '../public/playground-runtime/pawn-tools/manifest.mjs';
import { resolveStockEvidence } from '../public/playground-runtime/pawn-tools/stock-resolver.mjs';
import { decodePawnTool, normalizePawnTool } from '../public/playground-runtime/pawn-tools/protocol.mjs';

const runtime = new URL('../public/playground-runtime/', import.meta.url);
const asset = new URL(PAWN_TOOLS_RUNTIME_DIR + '/' + PAWN_TOOLS_WASM, runtime);
const shim = new URL('go-amxx-wasi-0.2.0/shim/index.js', runtime);
const available = await Promise.all([access(asset), access(shim)]).then(() => true, () => false);
const sdk = 'amxx-1.10.0.5490';
const sdkArchive = await readFile(new URL(sdk + '/includes.json.gz', runtime));
const files = await Promise.all([
  ['plugin.sma', 'playground_lint_showcase.sma'],
  ['language_checks.sma', 'playground_lint_showcase_language.sma'],
].map(async ([path, filename]) => ({ path, source: await readFile(new URL('../examples/' + filename, import.meta.url), 'utf8') })));

test('pinned WASI finds each configurable rule once in the two-file Lint Showcase', {
  skip: !available && process.env.PLAYGROUND_GO_WASI_REQUIRED !== '1',
}, async () => {
  assert.ok(available, 'Build the browser compiler shim and Pawn tools WASI asset first.');
  const compiled = await WebAssembly.compile(await readFile(asset));
  const { WASI, File, OpenFile, ConsoleStdout } = await import(shim);
  const request = normalizePawnTool('lint', {
    files, rules: Object.fromEntries(PAWN_LINT_RULES.map(({ id }) => [id, 'warning'])),
    complexity: pawnLintShowcaseComplexity,
    sdkContext: {
      compiler: sdk, entry: 'plugin.sma', workspacePaths: files.map(({ path }) => path),
      compilerOptions: { defines: '' },
    },
  });
  const stock = await resolveStockEvidence(request, { fetcher: async () => new Response(sdkArchive) });
  assert.equal(stock?.noExternalSymbols, true);
  const { sdkContext: _sdkContext, ...payload } = request;
  const stdout = [];
  const stderr = [];
  const wasi = new WASI(['/pawn-tools'], [], [
    new OpenFile(new File(new TextEncoder().encode(JSON.stringify({ ...payload, stock })), { readonly: true })),
    new ConsoleStdout(chunk => stdout.push(Buffer.from(chunk))),
    new ConsoleStdout(chunk => stderr.push(Buffer.from(chunk))),
  ], { debug: false });
  const instance = await WebAssembly.instantiate(compiled, { wasi_snapshot_preview1: wasi.wasiImport });
  const exit = wasi.start(instance);
  assert.equal(Buffer.concat(stderr).toString('utf8'), '');
  const { findings } = decodePawnTool('lint', Buffer.concat(stdout).toString('utf8'), exit, request);
  const actual = findings.map(({ path, rule, severity, start, end }) => {
    const source = files.find(file => file.path === path).source;
    return [path, rule, severity, start.line, Buffer.from(source).subarray(start.offset, end.offset).toString('utf8')];
  });
  assert.deepEqual(findings.map(({ rule }) => rule).sort(), PAWN_LINT_RULES.map(({ id }) => id).sort());
  assert.deepEqual(actual, [
    ['language_checks.sma', 'style.todo-comment', 'warning', 7, 'TODO:'],
    ['language_checks.sma', 'scope.unused-private-stock', 'warning', 8, 'unused_helper'],
    ['language_checks.sma', 'scope.parameter-shadows-function', 'warning', 11, 'score'],
    ['language_checks.sma', 'flow.unreachable-after-branch', 'warning', 19, 'return'],
    ['language_checks.sma', 'tags.repeated-cast', 'warning', 24, 'Badge:'],
    ['language_checks.sma', 'flow.cyclomatic-complexity', 'warning', 28, 'lint_demo_complexity'],
    ['plugin.sma', 'amxx.missing-literal-callback', 'warning', 11, '"RoundTimre"'],
    ['plugin.sma', 'amxx.literal-callback-arity', 'warning', 17, 'extra'],
    ['plugin.sma', 'amxx.deprecated-native', 'warning', 23, 'md5'],
    ['plugin.sma', 'amxx.literal-format', 'warning', 26, '"%d of %d"'],
    ['plugin.sma', 'amxx.literal-format-type', 'warning', 27, '"warm"'],
    ['plugin.sma', 'amxx.empty-array-read', 'warning', 32, '0'],
    ['plugin.sma', 'amxx.array-after-destroy', 'warning', 34, 'items'],
    ['plugin.sma', 'amxx.trie-after-destroy', 'warning', 38, 'table'],
    ['plugin.sma', 'amxx.datapack-after-destroy', 'warning', 42, 'pack'],
    ['plugin.sma', 'amxx.discarded-handle', 'warning', 45, 'ArrayCreate'],
    ['plugin.sma', 'amxx.invalid-array-cell-size', 'warning', 46, '0'],
  ]);
});

test('both Lint Showcase sources still compile with the stock browser compiler', async () => {
  const getIncludes = async () => JSON.parse(gunzipSync(sdkArchive));
  for (const { path, source } of files) {
    const result = await compileJob({
      compiler: sdk, entry: path, source, options: {},
      includes: files.filter(file => file.path !== path).map(({ path, source }) => ({ name: path, source })),
    }, { getIncludes });
    assert.ok(result.ok, result.log.join('\n'));
    assert.ok(amxxHeaderValid(new Uint8Array(result.artifact)));
    assert.deepEqual(result.diagnostics.map(({ code }) => code), path === 'plugin.sma' ? ['233'] : []);
  }
});
