// Bundle identity and configurable rule IDs of the exact embedded toolchain.
// Add an ID only after the pinned runtime actually implements it.
export const PAWN_TOOLCHAIN_REVISION = 'f71d5c3b023d81ae499e769ef2542f37744688d9';
export const PAWN_TOOLS_WASM = `pawn-tools-${PAWN_TOOLCHAIN_REVISION.slice(0, 7)}.wasm`;
export const PAWN_LINT_RULES = Object.freeze([
  Object.freeze({ id: 'scope.unused-private-stock', title: 'Unused private stock', defaultSeverity: 'info' }),
  Object.freeze({ id: 'scope.parameter-shadows-function', title: 'Parameter shadows a function', defaultSeverity: 'warning' }),
  Object.freeze({ id: 'flow.unreachable-after-branch', title: 'Unreachable after a branch', defaultSeverity: 'warning' }),
  Object.freeze({ id: 'tags.repeated-cast', title: 'Repeated tag cast', defaultSeverity: 'info' }),
  Object.freeze({ id: 'style.todo-comment', title: 'TODO comments', defaultSeverity: 'off' }),
]);
