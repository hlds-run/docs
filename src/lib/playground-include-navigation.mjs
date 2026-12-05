const namePattern = /^(?:[\w.-]+\/)*[\w.-]+$/;
const flatFile = /^[a-z0-9_][a-z0-9_.-]*$/i;
const extensions = ['', '.inc', '.p', '.pawn'];

/** Build a file-to-source-viewer index from the same provenance as the generated pages.
 * @param {Record<string, { language: string; slug: string }>} provenance
 * @returns {Record<string, string | null>}
 */
export function includeSourceIndex(provenance, base = '') {
  const sources = Object.create(null);
  for (const [key, { language, slug }] of Object.entries(provenance)) {
    const [sdk, , ...path] = key.split('/');
    const name = path.at(-1);
    if (language !== 'pawn' || !name?.endsWith('.inc') || !flatFile.test(name)) continue;
    const href = `${base.replace(/\/$/, '')}/source/${sdk}/${slug}/`;
    // Do not guess if two SDKs ship different files with the same name.
    sources[name] = !Object.hasOwn(sources, name) || sources[name] === href ? href : null;
  }
  return sources;
}

/** Find the literal token and its exact bounds on one Pawn source line.
 * @param {string} line
 */
export function includeToken(line) {
  const directive = /^\s*#(?:try)?include(?=[\s<"])(\s*)/.exec(line);
  if (!directive) return null;
  const start = directive[0].length;
  const argument = line.slice(start);
  const delimited = /^(?:<(\s*[^<>]*?)>|"(\s*[^"]*?)")(?=\s*(?:$|\/\/|\/\*))/.exec(argument);
  const bare = !/^[<"]/.test(argument) && /^([^\s]+?)(?=\s*(?:$|\/\/|\/\*))/.exec(argument);
  const raw = delimited ? (delimited[1] ?? delimited[2]) : bare && bare[1];
  if (!raw) return null;
  const name = raw.trim();
  if (!name || !namePattern.test(name.replace(/^\//, ''))) return null;
  const from = start + (delimited ? 1 : 0) + raw.length - raw.trimStart().length;
  return { name, from, to: from + name.length, angle: argument[0] === '<' };
}

/** Mirror the Playground's flat project, /extra and /include virtual roots.
 * @param {{ name: string; angle: boolean }} token
 * @param {readonly { name: string }[]} files
 * @param {Record<string, string|null>} sources
 * @returns {{kind: 'local'; name: string} | {kind: 'source'; href: string} | null}
 */
export function resolveInclude(token, files, sources) {
  const { angle } = token;
  const name = token.name.replace(/^(?:\.\/)+/, '');
  const absolute = /^\/(extra|include|work)\/([\w.-]+)$/.exec(name);
  if ((!absolute && name.includes('/')) || (angle && absolute)) return null;
  const filename = absolute?.[2] ?? name;
  if (!flatFile.test(filename) || filename.includes('..')) return null;
  const names = extensions.map(ext => filename + ext);
  if (absolute?.[1] !== 'include') {
    for (const candidate of names) {
      if (absolute?.[1] === 'work' && candidate !== 'plugin.sma') continue;
      if ((angle || absolute?.[1] === 'extra') && candidate === 'plugin.sma') continue;
      if (files.some(file => file.name === candidate)) return { kind: 'local', name: candidate };
    }
  }
  if (!absolute || absolute[1] === 'include') {
    for (const candidate of names) {
      if (Object.hasOwn(sources, candidate) && sources[candidate]) {
        return { kind: 'source', href: sources[candidate] };
      }
    }
  }
  return null;
}
