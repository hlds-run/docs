import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { sdkReleases, sourcePath } from './sdk.mjs';
import { buildPlaygroundIncludeBundle, createPlaygroundIncludeCatalog } from '../src/lib/playground-include-catalog.mjs';
import { compileJob, amxxHeaderValid } from '../public/playground-runtime/compile-job.mjs';

const releases = sdkReleases();
const pathsByKey = new Map(releases.filter(sdk => sdk.sourcePublication !== 'upstream-only')
  .flatMap(sdk => sdk.sources.map(path => [`${sdk.sdk}/${sdk.version}/${path}`, sourcePath(sdk, path)])));
const sourceKeys = [...pathsByKey.keys()];
const readSource = key => readFileSync(pathsByKey.get(key), 'utf8');
const catalog = createPlaygroundIncludeCatalog(releases, sourceKeys);
const byId = Object.fromEntries(catalog.map(sdk => [sdk.manifest.id, sdk]));
const runtimeIncludes = JSON.parse(gunzipSync(readFileSync(new URL(
  '../public/playground-runtime/amxx-1.10.0.5490/includes.json.gz', import.meta.url))));

test('catalog lists curated pinned Pawn libraries, never base SDK or upstream-only source', () => {
  assert.deepEqual(Object.keys(byId), ['reapi', 'amxxeasyhttp', 'weaponmod', 'addtofullpack-manager', 'environmentvariables']);
  for (const { manifest } of catalog) {
    const { id, version, revision, entryFile, files, referencePath, bundlePath } = manifest;
    assert.equal(releases.find(sdk => sdk.sdk === id).version, version);
    assert.match(revision, /^[a-f0-9]{40}$/);
    assert.equal(referencePath, `/reference/${id}/`);
    assert.equal(bundlePath, `/playground-includes/${id}.json`);
    assert.ok(files.includes(entryFile));
    assert.ok(!JSON.stringify(manifest).includes('"source":'));
    assert.ok(files.every(name => name.endsWith('.inc') && !name.includes('/')));
  }
  assert.ok(byId.reapi.manifest.files.includes('reapi_version.inc'));
  assert.ok(byId.amxxeasyhttp.manifest.files.includes('easy_http_json.inc'));
  const upstreamOnly = releases.map(sdk => sdk.sdk === 'weaponmod' ? {...sdk, sourcePublication: 'upstream-only'} : sdk);
  assert.ok(!createPlaygroundIncludeCatalog(upstreamOnly, sourceKeys).some(sdk => sdk.manifest.id === 'weaponmod'));
});

test('rejects ambiguous unsafe or oversized bundle inputs before publishing', async () => {
  assert.throws(() => createPlaygroundIncludeCatalog(releases, [...sourceKeys, 'reapi/5.29.0.358/REAPI.inc']),
    /Invalid Playground include selection/);
  assert.throws(() => createPlaygroundIncludeCatalog(releases, [...sourceKeys, 'reapi/5.29.0.358/..hidden.inc']),
    /Invalid Playground include selection/);
  await assert.rejects(() => buildPlaygroundIncludeBundle(byId.reapi, () => 'a\0b'), /Invalid source text/);
  await assert.rejects(() => buildPlaygroundIncludeBundle(byId.reapi, () => 'a'.repeat(512 * 1024)),
    /exceeds 512 KiB/);
});

for (const sdk of catalog) {
  test(sdk.manifest.title + ' reads the pinned headers and compiles in the WASM Playground', async () => {
    const bundle = await buildPlaygroundIncludeBundle(sdk, readSource);
    assert.equal(bundle.id, sdk.manifest.id);
    assert.deepEqual(bundle.files.map(({ name }) => name), sdk.manifest.files);
    for (const [index, { source }] of bundle.files.entries()) {
      assert.equal(source, readSource(sdk.files[index].key));
    }
    const source = `#include <amxmodx>\n#include <${sdk.manifest.entryFile}>\npublic plugin_init() {}\n`;
    const result = await compileJob({ id: 1, source, includes: bundle.files }, { getIncludes: async () => runtimeIncludes });
    assert.ok(result.ok, result.log.join('\n'));
    assert.ok(amxxHeaderValid(new Uint8Array(result.artifact)));
  });
}
