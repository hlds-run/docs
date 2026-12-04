import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { extractRelease } from './extract.mjs';
import { sdkReleases, sourcePath, upstreamSource } from './sdk.mjs';

const include = 'gamedir/addons/amxmodx/scripting/include/';
const revision = 'ec67f02d3353d6bf5a41eedcec1033aa7af308d6';

test('WeaponMod catalogs only the three pinned, licensed public includes', () => {
  const snapshot = sdkReleases().find(release => release.sdk === 'weaponmod');
  assert.equal(snapshot.category, 'third-party');
  assert.equal(snapshot.version, '2025-10-05');
  assert.equal(snapshot.revision, revision);
  assert.deepEqual(snapshot.sources, ['hl_wpnmod.inc', 'hl_wpnmod_compat.inc', 'hl_wpnmod_const.inc'].map(name => include + name));
  assert.deepEqual(snapshot.notices, ['LICENSE.txt']);
  assert.match(readFileSync(sourcePath(snapshot, 'LICENSE.txt'), 'utf8'), /GNU GENERAL PUBLIC LICENSE\s+Version 2/);
  for (const path of snapshot.sources) {
    const source = readFileSync(sourcePath(snapshot, path), 'utf8');
    assert.match(source, /AGHL\.RU Dev Team/);
    assert.match(source, /either version 2 of the License, or/);
    assert.match(source, /as a special exception/);
  }
  const diagnostics = [];
  const records = extractRelease(snapshot, { report: message => diagnostics.push(message) });
  assert.deepEqual(diagnostics, []);
  for (const [file, name, kind, line, pattern] of [
    ['hl_wpnmod.inc', 'WpnMod_GetWeaponNum', 'native', 127, /^native WpnMod_GetWeaponNum\(\);$/],
    ['hl_wpnmod_compat.inc', 'wpnmod_get_weapon_count', 'macro', 47, /^#define wpnmod_get_weapon_count WpnMod_GetWeaponNum$/],
    ['hl_wpnmod_const.inc', 'WPNMOD_API_VERSION', 'macro', 40, /^#define WPNMOD_API_VERSION 2$/],
  ]) {
    const path = include + file;
    const record = records.find(entry => entry.name === name);
    assert.equal(record.kind, kind);
    assert.deepEqual(record.location, { path, line });
    assert.match(record.signature, pattern);
    assert.match(readFileSync(sourcePath(snapshot, path), 'utf8').split(/\r?\n/)[line - 1].trim(), pattern);
    assert.equal(upstreamSource(snapshot, path, '#L' + line), `${snapshot.repository}/blob/${revision}/${path}#L${line}`);
  }
});
