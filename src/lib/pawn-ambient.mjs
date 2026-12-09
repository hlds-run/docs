import roles from '../../syntax/pawn-role-colors.json' with { type: 'json' };

// Fixed excerpts from recurring tutorial workflows, not standalone plugins.
export const ambientPawn = [
  "public stock const PluginName[] = \"Round hints\";",
  "native docs_get_round_phase();",
  "forward docs_round_phase_changed(oldPhase, newPhase);",
  "new Float:angles[3], Float:forwardVec[3];",
  "xs_anglevectors(angles, forwardVec, right, up);",
  "pev(id, pev_v_angle, angles);",
  "if (is_user_alive(id))",
  "client_print_color(id, print_team_default, \"%l\", \"WELCOME\");",
  "set_dhudmessage(80, 160, 240, -1.0, 0.25);",
  "RegisterHamPlayer(Ham_Spawn, \"OnSpawn\", .Post = 1);",
  "register_forward(FM_PlayerPreThink, \"OnThink\");",
  "return HAM_IGNORED;",
  "new limit = create_cvar(\"docs_round_limit\", \"12\");",
  "bind_pcvar_num(limit, g_roundLimit);",
  "AutoExecConfig(true, \"round_hints\");",
  "register_event_ex(\"DeathMsg\", \"OnDeath\", RegisterEvent_Global);",
  "register_logevent(\"OnRoundStart\", 2, \"1=Round_Start\");",
  "set_task_ex(1.0, \"OnTick\", TASK_HUD);",
  "new id = get_xvar_id(\"docs_theme_v1\");",
  "new packedColor = get_xvar_num(id);",
  "new blue = packedColor & 0xFF;",
  "register_dictionary(\"round_hints.txt\");",
  "formatex(label, charsmax(label), \"%l\", \"ROUND_LIVE\");",
  "server_print(\"[round] phase=%d\", phase);",
  "new vault = nvault_open(\"round_stats\");",
  "nvault_set(vault, key, value);",
  "nvault_close(vault);",
  "new Array:entries = ArrayCreate(32);",
  "ArrayPushString(entries, mapName);",
  "ArrayDestroy(entries);",
  "new Trie:rounds = TrieCreate();",
  "TrieSetCell(rounds, mapName, totalRounds);",
  "TrieDestroy(rounds);",
  "new File:logFile = fopen(path, \"at\");",
  "fprintf(logFile, \"Round %d^n\", round);",
  "fclose(logFile);",
  "new phase = docs_get_round_phase();",
  "case Round_Live: return \"Live\";",
  "DestroyForward(g_phaseChanged);",
  "precache_sound(\"buttons/blip1.wav\");",
  "get_mapname(mapName, charsmax(mapName));",
  "remove_task(TASK_HUD);"
];

// Keep each row well populated, even on an ultrawide display. Shift by one
// complete tile group, repeating that group just far enough to avoid gaps.
export const ambientTile = 438;
export const ambientGroup = 4;
export function ambientLayout(width, height) {
  return {
    rows: Math.max(1, Math.min(64, Math.ceil(height / 24))),
    cells: (Math.ceil(width / (ambientTile * ambientGroup)) + 2) * ambientGroup,
  };
}

export function ambientExample(row, column) {
  return ambientPawn[(row * 5 + (column % ambientGroup) * 11) % ambientPawn.length];
}

const tokenRoles = new Map([
  ['public', 'public'], ['stock', 'stock'], ['const', 'const'], ['new', 'declaration'], ['native', 'declaration'], ['forward', 'declaration'],
  ['if', 'keyword'], ['return', 'keyword'], ['case', 'keyword'],
]);

export const ambientTokenStyle = Object.entries(roles)
  .map(([key, { dark, light }]) => `--pawn-tone-${key}-dark:${dark};--pawn-tone-${key}-light:${light}`)
  .join(';');

// Only tokenize fixed, reviewed display excerpts. The Astro renderer escapes
// the text; this does not add another runtime Pawn parser or code editor.
export function ambientTokens(line) {
  return Array.from(line.matchAll(/"(?:\^.|[^"^])*"|\b(?:0x[\da-fA-F]+|\d+(?:\.\d+)?)\b|\b[A-Za-z_]\w*\b|[^"A-Za-z_0-9]+|./g), match => {
    const text = match[0];
    const role = tokenRoles.get(text) ?? (text.startsWith('"') ? 'string'
      : /^\d/.test(text) ? 'number'
      : /^\w/.test(text) && line[match.index + text.length] === '(' ? 'call'
      : /^[A-Z]/.test(text) ? 'name' : 'plain');
    return { text, role };
  });
}

// The rects are physical viewport coordinates, the same coordinate space as
// clientX. Keep a safe margin around controls even when a panel has no border.
export function ambientGutters(width, reading, { sidebarEnd = 0, tocStart = width, gap = 18, minimum = 104 } = {}) {
  if (!reading) return [];
  return [
    [Math.max(0, sidebarEnd), Math.min(width, reading.left - gap)],
    [Math.max(0, reading.right + gap), Math.min(width, tocStart)],
  ].filter(([start, end]) => end - start >= minimum);
}

export function ambientMask(gutters, width) {
  const edges = gutters.map(([start, end]) => {
    const fade = Math.min(42, (end - start) / 4);
    return `transparent ${start}px, #000 ${start + fade}px, #000 ${end - fade}px, transparent ${end}px`;
  });
  return `linear-gradient(90deg, transparent 0px, ${edges.join(', ')}, transparent ${width}px)`;
}
