import { createWorkspacePaths, MAX_FILE_BYTES, MAX_WORKSPACE_BYTES, MAX_WORKSPACE_FILES } from '../workspace-paths.mjs';
import { PAWN_LINT_RULES } from './manifest.mjs';
import { normalizeStockContext } from './stock-context.mjs';

export const PAWN_TOOLS_INPUT_LIMIT = 12 * 1024 * 1024;
export const PAWN_TOOLS_OUTPUT_LIMIT = 8 * 1024 * 1024;
export const PAWN_TOOLS_FINDINGS_LIMIT = 5000;
const encoder = new TextEncoder();
const names = new Set(PAWN_LINT_RULES.map(rule => rule.id));
const severities = new Set(['off', 'info', 'warning', 'error']);

export class PawnToolError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'PawnToolError';
    this.code = code;
  }
}
function invalid(message) { throw new PawnToolError('invalid-input', message); }
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const requireChoice = (value, choices, option) => {
  if (!choices.includes(value)) invalid(`Invalid Pawn tools setting: ${option}.`);
  return value;
};

function normalizeFiles(rows) {
  if (!Array.isArray(rows) || rows.length < 1 || rows.length > MAX_WORKSPACE_FILES) invalid('Invalid Pawn tools file count.');
  const paths = createWorkspacePaths();
  let total = 0;
  return rows.map(file => {
    if (!object(file) || paths.addFile(file.path) || typeof file.source !== 'string') invalid('Invalid or conflicting Pawn tools file path.');
    if (file.source.length > MAX_FILE_BYTES || /[\0\uD800-\uDFFF]/u.test(file.source)) {
      invalid('Pawn source must be valid text, without NUL bytes, and at most 1 MiB per file.');
    }
    const size = encoder.encode(file.source).length;
    total += size;
    if (size > MAX_FILE_BYTES || total > MAX_WORKSPACE_BYTES) invalid('Pawn tools workspace exceeds the size limit.');
    return { path: file.path, source: file.source };
  });
}

export function normalizePawnTool(action, params) {
  if (!object(params)) invalid('Pawn tools input must be an object.');
  if (action === 'format') {
    const [file] = normalizeFiles([{ path: params.path, source: params.source }]);
    const options = params.options ?? {};
    if (!object(options)) invalid('Invalid formatter settings.');
    for (const key of Object.keys(options)) {
      if (!['style', 'indent', 'width', 'braces'].includes(key)) invalid('Unknown formatter setting.');
    }
    const style = requireChoice(options.style ?? 'default', ['default', 'stock-tabs', 'strict'], 'style');
    const indent = options.indent === undefined ? undefined : requireChoice(options.indent, ['spaces', 'tabs'], 'indent');
    const braces = options.braces === undefined ? undefined : requireChoice(options.braces, ['preserve', 'space'], 'braces');
    const width = options.width;
    if (style === 'strict' && [indent, width, braces].some(value => value !== undefined)) invalid('Strict style uses fixed formatter settings.');
    if (width !== undefined && (!Number.isInteger(width) || width < 1 || width > 16)) invalid('Indent width must be from 1 to 16.');
    return { action, files: [file], options: { style, indent, width, braces }, sdkContext: normalizeStockContext(params.sdkContext, [file]) };
  }
  if (action !== 'lint' && action !== 'preview-safe-fixes') invalid('Unknown Pawn tools operation.');
  const files = normalizeFiles(params.files);
  if (action === 'preview-safe-fixes' && (files.length !== 1 || params.sdkContext != null)) {
    invalid('Safe fixes require one standalone file.');
  }
  const rules = Object.fromEntries(PAWN_LINT_RULES.map(rule => [rule.id, rule.defaultSeverity]));
  if (params.rules !== undefined) {
    if (!object(params.rules)) invalid('Invalid linter rules.');
    for (const [id, severity] of Object.entries(params.rules)) {
      if (!names.has(id) || !severities.has(severity)) invalid('Unknown linter rule or severity.');
      rules[id] = severity;
    }
  }
  let complexity;
  if (params.complexity !== undefined) {
    const input = params.complexity;
    if (!object(input) || Object.keys(input).some(key => !['max', 'variant'].includes(key))) invalid('Invalid cyclomatic complexity settings.');
    if (input.max !== undefined && (!Number.isInteger(input.max) || input.max < 0 || input.max > 0x7fff_ffff)) {
      invalid('Complexity threshold must be a nonnegative integer.');
    }
    const variant = input.variant === undefined ? undefined : requireChoice(input.variant, ['classic', 'modified'], 'complexity variant');
    complexity = { max: input.max, variant };
  }
  return { action, files, rules, ...(complexity ? { complexity } : {}), sdkContext: normalizeStockContext(params.sdkContext, files, true) };
}

export function encodePawnTool(request) {
  const data = encoder.encode(JSON.stringify(request));
  if (data.length > PAWN_TOOLS_INPUT_LIMIT) invalid('Encoded Pawn tools request exceeds the size limit.');
  return data;
}

export function decodePawnTool(action, output, exit, request) {
  let obj;
  try { obj = JSON.parse(output); }
  catch { throw new PawnToolError('runtime-failed', 'Pawn tools returned no readable result.'); }
  if (exit === 2 && object(obj?.error) && typeof obj.error.code === 'string' && typeof obj.error.message === 'string') {
    throw new PawnToolError(obj.error.code, obj.error.message);
  }
  if (exit !== 0 || !object(obj)) throw new PawnToolError('runtime-failed', 'Pawn tools did not finish normally.');
  if (action === 'format') {
    if (typeof obj.source === 'string' && typeof obj.changed === 'boolean' &&
        obj.changed === (obj.source !== request.files[0].source)) return { source: obj.source, changed: obj.changed };
  } else if (action === 'preview-safe-fixes') {
    const original = request.files[0].source;
    if (Number.isSafeInteger(obj.count) && obj.count >= 0 && obj.count <= PAWN_TOOLS_FINDINGS_LIMIT &&
        typeof obj.source === 'string' && !/[\0\uD800-\uDFFF]/u.test(obj.source) &&
        (obj.count ? obj.source.length <= original.length - 2 * obj.count : obj.source === original)) {
      return { source: obj.source, count: obj.count };
    }
  } else if (action === 'lint' && Array.isArray(obj.findings) && obj.findings.length <= PAWN_TOOLS_FINDINGS_LIMIT) {
    const lengths = new Map(request.files.map(({ path, source }) => [path, encoder.encode(source).length]));
    const integer = Number.isSafeInteger;
    const valid = (p, max) => object(p) && integer(p.offset) && p.offset >= 0 && p.offset <= max &&
      integer(p.line) && p.line >= 1 && integer(p.column) && p.column >= 1;
    if (obj.findings.every(f => object(f) && lengths.has(f.path) && (names.has(f.rule) || f.rule === 'pawnlint.suppression') &&
      severities.has(f.severity) && f.severity !== 'off' && typeof f.message === 'string' &&
      valid(f.start, lengths.get(f.path)) && valid(f.end, lengths.get(f.path)) && f.end.offset > f.start.offset)) {
      return { findings: obj.findings };
    }
  }
  throw new PawnToolError('runtime-failed', 'Pawn tools returned an invalid result.');
}
