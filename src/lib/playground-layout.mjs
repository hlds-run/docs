export const playgroundSplitLimits = Object.freeze({ min: 25, max: 75 });
export const playgroundLayoutDefaults = Object.freeze({ explorerWidth: 250, explorerHeight: 160, includeLibraryHeight: 144, outputHeight: 264, splitPercent: 50, explorerVisible: true, outputVisible: true });
export const playgroundLayoutKey = 'hlds-pawn-playground-layout-v1';

export function clampPaneSize(size, min, max) {
  return Math.round(Math.min(max, Math.max(min, size)));
}

export function readPlaygroundLayout(raw) {
  let data;
  try { data = JSON.parse(raw ?? 'null'); } catch { data = null; }
  const size = (name, min, max) => Number.isFinite(data?.[name])
    ? clampPaneSize(data[name], min, max) : playgroundLayoutDefaults[name];
  const visible = name => typeof data?.[name] === 'boolean' ? data[name] : playgroundLayoutDefaults[name];
  return { explorerWidth: size('explorerWidth', 160, 520), explorerHeight: size('explorerHeight', 72, 420),
    includeLibraryHeight: size('includeLibraryHeight', 32, 460),
    outputHeight: size('outputHeight', 0, 720), splitPercent: size('splitPercent', playgroundSplitLimits.min, playgroundSplitLimits.max),
    explorerVisible: visible('explorerVisible'), outputVisible: visible('outputVisible') };
}


export function includeLibraryBounds(explorerHeight) {
  const max = explorerHeight > 0
    ? Math.max(32, Math.floor(Math.min(460, explorerHeight * .68, explorerHeight - 26)))
    : 460;
  return { min: Math.min(94, max), max };
}
