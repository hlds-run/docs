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
const STOCK_PAWN_TOOLS_ENTRIES = new Set(STOCK_PAWN_TOOLS_HOOK_CLOSURE);
const STOCK_PAWN_TOOLS_SHADOWS = new Set();
const contextKeys = new Set(['compiler', 'entry', 'workspacePaths', 'compilerOptions']);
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
export function normalizeStockContext(value, files) {
  if (!stock || !object(value) || Object.keys(value).some(key => !contextKeys.has(key)) || value.compiler !== stock.id || !isPawnEntry(value.entry) ||
      !object(value.compilerOptions) || Object.keys(value.compilerOptions).some(key => !optionKeys.has(key)) ||
      !Array.isArray(value.workspacePaths) || value.workspacePaths.length < 1 ||
      value.workspacePaths.length > MAX_WORKSPACE_FILES) return undefined;
  const paths = createWorkspacePaths(), seen = new Set();
  for (const path of value.workspacePaths) {
    if (paths.addFile(path) || isStockShadow(baseName(path))) return undefined;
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
  return { compiler: stock.id, entry: value.entry, workspacePaths: [...seen], compilerOptions: options };
}
