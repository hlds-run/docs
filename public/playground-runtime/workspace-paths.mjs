export const DEFAULT_ENTRY = 'plugin.sma';
export const MAX_WORKSPACE_FILES = 1024;
export const MAX_WORKSPACE_BYTES = 8 * 1024 * 1024;
export const MAX_FILE_BYTES = 1024 * 1024;
export const MAX_WORKSPACE_FOLDERS = 512;

const segment = /^[a-z0-9_][a-z0-9_.-]{0,80}$/i;
export const validWorkspacePath = (path) => typeof path === 'string' && path.length <= 240
  && path.split('/').length <= 16 && path.split('/').every(part => segment.test(part) && !part.includes('..'));
export const isPawnEntry = (path) => validWorkspacePath(path) && /\.sma$/i.test(path);
export const baseName = path => path.slice(path.lastIndexOf('/') + 1);
export const parentPath = path => path.slice(0, Math.max(0, path.lastIndexOf('/')));

export function ancestors(path) {
  const parts = path.split('/');
  return parts.slice(0, -1).map((_, index) => parts.slice(0, index + 1).join('/'));
}

/** Track files and their ancestors without permitting case aliases or file/folder collisions. */
export function createWorkspacePaths() {
  const registered = new Map();
  let folders = 0;
  function add(path, directory) {
    if (!validWorkspacePath(path)) return 'invalid path';
    const parents = ancestors(path);
    for (const folder of parents) {
      const known = registered.get(folder.toLowerCase());
      if (known && (!known.directory || known.path !== folder)) return `folder conflicts with ${known.path}`;
    }
    const key = path.toLowerCase();
    const known = registered.get(key);
    if (known) return directory && known.directory && known.path === path ? '' : `path conflicts with ${known.path}`;
    const missing = parents.filter(folder => !registered.has(folder.toLowerCase()));
    if (folders + missing.length + Number(directory) > MAX_WORKSPACE_FOLDERS) return 'too many folders';
    for (const folder of missing) registered.set(folder.toLowerCase(), { directory: true, path: folder });
    registered.set(key, { directory, path });
    folders += missing.length + Number(directory);
    return '';
  }
  return { addFile: path => add(path, false), addFolder: path => add(path, true) };
}

/** Compiler include roots ordered from the selected script's folder toward the workspace root. */
export function projectIncludeRoots(files, entry) {
  const directories = new Set(files.map(parentPath));
  const result = [];
  for (const folder of [...ancestors(entry).reverse(), '']) {
    const include = folder ? folder + '/include' : 'include';
    if (directories.has(include)) result.push('/extra/' + include);
    if (folder && directories.has(folder)) result.push('/extra/' + folder);
  }
  return [...result, '/extra', '/include'];
}
