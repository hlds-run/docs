// Bundle identity and configurable rule IDs of the exact embedded toolchain.
// Add an ID only after the pinned runtime actually implements it.
export const PAWN_TOOLCHAIN_REVISION = '7a4625866cb0d588f0c2e38e8ac5d2d52a85e0a3';
// Bump this when the Worker module graph or its WASI adapter changes without a new compiler pin.
export const PAWN_TOOLS_ASSET_GENERATION = '3';
const revision = `${PAWN_TOOLCHAIN_REVISION.slice(0, 7)}-r${PAWN_TOOLS_ASSET_GENERATION}`;
export const PAWN_TOOLS_RUNTIME_DIR = `pawn-tools-runtime-${revision}`;
export const PAWN_TOOLS_WASM = `pawn-tools-${revision}.wasm`;
export const PAWN_LINT_RULES = Object.freeze([
  Object.freeze({ id: 'scope.unused-private-stock', title: 'Unused private stock', defaultSeverity: 'warning' }),
  Object.freeze({ id: 'scope.parameter-shadows-function', title: 'Parameter shadows a function', defaultSeverity: 'warning' }),
  Object.freeze({ id: 'flow.unreachable-after-branch', title: 'Unreachable after a branch', defaultSeverity: 'error' }),
  Object.freeze({ id: 'flow.cyclomatic-complexity', title: 'Cyclomatic complexity', defaultSeverity: 'warning' }),
  Object.freeze({ id: 'tags.repeated-cast', title: 'Repeated tag cast', defaultSeverity: 'warning' }),
  Object.freeze({ id: 'amxx.deprecated-native', title: 'Deprecated native in verified stock AMXX SDK', defaultSeverity: 'warning' }),
  Object.freeze({ id: 'amxx.missing-literal-callback', title: 'Missing callback in verified stock AMXX SDK', defaultSeverity: 'error' }),
  Object.freeze({ id: 'amxx.literal-format', title: 'Missing format arguments', defaultSeverity: 'error' }),
  Object.freeze({ id: 'amxx.literal-format-type', title: 'Literal type does not match the format specifier', defaultSeverity: 'error' }),
  Object.freeze({ id: 'amxx.literal-callback-arity', title: 'Callback requires more parameters than AMXX passes', defaultSeverity: 'error' }),
  Object.freeze({ id: 'amxx.array-after-destroy', title: 'ArraySize after ArrayDestroy', defaultSeverity: 'error' }),
  Object.freeze({ id: 'amxx.trie-after-destroy', title: 'TrieGetSize after TrieDestroy', defaultSeverity: 'error' }),
  Object.freeze({ id: 'amxx.datapack-after-destroy', title: 'GetPackPosition after DestroyDataPack', defaultSeverity: 'error' }),
  Object.freeze({ id: 'amxx.empty-array-read', title: 'Read from a known-empty Array', defaultSeverity: 'error' }),
  Object.freeze({ id: 'amxx.discarded-handle', title: 'Discarded resource handle', defaultSeverity: 'warning' }),
  Object.freeze({ id: 'amxx.invalid-array-cell-size', title: 'Invalid array element width', defaultSeverity: 'error' }),
  Object.freeze({ id: 'style.todo-comment', title: 'TODO comments', defaultSeverity: 'warning' }),
]);
