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
