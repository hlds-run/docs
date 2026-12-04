import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { parseFakemetaDllDocs, parseFakemetaEngDocs } from './fakemeta-docs.mjs';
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

test('pinned EngFunc enum normalizes legacy engine prototypes and preserves useful caveats', () => {
  const releases = sdkReleases();
  const amxx = releases.find(entry => entry.sdk === 'amxx');
  const hlsdk = releases.find(entry => entry.sdk === 'hlsdk');
  const path = 'plugins/include/fakemeta_const.inc';
  const source = readFileSync(sourcePath(amxx, path), 'utf8');
  const rows = parseSource(source, path).records.filter(record => record.group?.id === 'enum-L41');
  const { line, endLine } = rows[0].group;
  const docs = parseFakemetaEngDocs(source, line, endLine);
  assert.equal(rows.length, 81);
  assert.deepEqual([...docs.keys()], rows.map(row => row.name));
  assert.ok([...docs.values()].every(row => row.parameters && row.returns && !row.unparsed));

  assert.deepEqual(docs.get('EngFunc_VecToYaw').parameters, ['const float *rgflVector']);
  assert.equal(docs.get('EngFunc_VecToYaw').returns, 'float');
  assert.deepEqual(docs.get('EngFunc_Time').parameters, []);
  assert.equal(docs.get('EngFunc_SzFromIndex').returns, 'const char *');
  assert.deepEqual(docs.get('EngFunc_AlertMessage').parameters, ['ALERT_TYPE atype', 'char *szFmt', '...']);
  assert.deepEqual(docs.get('EngFunc_PrecacheEvent').parameters, ['int type', 'const char *psz']);
  assert.equal(docs.get('EngFunc_PrecacheEvent').returns, 'unsigned short');
  assert.ok(docs.get('EngFunc_BuildSoundMsg').parameters.includes('float volume'));
  assert.ok(!docs.get('EngFunc_BuildSoundMsg').parameters.some(argument => argument.includes('/*')));

  const engineTable = readFileSync(sourcePath(hlsdk, 'engine/eiface.h'), 'utf8');
  const entityReturns = [...docs].filter(([, signature]) => signature.returns === 'edict_t *');
  assert.equal(entityReturns.length, 7);
  for (const [name] of entityReturns) {
    const field = name.replace(/^EngFunc_/, 'pfn');
    assert.match(engineTable, new RegExp('edict_t\\s*\\*\\s*\\(\\*' + field + '\\)'));
  }
  assert.match(docs.get('EngFunc_CreateFakeClient').notes.join(' '), /C function returns NULL.*Pawn wrapper returns 0/);
  assert.match(docs.get('EngFunc_GetInfoKeyBuffer').notes.join(' '), /InfoKeyValue, SetKeyValue, and SetClientKeyValue/);
  assert.match(docs.get('EngFunc_TraceLine').notes.join(' '), /optional trace handle.*get_tr2\/set_tr2.*legacy global trace result/);
  assert.match(docs.get('EngFunc_TraceSphere').notes.join(' '), /does not take a trace handle/);
});
