export const pawnToolSettingsKey = 'hlds-pawn-playground-tools-v1';
const pawnLintSettingsVersion = 2;
// v1 persisted a full map even when the user never changed lint. Values
// matching that release's defaults cannot be distinguished from defaults.
const legacyLintDefaults = Object.freeze({
  'scope.unused-private-stock': 'info',
  'scope.parameter-shadows-function': 'warning',
  'flow.unreachable-after-branch': 'warning',
  'flow.cyclomatic-complexity': 'off',
  'tags.repeated-cast': 'info',
  'amxx.deprecated-native': 'off',
  'amxx.missing-literal-callback': 'off',
  'amxx.literal-format': 'warning',
  'amxx.literal-format-type': 'off',
  'amxx.literal-callback-arity': 'off',
  'amxx.array-after-destroy': 'off',
  'amxx.trie-after-destroy': 'off',
  'amxx.datapack-after-destroy': 'off',
  'amxx.empty-array-read': 'off',
  'style.todo-comment': 'off',
});

export function loadPawnToolSettings(value, manifest = []) {
  if (!value || typeof value !== 'object' || value.lintSettingsVersion === pawnLintSettingsVersion) {
    return normalizePawnToolSettings(value, manifest);
  }
  const rules = Object.fromEntries(Object.entries(value.rules ?? {}).filter(
    ([id, severity]) => !Object.hasOwn(legacyLintDefaults, id) || legacyLintDefaults[id] !== severity,
  ));
  return normalizePawnToolSettings({ ...value, rules }, manifest);
}

export const pawnLintShowcaseComplexity = Object.freeze({ max: 3, variant: 'classic' });
export const pawnToolDefaults = Object.freeze({
  lintSettingsVersion: pawnLintSettingsVersion, style: 'default', indent: '', width: '', braces: 'preserve', rules: Object.freeze({}),
  complexityMax: 20, complexityVariant: 'classic', scope: 'file', liveLint: true,
});

export function normalizePawnToolSettings(value, manifest = []) {
  const options = value && typeof value === 'object' ? value : {};
  const rules = Object.fromEntries(manifest.map(rule => {
    const severity = options.rules && Object.hasOwn(options.rules, rule.id) ? options.rules[rule.id] : undefined;
    return [rule.id, ['off', 'info', 'warning', 'error'].includes(severity) ? severity : rule.defaultSeverity];
  }));
  return {
    lintSettingsVersion: pawnLintSettingsVersion,
    style: ['stock-tabs', 'strict'].includes(options.style) ? options.style : 'default',
    indent: ['spaces', 'tabs'].includes(options.indent) ? options.indent : '',
    width: /^(?:[1-9]|1[0-6])$/.test(options.width) ? String(options.width) : '',
    braces: options.braces === 'space' ? 'space' : 'preserve',
    rules,
    complexityMax: Number.isInteger(options.complexityMax) && options.complexityMax >= 0 && options.complexityMax <= 0x7fff_ffff
      ? options.complexityMax : pawnToolDefaults.complexityMax,
    complexityVariant: options.complexityVariant === 'modified' ? 'modified' : 'classic',
    liveLint: options.liveLint !== false,
    scope: options.scope === 'workspace' ? 'workspace' : 'file',
  };
}

export function formatPawnOptions(settings) {
  const { style, indent, width, braces } = normalizePawnToolSettings(settings);
  if (style === 'strict') return { style }; // Fixed preset; custom options are retained for other styles.
  return { style, braces, ...(indent ? { indent } : {}), ...(width ? { width: Number(width) } : {}) };
}

/** Return a single minimal replacement without splitting a UTF-16 surrogate pair. */
export function pawnFormatChange(before, after) {
  if (before === after) return null;
  let from = 0;
  let to = before.length;
  let end = after.length;
  while (from < Math.min(to, end) && before[from] === after[from]) from++;
  while (to > from && end > from && before[to - 1] === after[end - 1]) { to--; end--; }
  const low = (source, position) => /^[\udc00-\udfff]$/.test(source[position] ?? '');
  if (low(before, from) || low(after, from)) from--;
  if (low(before, to) || low(after, end)) { to++; end++; }
  return { from, to, insert: after.slice(from, end) };
}

/** Pawn tools report one-based UTF-8 byte columns; CodeMirror indexes UTF-16. */
export function pawnToolColumn(line, column) {
  const target = Math.max(0, column - 1);
  let byteCount = 0;
  let index = 0;
  for (const char of line) {
    const point = char.codePointAt(0);
    const bytes = point <= 0x7f ? 1 : point <= 0x7ff ? 2 : point <= 0xffff ? 3 : 4;
    if (byteCount + bytes > target) break;
    byteCount += bytes;
    index += char.length;
  }
  return index;
}
