import {
  DEFAULT_ENTRY, MAX_WORKSPACE_FILES, MAX_WORKSPACE_FOLDERS, createWorkspacePaths, isPawnEntry,
} from '../../public/playground-runtime/workspace-paths.mjs';

const KEY = '#workspace=';
const VERSION = '1';
const ENTRY = DEFAULT_ENTRY;
const MAX_SOURCE_BYTES = 512 * 1024;
const MAX_PAYLOAD_BYTES = 1024 * 1024;
const MAX_FRAGMENT_LENGTH = 10_000;
const MAX_COMPRESSED_BYTES = Math.floor((MAX_FRAGMENT_LENGTH - KEY.length - VERSION.length - 1) * 3 / 4);
const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });
const has = (record, key) => Object.hasOwn(record, key);
const own = (record, key) => has(record, key) ? record[key] : undefined;
const record = value => value !== null && typeof value === 'object'
  && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
const invalid = () => new Error('Invalid Playground workspace link.');
class WorkspaceTooLarge extends Error {
  constructor() { super('This workspace is too large to share in a link. Share a smaller example or send the source folder separately.'); }
}

function normalizeOption(value, depth = 0) {
  if (typeof value === 'boolean' || value === null || (typeof value === 'number' && Number.isFinite(value))) return value;
  if (typeof value === 'string' && value.length <= 2048) return value;
  if (depth >= 3) throw invalid();
  if (Array.isArray(value) && value.length <= 32) return Array.from(value, item => normalizeOption(item, depth + 1));
  if (record(value)) {
    const entries = Object.entries(value);
    if (entries.length > 32) throw invalid();
    const result = {};
    for (const [key, item] of entries) {
      if (!/^[a-z][a-z0-9_-]{0,40}$/i.test(key) || key === 'constructor' || key === 'prototype') throw invalid();
      result[key] = normalizeOption(item, depth + 1);
    }
    return result;
  }
  throw invalid();
}

export function normalizeWorkspace(value) {
  if (!record(value)) throw invalid();
  const files = own(value, 'files');
  const compiler = own(value, 'compiler');
  const options = own(value, 'options');
  const tabs = own(value, 'tabs');
  const active = own(value, 'active');
  const entry = own(value, 'entry');
  const folders = own(value, 'folders');
  if (typeof compiler !== 'string' || !/^[a-z0-9][a-z0-9.+-]{0,60}$/.test(compiler) || !record(options)
      || !Array.isArray(files) || !files.length || files.length > MAX_WORKSPACE_FILES) throw invalid();
  let total = 0;
  const names = new Set();
  const paths = createWorkspacePaths();
  const normalizedFiles = Array.from(files, (item, index) => {
    if (!record(item)) throw invalid();
    const name = own(item, 'name');
    const source = own(item, 'source');
    if (paths.addFile(name) || (index === 0 && name !== ENTRY)
        || typeof source !== 'string' || source.includes('\0')) throw invalid();
    if (source.length > MAX_SOURCE_BYTES) throw new WorkspaceTooLarge();
    total += encoder.encode(source).length;
    if (total > MAX_SOURCE_BYTES) throw new WorkspaceTooLarge();
    names.add(name);
    return { name, source };
  });
  const result = { files: normalizedFiles, compiler, options: normalizeOption(options) };
  if (entry !== undefined) {
    if (!isPawnEntry(entry) || !names.has(entry)) throw invalid();
    result.entry = entry;
  }
  if (folders !== undefined) {
    if (!Array.isArray(folders) || folders.length > MAX_WORKSPACE_FOLDERS || new Set(folders).size !== folders.length
        || folders.some(folder => paths.addFolder(folder))) throw invalid();
    result.folders = [...folders];
  }
  if (tabs !== undefined) {
    if (!Array.isArray(tabs) || !tabs.length || tabs[0] !== ENTRY || tabs.length > files.length
        || Array.from(tabs).some(name => !names.has(name)) || new Set(tabs).size !== tabs.length) throw invalid();
    result.tabs = [...tabs];
  }
  if (active !== undefined) {
    if (!names.has(active) || (result.tabs && !result.tabs.includes(active))) throw invalid();
    result.active = active;
  }
  return result;
}

async function transform(bytes, stream, limit) {
  const reader = new Blob([bytes]).stream().pipeThrough(stream).getReader();
  const chunks = [];
  let length = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      length += value.length;
      if (length > limit) {
        await reader.cancel().catch(() => {});
        throw new WorkspaceTooLarge();
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const joined = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    joined.set(chunk, offset);
    offset += chunk.length;
  }
  return joined;
}

export async function encodeWorkspace(workspace) {
  if (typeof CompressionStream !== 'function') throw new Error('This browser does not support creating workspace links.');
  const payload = encoder.encode(JSON.stringify(normalizeWorkspace(workspace)));
  if (payload.length > MAX_PAYLOAD_BYTES) throw new WorkspaceTooLarge();
  const compressed = await transform(payload, new CompressionStream('gzip'), MAX_COMPRESSED_BYTES);
  const base64url = btoa(String.fromCharCode(...compressed)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
  const fragment = KEY + VERSION + '.' + base64url;
  if (fragment.length > MAX_FRAGMENT_LENGTH) throw new WorkspaceTooLarge();
  return fragment;
}

export async function decodeWorkspace(fragment) {
  if (typeof fragment !== 'string' || !fragment.startsWith(KEY)) return null;
  if (fragment.length > MAX_FRAGMENT_LENGTH) throw new WorkspaceTooLarge();
  const field = fragment.slice(KEY.length);
  const dot = field.indexOf('.');
  if (dot < 0) throw invalid();
  if (field.slice(0, dot) !== VERSION) throw new Error('This workspace link uses an unsupported format version.');
  const compressed = field.slice(dot + 1);
  if (!/^[a-z0-9_-]+$/i.test(compressed) || compressed.length % 4 === 1) throw invalid();
  if (typeof DecompressionStream !== 'function') throw new Error('This browser does not support opening workspace links.');
  let bytes;
  try {
    bytes = Uint8Array.from(atob(compressed.replaceAll('-', '+').replaceAll('_', '/')), char => char.charCodeAt(0));
  } catch {
    throw invalid();
  }
  if (bytes.length > MAX_COMPRESSED_BYTES) throw new WorkspaceTooLarge();
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) throw invalid();

  let decompressed;
  try {
    decompressed = await transform(bytes, new DecompressionStream('gzip'), MAX_PAYLOAD_BYTES);
  } catch (error) {
    if (error instanceof WorkspaceTooLarge) throw error;
    throw invalid();
  }
  let data;
  try {
    data = JSON.parse(decoder.decode(decompressed));
  } catch {
    throw invalid();
  }
  return normalizeWorkspace(data);
}
