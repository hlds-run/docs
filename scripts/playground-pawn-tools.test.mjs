import { createServer } from 'node:http';
import { access, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatPawn, lintPawn } from '../src/lib/playground-pawn-tools.mjs';
import { pawnLintRules } from '../src/lib/playground-pawn-tools-manifest.mjs';
import { PAWN_TOOLS_RUNTIME_DIR, PAWN_TOOLS_WASM } from '../public/playground-runtime/pawn-tools/manifest.mjs';
import { resolveStockEvidence } from '../public/playground-runtime/pawn-tools/stock-resolver.mjs';
import { decodePawnTool, normalizePawnTool } from '../public/playground-runtime/pawn-tools/protocol.mjs';

const root = new URL('../', import.meta.url);
const runtime = new URL('../public/playground-runtime/', import.meta.url);
const asset = new URL(PAWN_TOOLS_RUNTIME_DIR + '/' + PAWN_TOOLS_WASM, runtime);
const shim = new URL('go-amxx-wasi-0.2.0/shim/index.js', runtime);
const available = await Promise.all([access(asset), access(shim)]).then(() => true, () => false);
const todo = 'style.todo-comment';
const deprecatedNative = 'amxx.deprecated-native';
const missingCallback = 'amxx.missing-literal-callback';
const literalFormat = 'amxx.literal-format';
const signatureRules = ['amxx.literal-format-type', 'amxx.literal-callback-arity'];
const signatureFixture = '#include <amxmodx>\n#include <fakemeta>\npublic Tick(extra) {}\npublic plugin_init() {\n    fmt("Value: %d", "warm");\n    register_forward(FM_GetGameDescription, "Tick");\n}\n';
const handleRules = ['amxx.array-after-destroy', 'amxx.trie-after-destroy', 'amxx.datapack-after-destroy', 'amxx.empty-array-read', 'amxx.discarded-handle', 'amxx.invalid-array-cell-size'];
const handleFixture = `#include <amxmodx>
public plugin_init() {
    new Array:empty = ArrayCreate(1, 16);
    ArrayGetCell(empty, 0);
    new Array:items = ArrayCreate();
    ArrayDestroy(items);
    ArraySize(items);
    new Trie:table = TrieCreate();
    TrieDestroy(table);
    TrieGetSize(table);
    new DataPack:pack = CreateDataPack();
    DestroyDataPack(pack);
    GetPackPosition(pack);
    ArrayCreate(1);
    ArrayCreate(0);
}
`;

const literalFormatFixture = `#include <amxmodx>
public plugin_init() {
    new buf[64];
    format(buf, 63, "HP %d of %d", 50);
    fmt("Score %d vs %d", 10);
}
`;
const callbackFixture = '#include <amxmodx>\npublic plugin_init() {\n    set_task(1.0, "RoundTimre");\n}\n';
const deprecatedFixture = `#include <amxmodx>
public plugin_init() {
    new buffer[34];
    md5("input", buffer);
}
`;
const deprecatedFile = { path: 'plugin.sma', source: deprecatedFixture };
const unformatted = '\ufeffpublic test() {\r\nreturn 1\r\n}';
const lintSource = '/* 🙂 \u041a\u0438\u0440\u0438\u043b\u043b\u0438\u0446\u0430 */ // TODO: example\r\n';
const wasmRequired = process.env.PLAYGROUND_GO_WASI_REQUIRED === '1';
const stockFixture = `#include <amxmodx>
#pragma semicolon 1
public plugin_init() {
new flag = 1;
if (flag) { return 2; } else { exit 3; }
return 4;
}
`;
const stockContext = {
  compiler: 'amxx-1.10.0.5490', entry: 'plugin.sma', workspacePaths: ['plugin.sma'],
  compilerOptions: { defines: '' },
};

const languageFixture = `#pragma semicolon 1
enum Badge:BadgeCount { FirstBadge };
static stock abandoned() { return 7; }
score() { return 1; }
stock adjust(score) { return score; }
public pick(flag) {
    if (flag) {
        return 2;
    } else {
        exit 3;
    }
    return 4;
}
public main() {
    new Badge:tagged = Badge:1;
    return score() + adjust(_:Badge:Badge:tagged) + pick(1);
}
`;
const languageExpected = [
  ['scope.unused-private-stock', 'info', 3, 'abandoned'],
  ['scope.parameter-shadows-function', 'warning', 5, 'score'],
  ['flow.unreachable-after-branch', 'error', 12, 'return'],
  ['tags.repeated-cast', 'info', 16, 'Badge:'],
];
const languageSettings = Object.fromEntries(languageExpected.map(([id, severity]) => [id, severity]));


test('strict formatter preset uses fixed options on both sides of the worker boundary', () => {
  const format = options => normalizePawnTool('format', { path: 'test.sma', source: unformatted, options });
  const strict = format({ style: 'strict' });
  assert.equal(strict.options.style, 'strict');
  assert.equal(strict.options.indent, undefined);
  assert.throws(() => format({ style: 'strict', indent: 'tabs' }), /fixed formatter settings/);
  assert.throws(() => format({ style: 'strict', width: 2 }), /fixed formatter settings/);
  assert.throws(() => format({ style: 'strict', braces: 'preserve' }), /fixed formatter settings/);
});

test('validates paths, UTF-8 bytes and config before starting a worker', async () => {
  assert.deepEqual(normalizePawnTool('format', { path: 'test.sma', source: unformatted }).options,
    { style: 'default', indent: undefined, width: undefined, braces: undefined });
  for (const bad of [
    { path: '../test.sma', source: unformatted },
    { path: 'test.sma', source: '\ud83d' },
    { path: 'test.sma', source: '\u044f'.repeat(524289) },
    { path: 'test.sma', source: 'a', options: { width: 0 } },
  ]) await assert.rejects(formatPawn(bad), { code: 'invalid-input' });
  await assert.rejects(lintPawn({ files: [{ path: 'test.sma', source: lintSource }], rules: { unknown: 'warning' } }),
    { code: 'invalid-input' });
  await assert.rejects(lintPawn({ files: [{ path: 'test.sma', source: lintSource }], rules: { [todo]: 'invalid' } }),
    { code: 'invalid-input' });
  await assert.rejects(lintPawn({ files: [{ path: 'test.sma', source: '' }, { path: 'Test.SMA', source: '' }] }),
    { code: 'invalid-input' });
});

