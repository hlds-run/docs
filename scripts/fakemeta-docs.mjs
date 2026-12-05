// Fakemeta's selector enums document C interfaces in end-of-line comments.
// The DLL selector comments are used only for contextual notes, not Pawn signatures.
export function parseFakemetaDllDocs(source, firstLine, lastLine) {
  return parseSelectors(source, firstLine, lastLine, /^\s*((?:DLLFunc|MetaFunc)_\w+)\s*,?\s*(?:\/\/\s*(.*))?$/);
}

function parseSelectors(source, firstLine, lastLine, memberPattern) {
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
      const prototype = rawSignature ?? '';
      const signature = /^([\w\s*]+?)\s*\)\s*\(([^()]*)\)\s*;?\s*$/.exec(prototype);
      const params = signature?.[2].trim();
      const returns = signature ? normalizeCType(signature[1]) : null;
      members.set(name, {
        parameters: params === undefined ? null
          : !params || params === 'void' ? [] : params.split(',').map(normalizeCType),
        returns,
        // Keep unknown formats visible instead of guessing at their fields.
        unparsed: signature ? null : prototype.trim() || null,
        notes: formatNotes(notes),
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

const engPawn = new Map();
const eng = (name, args = '', returns = '1 after the call.', note = '') =>
  engPawn.set('EngFunc_' + name, { args: args ? args.split(', ') : [], returns, note });

eng('PrecacheModel', 'path[]', 'Model index, or 0 for an empty path.');
eng('PrecacheSound', 'path[]', 'Sound index, or 0 for an empty path.');
eng('SetModel', 'entity, model[]');
eng('ModelIndex', 'model[]', 'Model index from the engine.');
eng('ModelFrames', 'model_index', 'Frame count from the engine.');
eng('SetSize', 'entity, Float:mins[3], Float:maxs[3]');
eng('ChangeLevel', 'map[], landmark[]', undefined, 'Pass NULL_STRING for no landmark.');
eng('VecToYaw', 'Float:direction[3], &Float:yaw', '1 after writing yaw.');
eng('VecToAngles', 'Float:direction[3], Float:angles[3]', '1 after writing angles.');
eng('MoveToOrigin', 'entity, Float:goal[3], Float:distance, move_type');
eng('ChangeYaw', 'entity');
eng('ChangePitch', 'entity');
eng('FindEntityByString', 'start_after, field[], value[]', 'Entity index, or -1 if the engine returns no entity.', 'Pass -1 to start without a previous entity.');
eng('GetEntityIllum', 'entity', 'Illumination value from the engine.');
eng('FindEntityInSphere', 'start_after, Float:origin[3], Float:radius', 'Entity index, or -1 if the engine returns no entity.', 'Pass -1 to start without a previous entity.');
eng('FindClientInPVS', 'entity', 'Client entity index from the engine result.');
eng('EntitiesInPVS', 'entity', 'Entity index from the engine result.');
eng('MakeVectors', 'Float:angles[3]', undefined, 'Writes the engine’s global forward, right and up vectors, not Pawn output arrays.');
eng('AngleVectors', 'Float:angles[3], Float:forward_vec[3], Float:right_vec[3], Float:up_vec[3]', '1 after writing the three output vectors.');
eng('CreateEntity', '', 'New entity index, or 0 if creation fails.');
eng('RemoveEntity', 'entity', '1 after removing the entity; 0 for the world entity.');
eng('CreateNamedEntity', 'classname_id', 'New entity index, or 0 if creation fails.', 'Pass an engine string index, such as the result of EngFunc_AllocString, not a Pawn string array.');
eng('MakeStatic', 'entity');
eng('EntIsOnFloor', 'entity', 'Engine floor test result.');
eng('DropToFloor', 'entity', 'Engine drop result.');
eng('WalkMove', 'entity, Float:yaw, Float:distance, mode', 'Engine movement result.');
eng('SetOrigin', 'entity, Float:origin[3]');
eng('EmitSound', 'entity, channel, sample[], Float:volume, Float:attenuation, flags, pitch');
eng('EmitAmbientSound', 'entity, Float:position[3], sample[], Float:volume, Float:attenuation, flags, pitch');
const trace = 'Omit tr_handle for the legacy result read with get_tr; pass 0 for the shared get_tr2 result, or pass a trace handle.';
const traceVectors = 'Float:start[3], Float:end[3]';
eng('TraceLine', traceVectors + ', trace_flags, skip_entity, [tr_handle]', '1 after writing the trace result.', trace + ' Pass -1 to skip no entity.');
eng('TraceToss', 'entity, ignore_entity, [tr_handle]', '1 after writing the trace result.', trace + ' Pass -1 to ignore no entity.');
eng('TraceMonsterHull', 'entity, ' + traceVectors + ', trace_flags, skip_entity, [tr_handle]', '1 after writing the trace result.', trace + ' The engine’s integer return is discarded. Pass 0 to skip no entity.');
eng('TraceHull', traceVectors + ', trace_flags, hull, skip_entity, [tr_handle]', '1 after writing the trace result.', trace + ' Pass 0 to skip no entity.');
eng('TraceModel', traceVectors + ', hull, entity, [tr_handle]', '1 after writing the trace result.', trace);
eng('TraceTexture', 'entity, ' + traceVectors + ', buffer[], maxlen', '1 if the engine reports a texture; otherwise 0 and the buffer receives NoTexture.');
eng('TraceSphere', traceVectors + ', trace_flags, Float:radius, skip_entity', '1 after writing the legacy global trace result.', 'Does not take a trace handle. Read with get_tr; pass 0 to skip no entity.');
eng('GetAimVector', 'entity, Float:speed, Float:direction[3]', '1 after writing direction.');
eng('ParticleEffect', 'Float:origin[3], Float:direction[3], Float:color, Float:count');
eng('LightStyle', 'style, pattern[]', '1 after setting the style; 0 for an out-of-range style.');
eng('DecalIndex', 'name[]', 'Decal index from the engine.');
eng('PointContents', 'Float:point[3]', 'Engine contents code.');
eng('FreeEntPrivateData', 'entity');
eng('SzFromIndex', 'string_id, buffer[], maxlen', '1 after copying into buffer.');
eng('AllocString', 'value[]', 'Engine string index.');
eng('RegUserMsg', 'name[], size', 'User-message ID from the engine.');
eng('AnimationAutomove', 'entity, Float:time');
eng('GetBonePosition', 'entity, bone, Float:origin[3], Float:angles[3]', '1 after writing origin and angles.');
eng('GetAttachment', 'entity, attachment, Float:origin[3], Float:angles[3]', '1 after writing origin and angles.');
eng('SetView', 'client, view_entity');
eng('Time', '', 'Float: engine time.', 'Use Float:engfunc(EngFunc_Time) to read the return as a Float.');
eng('CrosshairAngle', 'client, Float:pitch, Float:yaw');
eng('FadeClientVolume', 'client, fade_percent, fade_out_seconds, hold_seconds, fade_in_seconds');
eng('SetClientMaxspeed', 'client, Float:max_speed');
eng('CreateFakeClient', 'name[]', 'Client entity index, or 0 if creation fails.');
eng('RunPlayerMove', 'fake_client, Float:view_angles[3], Float:forward_move, Float:side_move, Float:up_move, buttons, impulse, msec');
eng('NumberOfEntities', '', 'Entity count from the engine.');
eng('StaticDecal', 'Float:origin[3], decal_index, entity_index, model_index');
eng('PrecacheGeneric', 'path[]', 'Generic resource index from the engine.');
eng('BuildSoundMsg', 'entity, channel, sample[], Float:volume, Float:attenuation, flags, pitch, destination, message_type, Float:origin[3], recipient');
eng('GetPhysicsKeyValue', 'client, key[], buffer[], maxlen', '1 after copying into buffer.');
eng('SetPhysicsKeyValue', 'client, key[], value[]');
eng('GetPhysicsInfoString', 'client, buffer[], maxlen', '1 after copying into buffer.');
eng('PrecacheEvent', 'type, path[]', 'Event index from the engine.');
eng('PlaybackEvent', 'flags, invoker, event_index, Float:delay, Float:origin[3], Float:angles[3], Float:fparam1, Float:fparam2, iparam1, iparam2, bparam1, bparam2', undefined, 'Pass -1 for no invoking entity.');
eng('CheckVisibility', 'entity, visibility_set', 'Engine visibility result.', 'visibility_set is an opaque handle supplied by the engine, not a Pawn array.');
eng('GetCurrentPlayer', '', 'Current-player value from the engine.');
eng('CanSkipPlayer', 'client', 'Engine skip result.');
eng('SetGroupMask', 'mask, op');
eng('GetClientListening', 'receiver, sender', 'Engine listening state.');
eng('SetClientListening', 'receiver, sender, listen', 'Engine status for changing the listening state.');
eng('MessageBegin', 'destination, message_type, Float:origin[3], recipient', undefined, 'Fakemeta reads all four arguments. The wrapper passes no recipient when recipient is 0.');
eng('WriteCoord', 'Float:coordinate');
eng('WriteAngle', 'Float:angle');
eng('InfoKeyValue', 'info_handle, key[], buffer[], maxlen', '1 after copying into buffer.');
eng('SetKeyValue', 'info_handle, key[], value[]');
eng('SetClientKeyValue', 'client, info_handle, key[], value[]');
eng('CreateInstBaseline', 'classname_id, es_handle', 'Instanced baseline index from the engine.', 'Pass 0 for the global entity-state handle, or pass an entity-state handle.');
eng('GetInfoKeyBuffer', 'entity', 'Opaque info-buffer handle, not a Pawn string.', 'Use the handle with InfoKeyValue, SetKeyValue or SetClientKeyValue.');
eng('AlertMessage', 'alert_type, format[], ...');
eng('ClientPrintf', 'client, print_type, message[]');
eng('ServerPrint', 'message[]');

export function mapFakemetaEngPawn(implementation, selectors) {
  const cases = new Map();
  for (const [i, line] of implementation.split(/\r?\n/).entries()) {
    const name = /^\s*case\s+(EngFunc_\w+)\s*:/.exec(line)?.[1];
    if (name) cases.set(name === 'EngFunc_CreateInstancedBaseline' ? 'EngFunc_CreateInstBaseline' : name, i + 1);
  }
  return new Map([...selectors].map(name => {
    const sourceLine = cases.get(name);
    return [name, { sourceLine, contract: sourceLine ? engPawn.get(name) : null, notes: [] }];
  }));
}
