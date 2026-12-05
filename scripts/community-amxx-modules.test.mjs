import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { extractRelease } from './extract.mjs';
import { publishedSourceReleases, sdkReleases, sourcePath } from './sdk.mjs';

const snapshots = [
  ['addtofullpack-manager', 'c83d11d80fccc137c49faed7dee7747e6f16e103', 'include/addtofullpack_manager.inc', 13],
  ['environmentvariables', '6acc8a82782acdb901ee1a09fa6b39de0688dafa', 'Release/addons/amxmodx/scripting/include/EnvironmentVariables.inc', 3],
];

test('new AMXX module viewers use their pinned public includes', () => {
  for (const [sdk, revision, path, count] of snapshots) {
    const release = sdkReleases().find(entry => entry.sdk === sdk);
    assert.equal(release.revision, revision);
    assert.equal(release.category, 'third-party');
    assert.deepEqual(release.sources, [path]);
    assert.ok(publishedSourceReleases().includes(release));
    const native = extractRelease(release).filter(record => record.kind === 'native');
    assert.equal(native.length, count);
    for (const item of native) {
      assert.equal(item.location.path, path);
      const line = readFileSync(sourcePath(release, path), 'utf8').split(/\r?\n/)[item.location.line - 1];
      assert.ok(line.startsWith('native ' + item.name + '('), item.name);
    }
  }
});

test('generated references correct misleading upstream comments without changing declarations', () => {
  const page = path => readFileSync('src/content/docs/reference/' + path + '.md', 'utf8');
  const get = page('environmentvariables/EnvironmentVariables/GetEnvironmentVariable');
  assert.match(get, /native GetEnvironmentVariable\(const name\[\], const buffer\[\], const buffLength\)/);
  assert.match(get, /Case-sensitive variable name on Linux/);
  assert.match(get, /Writable array/);
  assert.doesNotMatch(get, /retrieve the server hostname/);
  const set = page('environmentvariables/EnvironmentVariables/SetEnvironmentVariable');
  assert.match(set, /<code>overwrite<\/code>[^\n]*leave an existing variable unchanged/);
  assert.match(set, /Adds the variable/);
  assert.match(set, /## Return value\s+0 on success, or -1 on error/);
  const unset = page('environmentvariables/EnvironmentVariables/UnSetEnvironmentVariable');
  assert.match(unset, /Deletes the variable/);
  assert.match(unset, /## Return value\s+0 on success, or -1 on error/);
  const index = readFileSync('src/content/docs/reference/environmentvariables/EnvironmentVariables/index.md', 'utf8');
  assert.match(index, /Adds the variable/);
  assert.match(index, /Deletes the variable/);
  const reset = page('addtofullpack-manager/addtofullpack_manager/fullpack_reset_all');
  assert.match(reset, /Entries keyed by other entities/);
  assert.match(reset, /1, even if none/);
  const collision = page('addtofullpack-manager/addtofullpack_manager/fullpack_nocollision_enable');
  assert.match(collision, /Add a no-collision rule/);
});
