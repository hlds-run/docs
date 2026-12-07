/** Create a ZIP in memory from the editable workspace, without a network request. */
export function createWorkspaceZip(
  files: ReadonlyArray<{ name: string; source: string }>,
  folders?: readonly string[],
): Uint8Array<ArrayBuffer>;