test('rejects stderr-only/trap, propagates structured exit 2, and validates result spans', () => {
  const request = normalizePawnTool('lint', { files: [{ path: 'test.sma', source: lintSource }] });
  assert.throws(() => decodePawnTool('lint', '', 2, request), { code: 'runtime-failed' });
  assert.throws(() => decodePawnTool('lint', '{"error":{"code":"invalid-input","message":"bad config"}}', 2, request),
    { code: 'invalid-input', message: 'bad config' });
  assert.throws(() => decodePawnTool('lint', '{"findings":[]}', 1, request), { code: 'runtime-failed' });
  const result = { findings: [{ path: 'test.sma', rule: todo, severity: 'info', message: 'TODO',
    start: { offset: 1, line: 1, column: 2 }, end: { offset: 500, line: 1, column: 501 } }] };
  assert.throws(() => decodePawnTool('lint', JSON.stringify(result), 0, request), { code: 'runtime-failed' });
});

test('main-thread cancellation terminates the worker and never accepts a late reply', async () => {
  const original = globalThis.Worker;
  let job, count = 0;
  globalThis.Worker = class {
    constructor(url, options) { job = this; this.url = url; this.options = options; count++; }
    terminate() { this.terminated = true; }
    postMessage(data) { this.data = data; }
  };
  try {
    const control = new AbortController();
    const pending = formatPawn({ base: '/docs/', path: 'test.sma', source: unformatted }, control.signal);
    assert.equal(job.url, `/docs/playground-runtime/${PAWN_TOOLS_RUNTIME_DIR}/worker.mjs`);
    assert.equal(job.options.type, 'module');
    control.abort();
    await assert.rejects(pending, { name: 'AbortError' });
    assert.equal(job.terminated, true);
    job.onmessage({ data: { result: { source: '', changed: true } } });
    await assert.rejects(lintPawn({ files: [{ path: 'test.sma', source: lintSource }], signal: control.signal }),
      { name: 'AbortError' });
    assert.equal(count, 1);
    const fresh = formatPawn({ path: 'test.sma', source: unformatted });
    job.onmessage({ data: { result: { source: unformatted, changed: false } } });
    assert.deepEqual(await fresh, { source: unformatted, changed: false });
    assert.equal(count, 2);
    assert.equal(job.terminated, true);
  } finally {
    if (original === undefined) delete globalThis.Worker;
    else globalThis.Worker = original;
  }
});

