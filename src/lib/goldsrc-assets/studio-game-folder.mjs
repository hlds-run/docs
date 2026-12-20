import { MODEL_FOLDER_LIMITS, safeModelFolderPath } from './studio-model-folder.mjs';

export const GAME_FOLDER_FILE_LIMIT = MODEL_FOLDER_LIMITS.entries;
const RESOURCE_BYTES_LIMIT = 64 * 1024 * 1024;
const sound = /\.(?:wav|wave|mp3|ogg|oga|opus|flac|m4a|m4b|aac|aif|aiff|aifc|caf)$/i;
const classify = name => /\.mdl$/i.test(name) ? 'models' : /\.spr$/i.test(name) ? 'sprites' : sound.test(name) ? 'audio' : null;

/** Read browser-supplied metadata only. File bytes belong to the selected editor. */
export function indexGameFolder(files) {
  const count = files?.length ?? 0;
  const scanned = Math.min(count, GAME_FOLDER_FILE_LIMIT);
  const modelFolders = new Map();
  const roots = new Set();
  const entries = [];
  let skipped = 0;
  for (let i = 0; i < scanned; i++) {
    const file = files[i];
    const path = file?.webkitRelativePath;
    if (!safeModelFolderPath(path) || !path.includes('/') || path.split('/').at(-1) !== file.name) {
      skipped++;
      continue;
    }
    roots.add(path.split('/', 1)[0]);
    const category = classify(file.name);
    if (!category || !file.size || file.size > RESOURCE_BYTES_LIMIT) {
      skipped++;
      continue;
    }
    const parent = path.slice(0, path.lastIndexOf('/'));
    let folder;
    if (category === 'models') {
      if (!modelFolders.has(parent)) modelFolders.set(parent, { files: [], stems: new Set() });
      folder = modelFolders.get(parent);
      folder.files.push(file);
      folder.stems.add(file.name.slice(0, -4).toLowerCase());
    }
    entries.push({ file, path, category, modelSiblings: folder?.files });
  }

  for (const entry of entries) {
    if (entry.category !== 'models') continue;
    const parent = entry.path.slice(0, entry.path.lastIndexOf('/'));
    const stem = entry.file.name.slice(0, -4).toLowerCase();
    // Filenames can only suggest a sidecar. Actual headers and expected slots
    // are verified by the model viewer once a main model has been chosen.
    const possibleBase = /^(.*?)(?:t|\d{2})$/.exec(stem)?.[1];
    entry.possibleSidecar = !!possibleBase && modelFolders.get(parent).stems.has(possibleBase);
  }
  const collator = new Intl.Collator(undefined, { numeric: true });
  entries.sort((a, b) => collator.compare(a.path, b.path));
  return { entries, name: roots.size === 1 ? roots.values().next().value : '', scanned, skipped, truncated: count > scanned };
}
