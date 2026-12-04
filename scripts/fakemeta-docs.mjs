// The dllfunc selector enum documents the C Game DLL prototypes in end-of-line
// comments. These are not Pawn signatures for the variadic dllfunc native.
export function parseFakemetaDllDocs(source, firstLine, lastLine) {
  const members = new Map();
  const lines = source.split(/\r?\n/);
  let notes = [];

  for (const line of lines.slice(firstLine - 1, lastLine)) {
    const comment = /^\s*\/\/\s*(\S.*)/.exec(line);
    if (comment) {
      notes.push(comment[1].trim());
      continue;
    }

    const member = /^\s*((?:DLLFunc|MetaFunc)_\w+)\s*,?\s*(?:\/\/\s*(.*))?$/.exec(line);
    if (member) {
      const [, name, rawSignature] = member;
      const signature = /^([\w\s*]+?)\s*\)\s*\(([^()]*)\)\s*;?\s*$/.exec(rawSignature ?? '');
      const params = signature?.[2].trim();
      members.set(name, {
        parameters: params === undefined ? null
          : !params || params === 'void' ? [] : params.split(',').map(normalizeCType),
        returns: signature ? normalizeCType(signature[1]) : null,
        // Keep unknown formats visible instead of guessing at their fields.
        unparsed: signature ? null : rawSignature?.trim() || null,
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
