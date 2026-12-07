export const workspaceSearchLimit = 200;
export const workspaceSearchQueryLimit = 200;

/** Search only the in-memory workspace. Locations are one-based UTF-16 offsets,
 * matching CodeMirror; case folding must not change the length of the source. */
export function searchWorkspace(files, query, { matchCase = false, wholeWord = false, folder = '', limit = workspaceSearchLimit } = {}) {
  const groups = [];
  if (!query.trim() || query.length > workspaceSearchQueryLimit || /[\r\n]/.test(query))
    return { groups, count: 0, truncated: false };
  const literal = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  // Include Pawn's public-function sigil and keep words in Unicode comments
  // intact. Apply a boundary only where the literal itself has a word edge.
  const word = '[\\p{L}\\p{M}\\p{N}_@]';
  const left = wholeWord && /^[\p{L}\p{M}\p{N}_@]/u.test(query) ? `(?<!${word})` : '';
  const right = wholeWord && /[\p{L}\p{M}\p{N}_@]$/u.test(query) ? `(?!${word})` : '';
  const expression = new RegExp(left + literal + right, matchCase ? 'gu' : 'giu');
  const prefix = folder ? folder + '/' : '';
  let count = 0;
  for (const { name, source: raw } of files) {
    if (prefix && !name.startsWith(prefix)) continue;
    const source = raw.replace(/\r\n?/g, '\n');
    const matches = [];
    let line = 1;
    let lineStart = 0;
    let next = source.indexOf('\n');
    for (const match of source.matchAll(expression)) {
      const index = match.index;
      while (next !== -1 && next < index) {
        line++;
        lineStart = next + 1;
        next = source.indexOf('\n', lineStart);
      }
      if (count === limit) return { groups, count, truncated: true };
      const afterIndex = index + match[0].length;
      const lineEnd = next === -1 ? source.length : next;
      if (!matches.length) groups.push({ file: name, matches });
      matches.push({ line, column: index - lineStart + 1,
        before: (index - lineStart > 56 ? '…' : '') + source.slice(Math.max(lineStart, index - 56), index),
        text: match[0],
        after: source.slice(afterIndex, Math.min(lineEnd, afterIndex + 72))
          + (lineEnd - afterIndex > 72 ? '…' : '') });
      count++;
    }
  }
  return { groups, count, truncated: false };
}
