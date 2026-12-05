const MAX_DEFINES = 32;
const MAX_INPUT_LENGTH = 2048;
const DEFINE = /^([A-Za-z_][A-Za-z0-9_]{0,30})=([+-]?\d{1,10})$/;
const MIN_CELL = -2147483648;
const MAX_CELL = 2147483647;

/**
 * Parse a textarea into Pawn's positional NAME=value arguments, not shell text.
 * Stock AMXX uses atoi for these constants (so e.g. 0x10 would be read as 0).
 * Nova's compiler also reads decimal constants here. The common Playground
 * format intentionally excludes Nova-specific string substitutions.
 * @param {string} [value]
 * @returns {string[]}
 */
export function parseCompilerDefines(value = '') {
  if (typeof value !== 'string' || value.length > MAX_INPUT_LENGTH) {
    throw new Error('Compiler defines must be text no longer than 2048 characters.');
  }

  const seen = new Set();
  const result = [];
  for (const [index, line] of value.split(/\r?\n/).entries()) {
    if (line === '') continue;
    const match = DEFINE.exec(line);
    if (!match || match[0] !== line) {
      throw new Error(`Line ${index + 1}: use NAME=decimal_integer with no spaces (for example DEBUG=1).`);
    }
    const [, name, rawValue] = match;
    const number = Number(rawValue);
    if (number < MIN_CELL || number > MAX_CELL) {
      throw new Error(`Line ${index + 1}: ${name} must fit in a signed 32-bit Pawn cell.`);
    }
    if (seen.has(name)) throw new Error(`Line ${index + 1}: duplicate compiler define ${name}.`);
    if (result.length >= MAX_DEFINES) throw new Error(`Use at most ${MAX_DEFINES} compiler defines.`);
    seen.add(name);
    result.push(line);
  }
  return result;
}
