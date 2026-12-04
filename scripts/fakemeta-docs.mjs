// Fakemeta's selector enums document C interfaces in end-of-line comments.
// These are not Pawn signatures for the variadic dllfunc and engfunc natives.
export function parseFakemetaDllDocs(source, firstLine, lastLine) {
  return parseSelectors(source, firstLine, lastLine, /^\s*((?:DLLFunc|MetaFunc)_\w+)\s*,?\s*(?:\/\/\s*(.*))?$/);
}

// The C engine table declares these seven selectors as returning edict_t *;
// the Pawn include abbreviates the type as "edict".
const entityPointerSelectors = new Set([
  'EngFunc_FindEntityByString',
  'EngFunc_FindEntityInSphere',
  'EngFunc_FindClientInPVS',
  'EngFunc_EntitiesInPVS',
  'EngFunc_CreateEntity',
  'EngFunc_CreateNamedEntity',
  'EngFunc_CreateFakeClient',
]);

export function parseFakemetaEngDocs(source, firstLine, lastLine) {
  return parseSelectors(source, firstLine, lastLine, /^\s*(EngFunc_\w+)\s*,?\s*(?:\/\/\s*(.*))?$/, true);
}

function parseSelectors(source, firstLine, lastLine, memberPattern, engine = false) {
  const members = new Map();
  const lines = source.split(/\r?\n/);
  let notes = [];

  for (const line of lines.slice(firstLine - 1, lastLine)) {
    const comment = /^\s*\/\/\s*(\S.*)/.exec(line);
    if (comment) {
      notes.push(comment[1].trim());
      continue;
    }

    const member = memberPattern.exec(line);
    if (member) {
      const [, name, rawSignature] = member;
      const [prototype, inlineNote] = engine ? (rawSignature ?? '').split(/\s*\/\/\s*/, 2) : [rawSignature ?? ''];
      const signature = /^([\w\s*]+?)\s*\)\s*\(([^()]*)\)\s*;?\s*$/.exec(prototype);
      const params = signature?.[2].trim();
      const normalize = engine ? normalizeEngineType : normalizeCType;
      const returns = signature ? normalize(signature[1]) : null;
      members.set(name, {
        parameters: params === undefined ? null
          : !params || params === 'void' ? [] : params.split(',').map(normalize),
        returns: returns === 'edict' && entityPointerSelectors.has(name) ? 'edict_t *' : returns,
        // Keep unknown formats visible instead of guessing at their fields.
        unparsed: signature ? null : prototype.trim() || null,
        notes: engine ? formatEngineNotes(name, notes, inlineNote) : formatNotes(notes),
      });
    }
    notes = [];
  }
  return members;
}

function normalizeCType(value) {
  return value.trim().replace(/\s+/g, ' ')
    .replace(/\[\s+/g, '[').replace(/\s+\]/g, ']');
}

function formatNotes(notes) {
  return notes.flatMap(note => {
    // Keep operational caveats, but not loose headings or the rationale
    // already covered by the page intro.
    if (note === 'Spectator funcs' || note.startsWith('I know this does not fit with DLLFUNC()')) return [];
    if (note.startsWith('Returns string describing current .dll.')) {
      // The upstream examples here contain a misspelled game name.
      return ['Describes the current Game DLL.'];
    }
    const globalHandle = /^You can pass in 0 for (?:glb|global) (kvd|cd|entity state|usercmd) handle or (?:a|another) .+ handle here$/.exec(note);
    if (globalHandle) {
      const kind = { kvd: 'key/value data', cd: 'client data', usercmd: 'user command' }[globalHandle[1]] ?? globalHandle[1];
      return ['In Pawn, pass 0 for the global ' + kind + ' handle, or pass a ' + kind + ' handle.'];
    }
    return [note.replace(/\s+/g, ' ')];
  });
}

