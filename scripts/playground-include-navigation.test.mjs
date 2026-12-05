import assert from 'node:assert/strict';
import test from 'node:test';
import { includeSourceIndex, includeToken, resolveInclude } from '../src/lib/playground-include-navigation.mjs';

test('token bounds cover only the file in angle, quoted, optional, and bare Pawn directives', () => {
  for (const [line, name, angle] of [
    ['    #include < amxmodx >  // comment', 'amxmodx', true],
    ['#tryinclude "greeting.inc" /* comment */', 'greeting.inc', false],
    ['#include "/extra/helpers.h"', '/extra/helpers.h', false],
    ['#include ./constants.i', './constants.i', false],
  ]) {
    const token = includeToken(line);
    assert.deepEqual([token.name, token.angle], [name, angle]);
    assert.equal(line.slice(token.from, token.to), name);
  }
  for (const line of ['// #include <amxmodx>', '#include <amxmodx', '#include <amxmodx> junk', 'print("#include <amxmodx>");']) {
    assert.equal(includeToken(line), null);
  }
});

test('project files win over source links; explicit names and compiler fallback remain distinct', () => {
  const sources = { 'greeting.inc': '/docs/source/sdk/greeting/', 'amxmodx.inc': '/docs/source/amxx/amxmodx/' };
  const files = ['plugin.sma', 'greeting.inc', 'helpers.h', 'fallback.pawn'].map(name => ({ name }));
  const resolve = value => resolveInclude(includeToken(value), files, sources);
  assert.deepEqual(resolve('#include <greeting>'), { kind: 'local', name: 'greeting.inc' });
  assert.deepEqual(resolve('#include "/include/greeting.inc"'), { kind: 'source', href: sources['greeting.inc'] });
  assert.deepEqual(resolve('#include "/extra/helpers.h"'), { kind: 'local', name: 'helpers.h' });
  assert.deepEqual(resolve('#tryinclude fallback'), { kind: 'local', name: 'fallback.pawn' });
  assert.deepEqual(resolve('#include <amxmodx>'), { kind: 'source', href: sources['amxmodx.inc'] });
  for (const name of ['helpers', 'Helpers.h', 'nested/greeting.inc', '/unknown/greeting.inc', 'greeting.i', 'does_not_exist']) {
    assert.equal(resolve(`#include "${name}"`), null, name);
  }
});

test('index uses actual source slugs and declines ambiguous or non-Pawn headers', () => {
  const sources = includeSourceIndex({
    'amxx/1/path/amxmodx.inc': { slug: 'amxmodx', language: 'pawn' },
    'amxx/1/path/duplicate.inc': { slug: 'duplicate', language: 'pawn' },
    'weaponmod/1/path/duplicate.inc': { slug: 'duplicate', language: 'pawn' },
    'environmentvariables/1/path/EnvironmentVariables.inc': { slug: 'EnvironmentVariables', language: 'pawn' },
    'rehlds/1/path/rehlds.inc': { slug: 'rehlds', language: 'cpp' },
  }, '/docs/');
  assert.equal(sources['amxmodx.inc'], '/docs/source/amxx/amxmodx/');
  assert.equal(sources['duplicate.inc'], null);
  assert.equal(sources['EnvironmentVariables.inc'], '/docs/source/environmentvariables/EnvironmentVariables/');
  assert.equal(sources['rehlds.inc'], undefined);
});

test('navigation respects the selected project, its headers, and active file directory', () => {
  const files = ['plugin.sma', 'scripting/cstrike/main.sma', 'scripting/cstrike/local.inc', 'scripting/shared.inc',
    'scripting/include/amxmodx.inc'].map(name => ({ name }));
  const active = 'scripting/cstrike/main.sma';
  const go = line => resolveInclude(includeToken(line), files, { 'amxmodx.inc': '/source/amxmodx/' }, active, active);
  assert.deepEqual(go('#include <amxmodx>'), { kind: 'local', name: 'scripting/include/amxmodx.inc' });
  assert.deepEqual(go('#include "local"'), { kind: 'local', name: 'scripting/cstrike/local.inc' });
  assert.deepEqual(go('#include "../shared"'), { kind: 'local', name: 'scripting/shared.inc' });
  assert.deepEqual(go('#include "/include/amxmodx.inc"'), { kind: 'source', href: '/source/amxmodx/' });
});
