import { COMPILERS, DEFAULT_COMPILER } from './registry.mjs';
import { novaOptionTokens } from './nova-options.mjs';
import { parseCompilerDefines } from './compiler-defines.mjs';

import {
  DEFAULT_ENTRY, MAX_FILE_BYTES, MAX_WORKSPACE_BYTES, MAX_WORKSPACE_FILES,
  createWorkspacePaths, isPawnEntry, parentPath, projectIncludeRoots,
} from './workspace-paths.mjs';

export const ENTRY_FILE = DEFAULT_ENTRY;
export const OUTPUT_FILE = 'plugin.amxx';
export const MAX_FILES = MAX_WORKSPACE_FILES - 1;
export const MAX_BYTES = MAX_WORKSPACE_BYTES;
const MAX_LOG_LINES = 400;
const MAX_LINE_SIZE = 2048;

export function compilerArgs(options = {}, compiler = COMPILERS[0], entry = ENTRY_FILE, project = []) {
  const { debug = 1, warningsAsErrors = false, warningOverrides = '', tabSize = 4, verbosity = 1, stackCells = 4096 } = options;
  if (![0, 1, 2, 3].includes(debug) || ![0, 1, 2].includes(verbosity) ||
      !Number.isInteger(tabSize) || tabSize < 2 || tabSize > 16 ||
      !Number.isInteger(stackCells) || stackCells < 256 || stackCells > 65536 ||
      typeof warningsAsErrors !== 'boolean' || typeof warningOverrides !== 'string' || warningOverrides.length > 200) {
    throw new Error('Invalid compiler options.');
  }
  const overrides = warningOverrides.trim() ? warningOverrides.split(',').map(part => part.trim()) : [];
  if (overrides.some(part => !/^2\d{2}[+-]$/.test(part)) ||
      new Set(overrides.map(part => part.slice(0, 3))).size !== overrides.length) {
    throw new Error('Use distinct warning numbers followed by + or -, for example 203-,204+.');
  }
  if (warningsAsErrors && compiler.supportsWarningsAsErrors === false) {
    throw new Error(`${compiler.label} does not support treating warnings as errors (-E).`);
  }
  if (options.nova !== undefined && compiler.id !== 'nova') {
    throw new Error('Nova-specific compiler options require Nova.');
  }
  const novaFlags = compiler.id === 'nova' ? novaOptionTokens(options.nova).map(token => token.text) : [];
  if (!isPawnEntry(entry)) throw new Error('Choose a valid .sma entry file.');
  return [entry === ENTRY_FILE ? ENTRY_FILE : '../extra/' + entry,
    ...projectIncludeRoots(project, entry).map(root => '-i' + root), '-oplugin', `-d${debug}`, `-t${tabSize}`, `-v${verbosity}`, `-S${stackCells}`,
    ...(warningsAsErrors ? ['-E'] : []), ...overrides.map(part => '-w' + part), ...novaFlags, ...parseCompilerDefines(options.defines)];
}

export function diagnosticFor(line) {
  const match = /^(.*?)\((\d+)(?:\s*--\s*(\d+))?\)\s*:\s*(fatal error|error|warning)\s+(\d+):\s*(.*)$/i.exec(line);
  if (!match) return null;
  const reported = match[1].replaceAll('\\', '/').replace(/^(?:\.\.\/|\/)(?:work|extra|include)\//, '');
  const segments = [];
  for (const part of reported.split('/')) {
    if (part === '..' && segments.length && segments.at(-1) !== '..') segments.pop();
    else if (part && part !== '.') segments.push(part);
  }
  return { file: segments.join('/'), line: Number(match[3] ?? match[2]),
    severity: match[4].toLowerCase(), code: match[5], message: match[6] };
}

function validateInputs(job, supplied, entry) {
  const encoder = new TextEncoder();
  if (typeof job.source !== 'string' || !job.source.trim())
    throw new Error('Enter a nonempty Pawn source file.');
  if (!Array.isArray(job.includes) || job.includes.length > MAX_FILES) throw new Error(`Attach at most ${MAX_FILES} project files.`);
  const paths = createWorkspacePaths();
  const reserved = new Set(Object.keys(supplied).map(name => name.toLowerCase()));
  let size = 0;
  for (const file of [{ name: entry, source: job.source }, ...job.includes]) {
    const problem = paths.addFile(file?.name);
    if (problem || typeof file.source !== 'string' || file.source.includes('\0')) {
      throw new Error(`Invalid project filename or text: ${file?.name ?? ''} (${problem || 'not text'}).`);
    }
    if (!file.name.includes('/') && reserved.has(file.name.toLowerCase())) {
      throw new Error(`Include name is already in use: ${file.name}`);
    }
    const bytes = encoder.encode(file.source).byteLength;
    if (bytes > MAX_FILE_BYTES) throw new Error(`Source file ${file.name} must not exceed 1 MiB.`);
    size += bytes;
    if (size > MAX_BYTES) throw new Error('Total source and include size must not exceed 8 MiB.');
  }
}

export function amxxHeaderValid(bytes) {
  if (bytes.length < 24) return false;
  const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (header.getUint32(0, true) !== 0x414d5858 || header.getUint16(4, true) !== 0x0300 || bytes[6] !== 1 || bytes[7] !== 4)
    return false;
  const size = header.getUint32(8, true);
  const offset = header.getUint32(20, true);
  return size > 0 && offset === 24 && offset + size === bytes.length;
}

export async function fetchIncludePack(compiler = COMPILERS[0]) {
  const path = new URL(`./${compiler.includePack ?? compiler.id}/includes.json.gz`, import.meta.url);
  const response = await fetch(path);
  if (!response.ok || !response.body) throw new Error(`Cannot load the SDK include pack (HTTP ${response.status}).`);
  return decodeIncludePack(await response.arrayBuffer());
}

export async function decodeIncludePack(buffer) {
  // If the host applied Content-Encoding: gzip, fetch already decoded it.
  // GitHub Pages and the local Vite server need not serve the archive alike.
  const bytes = new Uint8Array(buffer);
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return JSON.parse(new TextDecoder().decode(bytes));
  if (typeof DecompressionStream !== 'function') throw new Error('This browser does not support gzip decompression.');
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).json();
}

