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
const PACKAGE_SNAPSHOTS = new Map([
  ['reapi@5.29.0.358', [
    'cssdk_const.inc', 'reapi.inc', 'reapi_engine.inc', 'reapi_engine_const.inc', 'reapi_gamedll.inc',
    'reapi_gamedll_const.inc', 'reapi_rechecker.inc', 'reapi_reunion.inc', 'reapi_version.inc', 'reapi_vtc.inc',
  ]],
  ['amxxeasyhttp@1.5.0', ['easy_http.inc', 'easy_http_json.inc']],
  ['addtofullpack-manager@1.1.0', ['addtofullpack_manager.inc']],
  ['weaponmod@2025-10-05', ['hl_wpnmod.inc', 'hl_wpnmod_compat.inc', 'hl_wpnmod_const.inc']],
  ['environmentvariables@0.0.2', ['EnvironmentVariables.inc']],
]);
export function matchesVerifiedPackageLayout(key, files) {
  const expected = PACKAGE_SNAPSHOTS.get(key);
  return Boolean(expected && Array.isArray(files) && expected.length === files.length &&
    expected.every(name => files.some(file => file?.name === name)));
}

const PACKAGE_HEADERS = new Set([...PACKAGE_SNAPSHOTS.values()].flat());
const encoder = new TextEncoder();
const PACKAGE_SHADOWS = new Set([...PACKAGE_HEADERS].flatMap(name =>
  [name.toLowerCase(), name.slice(0, -4).toLowerCase()].flatMap(stem => ['', '.inc', '.p', '.pawn'].map(suffix => stem + suffix)),
));
function normalizePackageHeaders(files) {
  if (!Array.isArray(files) || files.length < 1 || files.length > PACKAGE_HEADERS.size) return undefined;
  const names = new Set();
  let total = 0;
  for (const file of files) {
    if (!object(file) || !PACKAGE_HEADERS.has(file.name) || names.has(file.name) || typeof file.source !== 'string' ||
      file.source.length > 512 * 1024 || /[\0\uD800-\uDFFF]/u.test(file.source)) return undefined;
    total += encoder.encode(file.source).length;
    if (total > 512 * 1024) return undefined;
    names.add(file.name);
  }
  return files.map(({ name, source }) => ({ name, source }));
}
const STOCK_PAWN_TOOLS_ENTRIES = new Set(STOCK_PAWN_TOOLS_HOOK_CLOSURE);
const STOCK_PAWN_TOOLS_SHADOWS = new Set();
const contextKeys = new Set(['compiler', 'entry', 'workspacePaths', 'compilerOptions', 'packageHeaders']);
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
export function normalizeStockContext(value, files, allowPackages = false) {
  if (!stock || !object(value) || Object.keys(value).some(key => !contextKeys.has(key)) || value.compiler !== stock.id || !isPawnEntry(value.entry) ||
      !object(value.compilerOptions) || Object.keys(value.compilerOptions).some(key => !optionKeys.has(key)) ||
      !Array.isArray(value.workspacePaths) || value.workspacePaths.length < 1 ||
      value.workspacePaths.length > MAX_WORKSPACE_FILES) return undefined;
  const packageHeaders = value.packageHeaders !== undefined && allowPackages ? normalizePackageHeaders(value.packageHeaders) : undefined;
  if (value.packageHeaders !== undefined && !packageHeaders) return undefined;
  const paths = createWorkspacePaths(), seen = new Set();
  for (const path of value.workspacePaths) {
    if (paths.addFile(path) || isStockShadow(baseName(path)) || allowPackages && PACKAGE_SHADOWS.has(baseName(path).toLowerCase())) return undefined;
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
  return { compiler: stock.id, entry: value.entry, workspacePaths: [...seen], compilerOptions: options, ...(packageHeaders ? { packageHeaders } : {}) };
}
