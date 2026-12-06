/** Split a workspace search into a file query and an optional 1-based position. */
export function parseQuickNavigation(input) {
  const clean = input.trim();
  const match = /^(.*?):([1-9]\d*)(?::([1-9]\d*))?$/.exec(clean);
  if (!match) return { query: clean, position: null };
  const line = Number(match[2]);
  const column = Number(match[3] ?? 1);
  if (!Number.isSafeInteger(line) || !Number.isSafeInteger(column)) return { query: clean, position: null };
  return { query: match[1].trim(), position: { line, column } };
}

function score(text, query) {
  if (text === query) return 0;
  if (text.startsWith(query)) return 8 + (text.length - query.length) / 1000;
  const start = text.indexOf(query);
  if (start >= 0) return 16 + Math.min(start, 15) / 16;
  let previous = -1;
  let gaps = 0;
  for (const char of query) {
    const next = text.indexOf(char, previous + 1);
    if (next < 0) return Infinity;
    gaps += next - previous - 1;
    previous = next;
  }
  return 32 + Math.min(gaps, 500) / 512;
}

/** @template {{name: string}} T
 * @param {readonly T[]} files
 * @param {string} input
 * @param {readonly string[]} [recent]
 * @returns {T[]}
 */
export function rankQuickFiles(files, input, recent = []) {
  const query = input.trim().toLowerCase().replaceAll('\\', '/');
  const recentOrder = new Map(recent.map((path, index) => [path, index]));
  return files.map((file, index) => {
    const path = file.name.toLowerCase();
    const base = path.slice(path.lastIndexOf('/') + 1);
    const rank = query ? Math.min(query.includes('/') ? Infinity : score(base, query), 1 + score(path, query)) : 0;
    return { file, index, rank, recent: recentOrder.get(file.name) ?? Infinity };
  }).filter(row => Number.isFinite(row.rank))
    .sort((a, b) => a.rank - b.rank || a.recent - b.recent || a.index - b.index)
    .map(row => row.file);
}
