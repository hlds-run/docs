// Fixed allowlist for the same Nova preview that the Playground ships:
// https://github.com/hlds-run/amxx-nova-pc/blob/26a615bc52f668e37d82bc783652b9252dd3452f/libs/pawn/compiler/legacy/adapter/src/compiler.cpp
const ALLOWED_KEYS = new Set([
  'traceIncludes', 'estimateStack', 'compactEncoding', 'semicolons', 'parentheses',
]);

/**
 * @typedef {{
 *   traceIncludes?: boolean, estimateStack?: boolean,
 *   compactEncoding?: 'default' | 'enabled' | 'disabled',
 *   semicolons?: 'default' | 'required' | 'optional',
 *   parentheses?: 'default' | 'required' | 'optional',
 * }} NovaOptions
 */

/**
 * Use these raw tokens as argv, not as shell source. Quote shell metacharacters
 * when displaying or copying an equivalent terminal command.
 * @param {NovaOptions} [options]
 * @returns {{text: string, help: string}[]}
 */
export function novaOptionTokens(options = {}) {
  if (options === null || typeof options !== 'object' || Array.isArray(options) ||
      Object.keys(options).some(key => !ALLOWED_KEYS.has(key))) {
    throw new Error('Invalid Nova compiler options.');
  }
  const { traceIncludes = false, estimateStack = false, compactEncoding = 'default',
    semicolons = 'default', parentheses = 'default' } = options;
  if (typeof traceIncludes !== 'boolean' || typeof estimateStack !== 'boolean' ||
      !['default', 'enabled', 'disabled'].includes(compactEncoding) ||
      !['default', 'required', 'optional'].includes(semicolons) ||
      !['default', 'required', 'optional'].includes(parentheses)) {
    throw new Error('Invalid Nova compiler options.');
  }

  const tokens = [];
  if (traceIncludes) tokens.push({
    text: '-h', help: 'Print the paths of included files in compiler output.',
  });
  if (estimateStack) tokens.push({
    text: '-sui+', help: 'Estimate maximum stack use. The estimate appears with verbose output or debug level 2 or 3; it may be unknown with recursion.',
  });
  if (compactEncoding !== 'default') tokens.push({
    text: compactEncoding === 'enabled' ? '-C+' : '-C-',
    help: compactEncoding === 'enabled' ? 'Enable compact encoding of Pawn bytecode inside the .amxx.' : 'Disable compact encoding of Pawn bytecode.',
  });
  if (semicolons !== 'default') tokens.push({
    text: semicolons === 'required' ? '-;+' : '-;-',
    help: semicolons === 'required' ? 'Require semicolons to end statements.' : 'Allow line breaks instead of semicolons where Pawn permits.',
  });
  if (parentheses !== 'default') tokens.push({
    text: parentheses === 'required' ? '-(+' : '-(-',
    help: parentheses === 'required' ? 'Require parentheses for function calls.' : 'Allow Pawn’s parenthesis-free procedure call syntax.',
  });
  return tokens;
}