test('pinned WASI artifact: stdin JSON, exact output, lint coordinates and config exit', {
  skip: !available && !wasmRequired,
}, async () => {
  assert.ok(available, 'Build the browser compiler shim and Pawn tools WASI asset first.');
  const { WASI, File, OpenFile, ConsoleStdout } = await import(shim);
  const compiled = await WebAssembly.compile(await readFile(asset));
  const encode = new TextEncoder();
  async function run(value) {
    const stdout = [], stderr = [];
    const wasi = new WASI(['/pawn-tools'], [], [
      new OpenFile(new File(encode.encode(JSON.stringify(value)), { readonly: true })),
      new ConsoleStdout(chunk => stdout.push(Buffer.from(chunk))),
      new ConsoleStdout(chunk => stderr.push(Buffer.from(chunk))),
    ], { debug: false });
    const instance = await WebAssembly.instantiate(compiled, { wasi_snapshot_preview1: wasi.wasiImport });
    const exit = wasi.start(instance);
    return { exit, output: Buffer.concat(stdout).toString('utf8'), stderr: Buffer.concat(stderr).toString('utf8') };
  }
  const format = normalizePawnTool('format', { path: 'test.sma', source: unformatted, options: { style: 'stock-tabs' } });
  let result = await run(format);
  assert.equal(result.stderr, '');
  assert.deepEqual(decodePawnTool('format', result.output, result.exit, format), {
    source: unformatted.replace('\nreturn', '\n\treturn'), changed: true,
  });
  const file = { path: 'standalone.sma', source: '#pragma semicolon 1\r\n// \u044f🐱\r\nenum Badge:BadgeCount { FirstBadge };\r\npublic pick(value) { return _:Badge:Badge:value; }\r\n' };
  const safe = normalizePawnTool('preview-safe-fixes', { files: [file] });
  result = await run(safe);
  assert.deepEqual(decodePawnTool(safe.action, result.output, result.exit, safe),
    { count: 1, source: file.source.replace('Badge:Badge:value', 'Badge:value') });
  for (const [source, rules] of [
    [file.source, { 'tags.repeated-cast': 'off' }],
    ['#include <amxmodx>\r\n' + file.source, {}],
    [file.source.replace('public pick', '// pawnlint-disable-next-line tags.repeated-cast -- compatibility\r\npublic pick'), {}],
  ]) {
    const request = normalizePawnTool(safe.action, { files: [{ ...file, source }], rules });
    result = await run(request);
    assert.deepEqual(decodePawnTool(safe.action, result.output, result.exit, request), { source, count: 0 });
  }
  assert.equal((await run({ ...safe, stock: {} })).exit, 2);
  assert.equal((await run({ ...safe, files: [file, { ...file, path: 'other.sma' }] })).exit, 2);
  const files = [{ path: 'nested/test.sma', source: lintSource }, { path: 'include/demo.inc', source: lintSource }];
  const lint = normalizePawnTool('lint', { files, rules: { [todo]: 'warning' } });
  result = await run(lint);
  assert.equal(result.stderr, '');
  const { findings } = decodePawnTool('lint', result.output, result.exit, lint);
  assert.deepEqual(findings.map(f => f.path), ['include/demo.inc', 'nested/test.sma']);
  const offset = Buffer.byteLength(lintSource.slice(0, lintSource.indexOf('TODO:')));
  assert.deepEqual(findings[0].start, { offset, line: 1, column: offset + 1 });
  assert.deepEqual(findings[0].end, { offset: offset + 5, line: 1, column: offset + 6 });
  for (const rule of pawnLintRules) {
    // All settings displayed to users must be recognized by the exact build.
    const request = normalizePawnTool('lint', { files: [{ path: 'test.sma', source: '' }], rules: { [rule.id]: 'off' } });
    result = await run(request);
    assert.equal(result.exit, 0, result.stderr + result.output);
    assert.deepEqual(JSON.parse(result.output), { findings: [] });
  }
  result = await run({ action: 'lint', files, rules: { 'unknown.rule': 'info' } });
  assert.equal(result.exit, 2);
  assert.equal(result.stderr, '');
  assert.match(JSON.parse(result.output).error.message, /unknown rule/);
  const invalid = await run({ ...format, extra: true });
  assert.equal(invalid.exit, 2);
  assert.equal(invalid.stderr, '');
  assert.equal(JSON.parse(invalid.output).error.code, 'invalid-input');

  const sdkArchive = await readFile(new URL('amxx-1.10.0.5490/includes.json.gz', runtime));
  const optIn = normalizePawnTool('lint', { files: [deprecatedFile], sdkContext: stockContext,
    rules: { [deprecatedNative]: 'warning' } });
  const evidence = await resolveStockEvidence(optIn, { fetcher: async () => new Response(sdkArchive) });
  assert.equal(evidence.noExternalSymbols, true);
  const { sdkContext: _context, ...spec } = optIn;
  result = await run({ ...spec, stock: evidence });
  assert.equal(result.exit, 0, result.stderr + result.output);
  const { findings: [finding, ...rest] } = decodePawnTool('lint', result.output, result.exit, optIn);
  assert.equal(rest.length, 0);
  assert.equal(finding.rule, deprecatedNative);
  assert.equal(finding.start.line, 4);
  assert.equal(deprecatedFixture.slice(finding.start.offset, finding.end.offset), 'md5');
  assert.match(finding.message, /hash_string/);
  for (const input of [
    { ...spec, rules: { ...spec.rules, [deprecatedNative]: 'off' }, stock: evidence },
    { ...spec, stock: { ...evidence, noExternalSymbols: false } },
    { ...spec, stock: { ...evidence, includes: { ...evidence.includes, 'amxmodx.inc': evidence.includes['amxmodx.inc'] + '\n' } } },
  ]) {
    result = await run(input);
    assert.equal(result.exit, 0, result.stderr + result.output);
    assert.deepEqual(JSON.parse(result.output), { findings: [] });
  }

  const complexityRule = 'flow.cyclomatic-complexity';
  const complexityFile = { path: 'branching.sma', source: `public measure(rank, bonus) {
  switch (rank) {
    case 1, 2: return bonus;
    case 3: return rank;
    default: return 0;
  }
}
` };
  for (const [complexity, expected] of [[{ max: 2, variant: 'classic' }, 1], [{ max: 2, variant: 'modified' }, 0], [{ max: 3 }, 0]]) {
    const request = normalizePawnTool('lint', { files: [complexityFile], rules: { [complexityRule]: 'warning' }, complexity });
    result = await run(request);
    assert.equal(result.exit, 0, result.stderr + result.output);
    const { findings } = decodePawnTool('lint', result.output, result.exit, request);
    assert.equal(findings.filter(f => f.rule === complexityRule).length, expected);
  }
  for (const complexity of [{ max: -1 }, { max: 1.5 }, { variant: 'unknown' }, { extra: true }, null]) {
    assert.throws(() => normalizePawnTool('lint', { files: [complexityFile], complexity }), /complexity/i);
  }

  const crowded = normalizePawnTool('lint', { files: [{ path: 'too-many.sma', source: '// TODO: x\n'.repeat(5001) }],
    rules: { [todo]: 'info' } });
  result = await run(crowded);
  assert.equal(result.exit, 2);
  assert.equal(JSON.parse(result.output).error.code, 'output-limit');

  {
    assert.deepEqual(pawnLintRules.map(rule => rule.id).sort(), [todo, deprecatedNative, missingCallback, literalFormat, 'flow.cyclomatic-complexity', ...signatureRules, ...handleRules, ...languageExpected.map(([id]) => id)].sort());
    const file = { path: 'lint-language.sma', source: languageFixture };
    const request = normalizePawnTool('lint', { files: [file], rules: languageSettings });
    result = await run(request);
    assert.equal(result.exit, 0, result.stderr + result.output);
    const { findings } = decodePawnTool('lint', result.output, result.exit, request);
    assert.deepEqual(findings.map(({ rule, severity, start, end }) =>
      [rule, severity, start.line, file.source.slice(start.offset, end.offset)]), languageExpected);
    const defaults = normalizePawnTool('lint', { files: [file] });
    result = await run(defaults);
    assert.equal(result.exit, 0, result.stderr + result.output);
    const expectedDefaults = ['warning', 'warning', 'error', 'warning'];
    assert.deepEqual(JSON.parse(result.output).findings.map(({ severity }) => severity), expectedDefaults);
    for (const source of [
      '#include <amxmodx>\n' + file.source,
      '#if defined UNKNOWN_BRANCH\n' + file.source + '#endif\n',
    ]) {
      result = await run(normalizePawnTool('lint', { files: [{ ...file, source }], rules: languageSettings }));
      assert.equal(result.exit, 0, result.stderr + result.output);
      assert.deepEqual(JSON.parse(result.output), { findings: [] });
    }
  }
});