export async function compileJob(job, {
  loadCompiler = async compiler => (await import(new URL(`./${compiler.id}/compiler.mjs`, import.meta.url).href)).default,
  getIncludes = fetchIncludePack,
} = {}) {
  const result = { id: job?.id, ok: false, log: [], diagnostics: [], artifact: null };
  let foundError = false;
  function log(text) {
    for (const chunk of String(text).split(/\r?\n/)) {
      const line = chunk.slice(0, MAX_LINE_SIZE);
      const diagnostic = diagnosticFor(line);
      if (diagnostic && diagnostic.severity !== 'warning') foundError = true;
      if (result.log.length < MAX_LOG_LINES) {
        if (diagnostic) result.diagnostics.push({ ...diagnostic, logIndex: result.log.length });
        result.log.push(line);
      }
    }
  }
  try {
    const compiler = COMPILERS.find(c => c.id === (job?.compiler ?? DEFAULT_COMPILER));
    if (!compiler) throw new Error('This compiler is not available.');
    const entry = job.entry ?? ENTRY_FILE;
    if (!isPawnEntry(entry)) throw new Error('Choose a valid .sma entry file.');
    const includePack = await getIncludes(compiler);
    validateInputs(job, includePack, entry);
    const args = compilerArgs(job.options, compiler, entry, [entry, ...job.includes.map(file => file.name)]);
    const init = await loadCompiler(compiler);
    const runtime = await init({ noInitialRun: true, print: log, printErr: log });
    const fs = runtime.FS;
    fs.mkdir('/include');
    fs.mkdir('/extra');
    fs.mkdir('/work');
    for (const [name, content] of Object.entries(includePack)) fs.writeFile('/include/' + name, content);
    const directories = new Set(['/extra']);
    for (const { name, source } of [...job.includes, ...(entry === ENTRY_FILE ? [] : [{ name: entry, source: job.source }])]) {
      const folder = parentPath(name);
      if (folder && !directories.has('/extra/' + folder)) {
        let path = '/extra';
        for (const piece of folder.split('/')) {
          path += '/' + piece;
          if (!directories.has(path)) { fs.mkdir(path); directories.add(path); }
        }
      }
      fs.writeFile('/extra/' + name, source);
    }
    fs.chdir('/work');
    if (entry === ENTRY_FILE) fs.writeFile(ENTRY_FILE, job.source);
    let status;
    try {
      status = await runtime.callMain(args);
    } catch (error) {
      if (error?.name !== 'ExitStatus') throw error;
      status = error.status;
    }
    if (foundError) return result;
    if (status !== undefined && status !== 0) throw new Error(`Compiler exited with status ${status}.`);
    const artifact = fs.readFile(OUTPUT_FILE);
    if (!amxxHeaderValid(artifact)) throw new Error('Compiler output is not a complete AMXX plugin.');
    result.artifact = artifact.slice().buffer;
    result.ok = true;
  } catch (error) {
    log(`Build failed: ${error instanceof Error ? error.message : String(error)}`);
  } finally {
    if (result.log.length === MAX_LOG_LINES) result.log.push('More compiler output was omitted.');
  }
  return result;
}
