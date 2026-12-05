import { DEFAULT_ENTRY, parentPath, projectIncludeRoots } from '../../public/playground-runtime/workspace-paths.mjs';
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

function normalizedPath(path) {
  const segments = [];
  for (const part of path.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') { if (!segments.length) return null; segments.pop(); }
    else if (flatFile.test(part) && !part.includes('..')) segments.push(part);
    else return null;
  }
  return segments.join('/');
}

/** Mirror VM filesystem roots and the selected entry's inferred include directories.
 * @param {{ name: string; angle: boolean }} token
 * @param {readonly { name: string }[]} files
 * @param {Record<string, string|null>} sources
 * @param {string} active
 * @param {string} entry
 * @returns {{kind: 'local'; name: string} | {kind: 'source'; href: string} | null}
 */
export function resolveInclude(token, files, sources, active = DEFAULT_ENTRY, entry = DEFAULT_ENTRY) {
  const { angle, name } = token;
  const absolute = /^\/(extra|include|work)\/(.+)$/.exec(name);
  if ((angle && absolute) || (name.startsWith('/') && !absolute)) return null;
  const names = new Set(files.map(file => file.name));
  const candidates = absolute ? [`/${absolute[1]}/${absolute[2]}`] : [
    ...(!angle ? [`/work/${name}`, `/extra/${parentPath(active) ? parentPath(active) + '/' : ''}${name}`] : []),
    ...projectIncludeRoots(Array.from(names), entry).map(root => `${root}/${name}`),
  ];
  for (const path of candidates) {
    const normalized = normalizedPath(path);
    if (!normalized) continue;
    const mount = normalized.split('/')[0];
    const relative = normalized.slice(mount.length + 1);
    if (!relative) continue;
    for (const ext of extensions) {
      const file = relative + ext;
      if ((mount === 'extra' || (mount === 'work' && entry === DEFAULT_ENTRY && file === DEFAULT_ENTRY)) && names.has(file)) {
        if (file === DEFAULT_ENTRY && mount === 'extra' && (angle || absolute) && entry === DEFAULT_ENTRY) continue;
        return { kind: 'local', name: file };
      }
      if (mount === 'include' && Object.hasOwn(sources, file) && sources[file]) return { kind: 'source', href: sources[file] };
    }
  }
  return null;
}
