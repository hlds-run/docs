import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { mapFakemetaDllPawn, mapFakemetaEngPawn, parseFakemetaDllDocs } from './fakemeta-docs.mjs';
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

test('pinned EngFunc enum maps all Pawn arguments, results and anchored implementation links', () => {
  const amxx = sdkReleases().find(entry => entry.sdk === 'amxx');
  const path = 'plugins/include/fakemeta_const.inc';
  const source = readFileSync(sourcePath(amxx, path), 'utf8');
  const rows = parseSource(source, path).records.filter(record => record.group?.id === 'enum-L41');
  const implementation = readFileSync(sourcePath(amxx, 'modules/fakemeta/engfunc.cpp'), 'utf8');
  const lines = implementation.split(/\r?\n/);
  const names = rows.map(row => row.name);
  const pawn = mapFakemetaEngPawn(implementation, names);
  const page = readFileSync(new URL('../src/content/docs/reference/amxx/fakemeta_const/enum-L41.md', import.meta.url), 'utf8');
  assert.equal(rows.length, 81);
  assert.equal((page.match(/<tr id=/g) ?? []).length, 81);
  assert.match(page, /<th scope="col">Pawn call<\/th>/);
  assert.doesNotMatch(page, /Parameters \(C\)|Return type \(C\)|<code>edict_t/);
  for (const { name, location } of rows) {
    const { contract, sourceLine } = pawn.get(name);
    assert.ok(contract && sourceLine, name);
    const branch = lines.slice(sourceLine).join('\n').split(/^\s*(?:case\s+EngFunc_|default:)/m)[0];
    const maxSlot = Math.max(1, ...[...branch.matchAll(/params\[(\d+)\]/g)].map(match => Number(match[1])));
    if (name !== 'EngFunc_AlertMessage') {
      assert.equal(contract.args.length, maxSlot - 1, name);
    } else {
      assert.deepEqual(contract.args, ['alert_type', 'format[]', '...']);
      assert.match(branch, /MF_FormatAmxString\(amx, params, 3,/);
    }
    if (contract.returns.startsWith('1 after')) assert.match(branch, /return 1;/, name);
    const html = page.split('\n').find(line => line.includes('<tr id="' + name.toLowerCase() + '"'));
    assert.ok(html?.includes('#L' + location.line + '"'), name);
    assert.ok(html?.includes('/engfunc.cpp#L' + sourceLine + '"'), name);
  }
  const contract = name => pawn.get('EngFunc_' + name).contract;
  assert.deepEqual(contract('VecToYaw').args, ['Float:direction[3]', '&Float:yaw']);
  assert.match(contract('Time').returns, /Float/);
  assert.deepEqual(contract('TraceTexture').args.slice(-2), ['buffer[]', 'maxlen']);
  assert.match(contract('TraceTexture').returns, /otherwise 0/);
  assert.ok(contract('TraceMonsterHull').args.includes('[tr_handle]'));
  assert.match(contract('TraceMonsterHull').note, /integer return is discarded/);
  assert.match(contract('TraceSphere').note, /Does not take a trace handle/);
  assert.deepEqual(contract('CreateInstBaseline').args, ['classname_id', 'es_handle']);
  assert.match(contract('GetInfoKeyBuffer').returns, /Opaque info-buffer handle/);
});
