export const MODEL_FOLDER_LIMITS = Object.freeze({ entries:16000, models:8192, depth:24, path:768 });
const relativePaths = new WeakMap();

export function modelFilePath(file) {
  return relativePaths.get(file) || file.webkitRelativePath || file.name;
}
export function safeModelFolderPath(path) {
  return typeof path === 'string' && path.length>0 && path.length<=MODEL_FOLDER_LIMITS.path &&
    !/[\\:\x00-\x1f\x7f]/.test(path) && path.split('/').length<=MODEL_FOLDER_LIMITS.depth+1 &&
    path.split('/').every(part=>part && part!=='.' && part!=='..');
}

// Capture Entry handles during the browser's drop event, before its data store
// becomes protected. Plain files continue down the existing import path.
export function droppedModelDirectory(transfer) {
  const entries = [];
  for (const item of transfer?.items ?? []) {
    if (item.kind !== 'file') continue;
    const entry = (item.getAsEntry ?? item.webkitGetAsEntry)?.call(item);
    if (entry) entries.push(entry);
  }
  return entries.some(entry=>entry.isDirectory) ? entries : null;
}

export async function collectDroppedModels(entries) {
  const files = [];
  let visited = 0;
  async function visit(entry,parent,depth) {
    if (++visited>MODEL_FOLDER_LIMITS.entries || depth>MODEL_FOLDER_LIMITS.depth)
      throw Error('This directory is too large to browse. Open a smaller models folder.');
    if (typeof entry.name!=='string' || entry.name.includes('/')) return;
    const path = parent ? parent+'/'+entry.name : entry.name;
    if (!safeModelFolderPath(path)) return;
    if (entry.isFile && /\.mdl$/i.test(entry.name)) {
      if (files.length>=MODEL_FOLDER_LIMITS.models) throw Error('More than 8,192 MDL files found. Open a smaller model folder.');
      const file = await new Promise((resolve,reject)=>entry.file(resolve,reject));
      relativePaths.set(file,path);
      files.push(file);
    } else if (entry.isDirectory) {
      const reader = entry.createReader();
      while (true) {
        const batch = await new Promise((resolve,reject)=>reader.readEntries(resolve,reject));
        if (!batch.length) break;
        for (const child of batch) await visit(child,path,depth+1);
      }
    }
  }
  for (const entry of entries) await visit(entry,'',0);
  return files;
}
