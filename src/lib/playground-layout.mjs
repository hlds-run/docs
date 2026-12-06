export const playgroundLayoutDefaults = Object.freeze({ explorerWidth: 250, explorerHeight: 160, outputHeight: 264, explorerVisible: true, outputVisible: true });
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
    outputHeight: size('outputHeight', 0, 720), explorerVisible: visible('explorerVisible'), outputVisible: visible('outputVisible') };
}
