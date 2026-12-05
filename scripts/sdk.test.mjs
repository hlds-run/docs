import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { parseCpp } from './cpp.mjs';
import { extractRelease } from './extract.mjs';
import { publishedSourceReleases, sdkReleases, sourceImport, sourcePath, upstreamSource } from './sdk.mjs';

const releases = new Map(sdkReleases().map(release => [release.sdk, release]));

const pinnedDeclarations = [
  ['reapi', 'RegisterHookChain', 161, 'native', /^native HookChain:RegisterHookChain\(/],
  ['amxxeasyhttp', 'ezhttp_get', 314, 'native', /^native EzHttpRequest:ezhttp_get\(/],
  ['rehlds', 'IRehldsApi::GetFuncs', 448, 'function', /^virtual const RehldsFuncs_t\* GetFuncs\(\) = 0;/],
  ['regamedll', 'IReGameApi::GetFuncs', 844, 'function', /^virtual const ReGameFuncs_t \*GetFuncs\(\) = 0;/],
];

for (const [sdk, name, line, kind, pattern] of pinnedDeclarations) {
  test(`${sdk} catalogs ${name} at its pinned source line`, () => {
    const release = releases.get(sdk);
    const diagnostics = [];
    const records = extractRelease(release, { report: message => diagnostics.push(message) });
    assert.deepEqual(diagnostics, []);
    const record = records.find(record => record.name === name);
    assert.equal(record.kind, kind);
    assert.equal(record.location.line, line);
    assert.match(record.signature, pattern);
    const path = record.location.path;
    const source = readFileSync(sourcePath(release, path), 'utf8');
    assert.match(source.split('\n')[line - 1].trimStart(), pattern);
    assert.ok(upstreamSource(release, path, '#L' + line).includes(`/blob/${release.revision}/`));
  });
}

test('the released ReAPI version include uses the artifact fallback', () => {
  const reapi = releases.get('reapi');
  const version = extractRelease(reapi).find(record => record.name === 'REAPI_VERSION_MAJOR');
  assert.match(version.signature, /^#define REAPI_VERSION_MAJOR 5$/);
  assert.match(sourcePath(reapi, version.location.path), /[/\\]vendored[/\\]/);
  assert.equal(upstreamSource(reapi, version.location.path), reapi.fallback.asset);
});

test('public C++ scope, overload identity and function tables use the declaration tree', () => {
  const fixture = `namespace sdk {
    class Api {
      int internal;
    public:
      void read(int index);
      void read(int item) const;
      void read(const char *text);
      void read(const char* label);
      using Callback = void (*)(int);
    };
    struct Funcs { int (*lookup)(const char *name); };
  }`;
  const { records, diagnostics } = parseCpp(fixture, 'public.hpp');
  assert.deepEqual(diagnostics, []);
  assert.ok(!records.some(record => record.name.endsWith('::internal')));
  const reads = records.filter(record => record.name === 'sdk::Api::read');
  assert.equal(new Set(reads.map(record => record.id)).size, 3);
  assert.equal(reads[2].id, reads[3].id);
  assert.equal(records.find(record => record.name === 'sdk::Api::Callback').kind, 'type');
  assert.equal(records.find(record => record.name === 'sdk::Funcs::lookup').kind, 'member');
});

test('unsupported C++ syntax produces a source-located diagnostic', () => {
  const { records, diagnostics } = parseCpp('struct Api { int x, y; };', 'public.hpp');
  assert.deepEqual(records.map(record => record.name), ['Api']);
  assert.deepEqual(diagnostics, ['public.hpp:1: multiple C++ declarators in one declaration']);
});

test('Valve HLSDK exposes the server tables and their original declaration lines', () => {
  const diagnostics = [];
  const records = extractRelease(releases.get('hlsdk'), { report: message => diagnostics.push(message) });
  assert.deepEqual(diagnostics, []);
  const byName = new Map(records.map(record => [record.name, record]));
  for (const [name, path, line] of [
    ['enginefuncs_t', 'engine/eiface.h', 107],
    ['DLL_FUNCTIONS', 'engine/eiface.h', 427],
    ['NEW_DLL_FUNCTIONS', 'engine/eiface.h', 519],
    ['edict_t', 'common/const.h', 763],
    ['entvars_t', 'engine/progdefs.h', 58],
    ['globalvars_t', 'engine/progdefs.h', 21],
  ]) assert.deepEqual([byName.get(name).location.path, byName.get(name).location.line], [path, line]);
  assert.match(byName.get('enginefuncs_t::pfnPrecacheModel').signature, /\(\*pfnPrecacheModel\)/);
  assert.match(byName.get('saverestore_s').signature, /^struct saverestore_s\s*\{/);
});

test('C and C++ aggregate records retain their contents for header catalogs', () => {
  const { records } = parseCpp(`
    // Values selected by a plugin.
    typedef enum { Disabled, Enabled } Mode;
    struct Options { int retries; };
    class Interface { public: void apply(); };
  `, 'public.hpp');
  const byName = new Map(records.map(record => [record.name, record]));
  assert.equal(byName.get('Mode').documentation, 'Values selected by a plugin.');
  assert.equal(byName.get('Mode').aggregate, true);
  assert.match(byName.get('Mode').signature, /Disabled, Enabled/);
  assert.equal(byName.get('Options').aggregate, true);
  assert.match(byName.get('Options').signature, /int retries;.*};/);
  assert.equal(byName.get('Interface').aggregate, undefined);
});


test('Half-Life Stocks catalogs public declarations and links upstream without mirroring prose or raw source', () => {
  const release = releases.get('hlstocks');
  assert.equal(release.revision, '08bbd317fdea7ab52478e53d28c2f5b20e2cf1af');
  assert.equal(release.sourcePublication, 'upstream-only');
  assert.deepEqual(release.notices, []);
  const published = publishedSourceReleases();
  assert.ok(published.some(item => item.sdk === 'amxx'));
  assert.ok(published.every(item => item.sdk !== 'hlstocks'));
  const diagnostics = [];
  const records = extractRelease(release, { report: message => diagnostics.push(message) });
  assert.deepEqual(diagnostics, []);
  assert.equal(records.length, 38);
  assert.ok(records.every(record => /^(?:hl_|HL_)/.test(record.name) && record.documentation == null &&
    record.params.every(parameter => !parameter.description) && !record.notes && !record.section && !record.returns));
  const score = records.find(record => record.name === 'hl_set_user_score');
  assert.deepEqual([score.kind, score.location.line], ['stock', 142]);
  assert.match(score.signature, /^stock hl_set_user_score\(client, frags, deaths\)$/);
  assert.equal(upstreamSource(release, score.location.path, '#L142'), release.repository +
    '/blob/' + release.revision + '/' + score.location.path + '#L142');
  assert.throws(() => sourceImport(release, score.location.path), /local source publication disabled/);
  const page = readFileSync('src/content/docs/reference/hlstocks/hlstocks/hl_set_user_score.md', 'utf8');
  assert.match(page, /Upstream declaration.*#L142/);
  assert.doesNotMatch(page, /\/source\/|m_iDeaths|ScoreInfo/);
});

test('third-party viewers keep exact native line links without replacing reviewed reference prose', () => {
  for (const [sdk, module, name, line] of [
    ['addtofullpack-manager', 'addtofullpack_manager', 'fullpack_nocollision_disable', 236],
    ['environmentvariables', 'EnvironmentVariables', 'GetEnvironmentVariable', 33],
  ]) {
    const release = releases.get(sdk);
    assert.ok(publishedSourceReleases().includes(release));
    const { location, documentation } = extractRelease(release).find(record => record.name === name);
    assert.equal(location.line, line);
    if (sdk === 'environmentvariables') assert.match(documentation, /Retrieves the environment variable value/);
    else assert.equal(documentation, null);
    assert.match(readFileSync(sourcePath(release, location.path), 'utf8').split(/\r?\n/)[line - 1], new RegExp(name));
    assert.match(sourceImport(release, location.path), /\/upstream\//);
    const page = readFileSync(`src/content/docs/reference/${sdk}/${module}/${name}.md`, 'utf8');
    assert.ok(page.includes(`/source/${sdk}/${module}/#L${line}`));
    assert.ok(page.includes(upstreamSource(release, location.path, `#L${line}`)));
  }
  assert.deepEqual(releases.get('environmentvariables').notices, ['LICENSE']);
});
