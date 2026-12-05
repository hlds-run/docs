import {
  MAX_FILE_BYTES, MAX_WORKSPACE_BYTES, MAX_WORKSPACE_FILES, createWorkspacePaths,
} from '../../public/playground-runtime/workspace-paths.mjs';

const MAX_CANDIDATES = 4096;
const MAX_FOLDER_DEPTH = 16;
const binaryName = /\.(?:amxx?|exe|dll|so|dylib|a|o|obj|wasm|pdb|bin|bmp|gif|ico|jpe?g|png|tga|webp|mp[34]|wav|ogg|zip|gz|bz2|7z|rar|sq3|sqlite|db)$/i;
const metadataName = /(?:^|\/)(?:\.[^/]+|__MACOSX)(?:\/|$)/;
const bytesOf = source => new TextEncoder().encode(source).byteLength;
const readEntries = reader => new Promise((resolve, reject) => reader.readEntries(resolve, reject));
const entryFile = entry => new Promise((resolve, reject) => entry.file(resolve, reject));

/** @param {readonly File[]} files */
export function pickedWorkspaceFiles(files) {
  return files.map(file => ({ path: file.webkitRelativePath || file.name, file }));
}

/** Use the directory reader synchronously available at drop time, then drain every returned batch. */
export async function droppedWorkspaceFiles(transfer) {
  const ordinaryFiles = pickedWorkspaceFiles(Array.from(transfer?.files ?? []));
  const entries = Array.from(transfer?.items ?? []).flatMap(item => {
    const entry = item.kind === 'file' && item.webkitGetAsEntry?.();
    return entry ? [entry] : [];
  });
  if (!entries.some(entry => entry.isDirectory)) return { files: ordinaryFiles, folders: [], skipped: [] };
  const output = { files: [], folders: [], skipped: [] };
  let walked = 0;
  async function visit(entry, parent = '', depth = 1) {
    const path = parent + entry.name;
    if (depth > MAX_FOLDER_DEPTH || walked++ >= MAX_CANDIDATES) {
      if (output.skipped.length < 20) output.skipped.push(`${path}: folder depth or import scan limit reached.`);
      return;
    }
    if (metadataName.test(path)) return;
    try {
      if (entry.isFile) output.files.push({ path, file: await entryFile(entry) });
      else if (entry.isDirectory) {
        output.folders.push(path);
        const reader = entry.createReader();
        while (walked < MAX_CANDIDATES) {
          const batch = await readEntries(reader);
          if (!batch.length) break;
          for (const child of batch) {
            await visit(child, path + '/', depth + 1);
            if (walked >= MAX_CANDIDATES) break;
          }
        }
      }
    } catch { output.skipped.push(`${path}: could not read from this device.`); }
  }
  for (const entry of entries) {
    await visit(entry);
    if (walked >= MAX_CANDIDATES) {
      output.skipped.push(`Stopped scanning after ${MAX_CANDIDATES} entries.`);
      break;
    }
  }
  return output;
}

/** Read one batch without overwriting existing files or retaining non-text artifacts.
 * @param {readonly {path:string,file:File}[]} selected
 * @param {readonly {name:string,source:string}[]} files
 * @param {readonly string[]} folders
 * @param {ReadonlySet<string>} reserved
 */
export async function readWorkspaceFiles(selected, files, folders, reserved) {
  const index = createWorkspacePaths();
  for (const folder of folders) index.addFolder(folder);
  for (const file of files) index.addFile(file.name);
  let byteCount = files.reduce((total, file) => total + bytesOf(file.source), 0);
  const added = [];
  const skipped = [];
  const decoder = new TextDecoder('utf-8', { fatal: true });
  for (const { path, file } of selected.slice(0, MAX_CANDIDATES)) {
    if (metadataName.test(path)) continue;
    if (file.size > MAX_FILE_BYTES) { skipped.push(`${path}: exceeds 1 MiB per file.`); continue; }
    if (binaryName.test(path)) { skipped.push(`${path}: compiled or binary artifact.`); continue; }
    if (reserved.has(path.toLowerCase())) { skipped.push(`${path}: reserved bundled header name.`); continue; }
    if (files.length + added.length >= MAX_WORKSPACE_FILES || byteCount + file.size > MAX_WORKSPACE_BYTES) {
      skipped.push(`${path}: workspace limit reached (1024 files or 8 MiB).`);
      continue;
    }
    try {
      const source = decoder.decode(await file.arrayBuffer());
      if (source.includes('\0')) { skipped.push(`${path}: contains binary data.`); continue; }
      const issue = index.addFile(path);
      if (issue) { skipped.push(`${path}: ${issue}.`); continue; }
      added.push({ name: path, source });
      byteCount += bytesOf(source);
    } catch { skipped.push(`${path}: not readable as UTF-8 text.`); }
  }
  if (selected.length > MAX_CANDIDATES) skipped.push(`Stopped scanning after ${MAX_CANDIDATES} entries.`);
  return { added, skipped };
}
