import roles from '../../syntax/pawn-role-colors.json' with { type: 'json' };

// These are small excerpts from our tutorials, not complete programs: metadata,
// a global DeathMsg hook, a view basis, and a short greeting from the landing demo.
export const ambientPawn = [
  'public stock const PluginName[] = "Hello World";',
  'register_event_ex("DeathMsg", "on_death_message", RegisterEvent_Global);',
  'xs_anglevectors(angles, forwardVec, right, up);',
  'server_print("%s", "Hello World");',
];

const tokenRoles = new Map([
  ['public', 'public'], ['stock', 'stock'], ['const', 'const'], ['new', 'declaration'],
]);

export const ambientTokenStyle = Object.entries(roles)
  .map(([key, { dark, light }]) => `--pawn-tone-${key}-dark:${dark};--pawn-tone-${key}-light:${light}`)
  .join(';');

// Only tokenize fixed, reviewed display excerpts. The Astro renderer escapes
// the text; this does not add another runtime Pawn parser or code editor.
export function ambientTokens(line) {
  return line.split(/("(?:\^.|[^"^])*"|\b[A-Za-z_]\w*\b)/g).filter(Boolean).map(text => ({
    text,
    role: tokenRoles.get(text) ?? (text.startsWith('"') ? 'string'
      : /^(register_event_ex|xs_anglevectors|server_print)$/.test(text) ? 'call'
      : /^[A-Z]/.test(text) ? 'name' : 'plain'),
  }));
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
