import {
  MAX_FILE_BYTES, MAX_WORKSPACE_BYTES, MAX_WORKSPACE_FILES, MAX_WORKSPACE_FOLDERS, ancestors, createWorkspacePaths,
} from '../../public/playground-runtime/workspace-paths.mjs';

const encoder = new TextEncoder();
const utf8 = 0x0800;
const dosDate = 0x0021; // 1980-01-01. No timestamps from the user's system.
const crcTable = Uint32Array.from({ length: 256 }, (_, initial) => {
  let bits = initial;
  for (let i = 0; i < 8; i++) bits = (bits >>> 1) ^ ((bits & 1) ? 0xedb88320 : 0);
  return bits;
});

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255];
  return (crc ^ 0xffffffff) >>> 0;
}

/** Make a bounded, deterministic, uncompressed ZIP of the current text workspace. */
export function createWorkspaceZip(files, folders = []) {
  if (!Array.isArray(files) || files.length === 0 || files.length > MAX_WORKSPACE_FILES
    || !Array.isArray(folders) || folders.length > MAX_WORKSPACE_FOLDERS) throw new Error('Invalid workspace size.');
  const paths = createWorkspacePaths();
  const directories = new Set();
  const entries = [];
  let total = 0;
  for (const file of files) {
    if (!file || paths.addFile(file.name) || typeof file.source !== 'string') throw new Error('Invalid workspace file.');
    if (file.source.length > MAX_FILE_BYTES) throw new Error('A workspace file exceeds 1 MiB.');
    const data = encoder.encode(file.source);
    total += data.length;
    if (data.length > MAX_FILE_BYTES) throw new Error('A workspace file exceeds 1 MiB.');
    if (total > MAX_WORKSPACE_BYTES) throw new Error('Workspace files exceed 8 MiB.');
    for (const parent of ancestors(file.name)) directories.add(parent);
    entries.push({ name: file.name, data, directory: false });
  }
  for (const folder of folders) {
    if (paths.addFolder(folder)) throw new Error('Invalid workspace folder.');
    directories.add(folder);
    for (const parent of ancestors(folder)) directories.add(parent);
  }
  for (const folder of directories) {
    entries.push({ name: folder + '/', data: new Uint8Array(), directory: true });
  }
  entries.sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);

  // ZIP method 0 (store): local records, central directory, then EOCD.
  // Existing workspace limits fit classic ZIP without ZIP64 or data descriptors.
  let localSize = 0;
  let directorySize = 0;
  const records = entries.map(({ name, data, directory }) => {
    const path = encoder.encode(name);
    const record = { path, data, directory, offset: localSize, crc: crc32(data) };
    localSize += 30 + path.length + data.length;
    directorySize += 46 + path.length;
    return record;
  });
  const result = new Uint8Array(localSize + directorySize + 22);
  const view = new DataView(result.buffer);
  const word = (offset, number) => view.setUint16(offset, number, true);
  const dword = (offset, number) => view.setUint32(offset, number, true);
  let central = localSize;
  for (const { path, data, directory, offset, crc } of records) {
    dword(offset, 0x04034b50);
    word(offset + 4, 20);
    word(offset + 6, utf8);
    word(offset + 12, dosDate);
    dword(offset + 14, crc);
    dword(offset + 18, data.length);
    dword(offset + 22, data.length);
    word(offset + 26, path.length);
    result.set(path, offset + 30);
    result.set(data, offset + 30 + path.length);

    dword(central, 0x02014b50);
    word(central + 4, 20); // MS-DOS host, version 2.0
    word(central + 6, 20);
    word(central + 8, utf8);
    word(central + 14, dosDate);
    dword(central + 16, crc);
    dword(central + 20, data.length);
    dword(central + 24, data.length);
    word(central + 28, path.length);
    dword(central + 38, directory ? 0x10 : 0x20); // DOS directory / archive attributes
    dword(central + 42, offset);
    result.set(path, central + 46);
    central += 46 + path.length;
  }
  dword(central, 0x06054b50);
  word(central + 8, records.length);
  word(central + 10, records.length);
  dword(central + 12, directorySize);
  dword(central + 16, localSize);
  return result;
}