function normalizeEngineType(value) {
  // A stale inline type in the BuildSoundMsg comment is not a declaration.
  return normalizeCType(value.replace(/\/\*[^*]*\*\//g, ' ')).replace(/\s*\*\s*/g, ' *');
}

function formatEngineNotes(name, notes, inlineNote) {
  const preceding = notes.join(' ').replace(/\s+/g, ' ');
  if (name === 'EngFunc_TraceLine' && preceding.startsWith('With 1.71')) {
    return [
      'Since AMX Mod X 1.71, Pawn callers can pass an optional trace handle. Pass 0 for the global result used by get_tr2/set_tr2, or pass a trace handle such as one from a trace hook. Omitting the argument uses the legacy global trace result.',
    ];
  }
  if (name === 'EngFunc_TraceSphere') {
    // The engine has a TraceResult pointer, but this Pawn branch always supplies
    // Fakemeta's legacy global result and doesn't read a trace-handle argument.
    return ['The Pawn wrapper writes to Fakemeta’s legacy global trace result; it does not take a trace handle.'];
  }
  if (name === 'EngFunc_CreateFakeClient' && inlineNote?.startsWith('returns NULL')) {
    return [
      'The C function returns NULL when it cannot create a fake client. The Pawn wrapper returns 0 on failure; otherwise it returns the client index.',
    ];
  }
  if (name === 'EngFunc_GetInfoKeyBuffer' && preceding.startsWith('Returns pointer to info buffer')) {
    return ['Returns the info buffer used by InfoKeyValue, SetKeyValue, and SetClientKeyValue.'];
  }
  return [preceding, inlineNote?.trim()].filter(Boolean);
}

// The Pawn wrapper is not a mechanical translation of the C prototypes.
// Keep the call contracts here, and the case locations in the pinned source.
const dllPawn = new Map();

function dll(name, args, returns = '1 after the call.', note = '') {
  dllPawn.set(name.startsWith('MetaFunc_') ? name : 'DLLFunc_' + name, { args, returns, note });
}

for (const name of [
  'GameInit', 'ServerDeactivate', 'StartFrame', 'ParmsNewLevel',
  'ParmsChangeLevel', 'RegisterEncoders', 'CreateInstBaselines',
]) dll(name, []);
for (const name of ['Think', 'SetAbsBox']) dll(name, ['entity']);
for (const name of [
  'ClientDisconnect', 'ClientKill', 'ClientPutInServer', 'PlayerPreThink',
  'PlayerPostThink', 'SpectatorConnect', 'SpectatorDisconnect', 'SpectatorThink', 'CmdEnd',
]) dll(name, ['client']);

dll('Spawn', ['entity'], 'Game DLL spawn result.');
dll('Use', ['used', 'other'], undefined, 'Both arguments are entity indices.');
dll('Touch', ['touched', 'other'], undefined, 'Both arguments are entity indices.');
dll('Blocked', ['blocked', 'other'], undefined, 'Both arguments are entity indices.');
dll('KeyValue', ['entity', 'kvd_handle']);
dll('ClientConnect', ['client', 'name[]', 'address[]', 'reject_reason[]', 'maxlen'],
  'Game DLL result: 1 if accepted, 0 if rejected.',
  'The wrapper attempts to copy a rejection reason into reject_reason. The pinned implementation does not allocate a writable native rejection buffer; do not rely on this selector to retrieve a rejection reason.');
dll('GetGameDescription', ['buffer[]', 'maxlen'], '1 after copying into buffer.',
  'Pass a writable array and charsmax(buffer). The description is not returned as the cell value.');
dll('Sys_Error', ['message[]']);
dll('PM_FindTextureType', ['texture_name[]'], 'Material code from the Game DLL (a character as a Pawn cell).');
dll('GetHullBounds', ['hull', 'Float:mins[3]', 'Float:maxs[3]'],
  '1 if the hull exists, 0 otherwise.', 'Read the two output vectors only when the call succeeds.');
dll('pfnAllowLagCompensation', [], 'Game DLL setting: 0 or nonzero.');
dll('MetaFunc_CallGameEntity', ['classname[]', 'entity'], '1 on success, 0 on failure.',
  'Fakemeta supplies the Metamod plugin ID; Pawn does not pass it.');
dll('ClientUserInfoChanged', ['client'], undefined, 'Fakemeta looks up the client’s info buffer.');
dll('UpdateClientData', ['entity', 'send_weapons', '[cd_handle]'], undefined,
  'The client-data handle is optional; omit it or pass 0 to use Fakemeta’s global handle.');
dll('AddToFullPack', ['es_handle', 'entity_number', 'entity', 'host', 'host_flags', 'player', 'visibility_set'],
  'Game DLL result: nonzero to include the entity in the snapshot.',
  'visibility_set is an opaque handle supplied by the engine, not a Pawn array.');
dll('CmdStart', ['client', 'uc_handle', 'random_seed']);
dll('CreateBaseline', ['player', 'entity_number', 'es_handle', 'entity', 'player_model_index', 'Float:player_mins[3]', 'Float:player_maxs[3]'],
  undefined, 'Pass 0 for the global entity-state handle, or pass an entity-state handle.');

export function mapFakemetaDllPawn(implementation, selectors) {
  const cases = new Map();
  for (const [i, line] of implementation.split(/\r?\n/).entries()) {
    const name = /^\s*case\s+((?:DLLFunc|MetaFunc)_\w+)\s*:/.exec(line)?.[1];
    // The C++ dispatch enum spells out “Instanced”; the Pawn selector does not.
    if (name) cases.set(name === 'DLLFunc_CreateInstancedBaselines' ? 'DLLFunc_CreateInstBaselines' : name, i + 1);
  }
  return new Map([...selectors].map(([name, upstream]) => {
    const sourceLine = cases.get(name);
    const contract = dllPawn.get(name);
    const notes = name === 'DLLFunc_UpdateClientData' ? [] : upstream.notes;
    return [name, { sourceLine, contract: sourceLine ? contract : null, notes }];
  }));
}
