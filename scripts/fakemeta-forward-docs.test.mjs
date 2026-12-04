import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { parseFakemetaForwardDocs } from './fakemeta-forward-docs.mjs';

const upstream = new URL('../sdk/amxx/1.10.0.5490/upstream/', import.meta.url);

test('annotates every public Fakemeta forward using the pinned dispatch registration', () => {
  const include = readFileSync(new URL('plugins/include/fakemeta_const.inc', upstream), 'utf8');
  const implementation = readFileSync(new URL('modules/fakemeta/forward.cpp', upstream), 'utf8');
  const forwardEnum = /enum\s*\{\s*FM_PrecacheModel[\s\S]*?\};/.exec(include)?.[0];
  assert.ok(forwardEnum, 'Pinned SDK must expose the register_forward enum');
  const names = [...forwardEnum.matchAll(/^\s*(FM_\w+)\b/gm)].map((match) => match[1]);
  const members = parseFakemetaForwardDocs(implementation);
  assert.equal(names.length, 131);
  assert.deepEqual([...members.keys()].sort(), names.sort());
  for (const [name, doc] of members) {
    assert.ok(doc.description.length > 10, name);
    assert.match(implementation.split('\n')[doc.sourceLine - 1], /fId\s*=\s*MF_RegisterSPForwardByName/);
  }

  const description = members.get('FM_GetGameDescription');
  assert.deepEqual(description.parameters, []);
  assert.match(description.description, /get_orig_retval/);
  assert.equal(description.returns, 'Game description string.');
  assert.deepEqual(members.get('FM_CreateInstBaselines').parameters, []);
  assert.deepEqual(members.get('FM_CreateInstBaseline').parameters, ['classNameStringIndex', 'baselineHandle']);
  assert.deepEqual(members.get('FM_UpdateClientData').parameters, ['client', 'sendWeapons', 'clientDataHandle']);
  assert.deepEqual(members.get('FM_AddToFullPack').parameters,
    ['entityStateHandle', 'entityNumber', 'entity', 'recipient', 'hostFlags', 'isPlayer', 'visibilitySet']);
  assert.deepEqual(members.get('FM_TraceLine').parameters,
    ['Float:start[3]', 'Float:end[3]', 'noMonsters', 'entityToSkip', 'traceHandle']);
  assert.equal(members.get('FM_TraceSphere').parameters.length, 5);
  assert.equal(members.get('FM_ClientConnect').parameters[3], 'rejectReason[]');
  assert.deepEqual([...members].filter(([, doc]) => doc.parameters === null).map(([name]) => name),
    ['FM_FreeEntPrivateData', 'FM_SzFromIndex']);
});

test('ignores commented registrations and withholds unknown parameter shapes', () => {
  const members = parseFakemetaForwardDocs(`
case FM_KeyValue:
  // fId = MF_RegisterSPForwardByName(amx, funcname, FP_STRING, FP_DONE);
  fId = MF_RegisterSPForwardByName(amx, funcname, FP_CELL, FP_CELL_BYREF, FP_DONE);
  break;
case FM_ModelIndex:
  fId = MF_RegisterSPForwardByName(amx, funcname, FP_UNKNOWN, FP_DONE);
  break;
case FM_SetSize:
  fId = MF_RegisterSPForwardByName(amx, funcname, FP_ARRAY, FP_DONE);
  break;
`);
  assert.deepEqual(members.get('FM_KeyValue').parameters, ['entity', '&keyValueHandle']);
  assert.equal(members.get('FM_ModelIndex').parameters, null);
  assert.equal(members.get('FM_SetSize').parameters, null);
});
