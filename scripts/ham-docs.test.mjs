import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { parseSource } from './pawn.mjs';
import { parseHamDocs } from './ham-docs.mjs';
import { sdkReleases, sourcePath } from './sdk.mjs';

test('normalizes Ham legacy field labels and keeps Pawn parameter tags and arrays', () => {
  const d = parseHamDocs('Description: Forwarded to the player.\nForward param: function(this, Float:scale, const sample[], Float:point[3]); Return type: Integer (boolean). Execute params: ExecuteHam(Ham_Test, this, scale, sample, point);', 'Ham_Test');
  assert.deepEqual(d, {
    description: 'Forwarded to the player.',
    parameters: ['this', 'Float:scale', 'const sample[]', 'Float:point[3]'],
    forward: null, returns: 'Integer (boolean)', execute: null,
  });
  assert.deepEqual(parseHamDocs('Forward Params: function(this, const alternative[] = "a,b", bool:use)). Return type: None.', 'Ham_Test').parameters,
    ['this', 'const alternative[] = "a,b"', 'bool:use']);
  assert.equal(parseHamDocs('Ordinary enum prose.', 'Ham_Test'), null);
});

test('keeps meaningful ExecuteHam differences but never infers callback arguments', () => {
  assert.deepEqual(parseHamDocs('Description: - Forward Params: function(this) Return type: Vector (byref). Execute Params: ExecuteHam(Ham_Test, this, Float:output[3]);', 'Ham_Test'),
    { description: null, parameters: ['this'], forward: null, returns: 'Vector (byref)', execute: 'ExecuteHam(Ham_Test, this, Float:output[3]);' });
  assert.equal(parseHamDocs('Return type: None. Execute params: ExecuteHam(Ham_Test, this);', 'Ham_Test').parameters, null);
  assert.equal(parseHamDocs('Forward params: function(this) Execute params: ExecuteHam(Ham_Wrong, this);', 'Ham_Test').execute, null);
  assert.equal(parseHamDocs('Forward params: function(this) Execute params: ExecuteHam(Ham_Test);', 'Ham_Test').execute, null);
});

test('pinned Ham callbacks retain all anchors, source locations and non-redundant notes', () => {
  const sdk = sdkReleases().find(entry => entry.sdk === 'amxx');
  const source = 'plugins/include/ham_const.inc';
  const { records, diagnostics } = parseSource(readFileSync(sourcePath(sdk, source), 'utf8'), source);
  assert.deepEqual(diagnostics, []);
  const rows = records.filter(record => record.group?.id === 'Ham' && record.kind === 'constant');
  const hooks = rows.filter(row => row.name.startsWith('Ham_'));
  const documented = hooks.filter(row => parseHamDocs(row.documentation, row.name)?.parameters);
  assert.equal(hooks.length, 481);
  assert.equal(documented.length, 478);
  const html = readFileSync(new URL('../src/content/docs/reference/amxx/ham_const/Ham.md', import.meta.url), 'utf8');
  assert.equal((html.match(/<tr id=/g) ?? []).length, rows.length);
  for (const row of hooks) assert.match(html, new RegExp('<tr id="' + row.name.toLowerCase() + '"[^\\n]*#L' + row.location.line + '"'));
  assert.match(html, /id="ham_takedamage"[^\n]*Parameters:[^\n]*<code>Float:damage<\/code>[^\n]*Returns:[^\n]*Integer/);
  assert.match(html, /id="ham_player_getgunposition"[^\n]*ExecuteHam example:[^\n]*Float:output\[3\]/);
  assert.match(html, /id="ham_keyvalue"[^\n]*Do not pass handle 0/);
  assert.match(html, /id="ham_removeplayeritem"[^\n]*Not documented upstream/);
});
