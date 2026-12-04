import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { parseFakemetaDllDocs } from './fakemeta-docs.mjs';
import { parseSource } from './pawn.mjs';
import { sdkReleases, sourcePath } from './sdk.mjs';

test('Fakemeta parses documented C fields without treating unknown or absent signatures as parameterless', () => {
  const docs = parseFakemetaDllDocs([
    'DLLFunc_Outside, // void )(void);',
    'enum {',
    '  DLLFunc_Init, // void ) ( void );',
    '  // This note applies to the next member.',
    '  DLLFunc_Connect, // bool ) (const char *name, char reject[ 128 ]);',
    '  // Not connected to a declaration.',
    '',
    '  DLLFunc_Unparsed, // odd ( text',
    '  MetaFunc_Undocumented',
    '};',
  ].join('\r\n'), 2, 10);
  assert.deepEqual([...docs.keys()], [
    'DLLFunc_Init', 'DLLFunc_Connect', 'DLLFunc_Unparsed', 'MetaFunc_Undocumented',
  ]);
  assert.deepEqual(docs.get('DLLFunc_Init'), { parameters: [], returns: 'void', unparsed: null, notes: [] });
  assert.deepEqual(docs.get('DLLFunc_Connect'), {
    parameters: ['const char *name', 'char reject[128]'], returns: 'bool', unparsed: null,
    notes: ['This note applies to the next member.'],
  });
  assert.deepEqual(docs.get('DLLFunc_Unparsed'), { parameters: null, returns: null, unparsed: 'odd ( text', notes: [] });
  assert.deepEqual(docs.get('MetaFunc_Undocumented'), { parameters: null, returns: null, unparsed: null, notes: [] });
});

test('pinned dllfunc selectors retain separate C fields, original anchors and Game DLL caveats', () => {
  const sdk = sdkReleases().find(entry => entry.sdk === 'amxx');
  const path = 'plugins/include/fakemeta_const.inc';
  const source = readFileSync(sourcePath(sdk, path), 'utf8');
  const rows = parseSource(source, path).records.filter(record => record.group?.id === 'enum-L134');
  const { line, endLine } = rows[0].group;
  const docs = parseFakemetaDllDocs(source, line, endLine);
  assert.equal(rows.length, 36);
  assert.deepEqual([...docs.keys()], rows.map(row => row.name));
  assert.ok([...docs.values()].every(row => row.parameters && row.returns && !row.unparsed));
  assert.deepEqual(docs.get('DLLFunc_ClientConnect').parameters,
    ['edict_t *pEntity', 'const char *pszName', 'const char *pszAddress', 'char szRejectReason[128]']);
  assert.deepEqual(docs.get('DLLFunc_GetGameDescription').parameters, []);
  assert.equal(docs.get('DLLFunc_GetGameDescription').returns, 'const char *');
  assert.match(docs.get('DLLFunc_GetGameDescription').notes.join(' '), /server browser/);
  assert.match(docs.get('DLLFunc_KeyValue').notes.join(' '), /global key\/value data handle/);
  assert.match(docs.get('DLLFunc_AddToFullPack').notes.join(' '), /global entity state handle/);
  assert.match(docs.get('DLLFunc_GetHullBounds').notes.join(' '), /0 if the hull number doesn't exist, 1 otherwise/);
  const page = readFileSync(new URL('../src/content/docs/reference/amxx/fakemeta_const/enum-L134.md', import.meta.url), 'utf8');
  assert.equal((page.match(/<tr id=/g) ?? []).length, rows.length);
  for (const row of rows) {
    assert.match(page, new RegExp('<tr id="' + row.name.toLowerCase() + '"[^\\n]*#L' + row.location.line + '"'));
  }
  assert.match(page, /id="dllfunc_clientconnect"[^\n]*Parameters \(C\):[^\n]*<code>char szRejectReason\[128\]<\/code>[^\n]*Return type \(C\):[^\n]*<code>bool<\/code>/);
  assert.match(page, /dllfunc\(DLLFunc_GetGameDescription, description, charsmax\(description\)\);/);
  assert.doesNotMatch(page, /void \)\s*\( void|I know this does not fit|TeamFotrress/);
});
