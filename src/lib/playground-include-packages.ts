import { MAX_WORKSPACE_BYTES, MAX_WORKSPACE_FILES, createWorkspacePaths } from '../../public/playground-runtime/workspace-paths.mjs';

export type PackagePin = { id: string; version: string };
export type IncludeHeader = { name: string; source: string };
const idPattern = /^[a-z0-9][a-z0-9-]{0,40}$/;
const versionPattern = /^[a-z0-9][a-z0-9.+_-]{0,79}$/i;
export const validIncludeName = (name: unknown): name is string =>
  typeof name === 'string' && /^[a-z0-9_][a-z0-9_.-]{0,80}\.inc$/i.test(name) && !name.includes('..');

export function includePackagePins(value: unknown): PackagePin[] {
  if (!Array.isArray(value) || value.length > 24) return [];
  const pins: PackagePin[] = [];
  for (const pin of value) {
    if (!pin || typeof pin.id !== 'string' || typeof pin.version !== 'string' ||
      !idPattern.test(pin.id) || !versionPattern.test(pin.version) || pins.some(item => item.id === pin.id)) return [];
    pins.push({ id: pin.id, version: pin.version });
  }
  return pins;
}

const encoder = new TextEncoder();
export async function fetchIncludeHeaders(base: string, pin: PackagePin, signal?: AbortSignal): Promise<IncludeHeader[]> {
  const validated = includePackagePins([pin])[0];
  if (!validated) throw new Error('Invalid include package.');
  const fail = () => new Error(`Could not load ${pin.id} ${pin.version}. Check the package in the API include library.`);
  const response = await fetch(`${base}/playground-includes/${validated.id}.json`, { signal });
  if (!response.ok) throw fail();
  const data = await response.json();
  if (data?.id !== validated.id || data.version !== validated.version ||
    !Array.isArray(data.files) || !data.files.length || data.files.length > 24) throw fail();
  const names = new Set<string>();
  let total = 0;
  return Array.from(data.files, file => {
    if (!validIncludeName(file?.name) || typeof file.source !== 'string' || file.source.includes('\0')) throw fail();
    const key = file.name.toLowerCase();
    total += encoder.encode(file.source).length;
    if (names.has(key) || total > 512 * 1024) throw fail();
    names.add(key);
    return { name: file.name, source: file.source };
  });
}

/** Package headers are compiler/ZIP inputs only. Never replace a project file. */
export function combineIncludeHeaders(project: IncludeHeader[], folders: string[], packages: IncludeHeader[][], reserved: Set<string>) {
  const result = [...project];
  const paths = createWorkspacePaths();
  for (const file of project) paths.addFile(file.name);
  for (const folder of folders) paths.addFolder(folder);
  for (const file of packages.flat()) {
    if (reserved.has(file.name.toLowerCase()) || paths.addFile(file.name)) {
      throw new Error(`Include package header ${file.name} conflicts with an existing file or folder.`);
    }
    result.push(file);
  }
  if (result.length > MAX_WORKSPACE_FILES || result.reduce((sum, file) => sum + encoder.encode(file.source).length, 0) > MAX_WORKSPACE_BYTES) {
    throw new Error(`Project and package headers exceed the limit of ${MAX_WORKSPACE_FILES} files or 8 MiB.`);
  }
  return result;
}
