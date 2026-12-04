import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { mapFakemetaDllPawn, parseFakemetaDllDocs, parseFakemetaEngDocs } from './fakemeta-docs.mjs';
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

test('pinned dllfunc selectors show Pawn call contracts, original anchors and upstream caveats', () => {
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
  const implementation = readFileSync(sourcePath(sdk, 'modules/fakemeta/dllfunc.cpp'), 'utf8');
  const pawn = mapFakemetaDllPawn(implementation, docs);
  const unsupported = [...pawn].filter(([, value]) => !value.sourceLine).map(([name]) => name);
  assert.deepEqual(unsupported, ['DLLFunc_ClientCommand']);
  for (const [name, value] of pawn) {
    if (!value.sourceLine) continue;
    assert.ok(value.contract, name);
    const branch = implementation.split('\n').slice(value.sourceLine - 1).join('\n').split(/\n\s*(?:case\b|default:)/, 1)[0];
    const maxSlot = Math.max(1, ...[...branch.matchAll(/params\[(\d+)\]/g)].map(([, slot]) => Number(slot)));
    assert.equal(value.contract.args.length, maxSlot - 1, name);
    if (value.contract.returns.startsWith('1 after')) assert.match(branch, /return 1;/, name);
  }
  assert.deepEqual(pawn.get('DLLFunc_GetGameDescription').contract.args, ['buffer[]', 'maxlen']);
  assert.deepEqual(pawn.get('DLLFunc_ClientUserInfoChanged').contract.args, ['client']);
  assert.equal(pawn.get('DLLFunc_AddToFullPack').contract.args[0], 'es_handle');
  assert.match(page, /id="dllfunc_clientconnect"[^\n]*<code>reject_reason\[\]<\/code>[^\n]*<code>maxlen<\/code>/);
  assert.match(page, /id="dllfunc_clientcommand"[^\n]*Not implemented/);
  assert.match(page, /<th scope="col">Pawn call<\/th>/);
  assert.match(page, /id="dllfunc_getgamedescription"[^\n]*<code>buffer\[\]<\/code>[^\n]*<code>maxlen<\/code>[^\n]*1 after copying into buffer/);
  assert.doesNotMatch(page, /Parameters \(C\)|Return type \(C\)|<code>edict_t/);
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
