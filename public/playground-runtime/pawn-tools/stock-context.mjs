import { COMPILERS } from '../registry.mjs';
import { compilerArgs } from '../compile-job.mjs';
import { baseName, createWorkspacePaths, isPawnEntry, MAX_WORKSPACE_FILES } from '../workspace-paths.mjs';

export const STOCK_PAWN_TOOLS_SDK = 'amxx-1.10.0.5490';
export const STOCK_PAWN_TOOLS_CLOSURE = Object.freeze([
  'amxconst.inc', 'amxmodx.inc', 'amxmodx_version.inc', 'cellarray.inc', 'cellstack.inc', 'celltrie.inc',
  'core.inc', 'cstrike_const.inc', 'cvars.inc', 'datapack.inc', 'file.inc', 'float.inc', 'gameconfig.inc',
  'lang.inc', 'message_const.inc', 'message_stocks.inc', 'messages.inc', 'newmenus.inc', 'sorting.inc',
  'string.inc', 'string_const.inc', 'string_stocks.inc', 'textparse_ini.inc', 'textparse_smc.inc',
  'vault.inc', 'vector.inc',
]);
// Only lint passes these raw headers to the Go SDK verifier. The formatter's
// original compiler-checked digest closure is deliberately unchanged.
export const STOCK_PAWN_TOOLS_HOOK_CLOSURE = Object.freeze([
  ...STOCK_PAWN_TOOLS_CLOSURE, 'fakemeta.inc', 'fakemeta_const.inc', 'hlsdk_const.inc',
  'hamsandwich.inc', 'ham_const.inc',
]);
const REAPI_HEADERS = new Set([
  'cssdk_const.inc', 'reapi.inc', 'reapi_engine.inc', 'reapi_engine_const.inc', 'reapi_gamedll.inc',
  'reapi_gamedll_const.inc', 'reapi_rechecker.inc', 'reapi_reunion.inc', 'reapi_version.inc', 'reapi_vtc.inc',
]);
const encoder = new TextEncoder();
const REAPI_SHADOWS = new Set([...REAPI_HEADERS].flatMap(name =>
  [name, name.slice(0, -4)].flatMap(stem => ['', '.inc', '.p', '.pawn'].map(suffix => stem + suffix)),
));
function normalizeReapiHeaders(files) {
  if (!Array.isArray(files) || files.length !== REAPI_HEADERS.size) return undefined;
  const names = new Set();
  let total = 0;
  for (const file of files) {
    if (!object(file) || !REAPI_HEADERS.has(file.name) || names.has(file.name) || typeof file.source !== 'string' ||
      file.source.length > 512 * 1024 || /[\0\uD800-\uDFFF]/u.test(file.source)) return undefined;
    total += encoder.encode(file.source).length;
    if (total > 512 * 1024) return undefined;
    names.add(file.name);
  }
  return files.map(({ name, source }) => ({ name, source }));
}
const STOCK_PAWN_TOOLS_ENTRIES = new Set(STOCK_PAWN_TOOLS_HOOK_CLOSURE);
const STOCK_PAWN_TOOLS_SHADOWS = new Set();
const contextKeys = new Set(['compiler', 'entry', 'workspacePaths', 'compilerOptions', 'reapiHeaders']);
const optionKeys = new Set(['debug', 'warningsAsErrors', 'warningOverrides', 'defines', 'tabSize', 'verbosity', 'stackCells']);
const stock = COMPILERS.find(c => c.id === STOCK_PAWN_TOOLS_SDK && !c.includePack);

for (const name of ['default.inc', ...STOCK_PAWN_TOOLS_ENTRIES]) {
  const base = name.slice(0, -4);
  // Match and over-approximate plungequalifiedfile: scan all directories and
  // both the explicit spelling and the suffix-added bare search candidates.
  for (const suffix of ['', '.inc', '.p', '.pawn']) {
    STOCK_PAWN_TOOLS_SHADOWS.add(base + suffix);
    STOCK_PAWN_TOOLS_SHADOWS.add(name + suffix);
  }
}
export const isStockHeader = name => STOCK_PAWN_TOOLS_ENTRIES.has(name);
export const isStockShadow = name => STOCK_PAWN_TOOLS_SHADOWS.has(name.toLowerCase());

function object(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** Invalid or unsupported proof context is deliberately not a tools error. */
export function normalizeStockContext(value, files, allowReapi = false) {
  if (!stock || !object(value) || Object.keys(value).some(key => !contextKeys.has(key)) || value.compiler !== stock.id || !isPawnEntry(value.entry) ||
      !object(value.compilerOptions) || Object.keys(value.compilerOptions).some(key => !optionKeys.has(key)) ||
      !Array.isArray(value.workspacePaths) || value.workspacePaths.length < 1 ||
      value.workspacePaths.length > MAX_WORKSPACE_FILES) return undefined;
  const reapiHeaders = value.reapiHeaders !== undefined && allowReapi ? normalizeReapiHeaders(value.reapiHeaders) : undefined;
  if (value.reapiHeaders !== undefined && !reapiHeaders) return undefined;
  const paths = createWorkspacePaths(), seen = new Set();
  for (const path of value.workspacePaths) {
    if (paths.addFile(path) || isStockShadow(baseName(path)) || reapiHeaders && REAPI_SHADOWS.has(baseName(path).toLowerCase())) return undefined;
    seen.add(path);
  }
  if (!seen.has(value.entry) || !files.every(({ path }) => seen.has(path))) return undefined;
  const options = Object.fromEntries([...optionKeys].filter(key => Object.hasOwn(value.compilerOptions, key))
    .map(key => [key, value.compilerOptions[key]]));
  // Browser buildOptions always supplies defines. Its parser takes real
  // NAME=VALUE operands; do not make a no-prefix claim with external options.
  if (typeof options.defines !== 'string' || options.defines.trim() !== '') return undefined;
  try {
    const args = compilerArgs(options, stock, value.entry, value.workspacePaths);
    if (args.some(arg => arg.startsWith('-p') || /^[A-Za-z_][\w]*=/.test(arg))) return undefined;
  } catch { return undefined; }
  return { compiler: stock.id, entry: value.entry, workspacePaths: [...seen], compilerOptions: options, ...(reapiHeaders ? { reapiHeaders } : {}) };
}