test('real Chromium module Worker: browser-local operations, repeated calls, cancellation', {
  skip: !process.env.PLAYGROUND_PAWN_TOOLS_BROWSER,
}, async () => {
  assert.ok(available, 'Browser test requires the built WASI artifact and shim.');
  const { chromium } = await import('playwright');
  const executablePath = process.env.PLAYGROUND_PAWN_TOOLS_BROWSER === '1'
    ? undefined : process.env.PLAYGROUND_PAWN_TOOLS_BROWSER;
  const requests = [];
  const legacyHits = new Map();
  const server = createServer(async (req, res) => {
    requests.push({ method: req.method, url: req.url });
    const path = new URL(req.url, 'http://localhost').pathname;
    // Simulate an existing browser that still caches the previous unversioned
    // worker and rule table. The main bundle may read its current source
    // modules, but the worker must never load the old public graph.
    if (path === '/docs/playground-runtime/pawn-tools/worker.mjs' ||
        path === '/docs/playground-runtime/pawn-tools-runtime-8a45670-r1/worker.mjs' ||
        path === '/docs/playground-runtime/pawn-tools-runtime-85e08b4-r1/worker.mjs' ||
        path === '/docs/playground-runtime/pawn-tools-runtime-a7c9c65-r1/worker.mjs' ||
        path === '/docs/playground-runtime/pawn-tools-runtime-203d205-r1/worker.mjs' ||
        path === '/docs/playground-runtime/pawn-tools-runtime-73be023-r1/worker.mjs') {
      legacyHits.set(path, (legacyHits.get(path) ?? 0) + 1);
      res.setHeader('content-type', 'text/javascript');
      res.setHeader('cache-control', 'max-age=3600');
      res.end('self.onmessage = () => self.postMessage({error:{code:"invalid-input",message:"Unknown linter rule or severity."}});');
      return;
    }
    if (path === '/docs/') {
      res.setHeader('content-type', 'text/html');
      res.end('<!doctype html><meta charset="utf-8"><title>Pawn tools Worker test</title>');
      return;
    }
    const match = /^\/docs\/((?:src\/lib|(?:public\/)?playground-runtime)\/[a-zA-Z0-9._/-]+)$/.exec(path);
    if (!match || match[1].split('/').some(part => part === '..')) { res.writeHead(404).end(); return; }
    const repoFile = match[1].startsWith('playground-runtime/') ? 'public/' + match[1] : match[1];
    try {
      res.setHeader('content-type', path.endsWith('.wasm') ? 'application/wasm' : path.endsWith('.gz') ? 'application/gzip' : 'text/javascript');
      res.end(await readFile(fileURLToPath(new URL(repoFile, root))));
    } catch { res.writeHead(404).end(); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  let browser;
  try {
    browser = await chromium.launch({ executablePath, args: ['--no-sandbox', ...(process.env.CHROMIUM_SINGLE_PROCESS === '1' ? ['--single-process', '--no-zygote'] : [])] });
    const page = await browser.newPage();
    // Playwright routing disables the HTTP cache. Do not route this page:
    // it loads controlled local modules and this test needs an actual warm cache.
    await page.goto(origin + '/docs/');
    const cachedLegacy = await page.evaluate(async () => {
      const reads = [];
      for (const dir of ['pawn-tools', 'pawn-tools-runtime-8a45670-r1', 'pawn-tools-runtime-85e08b4-r1', 'pawn-tools-runtime-a7c9c65-r1', 'pawn-tools-runtime-203d205-r1', 'pawn-tools-runtime-73be023-r1']) {
        for (let i = 0; i < 2; i++) reads.push(await (await fetch('/docs/playground-runtime/' + dir + '/worker.mjs')).text());
      }
      return reads;
    });
    assert.equal(cachedLegacy.length, 12);
    for (const body of cachedLegacy) assert.match(body, /Unknown linter rule or severity/);
    const out = await page.evaluate(async ({ unformatted, lintSource, todo, languageFixture, languageSettings, stockFixture, stockContext, deprecatedNative, deprecatedFixture, missingCallback, callbackFixture, literalFormat, literalFormatFixture, handleRules, handleFixture, signatureRules, signatureFixture }) => {
      const { formatPawn, lintPawn } = await import('/docs/src/lib/playground-pawn-tools.mjs');
      const control = new AbortController();
      const cancelled = formatPawn({ base: '/docs', path: 'cancel.sma', source: unformatted, signal: control.signal });
      control.abort();
      const cancelName = await cancelled.catch(err => err.name);
      const formatted = await formatPawn({ base: '/docs', path: 'test.sma', source: unformatted, options: { width: 2, braces: 'space' } });
      const second = await formatPawn({ base: '/docs', path: 'test.sma', source: formatted.source, options: { width: 2, braces: 'space' } });
      const lint = await lintPawn({ base: '/docs', files: [{ path: 'test.sma', source: lintSource }], rules: { [todo]: 'error' } });
      const language = await lintPawn({
        base: '/docs', files: [{ path: 'language.sma', source: languageFixture }], rules: languageSettings,
      });
      const stockFormat = (source, sdkContext) => formatPawn({ base: '/docs', path: 'plugin.sma', source, sdkContext });
      const stockLint = (source, sdkContext) => lintPawn({ base: '/docs', files: [{ path: 'plugin.sma', source }], sdkContext });
      const stockChanged = await stockFormat(stockFixture, stockContext);
      const stockFound = await stockLint(stockFixture, stockContext);
      const macro = stockFixture.replace('#pragma', '#define wrap(%1) (%1)\n#pragma');
      const custom = stockFixture.replace('#pragma', '#include <custom>\n#pragma');
      const fallback = [];
      for (const [source, context] of [
        [stockFixture, { ...stockContext, workspacePaths: [...stockContext.workspacePaths, 'include/CellArray.p'] }],
        [stockFixture, { ...stockContext, compilerOptions: { ...stockContext.compilerOptions, defines: 'FLAG=1' } }],
        [stockFixture, { ...stockContext, workspacePaths: [...stockContext.workspacePaths, 'sub/default.inc'] }],
        [stockFixture, { ...stockContext, compiler: 'nova' }],
        [macro, stockContext],
        [custom, { ...stockContext, workspacePaths: [...stockContext.workspacePaths, 'custom.inc'] }],
      ]) {
        fallback.push([!(await stockFormat(source, context)).changed, (await stockLint(source, context)).findings.length]);
      }
      const runDeprecated = (source, sdkContext, enabled) => lintPawn({
        base: '/docs', files: [{ path: 'plugin.sma', source }], sdkContext,
        ...(enabled === 'default' ? {} : { rules: { [deprecatedNative]: enabled ? 'warning' : 'off' } }),
      });
      const depDefault = await runDeprecated(deprecatedFixture, stockContext, 'default');
      const depOff = await runDeprecated(deprecatedFixture, stockContext, false);
      const depFound = await runDeprecated(deprecatedFixture, stockContext, true);
      const depFallback = [];
      for (const [source, context] of [
        [deprecatedFixture, { ...stockContext, compiler: 'nova' }],
        [deprecatedFixture, { ...stockContext, compilerOptions: { defines: 'FLAG=1' } }],
        [deprecatedFixture, { ...stockContext, workspacePaths: ['plugin.sma', 'include/AMXMODX.inc'] }],
        ['#include <missing>\n' + deprecatedFixture, stockContext],
        [deprecatedFixture.replace('public plugin_init()', '#define md5(%1,%2) format(%2, 33, %1)\npublic plugin_init()'), stockContext],
        [deprecatedFixture.replace('#include <amxmodx>', 'native md5(x, y);'), stockContext],
      ]) depFallback.push((await runDeprecated(source, context, true)).findings);
      const callback = async (source, sdkContext, enabled = true) => (await lintPawn({
        base: '/docs', files: [{ path: 'plugin.sma', source }], sdkContext,
        rules: { [missingCallback]: enabled ? 'warning' : 'off' },
      })).findings;
      const callbackOff = await callback(callbackFixture, stockContext, false);
      const callbackFound = await callback(callbackFixture, stockContext);
      const callbackSkipped = [];
      for (const [source, context] of [
        [callbackFixture + 'public RoundTimre() {}', stockContext],
        [callbackFixture.replace('"RoundTimre"', 'callbackName'), stockContext],
        [callbackFixture.replace('#include <amxmodx>', '#include <unknown_header>'), stockContext],
        [callbackFixture, { ...stockContext, compiler: 'nova' }],
      ]) callbackSkipped.push(await callback(source, context));
      const lintFormat = async (source, sdkContext, enabled = true) => (await lintPawn({
        base: '/docs', files: [{ path: 'plugin.sma', source }], sdkContext,
        ...(enabled === 'default' ? {} : { rules: { [literalFormat]: enabled ? 'warning' : 'off' } }),
      })).findings;
      const literalFormatFound = await lintFormat(literalFormatFixture, stockContext);
      const originalContract = '// pawnlint-format 2 4\nnative notify(id, const text[], flags, any:...);\npublic example() { notify(0, "%d", 0); }\n';
      const customContractFound = await lintFormat(originalContract, undefined);
      const customContractFixed = await lintFormat(originalContract.replace('"%d", 0);', '"%d", 0, 7);'), undefined);
      const customContractAbsent = await lintFormat(originalContract.split('\n').slice(1).join('\n'), undefined);

      const localRoot = '#include "fmt-contract.inc"\npublic example() { notify(0, "%d", 0); }\n';
      const localHeader = { path: 'fmt-contract.inc', source: originalContract.split('\n').slice(0, 2).join('\n') + '\n' };
      const lintProject = async (source, headers) => (await lintPawn({
        base: '/docs', files: [{ path: 'plugin.sma', source }, ...headers],
        rules: { [literalFormat]: 'warning' },
      })).findings;
      const projectFound = await lintProject(localRoot, [localHeader]);
      const projectFixed = await lintProject(localRoot.replace('"%d", 0);', '"%d", 0, 7);'), [localHeader]);
      const projectMissing = await lintProject(localRoot, []);

      const mixedHeader = { ...localHeader, path: 'api/' + localHeader.path };
      const mixedRoot = '#include <amxmodx>\n' + localRoot.replace('fmt-contract.inc', mixedHeader.path)
        .replace('notify(0, "%d", 0);', 'notify(0, "%d", 0); server_print("%s");');
      const mixedContext = { ...stockContext, workspacePaths: ['plugin.sma', mixedHeader.path] };
      const lintMixed = async (source, headers, sdkContext = mixedContext) => (await lintPawn({
        base: '/docs', files: [{ path: 'plugin.sma', source }, ...headers], sdkContext,
        rules: { [literalFormat]: 'warning' },
      })).findings;
      const mixedFound = await lintMixed(mixedRoot, [mixedHeader]);
      const mixedFixed = await lintMixed(mixedRoot.replace('"%d", 0);', '"%d", 0, 7);')
        .replace('server_print("%s");', 'server_print("%s", "ok");'), [mixedHeader]);
      const mixedMissing = await lintMixed(mixedRoot, []);
      const mixedShadow = await lintMixed(mixedRoot, [mixedHeader], {
        ...mixedContext, workspacePaths: [...mixedContext.workspacePaths, 'local/AmxModX.INC'],
      });

      const ordinaryHeader = { path: 'notify.inc', source: 'native notify(const text[], any:...);\n' };
      const ordinaryContext = { ...stockContext, workspacePaths: ['plugin.sma', ordinaryHeader.path] };
      const ordinaryCode = '#include <amxmodx>\n#include "notify.inc"\npublic plugin_init() { notify("%s"); show_hudmessage(0, "Score: %d"); }\n';
      const lintOrdinary = async (source, header = ordinaryHeader) => (await lintPawn({
        base: '/docs', files: [{ path: 'plugin.sma', source }, header], sdkContext: ordinaryContext,
      })).findings.filter(f => f.rule === literalFormat);
      const ordinaryFound = await lintOrdinary(ordinaryCode);
      const ordinaryFixed = await lintOrdinary(ordinaryCode.replace('"Score: %d");', '"Score: %d", 7);'));
      const guardedHeader = {
        ...ordinaryHeader,
        source: '// Ordinary header\n#if defined _notify_included\n#endinput\n#endif\n#define _notify_included\n' + ordinaryHeader.source,
      };
      const guardedCode = ordinaryCode.replace('#include <amxmodx>\n#include "notify.inc"', '#include "notify.inc"\n#include <amxmodx>');
      const guardedFound = await lintOrdinary(guardedCode, guardedHeader);
      const guardedFixed = await lintOrdinary(guardedCode.replace('"Score: %d");', '"Score: %d", 7);'), guardedHeader);
      const wrapCode = '#include <amxmodx>\nstock make_text(out[], cap, const msg[], any:...) { return vformat(out, cap, msg, 4); }\n'
        + 'public plugin_init() { new b[64]; make_text(b, 63, "Score: %d"); }\n';
      const lintWrap = async source => (await lintPawn({
        base: '/docs', files: [{ path: 'plugin.sma', source }], sdkContext: stockContext,
      })).findings.filter(f => f.rule === literalFormat);
      const wrapFound = await lintWrap(wrapCode);
      const wrapFixed = await lintWrap(wrapCode.replace('"Score: %d");', '"Score: %d", 7);'));
      const wrapWrongIndex = await lintWrap(wrapCode.replace('msg, 4);', 'msg, 3);'));

      const logCode = '#include <amxmodx>\n'
        + 'stock audit(const msg[], any:...) { new buf[128]; vformat(buf, charsmax(buf), msg, 2); server_print("%s", buf); }\n'
        + 'public plugin_init() { audit("Score: %d"); }\n';
      const logFound = await lintWrap(logCode);
      const logFixed = await lintWrap(logCode.replace('"Score: %d");', '"Score: %d", 7);'));
      const logConditional = await lintWrap(logCode.replace('vformat(buf,', 'if (msg[0]) vformat(buf,'));
      const logWithStock = await lintWrap(logCode.replace('audit("Score: %d");', 'audit("Score: %d", 7); server_print("Direct: %d");'));

      const implicitLogCode = ['#include <amxmodx>', '#pragma semicolon 0',
        'stock audit(const msg[], any:...) {', 'new buf[128]',
        'vformat(buf, charsmax(buf), msg, 2)', 'server_print("%s", buf)', '}',
        'public plugin_init() {', 'audit("Score: %d")', '}', ''].join('\n');
      const implicitLogFound = await lintWrap(implicitLogCode);
      const implicitLogFixed = await lintWrap(implicitLogCode.replace('"Score: %d")', '"Score: %d", 7)'));
      const implicitLogStrict = await lintWrap(implicitLogCode.replace('semicolon 0', 'semicolon 1'));
      const failStateCode = ['#include <amxmodx>', 'public plugin_init() {',
        'set_fail_state("Raw %s");', 'set_fail_state("Score %d of %d", 7);', '}'].join('\n');
      const failStateFindings = await lintWrap(failStateCode);
      const failStateFixed = await lintWrap(failStateCode.replace('of %d", 7)', 'of %d", 7, 9)'));
      const joinedFormatCode = ['#include <amxmodx>', 'public plugin_init() {',
        'server_print(("Score %" + "d"));', 'server_print("100%" + "%");', '}'].join('\n');
      const joinedFormatFindings = (await lintWrap(joinedFormatCode)).map(f => [
        f.rule, f.start.line, joinedFormatCode.slice(f.start.offset, f.end.offset),
      ]);
      const joinedFormatFixed = await lintWrap(joinedFormatCode.replace('+ "d"));', '+ "d"), 7);'));
      const spacedFormatCode = ['#include <amxmodx>', 'public plugin_init() {',
        'server_print("Team^t%d^r^nScore: %d", 7);', 'server_print("100%%^n");', '}'].join('\n');
      const spacedFormatFindings = (await lintWrap(spacedFormatCode)).map(f => [
        f.rule, f.start.line, spacedFormatCode.slice(f.start.offset, f.end.offset),
      ]);
      const spacedFormatFixed = await lintWrap(spacedFormatCode.replace('Score: %d", 7)', 'Score: %d", 7, 9)'));

      const colorCode = ['#include <amxmodx>', 'public plugin_init() {',
        'client_print_color(0, 0, "^4Score: ^1%d / ^3%d", 7);',
        'client_print_color(0, 0, "^4 100%%");',
        'client_print_color(0, 0, "^0; %d");', '}'].join('\n');
      const colorFormatFindings = (await lintWrap(colorCode)).map(f => [
        f.rule, f.start.line, colorCode.slice(f.start.offset, f.end.offset),
      ]);
      const colorFormatFixed = await lintWrap(colorCode.replace('/ ^3%d", 7)', '/ ^3%d", 7, 9)'));

      const paddingCode = ['#include <amxmodx>', 'public plugin_init() {',
        'server_print("%0-8d / %d", 7);',
        'server_print("%-08d / %d", 7, 9);',
        'server_print("%0-8q / %d", 7);', '}'].join('\n');
      const paddingFindings = (await lintWrap(paddingCode)).map(f => [
        f.rule, f.start.line, paddingCode.slice(f.start.offset, f.end.offset),
      ]);
      const paddingFixed = await lintWrap(paddingCode.replace('/ %d", 7);', '/ %d", 7, 9);'));

      const parameterFormatType = 'amxx.literal-format-type';
      const parameterCode = ['#include <amxmodx>', 'public plugin_init() { show_count(3); }',
        'stock show_count(count) {', 'server_print("Players: %s", count);', '}'].join('\n');
      const lintParameters = async source => (await lintPawn({
        base: '/docs', files: [{ path: 'plugin.sma', source }], sdkContext: stockContext,
      })).findings.filter(f => f.rule === parameterFormatType).map(f => [
        f.rule, f.severity, f.start.line, source.slice(f.start.offset, f.end.offset),
      ]);
      const parameterFindings = await lintParameters(parameterCode);
      const parameterFixed = await lintParameters(parameterCode.replace('%s', '%d'));
      const groupedParameterCode = parameterCode.replace('", count)', '", ((count)))');
      const groupedParameterFindings = await lintParameters(groupedParameterCode);
      const groupedParameterFixed = await lintParameters(groupedParameterCode.replace('%s', '%d'));
      const groupedComputedSkipped = await lintParameters(groupedParameterCode.replace('((count))', '(count + 1)'));

      const literalFormatDefault = await lintFormat(literalFormatFixture, stockContext, 'default');
      const literalFormatOff = await lintFormat(literalFormatFixture, stockContext, false);
      const literalFormatSkipped = [];
      for (const [source, context] of [
        [literalFormatFixture.replace('50);', '50, 100);').replace('10);', '10, 20);'), stockContext],
        [literalFormatFixture.replace('"HP %d of %d"', '"%L %d"').replace('"Score %d vs %d"', 'description'), stockContext],
        [literalFormatFixture, {...stockContext, compiler: 'nova'}],
      ]) literalFormatSkipped.push(await lintFormat(source, context));
      const lintHandles = async (sdkContext, enabled) => (await lintPawn({
        base: '/docs', files: [{ path: 'plugin.sma', source: handleFixture }], sdkContext,
        ...(enabled === 'default' ? {} : { rules: Object.fromEntries(handleRules.map(rule => [rule, enabled ? 'warning' : 'off'])) }),
      })).findings;
      const lintSignatures = async (sdkContext, enabled) => (await lintPawn({
        base: '/docs', files: [{ path: 'plugin.sma', source: signatureFixture }], sdkContext,
        rules: Object.fromEntries(signatureRules.map(rule => [rule, enabled ? 'warning' : 'off'])),
      })).findings;
      const signatureOff = await lintSignatures(stockContext, false);
      const signatureFound = await lintSignatures(stockContext, true);
      const signatureSkipped = await lintSignatures({...stockContext, workspacePaths: ['plugin.sma', 'nested/Fakemeta_Const.inc']}, true);
      const handleOff = await lintHandles(stockContext, false);
      const handleFound = await lintHandles(stockContext, true);
      const handleDefault = await lintHandles(stockContext, 'default');
      const handleSkipped = await lintHandles({...stockContext, compiler: 'nova'}, true);
      return { cancelName, formatted, second, lint, language, stockChanged, stockFound, fallback,
        depFound, depDefault, depOff, depFallback, callbackOff, callbackFound, callbackSkipped,
        literalFormatFound, literalFormatDefault, literalFormatOff, literalFormatSkipped, customContractFound, customContractFixed, customContractAbsent, projectFound, projectFixed, projectMissing, mixedFound, mixedFixed, mixedMissing, mixedShadow, ordinaryFound, ordinaryFixed, guardedFound, guardedFixed, wrapFound, wrapFixed, wrapWrongIndex, logFound, logFixed, logConditional, logWithStock, implicitLogFound, implicitLogFixed, implicitLogStrict, failStateFindings, failStateFixed, joinedFormatFindings, joinedFormatFixed, spacedFormatFindings, spacedFormatFixed, colorFormatFindings, colorFormatFixed, paddingFindings, paddingFixed, parameterFindings, parameterFixed, groupedParameterFindings, groupedParameterFixed, groupedComputedSkipped, handleOff, handleFound, handleDefault, handleSkipped, signatureOff, signatureFound, signatureSkipped };
    }, { unformatted, lintSource, todo, languageFixture, languageSettings, stockFixture, stockContext, deprecatedNative, deprecatedFixture, missingCallback, callbackFixture, literalFormat, literalFormatFixture, handleRules, handleFixture, signatureRules, signatureFixture });
    assert.equal(out.cancelName, 'AbortError');
    assert.deepEqual(out.formatted, { source: unformatted.replace('\nreturn', '\n  return'), changed: true });
    assert.deepEqual(out.second, { source: out.formatted.source, changed: false });
    assert.equal(out.lint.findings.length, 1);
    assert.equal(out.lint.findings[0].severity, 'error');
    assert.deepEqual(out.language.findings.map(f => f.rule), languageExpected.map(([id]) => id));
    assert.equal(out.stockChanged.changed, true);
    assert.ok(out.stockChanged.source.includes('    new flag'));
    assert.deepEqual(out.stockFound.findings.map(({ rule, start }) => [rule, start.line]), [['flow.unreachable-after-branch', 6]]);
    assert.deepEqual(out.fallback, Array.from({ length: 6 }, () => [true, 0]));
    assert.deepEqual(out.depDefault.findings, out.depFound.findings);
    assert.deepEqual(out.depOff.findings, []);
    assert.deepEqual(out.depFallback, Array.from({length: 6}, () => []));
    assert.deepEqual(out.depFound.findings.map(({ rule, start, end }) =>
      [rule, start.line, deprecatedFixture.slice(start.offset, end.offset)]), [[deprecatedNative, 4, 'md5']]);
    assert.match(out.depFound.findings[0].message, /hash_string/);
    assert.ok(requests.some(r => r.url === '/docs/playground-runtime/amxx-1.10.0.5490/includes.json.gz'));
    assert.equal(legacyHits.get('/docs/playground-runtime/pawn-tools/worker.mjs'), 1);
    assert.equal(legacyHits.get('/docs/playground-runtime/pawn-tools-runtime-8a45670-r1/worker.mjs'), 1);
    assert.equal(legacyHits.get('/docs/playground-runtime/pawn-tools-runtime-85e08b4-r1/worker.mjs'), 1);
    assert.equal(legacyHits.get('/docs/playground-runtime/pawn-tools-runtime-a7c9c65-r1/worker.mjs'), 1);
    assert.equal(legacyHits.get('/docs/playground-runtime/pawn-tools-runtime-203d205-r1/worker.mjs'), 1);
    assert.equal(legacyHits.get('/docs/playground-runtime/pawn-tools-runtime-73be023-r1/worker.mjs'), 1);
    assert.deepEqual(out.customContractFound.map(f => [f.rule, f.severity, f.start.line]), [[literalFormat, 'warning', 3]]);
    assert.match(out.customContractFound[0].message, /notify format describes 1 variadic arguments; only 0 supplied/);
    assert.deepEqual(out.customContractFixed, []);
    assert.deepEqual(out.customContractAbsent, []);
    assert.deepEqual(out.projectFound.map(f => [f.path, f.rule, f.start.line]), [['plugin.sma', literalFormat, 2]]);
    assert.deepEqual(out.projectFixed, []);
    assert.deepEqual(out.projectMissing, []);
    assert.deepEqual(out.mixedFound.map(f => [f.path, f.rule, f.start.line]), [
      ['plugin.sma', literalFormat, 3], ['plugin.sma', literalFormat, 3],
    ]);
    assert.match(out.mixedFound[0].message, /notify format describes 1 variadic arguments; only 0 supplied/);
    assert.match(out.mixedFound[1].message, /server_print format describes 1 variadic arguments; only 0 supplied/);
    assert.deepEqual(out.mixedFixed, []);
    assert.deepEqual(out.mixedMissing, []);
    assert.deepEqual(out.mixedShadow, []);
    assert.deepEqual(out.ordinaryFound.map(f => [f.path, f.rule, f.severity, f.start.line]), [
      ['plugin.sma', literalFormat, 'error', 3],
    ]);
    assert.match(out.ordinaryFound[0].message, /show_hudmessage format describes 1 variadic arguments; only 0 supplied/);
    assert.deepEqual(out.ordinaryFixed, []);
    assert.deepEqual(out.guardedFound, out.ordinaryFound);
    assert.deepEqual(out.guardedFixed, []);
    assert.deepEqual(out.wrapFound.map(f => [f.path, f.rule, f.severity, f.start.line]), [
      ['plugin.sma', literalFormat, 'error', 3],
    ]);
    assert.match(out.wrapFound[0].message, /make_text format describes 1 variadic arguments; only 0 supplied/);
    assert.deepEqual(out.wrapFixed, []);
    assert.deepEqual(out.wrapWrongIndex, []);

    assert.deepEqual(out.logFound.map(f => [f.path, f.rule, f.severity, f.start.line]), [
      ['plugin.sma', literalFormat, 'error', 3],
    ]);
    assert.match(out.logFound[0].message, /audit format describes 1 variadic arguments; only 0 supplied/);
    assert.deepEqual(out.logFixed, []);
    assert.deepEqual(out.logConditional, []);
    assert.equal(out.logWithStock.length, 1);
    assert.match(out.logWithStock[0].message, /server_print format describes 1 variadic arguments; only 0 supplied/);

    assert.deepEqual(out.implicitLogFound.map(f => [f.rule, f.start.line]), [[literalFormat, 9]]);
    assert.match(out.implicitLogFound[0].message, /audit format describes 1 variadic arguments; only 0 supplied/);
    assert.deepEqual(out.implicitLogFixed, []);
    assert.deepEqual(out.implicitLogStrict, []);
    assert.deepEqual(out.failStateFindings.map(f => [f.rule, f.start.line]), [[literalFormat, 4]]);
    assert.match(out.failStateFindings[0].message, /set_fail_state format describes 2 variadic arguments; only 1 supplied/);
    assert.deepEqual(out.failStateFixed, []);
    assert.deepEqual(out.joinedFormatFindings, [[literalFormat, 3, '"Score %" + "d"']]);
    assert.deepEqual(out.joinedFormatFixed, []);
    assert.deepEqual(out.spacedFormatFindings, [[literalFormat, 3, '"Team^t%d^r^nScore: %d"']]);
    assert.deepEqual(out.spacedFormatFixed, []);
    assert.deepEqual(out.colorFormatFindings, [[literalFormat, 3, '"^4Score: ^1%d / ^3%d"']]);
    assert.deepEqual(out.colorFormatFixed, []);
    assert.deepEqual(out.paddingFindings, [[literalFormat, 3, '"%0-8d / %d"']]);
    assert.deepEqual(out.paddingFixed, []);
    assert.deepEqual(out.parameterFindings, [['amxx.literal-format-type', 'error', 4, 'count']]);
    assert.deepEqual(out.parameterFixed, []);
    assert.deepEqual(out.groupedParameterFindings, [['amxx.literal-format-type', 'error', 4, 'count']]);
    assert.deepEqual(out.groupedParameterFixed, []);
    assert.deepEqual(out.groupedComputedSkipped, []);

    assert.deepEqual(out.signatureOff, []);
    assert.deepEqual(out.signatureSkipped, []);
    assert.deepEqual(out.signatureFound.map(({ rule, start, end }) =>
      [rule, start.line, signatureFixture.slice(start.offset, end.offset)]), [
      [signatureRules[1], 3, 'extra'], [signatureRules[0], 5, '"warm"'],
    ]);
    assert.deepEqual(out.handleOff, []);
    assert.deepEqual(out.handleSkipped, []);
    assert.deepEqual(out.handleFound.map(({ rule, start, end }) =>
      [rule, start.line, handleFixture.slice(start.offset, end.offset)]), [
      [handleRules[3], 4, '0'], [handleRules[0], 7, 'items'], [handleRules[1], 10, 'table'], [handleRules[2], 13, 'pack'],
      [handleRules[4], 14, 'ArrayCreate'], [handleRules[5], 15, '0'],
    ]);
    assert.deepEqual(out.handleDefault.map(({ rule, severity }) => [rule, severity]),
      out.handleFound.map(({ rule }) => [rule, pawnLintRules.find(entry => entry.id === rule).defaultSeverity]));
    assert.deepEqual(out.literalFormatOff, []);
    assert.deepEqual(out.literalFormatDefault, out.literalFormatFound.map(finding => ({ ...finding, severity: 'error' })));
    assert.deepEqual(out.literalFormatSkipped, [[], [], []]);
    assert.deepEqual(out.literalFormatFound.map(({ rule, start, end }) =>
      [rule, start.line, literalFormatFixture.slice(start.offset, end.offset)]), [
      [literalFormat, 4, '"HP %d of %d"'], [literalFormat, 5, '"Score %d vs %d"'],
    ]);
    assert.ok(out.literalFormatFound.every(f => /describes 2 variadic arguments; only 1 supplied/.test(f.message)));
    assert.deepEqual(out.callbackOff, []);
    assert.deepEqual(out.callbackSkipped, [[], [], [], []]);
    assert.deepEqual(out.callbackFound.map(({ rule, start, end }) =>
      [rule, start.line, callbackFixture.slice(start.offset, end.offset)]), [[missingCallback, 3, '"RoundTimre"']]);
    for (const file of ['worker.mjs', 'manifest.mjs', 'protocol.mjs', 'stock-context.mjs', 'stock-resolver.mjs', PAWN_TOOLS_WASM]) {
      assert.ok(requests.some(r => r.url === `/docs/playground-runtime/${PAWN_TOOLS_RUNTIME_DIR}/${file}`), file);
    }
    assert.ok(requests.every(r => r.method === 'GET' && !r.url.includes('?')));
  } finally {
    await browser?.close();
    await new Promise(resolve => server.close(resolve));
  }
});
