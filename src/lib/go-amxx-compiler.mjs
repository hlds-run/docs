/**
 * A deliberately small Go-source frontend and direct AMX/AMXX backend.
 * No generated Pawn; no host compiler or WASM runtime is needed to emit .amxx.
 * The wire format and instruction ABI are pinned in ../README.md.
 */
import { encodeGoFloat32Constant, parseGoFloatLiteral } from './go-amxx-float-constant.mjs';
import { goAmxxBindings } from './go-amxx-generated-bindings.mjs';

const encoder = new TextEncoder();
const limits = Object.freeze({ sourceChars: 8192, calls: 32, constants: 32, helpers: 16, parameters: 8, globals: 32, arrayCells: 64, localArrayCells: 128, locals: 32, rangeIterations: 64, forIterations: 64, switchValues: 32, rangeWork: 16384, nesting: 16, stringBytes: 240, formatArgs: 16, constantBits: 32768 });
const localMutations = new Set(['+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '&^=', '<<=', '>>=', '++', '--']);
const keywords = new Set(
  'break default func interface select case defer go map struct chan else goto package switch const fallthrough if range type continue for import return var'.split(' '),
);
const cellBytes = 4;
const amxStackBytes = 4096 * cellBytes;
const op = { HALT: 120, FILL: 119, CMPS: 118, MOVS: 117, ADDR_ALT: 14, BOUNDS: 121, LOAD_I: 9, STOR_I: 23, IDXADDR: 27, PROC: 46, LOAD_PRI: 1, STOR_PRI: 15, LOAD_S_PRI: 3, LOAD_S_ALT: 4, CONST_PRI: 11, CONST_ALT: 12, INC_S: 110, ADDR_PRI: 13, STOR_S_PRI: 17, STOR_S_ALT: 18, MOVE_PRI: 33, MOVE_ALT: 34, XCHG: 35, SHL: 65, POP_ALT: 43, POP_PRI: 42, JSGEQ: 64, UDIV_ALT: 77, ADD: 78, SUB_ALT: 80, SMUL: 72, NEG: 85, AND: 81, OR: 82, XOR: 83, INVERT: 86, SHL_C_PRI: 68, SSHR: 67, CALL: 49, JUMP: 51, JZER: 53, JNZ: 54, NOT: 84, PUSH_PRI: 36, PUSH_C: 39, PUSH_S: 41, SYSREQ_C: 123, STACK: 44, ZERO_PRI: 89, RETN: 48 };
const binaryInstructions = Object.freeze({
  '+': [op.ADD], '-': [op.SUB_ALT], '*': [op.SMUL],
  '&': [op.AND], '|': [op.OR], '^': [op.XOR], '&^': [op.INVERT, op.AND],
});

const intMin = -(1n << 31n);
const intMax = (1n << 31n) - 1n;
const integerLiteral = /^(?:0[xX]_?[0-9a-fA-F](?:_?[0-9a-fA-F])*|0[oO]_?[0-7](?:_?[0-7])*|0[bB]_?[01](?:_?[01])*|0(?:_?[0-7])*|[1-9](?:_?[0-9])*)$/;
const compareOpcode = { '==': 95, '!=': 96, '<': 101, '<=': 102, '>': 103, '>=': 104 };
const callbacks = new Map([
  ...Object.entries(goAmxxBindings.forwards).map(([go, spec]) => [go, spec.name]),
  ['TaskTick', 'go_lab_task_tick'],
]);
const firstPawnParameter = 12; // saved frame, return address, parameter byte count
const taskCallback = [...encoder.encode(callbacks.get('TaskTick'))];
const maxTaskDelayMs = 3_600_000;
const maxTaskExecutions = 64;
const fixedRepeatTaskFlag = [...encoder.encode('a')];
const runtimeTextBytes = 63;
const runtimeTextCells = runtimeTextBytes + 1;
const runtimeTextLengthOffset = runtimeTextCells * cellBytes;
const runtimeTextValueBytes = runtimeTextLengthOffset + cellBytes;
const maxRuntimeTextBuffers = 8;
const printChat = 3; // print_chat in amxconst.inc
const builtin = new Map([
  ...Object.entries(goAmxxBindings.natives).map(([go, spec]) => [go, {
    name: spec.name, arguments: spec.parameters.length, result: spec.result, adapter: spec.adapter, argumentTypes: spec.parameters, enumSelector: spec.enumSelector,
  }]),
  ['CvarHandleValid', { name: null, arguments: 1, result: 'bool', adapter: 'cvar-handle-test' }],
  ['IsUserConnected', { name: 'is_user_connected', arguments: 1, result: 'bool' }],
  ['GetPlayersNum', { name: 'get_playersnum', arguments: 0, result: 'int', defaultCells: [0] }],
  ['GetMaxPlayers', { name: 'get_maxplayers', arguments: 0, result: 'int' }],
  ['CreateIntCvar', { name: 'create_cvar', arguments: 2, phase: 'plugin_init', phaseName: 'PluginInit' }],
  ['GetCvarNum', { name: 'get_cvar_num', arguments: 1, result: 'int', stringName: true }],
  ['SetTask', { name: 'set_task', arguments: 2, phase: 'plugin_init', phaseName: 'PluginInit' }],
  ['SetRepeatingTask', { name: 'set_task', arguments: 3, phase: 'plugin_init', phaseName: 'PluginInit' }],
  ['CancelTask', { name: 'remove_task', arguments: 1 }],
  ['RegisterPlugin', { name: 'register_plugin', arguments: 3 }],
  ['ServerPrint', { name: 'server_print', arguments: 1, formatted: true }],
  ['PrecacheModel', { name: 'precache_model', arguments: 1, path: 'model', phase: 'plugin_precache' }],
  ['PrecacheSound', { name: 'precache_sound', arguments: 1, path: 'sound', phase: 'plugin_precache' }],
  ['ClientPrint', { name: 'client_print', arguments: 2, formatted: true }],
]);

export class CompileError extends Error {
  constructor(message, source, offset) {
    const prefix = source.slice(0, offset);
    const line = 1 + (prefix.match(/\n/g) ?? []).length;
    const column = 1 + offset - (prefix.lastIndexOf('\n') + 1);
    super(`${line}:${column}: ${message}`);
    this.name = 'CompileError';
    this.line = line;
    this.column = column;
    this.offset = offset;
  }
}

function tokenize(source) {
  let index = 0;
  let previous;
  let tokens = [];
  const emit = (kind, start, value = kind) => {
    previous = { kind, value, start };
    tokens.push(previous);
  };
  const semicolon = (offset) => {
    if (previous && ['identifier', 'string', 'integer', 'floating', ')', ']', '}', 'return', 'break', 'continue', '++', '--'].includes(previous.kind)) emit(';', offset);
  };
  const fail = (message, offset = index) => { throw new CompileError(message, source, offset); };
  while (index < source.length) {
    const start = index;
    const ch = source[index++];
    if (ch === '\n') { semicolon(start); continue; }
    if (ch === '\r' || ch === ' ' || ch === '\t') continue;
    if (ch === '/' && source[index] === '/') {
      while (index < source.length && source[index] !== '\n') index += 1;
      continue;
    }
    if (ch === '/' && source[index] === '*') {
      const close = source.indexOf('*/', index + 1);
      if (close < 0) fail('Unterminated block comment.', start);
      const n = source.indexOf('\n', index + 1);
      if (n >= 0 && n < close) semicolon(n);
      index = close + 2;
      continue;
    }
    if (/[A-Za-z_]/.test(ch)) {
      while (index < source.length && /[A-Za-z0-9_]/.test(source[index])) index += 1;
      const name = source.slice(start, index);
      emit(keywords.has(name) ? name : 'identifier', start, name);
      continue;
    }
    if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(source[index] ?? ''))) {
      const prefix = source.slice(start, start + 2).toLowerCase();
      const radix = prefix === '0x' ? 16 : prefix === '0o' || prefix === '0b' ? 0 : 10;
      let exponentMarker = radix === 16 ? /[pP]/ : radix === 10 ? /[eE]/ : null;
      let floating = ch === '.';
      while (index < source.length) {
        const next = source[index];
        if (next === '.' && !floating && radix) {
          floating = true;
        } else if (exponentMarker?.test(next)) {
          floating = true;
          exponentMarker = null;
          index += 1;
          if (source[index] === '+' || source[index] === '-') index += 1;
          continue;
        } else if (!/[A-Za-z0-9_]/.test(next)) break;
        index += 1;
      }
      const literal = source.slice(start, index);
      if (floating) {
        const exact = parseGoFloatLiteral(literal);
        if (!exact) fail('Invalid Go floating-point literal.', start);
        emit('floating', start, exact);
        continue;
      }
      if (!integerLiteral.test(literal)) fail('Invalid Go integer literal.', start);
      const digits = literal.replaceAll('_', '');
      // A leading zero without an explicit base prefix is octal in Go.
      emit('integer', start, BigInt(/^0[0-7]+$/.test(digits) ? '0o' + digits.slice(1) : digits));
      continue;
    }
    if ((ch === '<' || ch === '>') && source[index] === ch) {
      index += 1;
      if (source[index] === '=') { index += 1; emit(ch + ch + '=', start); }
      else emit(ch + ch, start);
      continue;
    }
    if (ch === '&' && source[index] === '^') {
      index += 1;
      if (source[index] === '=') { index += 1; emit('&^=', start); }
      else emit('&^', start);
      continue;
    }
    if (localMutations.has(ch + source[index])) {
      emit(ch + source[index++], start);
      continue;
    }
    if ((ch === '&' || ch === '|') && source[index] === ch) {
      index += 1;
      emit(ch + ch, start);
      continue;
    }
    if ('=!<>'.includes(ch) && source[index] === '=') {
      index += 1;
      emit(ch + '=', start);
      continue;
    }
    if (ch === ':' && source[index] === '=') {
      index += 1;
      emit(':=', start);
      continue;
    }
    if (ch === '.' && source.slice(start, start + 3) === '...') { index += 2; emit('...', start); continue; }
    if ('(){}[]:;,+-*/%=<>!&|^'.includes(ch)) { emit(ch, start); continue; }
    if (ch !== '"' && ch !== '`') fail(`Unsupported syntax: ${JSON.stringify(ch)}.`, start);
    const literal = [];
    let closed = false;
    while (index < source.length) {
      const offset = index;
      const unit = source[index++];
      if (unit === ch) { closed = true; break; }
      if (ch === '"' && (unit === '\r' || unit === '\n')) fail('Unescaped newline in string literal.', offset);
      if (ch === '`' && unit === '\r') continue; // Go removes CR from raw strings.
      if (ch === '"' && unit === '\\') {
        const escape = source[index++];
        const simple = { a: 7, b: 8, f: 12, n: 10, r: 13, t: 9, v: 11, '"': 34, '\\': 92 };
        if (Object.hasOwn(simple, escape)) { literal.push(simple[escape]); continue; }
        const octal = /[0-7]/.test(escape ?? '');
        const width = octal ? 2 : { x: 2, u: 4, U: 8 }[escape];
        if (!width) fail('Invalid Go string escape.', offset);
        const digits = source.slice(index, index + width);
        const rule = octal ? /^[0-7]+$/ : /^[0-9A-Fa-f]+$/;
        if (digits.length !== width || !rule.test(digits)) fail('Invalid Go numeric escape.', offset);
        index += width;
        const value = Number.parseInt((octal ? escape : '') + digits, octal ? 8 : 16);
        if (octal || escape === 'x') {
          if (value > 255) fail('Byte escape is out of range.', offset);
          literal.push(value);
        } else {
          if (value > 0x10ffff || (value >= 0xd800 && value <= 0xdfff)) fail('Invalid Unicode escape.', offset);
          literal.push(...encoder.encode(String.fromCodePoint(value)));
        }
        continue;
      }
      const codePoint = source.codePointAt(offset);
      if (codePoint >= 0xd800 && codePoint <= 0xdfff) fail('Invalid UTF-16 surrogate in the source.', offset);
      const text = String.fromCodePoint(codePoint);
      index = offset + text.length;
      literal.push(...encoder.encode(text));
    }
    if (!closed) fail('Unterminated string literal.', start);
    emit('string', start, literal);
  }
  semicolon(source.length);
  emit('eof', source.length);
  return tokens;
}

function parseGoProgram(source) {
  if (typeof source !== 'string') throw new TypeError('Expected Go source text.');
  if (source.length > limits.sourceChars) throw new CompileError('The experiment accepts at most 8,192 source characters.', source, 0);
  const tokens = tokenize(source);
  let pointer = 0;
  const peek = () => tokens[pointer];
  const fail = (message, token = peek()) => { throw new CompileError(message, source, token.start); };
  const consume = (kind, value, message) => {
    const token = peek();
    if (token.kind !== kind || (value !== undefined && token.value !== value)) fail(message ?? `Expected ${JSON.stringify(value ?? kind)}.`, token);
    pointer += 1;
    return token;
  };
  function expression(depth = 0) {
    return sequence(depth, multiplicative, ['+', '-', '|', '^']);
  }

  function multiplicative(depth) {
    return sequence(depth, atom, ['*', '/', '%', '<<', '>>', '&', '&^']);
  }

  function sequence(depth, readOperand, operators) {
    const first = readOperand(depth);
    const rest = [];
    while (operators.includes(peek().kind)) {
      const operator = consume(peek().kind);
      rest.push({ operator, right: readOperand(depth) });
    }
    return rest.length ? { kind: 'sequence', first, rest, start: first.start } : first;
  }

  function atom(depth) {
    const token = peek();
    if (depth > limits.nesting) fail('Constant expressions may nest at most 16 levels.', token);
    if (token.kind === '(') {
      consume('(');
      const value = expression(depth + 1);
      consume(')', undefined, 'Expected ")" to close the expression.');
      // Preserve grouping for constant diagnostics and a parenthesized player argument.
      return { kind: 'group', value, start: token.start };
    }
    if (token.kind === '&') {
      consume('&');
      return { kind: 'address', value: atom(depth + 1), start: token.start };
    }
    if (token.kind === '+' || token.kind === '-' || token.kind === '^') {
      const operator = consume(token.kind);
      return { kind: 'unary', operator, value: atom(depth + 1), start: token.start };
    }
    if (token.kind === 'identifier') {
      const name = consume('identifier');
      if (peek().kind === '[') return subscript(name, depth);
      if (peek().kind !== '(') return name;
      consume('(');
      const args = [];
      while (peek().kind !== ')') {
        if (args.length === limits.parameters) fail('A helper call may pass at most 8 arguments.', name);
        args.push(readCondition(depth + 1));
        if (peek().kind !== ')') consume(',', undefined, 'Separate helper arguments with commas.');
      }
      consume(')');
      return { kind: 'helperCall', name: name.value, args, start: name.start };
    }
    if (['string', 'integer', 'floating'].includes(token.kind)) return consume(token.kind);
    fail('Expected a string, integer, constant name, or parenthesized expression.', token);
  }

  function subscript(name, depth) {
    consume('[');
    const index = peek().kind === ':' ? undefined : expression(depth + 1);
    if (peek().kind === ':') {
      consume(':');
      const high = peek().kind === ']' ? undefined : expression(depth + 1);
      consume(']', undefined, 'Use a two-index slice: text[low:high].');
      return { kind: 'string-slice', name: name.value, low: index, high, start: name.start };
    }
    consume(']', undefined, 'Expected "]" after the index.');
    return { kind: 'subscript', name: name.value, index, start: name.start };
  }

  consume('package', undefined, 'Start with package main.');
  consume('identifier', 'main', 'Only package main is supported.');
  consume(';', undefined, 'Put declarations on a new line after package main.');

  const definitions = new Map();
  const globals = new Map();
  const functions = new Map();
  const helpers = new Map();
  let constantCount = 0;
  let callCount = 0;
  let registered = false;
  let activeFunction;
  let activeBlock;

  const blankPackageConstants = [];
  function readConstSpec(scope, ordinal, previous) {
    const name = consume('identifier', undefined, 'Expected a name in a constant declaration.');
    if (callbacks.has(name.value) || builtin.has(name.value)) {
      fail(`"${name.value}" is reserved by this target.`, name);
    }
    const names = scope === 'package' ? definitions : activeBlock.localNames;
    if (name.value !== '_' && names.has(name.value)) fail(`Duplicate constant "${name.value}".`, name);
    if (++constantCount > limits.constants) fail('At most 32 named constants are supported.', name);
    let type = peek().kind === 'identifier' ? consume('identifier') : undefined;
    if (type && !['string', 'int', 'bool'].includes(type.value)) fail('Only string, int and bool are supported constant types.', type);
    let expr;
    if (peek().kind === ';' || peek().kind === ')') {
      if (!previous || type) fail('An implicit constant needs a preceding expression in the same const group.', name);
      ({ expr, type } = previous);
    } else {
      consume('=', undefined, 'Expected "=" after the constant name or type.');
      expr = readCondition();
    }
    if (scope === 'package') {
      const entry = { token: name, expr, type, ordinal };
      if (name.value === '_') blankPackageConstants.push(entry);
      else definitions.set(name.value, entry);
    } else {
      if (name.value !== '_') activeBlock.localNames.add(name.value);
      activeBlock.body.push({ kind: 'const', name: name.value, token: name, expr, type, ordinal });
    }
    return { expr, type };
  }

  function readConst(scope) {
    consume('const');
    if (peek().kind !== '(') {
      readConstSpec(scope, 0);
      return;
    }
    consume('(');
    let ordinal = 0;
    let previous;
    while (peek().kind !== ')') {
      previous = readConstSpec(scope, ordinal++, previous);
      // Go permits omitting a semicolon directly before a closing parenthesis.
      if (peek().kind !== ')') consume(';', undefined, 'Separate constants in a group with newlines or semicolons.');
    }
    consume(')');
  }

  function readVariable(name, shorthand) {
    if (name.value === '_' || callbacks.has(name.value) || builtin.has(name.value)) {
      fail(`"${name.value}" is reserved by this target.`, name);
    }
    if (activeBlock.localNames.has(name.value)) fail(`Duplicate local name "${name.value}".`, name);
    if (++activeFunction.variableCount > limits.locals) fail('At most 32 local variables per callback are supported.', name);
    const array = readArrayVariable(shorthand);
    if (array) {
      activeBlock.localNames.add(name.value);
      activeBlock.body.push({ kind: 'local-array', name: name.value, token: name, ...array });
      return;
    }
    const type = !shorthand && peek().kind === 'identifier' ? consume('identifier') : undefined;
    if (type && !['int', 'bool', 'string', 'float32'].includes(type.value)) fail('Only int, bool, string and float32 local variables are supported.', type);
    let expr;
    if (shorthand || peek().kind === '=') {
      consume(shorthand ? ':=' : '=');
      expr = readCondition();
    } else if (!type) {
      fail('Specify int, bool, string or float32, or give the variable an initializer.', name);
    }
    activeBlock.localNames.add(name.value);
    activeBlock.body.push({ kind: 'var', name: name.value, token: name, expr, type });
  }

  function readCondition(depth = 0) {
    const first = readConjunction(depth);
    const rest = [];
    while (peek().kind === '||') {
      consume('||');
      rest.push(readConjunction(depth));
    }
    return rest.length ? { kind: 'any', first, rest } : first;
  }

  function readConjunction(depth) {
    const first = readConditionTerm(depth);
    const rest = [];
    while (peek().kind === '&&') {
      consume('&&');
      rest.push(readConditionTerm(depth));
    }
    return rest.length ? { kind: 'all', first, rest } : first;
  }

  function readConditionTerm(depth) {
    let left = readComparisonOperand(depth);
    let comparisons = 0;
    while (Object.hasOwn(compareOpcode, peek().kind)) {
      if (++comparisons > limits.nesting) fail('At most 16 comparisons per chain are supported.', peek());
      const operator = consume(peek().kind);
      left = { kind: 'compare', left, operator, right: readComparisonOperand(depth) };
    }
    return left;
  }

  function readComparisonOperand(depth, negated = false) {
    if (depth > limits.nesting) fail('Conditions may nest at most 16 levels.');
    const start = peek();
    if (start.kind === '!') {
      consume('!');
      return { kind: 'not', operand: readComparisonOperand(depth + 1, true) };
    }
    const endsOperand = kind => ['{', '}', ')', ':', ';', ',', '&&', '||'].includes(kind) || Object.hasOwn(compareOpcode, kind);
    if (start.kind === '(') {
      let nesting = 0;
      let end = pointer;
      for (; end < tokens.length; end++) {
        if (tokens[end].kind === '(') nesting++;
        if (tokens[end].kind === ')') nesting--;
        if (!nesting) break;
      }
      // A following arithmetic operator belongs to the numeric expression;
      // otherwise the group can hold a bool value or a complete comparison.
      if (endsOperand(tokens[end + 1]?.kind)) {
        consume('(');
        const condition = readCondition(depth + 1);
        consume(')');
        return condition;
      }
    }
    if (start.kind === 'identifier' && (start.value === 'true' || start.value === 'false')
        && endsOperand(tokens[pointer + 1]?.kind)) {
      return { kind: 'boolean', token: consume('identifier') };
    }
    if (negated) {
      if (start.kind === 'identifier' && (endsOperand(tokens[pointer + 1]?.kind) || ['(', '['].includes(tokens[pointer + 1]?.kind))) {
        return { kind: 'test', value: expression(depth + 1), token: start };
      }
      fail('Use ! with a boolean literal, a bool variable or a parenthesized condition.', start);
    }
    return { kind: 'test', value: expression(), token: start };
  }

  function readLocalMutation(name, block) {
    const operator = consume(peek().kind);
    if (operator.kind === '=') {
      block.body.push({ kind: 'assign', name: name.value, token: name, expr: readCondition() });
      return;
    }
    const value = operator.kind === '++' || operator.kind === '--'
      ? { kind: 'integer', value: 1n, start: operator.start }
      : expression();
    block.body.push({ kind: 'mutate', name: name.value, token: name, operator, value });
  }

  function readInitializer(delimiterError) {
    const initializer = { body: [], localNames: new Set() };
    if (peek().kind === 'identifier' && ([':=', '='].includes(tokens[pointer + 1]?.kind) || localMutations.has(tokens[pointer + 1]?.kind))) {
      activeBlock = initializer;
      const name = consume('identifier');
      if (peek().kind === ':=') readVariable(name, true);
      else readLocalMutation(name, initializer);
      consume(';', undefined, delimiterError);
    }
    return initializer;
  }

  function scoped(initializer, statement, parent) {
    activeBlock = parent;
    if (!initializer.body.length) return statement;
    initializer.body.push(statement);
    return { kind: 'scope', body: initializer.body };
  }

  function readBranch(depth) {
    if (depth >= limits.nesting) fail('Blocks may nest at most 16 levels.');
    consume('if');
    const parent = activeBlock;
    const initializer = readInitializer('Use ";" between the if initializer and the condition.');
    const condition = readCondition();
    const yes = readBlock({ body: [], localNames: new Set() }, depth + 1);
    let no = [];
    if (peek().kind === 'else') {
      consume('else');
      no = peek().kind === 'if' ? [readBranch(depth + 1)] : readBlock({ body: [], localNames: new Set() }, depth + 1);
    }
    return scoped(initializer, { kind: 'if', condition, yes, no }, parent);
  }

  function readFor(depth) {
    const token = consume('for');
    const header = tokens.slice(pointer, pointer + 5).map(t => t.kind).join(' ');
    if (/^(?:range|identifier := range|identifier , identifier := range)(?: |$)/.test(header)) {
      return readRange(token, depth);
    }
    const parent = activeBlock;
    const init = readInitializer('Use ";" after the for initializer.');
    let isClause = init.body.length > 0;
    if (!isClause && peek().kind === ';') { consume(';'); isClause = true; }
    let condition;
    const post = { body: [], localNames: new Set() };
    if (isClause) {
      if (peek().kind !== ';') condition = readCondition();
      consume(';', undefined, 'Use ";" before the for post statement.');
      if (peek().kind !== '{') {
        const name = consume('identifier', undefined, 'Use a scalar assignment, update or increment after the second semicolon.');
        if (peek().kind !== '=' && !localMutations.has(peek().kind)) fail('The for post statement needs an assignment, update or increment; no declarations.', name);
        readLocalMutation(name, post);
      }
    } else if (peek().kind !== '{') {
      condition = readCondition();
    }
    const body = readBlock({ body: [], localNames: new Set() }, depth + 1);
    return scoped(init, { kind: 'for', token, condition, post: post.body, body }, parent);
  }

  function readRange(token, depth) {
    let index;
    let element;
    if (peek().kind === 'identifier' && [':=', ','].includes(tokens[pointer + 1]?.kind)) {
      index = consume('identifier');
      if (peek().kind === ',') {
        consume(',');
        element = consume('identifier', undefined, 'Expected one range element variable.');
        if (element.value !== '_' && element.value === index.value) fail('Duplicate range variable.', element);
      }
      consume(':=', undefined, 'Declare range variables with ":=" in this target.');
      for (const variable of [index, element].filter(Boolean)) {
        if (callbacks.has(variable.value) || builtin.has(variable.value)) fail('This loop variable name is reserved.', variable);
        if (variable.value !== '_' && ++activeFunction.variableCount > limits.locals) fail('At most 32 local variables per callback are supported.', variable);
      }
    }
    consume('range', undefined, 'Use range with an integer or a named fixed array.');
    const bound = expression();
    const body = readBlock({ body: [], localNames: new Set() }, depth + 1);
    return { kind: 'range', token, index, element, bound, body };
  }

  function readSwitch(depth) {
    const token = consume('switch');
    const parent = activeBlock;
    const initializer = readInitializer('Use ";" after the switch initializer.');
    const tag = peek().kind === '{' ? undefined : expression();
    consume('{', undefined, 'Use a braced case list, optionally after an integer switch expression.');
    const cases = [];
    let fallback;
    let labels = 0;
    while (peek().kind !== '}') {
      if (peek().kind === 'default') {
        const keyword = consume('default');
        if (fallback) fail('A switch can have only one default clause.', keyword);
        consume(':');
        fallback = readBlock({ body: [], localNames: new Set() }, depth + 1, true);
        continue;
      }
      consume('case', undefined, 'Expected case or default in the integer switch.');
      const values = [];
      do {
        if (values.length) consume(',');
        if (++labels > limits.switchValues) fail('At most 32 case values are supported per switch.');
        values.push(tag ? expression() : readCondition());
      } while (peek().kind === ',');
      consume(':', undefined, 'Expected ":" after the case values.');
      cases.push({ values, body: readBlock({ body: [], localNames: new Set() }, depth + 1, true) });
    }
    consume('}');
    return scoped(initializer, { kind: 'switch', token, tag, cases, fallback }, parent);
  }

  function readBlock(block, depth, caseBody = false) {
    if (depth > limits.nesting) fail('Blocks may nest at most 16 levels.');
    const parent = activeBlock;
    activeBlock = block;
    if (!caseBody) consume('{', undefined, depth ? 'Expected a braced block.' : 'Callbacks cannot return a value.');
    while (peek().kind !== '}' && !(caseBody && ['case', 'default'].includes(peek().kind))) {
      if (peek().kind === 'return') {
        const token = consume('return');
        const hasValue = peek().kind !== ';' && peek().kind !== '}';
        if (hasValue && !activeFunction.result) fail('AMX Mod X callbacks cannot return a value.', token);
        if (!hasValue && activeFunction.result) fail('Return a value from this helper.', token);
        activeBlock.body.push({ kind: 'return', token, expr: hasValue ? readCondition() : undefined });
      } else if (peek().kind === 'if') {
        activeBlock.body.push(readBranch(depth));
      } else if (peek().kind === 'for') {
        activeBlock.body.push(readFor(depth));
      } else if (peek().kind === 'switch') {
        activeBlock.body.push(readSwitch(depth));
      } else if (peek().kind === 'fallthrough') {
        fail('Fallthrough is not supported in this integer switch subset.', peek());
      } else if (peek().kind === 'break' || peek().kind === 'continue') {
        const token = consume(peek().kind);
        activeBlock.body.push({ kind: token.kind, token });
      } else if (peek().kind === 'const') {
        readConst('local');
      } else if (peek().kind === 'var') {
        consume('var');
        readVariable(consume('identifier', undefined, 'Expected a local variable name.'), false);
      } else {
        const identifier = consume('identifier', undefined, 'Expected a local declaration, assignment or an AMX Mod X API call.');
        if (peek().kind === '[') {
          const indexed = subscript(identifier, 0);
          if (indexed.kind === 'string-slice') fail('A string slice is not an assignment target.', indexed);
          consume('=', undefined, 'Array elements currently support simple assignment with "=".');
          activeBlock.body.push({ kind: 'array-set', indexed, expr: readCondition() });
          if (peek().kind !== '}') consume(';', undefined, 'Separate statements with a newline or semicolon.');
          continue;
        }
        if (peek().kind === ',' || (identifier.value === '_' && peek().kind === '=')) {
          const targets = [identifier];
          while (peek().kind === ',') {
            consume(',');
            if (targets.length >= limits.locals) fail('At most 32 assignment targets are supported.');
            targets.push(consume('identifier', undefined, 'Use scalar variable names or blanks as parallel assignment targets.'));
          }
          const shorthand = peek().kind === ':=';
          consume(shorthand ? ':=' : '=', undefined, 'Use = or := before the expression list.');
          const newNames = new Set();
          if (shorthand) {
            const distinct = new Set();
            for (const target of targets) {
              const name = target.value;
              if (name === '_') continue;
              if (distinct.has(name)) fail('Repeated target in short declaration.', target);
              distinct.add(name);
              if (callbacks.has(name) || builtin.has(name)) fail(`"${name}" is reserved by this target.`, target);
              if (!activeBlock.localNames.has(name)) newNames.add(name);
            }
            if (!newNames.size) fail('A short declaration needs at least one new variable.', identifier);
            activeFunction.variableCount += newNames.size;
            if (activeFunction.variableCount > limits.locals) fail('At most 32 local variables per callback are supported.', identifier);
          }
          const values = [readCondition()];
          while (peek().kind === ',') {
            consume(',');
            if (values.length >= targets.length) fail('Assignment needs one expression per target.');
            values.push(readCondition());
          }
          if (targets.length !== values.length) fail('Assignment needs one expression per target.', identifier);
          for (const name of newNames) activeBlock.localNames.add(name);
          activeBlock.body.push({ kind: 'parallel-assign', targets, values, newNames });
          if (peek().kind !== '}') consume(';', undefined, 'Separate statements with a newline or semicolon.');
          continue;
        }
        if (peek().kind === ':=' || peek().kind === '=' || localMutations.has(peek().kind)) {
          if (peek().kind === ':=') readVariable(identifier, true);
          else readLocalMutation(identifier, activeBlock);
          if (peek().kind !== '}') consume(';', undefined, 'Separate statements with a newline or semicolon.');
          continue;
        }
        if (activeFunction.result) fail('AMX Mod X API calls belong in callbacks, not in private helpers.', identifier);
        const spec = builtin.get(identifier.value);
        if (!spec) fail('Unsupported AMX Mod X API call; use a documented Go Lab wrapper.', identifier);
        if (spec.result) fail('Use the return value of ' + identifier.value + ' in an expression.', identifier);
        if (++callCount > limits.calls) fail('At most 32 calls are supported.', identifier);
        if (spec.name === 'register_plugin') {
          if (activeFunction.name !== 'plugin_init' || depth !== 0) fail('Call RegisterPlugin from PluginInit, outside a branch.', identifier);
          if (registered) fail('RegisterPlugin may only be called once.', identifier);
          registered = true;
        }
        if (spec.name === 'set_task' && depth !== 0) fail('Schedule a task outside a branch or loop in PluginInit.', identifier);
        if (spec.phase && activeFunction.name !== spec.phase) fail(identifier.value + ' may only be called from ' + (spec.phaseName ?? 'PluginPrecache') + '.', identifier);
        consume('(');
        const args = [];
        for (let i = 0; i < spec.arguments; i++) {
          if (i) consume(',', undefined, `Expected ${spec.arguments} arguments.`);
          if (spec.name === 'client_print' && i === 0) {
            if (activeFunction.name !== 'client_putinserver' || !activeFunction.parameter || activeFunction.parameter.value === '_') {
              fail('ClientPrint requires the named player argument of ClientPutInServer.', identifier);
            }
            const recipient = consume('identifier', activeFunction.parameter.value, 'Pass the callback player argument to ClientPrint.');
            args.push({ ...recipient, kind: 'player' });
          } else {
            args.push(expression());
          }
        }
        // A trailing comma is valid in a Go argument list. Only the two
        // printing wrappers may consume arguments beyond their fixed prefix.
        while (peek().kind === ',') {
          consume(',');
          if (peek().kind === ')') break;
          if (!spec.formatted) fail(`Expected exactly ${spec.arguments} argument(s).`);
          if (args.length - spec.arguments === limits.formatArgs) fail('At most 16 format arguments are supported.');
          args.push(expression());
        }
        consume(')', undefined, 'Expected ")" after the arguments.');
        activeBlock.body.push({ kind: 'call', name: spec.name, assetType: spec.path, args, token: identifier });
      }
      if (peek().kind !== '}') consume(';', undefined, 'Separate statements with a newline or semicolon.');
    }
    if (!caseBody) consume('}');
    activeBlock = parent;
    return block.body;
  }

  function readArrayType(allowInferred = false) {
    consume('[');
    const length = allowInferred && peek().kind === '...' ? consume('...') : expression();
    consume(']', undefined, 'Expected "]" after the array length.');
    const type = consume('identifier', undefined, 'Use int, bool or float32 elements in a fixed array.');
    if (!['int', 'bool', 'float32'].includes(type.value)) fail('Only int, bool and float32 elements are supported in fixed arrays.', type);
    return { length, type };
  }

  function readArrayVariable(shorthand) {
    const declared = !shorthand && peek().kind === '[' ? readArrayType() : undefined;
    if (peek().kind !== (shorthand ? ':=' : '=')) return declared;
    if (!declared && tokens[pointer + 1]?.kind !== '[') return undefined;
    consume(shorthand ? ':=' : '=');
    if (peek().kind !== '[') fail('Use a fixed array literal here; assign elements separately otherwise.');
    const literal = readArrayType(true);
    consume('{', undefined, 'Expected a braced array literal.');
    const entries = [];
    while (peek().kind !== '}') {
      if (entries.length >= limits.arrayCells) fail('An array literal accepts at most 64 entries.');
      let value = readCondition();
      let key;
      if (peek().kind === ':') {
        consume(':');
        key = value;
        value = readCondition();
      }
      entries.push({ key, value });
      if (peek().kind !== '}') consume(',', undefined, 'Separate array entries with commas; a multiline literal needs a trailing comma.');
    }
    consume('}');
    return { ...(declared ?? literal), literal: { ...literal, entries } };
  }

  function readGlobal() {
    consume('var');
    const name = consume('identifier', undefined, 'Expected one package variable name.');
    if (['_', 'int', 'bool', 'string'].includes(name.value) || callbacks.has(name.value)
        || builtin.has(name.value) || globals.has(name.value)) fail('This package variable name is already in use or is reserved.', name);
    if (globals.size === limits.globals) fail('At most 32 package variables are supported.', name);
    const array = readArrayVariable(false);
    if (array) {
      if (array.type.value === 'float32') fail('float32 arrays are currently local only.', array.type);
      globals.set(name.value, { kind: 'array', token: name, ...array });
      return;
    }
    const type = peek().kind === 'identifier' ? consume('identifier') : undefined;
    if (type && type.value !== 'int' && type.value !== 'bool') fail('Only int and bool package variables are supported.', type);
    let expr;
    if (peek().kind === '=') {
      consume('=');
      expr = readCondition();
    } else if (!type) fail('Specify int or bool, or give the package variable a constant initializer.', name);
    globals.set(name.value, { kind: 'global', token: name, type, expr });
  }

  function readHelper(declaration) {
    if (helpers.size === limits.helpers) fail('At most 16 helper functions are supported.', declaration);
    if (['_', 'int', 'bool', 'string'].includes(declaration.value) || builtin.has(declaration.value) || definitions.has(declaration.value)) {
      fail('This helper name is already in use or is reserved.', declaration);
    }
    consume('(');
    const params = new Map();
    const names = new Set();
    const paramTypes = [];
    while (peek().kind !== ')') {
      const name = consume('identifier', undefined, 'Expected a named int, bool or string parameter.');
      // Match the common Go signature "x, y int" as well as "x int, y int".
      const group = [name];
      while (peek().kind === ',') {
        consume(',');
        group.push(consume('identifier', undefined, 'Declare the parameter type before closing the list.'));
        if (group.length > limits.parameters) fail('At most 8 helper parameters are supported.', name);
      }
      const type = consume('identifier', undefined, 'Declare the helper parameter type int, bool or string.');
      if (!['int', 'bool', 'string'].includes(type.value)) fail('Only int, bool and string parameters are supported for helpers.', type);
      for (const parameter of group) {
        if (paramTypes.length === limits.parameters) fail('At most 8 helper parameters are supported.', parameter);
        const frame = firstPawnParameter + paramTypes.length * cellBytes;
        paramTypes.push(type);

        if (parameter.value === '_') continue;
        if (names.has(parameter.value)) fail('Duplicate helper parameter.', parameter);
        names.add(parameter.value);
        params.set(parameter.value, { kind: 'parameter', frame, valueType: type.value });
      }
      if (peek().kind !== ')') consume(',', undefined, 'Separate helper parameters with commas.');
    }
    consume(')');
    const result = consume('identifier', undefined, 'Helper functions must return one int, bool or string.');
    if (!['int', 'bool', 'string'].includes(result.value)) fail('Helper functions must return one int, bool or string.', result);
    const helper = { name: declaration.value, token: declaration, params, paramTypes, result,
      body: [], localNames: names, edges: new Set(), variableCount: 0 };
    activeFunction = helper;
    readBlock(helper, 0);
    if (!endsInReturn(helper.body)) fail('Every path through a helper must return a value.', result);
    helpers.set(helper.name, helper);
  }

  while (peek().kind !== 'eof') {
    if (peek().kind === 'const') {
      readConst('package');
    } else if (peek().kind === 'var') {
      readGlobal();
    } else {
      consume('func', undefined, 'Expected a package value, private helper or AMX Mod X callback.');
      const declaration = consume('identifier', undefined, 'Expected a callback name.');
      if (helpers.has(declaration.value)) fail('Duplicate function "' + declaration.value + '".', declaration);
      if (!callbacks.has(declaration.value)) {
        readHelper(declaration);
        consume(';', undefined, 'Separate top-level declarations with a newline or semicolon.');
        continue;
      }
      if (functions.has(declaration.value)) fail(`Duplicate callback "${declaration.value}".`, declaration);
      const generated = Object.hasOwn(goAmxxBindings.forwards, declaration.value)
        ? goAmxxBindings.forwards[declaration.value] : undefined;
      activeFunction = { name: callbacks.get(declaration.value), token: declaration, body: [], localNames: new Set(), variableCount: 0 };
      if (generated) activeFunction.params = new Map();
      functions.set(declaration.value, activeFunction);
      consume('(');
      if (generated) {
        for (const [index, type] of generated.parameters.entries()) {
          if (index) consume(',', undefined, 'Separate forward parameters with commas.');
          const playerCallback = index === 0 && ['client_putinserver', 'client_disconnected'].includes(activeFunction.name);
          const parameter = consume('identifier', undefined, playerCallback
            ? 'Declare one player argument, for example player int.' : 'Expected a named forward parameter.');
          const annotation = consume('identifier', type, playerCallback
            ? declaration.value + ' requires one int argument.' : 'Expected forward parameter type ' + type + '.');
          // Preserve the player binding for legacy Go Lab signatures.
          // The generated forward still provides the type, arity and name.
          if (playerCallback) {
            if (callbacks.has(parameter.value) || builtin.has(parameter.value)) fail('Choose a player argument name that is not an API name.', parameter);
            activeFunction.parameter = parameter;
            activeFunction.parameterType = annotation;
            activeFunction.localNames.add(parameter.value);
            continue;
          }
          if (parameter.value === '_') continue;
          if (callbacks.has(parameter.value) || builtin.has(parameter.value) || activeFunction.localNames.has(parameter.value)) {
            fail('Duplicate or reserved forward parameter.', parameter);
          }
          activeFunction.localNames.add(parameter.value);
          activeFunction.params.set(parameter.value, { kind: 'parameter', frame: firstPawnParameter + index * cellBytes, valueType: annotation.value,
            borrowedCString: generated.adapter === 'cstring-forward' && annotation.value === 'string' });
        }
        if (generated.parameters.length && peek().kind === ',') consume(',');
      } else if (declaration.value === 'TaskTick') {
        const parameter = consume('identifier', undefined, 'Declare one task ID argument, for example taskId int.');
        if (callbacks.has(parameter.value) || builtin.has(parameter.value)) fail('Choose a player argument name that is not an API name.', parameter);
        activeFunction.parameter = parameter;
        activeFunction.localNames.add(parameter.value);
        activeFunction.parameterType = consume('identifier', 'int', declaration.value + ' requires one int argument.');
        if (peek().kind === ',') consume(',');
      }
      consume(')', undefined, 'Unexpected callback argument. Plugin lifecycle callbacks take none; player and task callbacks take one int.');
      readBlock(activeFunction, 0);
    }
    consume(';', undefined, 'Separate top-level declarations with a newline or semicolon.');
  }
  for (const [name, global] of globals) {
    if (definitions.has(name) || helpers.has(name)) fail('Duplicate package declaration "' + name + '".', global.token);
  }
  for (const helper of helpers.values()) {
    if (definitions.has(helper.name)) fail('This helper name is already in use.', helper.token);
    for (const type of [...helper.paramTypes, helper.result]) {
      if (definitions.has(type.value) || globals.has(type.value) || helpers.has(type.value)) fail('"' + type.value + '" names a package declaration here, not a predeclared type.', type);
    }
  }
  if (!functions.has('PluginInit')) fail('Declare func PluginInit() { ... }.');

  // Evaluate the constant graph only after parsing package scope, as Go allows
  // forward references. Memoization and per-result size limits bound expansion.
  const values = new Map();
  const visiting = new Set();
  const scalar = (kind, value, typed = false) => ({ kind, value, typed });
  function checkInt(value, token) {
    if (value < intMin || value > intMax) fail('Integer overflows the signed 32-bit Pawn cell.', token);
    return value;
  }

  function bindConstant(value, type, token, locals, fn) {
    if (!type) return value;
    if (locals?.has(type.value) || definitions.has(type.value) || fn?.parameter?.value === type.value) {
      fail(`"${type.value}" names a constant or parameter here, not the predeclared type.`, type);
    }
    if (value.kind !== type.value) fail(`Expected type ${type.value} for this constant, got ${value.kind}.`, type);
    if (value.kind === 'int') checkInt(value.value, token);
    return scalar(value.kind, value.value, true);
  }

  const sizingArrays = new Set();

  function sizedArrayLength(length, literal, locals, fn) {
    if (length.kind === '...') {
      // The length is one beyond the largest index, not the number of entries.
      // Keep zero-length arrays outside this target until it can represent them.
      const shaped = shapeArrayEntries(literal, limits.arrayCells, locals, fn);
      if (!shaped.length) fail('Use a nonempty inferred array literal.', length);
      return shaped.reduce((largest, { index }) => Math.max(largest, index + 1), 0);
    }
    const size = evaluate(length, locals, fn);
    if (size.kind !== 'int' || size.value < 1n || size.value > BigInt(limits.arrayCells)) {
      fail(`Use a constant ${fn ? 'local' : 'package'} array length from 1 to 64.`, length);
    }
    return Number(size.value);
  }

  function packageArrayCells(array) {
    if (array.cells !== undefined) return array.cells;
    if (sizingArrays.has(array)) fail('Cyclic fixed array length.', array.token);
    sizingArrays.add(array);
    array.cells = sizedArrayLength(array.length, array.literal);
    sizingArrays.delete(array);
    return array.cells;
  }

  function shapeArrayEntries(literal, length, locals, fn) {
    const seen = new Set();
    let at = 0;
    return literal.entries.map(({ key, value }) => {
      if (key) {
        const index = evaluate(key, locals, fn);
        if (index.kind !== 'int' || index.value < 0n || index.value >= BigInt(length)) {
          fail('An array literal key must be a constant index within range.', conditionSource(key));
        }
        at = Number(index.value);
      }
      if (at >= length) fail('Array literal entry is out of bounds.', conditionSource(value));
      if (seen.has(at)) fail('Duplicate array literal index ' + at + '.', conditionSource(key ?? value));
      seen.add(at);
      return { index: at++, value };
    });
  }

  function checkedArrayEntries(literal, length, type, locals, fn) {
    if (!literal) return [];
    if (sizedArrayLength(literal.length, literal, locals, fn) !== length || literal.type.value !== type.value) {
      fail('Array literal length and element type must match the declaration.', literal.type);
    }
    if (locals?.has(literal.type.value) || definitions.has(literal.type.value) || fn?.parameter?.value === literal.type.value) {
      fail('The array literal element type is shadowed.', literal.type);
    }
    return shapeArrayEntries(literal, length, locals, fn);
  }

  function isSizeBuiltin(node, locals, fn) {
    return node.kind === 'helperCall' && ['len', 'cap'].includes(node.name)
      && !locals?.has(node.name) && fn?.parameter?.value !== node.name
      && !helpers.has(node.name) && !globals.has(node.name) && !definitions.has(node.name);
  }

  function textAtom(expr) {
    return expr && ungroup(expr.kind === 'test' || expr.kind === 'boolean' ? expr.value ?? expr.token : expr);
  }

  function localString(expr, locals) {
    const node = textAtom(expr);
    const binding = node?.kind === 'identifier' ? locals.get(node.value) : undefined;
    return binding?.kind === 'string-slot' ? binding : undefined;
  }

  function localStringSize(node, locals, fn) {
    return node.name === 'len' && node.args.length === 1 && isSizeBuiltin(node, locals, fn)
      ? localString(node.args[0], locals) : undefined;
  }

  function inferredString(expr, locals, fn) {
    const node = textAtom(expr);
    if (!node) return false;
    if (node.kind === 'string-slice') return true;
    if (localString(node, locals) || visibleNative(node, locals, fn)?.result === 'string' || visibleHelper(node, locals, fn)?.result.value === 'string' || node.kind === 'string') return true;
    if (node.kind === 'identifier') {
      if (locals.has(node.value)) return locals.get(node.value).kind === 'string';
      return fn.parameter?.value !== node.value && definitions.has(node.value) && values.get(node.value)?.kind === 'string';
    }
    return node.kind === 'sequence' && inferredString(node.first, locals, fn);
  }

  function evaluateSize(node, locals, fn, ordinal) {
    if (node.args.length !== 1) fail(node.name + ' requires one argument.', node);
    const arg = ungroup(node.args[0].kind === 'test' ? node.args[0].value : node.args[0]);
    if (arg.kind === 'identifier') {
      const binding = locals?.has(arg.value) ? locals.get(arg.value)
        : fn?.parameter?.value === arg.value ? undefined : globals.get(arg.value);
      if (binding?.kind === 'array') {
        if ('frame' in binding) binding.read = true;
        return scalar('int', BigInt('frame' in binding ? binding.cells : packageArrayCells(binding)), true);
      }
    }
    if (node.name === 'cap') fail('cap accepts a named fixed array in this target.', node);
    const value = evaluate(arg, locals, fn, ordinal);
    if (value.kind !== 'string') fail('len accepts a named fixed array or a constant string in this target.', node);
    return scalar('int', BigInt(value.value.length), true);
  }

  function evaluate(node, locals, fn, ordinal) {
    if (node.kind === 'address') fail('Use &local only for a supported native output argument.', node);
    if (node.kind === 'test' || node.kind === 'boolean') return evaluate(node.value ?? node.token, locals, fn, ordinal);
    if (node.kind === 'not') {
      const value = evaluate(node.operand, locals, fn, ordinal);
      if (value.kind !== 'bool') fail('Constant logical negation requires bool.', conditionSource(node.operand));
      return scalar('bool', !value.value, value.typed);
    }
    if (node.kind === 'all' || node.kind === 'any') {
      // Type-check both operands even when the value is already known.
      let value = evaluate(node.first, locals, fn, ordinal);
      if (value.kind !== 'bool') fail('Constant logical operators require bool operands.', conditionSource(node.first));
      for (const term of node.rest) {
        const right = evaluate(term, locals, fn, ordinal);
        if (right.kind !== 'bool') fail('Constant logical operators require bool operands.', conditionSource(term));
        value = scalar('bool', node.kind === 'all' ? value.value && right.value : value.value || right.value, value.typed || right.typed);
      }
      return value;
    }
    if (node.kind === 'compare') {
      const a = evaluate(node.left, locals, fn, ordinal);
      const b = evaluate(node.right, locals, fn, ordinal);
      if (a.kind !== b.kind) fail('Constant comparisons require operands of the same type.', node.operator);
      if (a.kind === 'bool' && !['==', '!='].includes(node.operator.kind)) fail('Use == or != to compare bool values.', node.operator);
      if (a.kind === 'int' && (a.typed || b.typed)) {
        checkInt(a.value, node.operator);
        checkInt(b.value, node.operator);
      }
      let order;
      if (a.kind === 'string') {
        // Go compares strings lexicographically by unsigned byte.
        const n = Math.min(a.value.length, b.value.length);
        let i = 0;
        while (i < n && a.value[i] === b.value[i]) i++;
        order = i < n ? a.value[i] - b.value[i] : a.value.length - b.value.length;
      } else {
        order = a.value < b.value ? -1 : a.value > b.value ? 1 : 0;
      }
      const result = {
        '==': order === 0, '!=': order !== 0, '<': order < 0,
        '<=': order <= 0, '>': order > 0, '>=': order >= 0,
      }[node.operator.kind];
      return scalar('bool', result);
    }
    if (isSizeBuiltin(node, locals, fn)) return evaluateSize(node, locals, fn, ordinal);
    if (node.kind === 'helperCall') fail('Helper calls are runtime values, not constants.', node);
    if (node.kind === 'subscript') fail('Array elements are runtime values, not constants.', node);
    if (node.kind === 'group') return evaluate(node.value, locals, fn, ordinal);
    if (node.kind === 'string') {
      if (node.value.length > limits.stringBytes) fail('Use at most 240 bytes per string.', node);
      return scalar('string', node.value);
    }
    if (node.kind === 'integer') return scalar('int', node.value);
    if (node.kind === 'floating') fail('Use a decimal or hexadecimal float literal in a float32 assignment, typed native argument, or explicit float32 conversion.', node);
    if (node.kind === 'identifier') {
      if (locals?.has(node.value)) {
        const value = locals.get(node.value);
        if (['slot', 'parameter', 'array'].includes(value.kind)) fail('A local variable is not a constant.', node);
        return value;
      }
      if (fn?.parameter?.value === node.value && node.value !== '_') fail('The player argument is not a constant string or integer.', node);
      if (globals.has(node.value)) fail('A package variable is not a constant.', node);
      if (values.has(node.value)) return values.get(node.value);
      const entry = definitions.get(node.value);
      if (!entry) {
        if (!helpers.has(node.value) && (node.value === 'true' || node.value === 'false')) return scalar('bool', node.value === 'true');
        if (node.value === 'iota' && !helpers.has(node.value)) {
          if (ordinal !== undefined) return scalar('int', BigInt(ordinal));
          fail('The predeclared iota is only available in a const declaration.', node);
        }
        if (fn?.localNames.has(node.value)) fail(`Local constant "${node.value}" is not yet in scope.`, node);
        fail(`Unknown constant "${node.value}".`, node);
      }
      if (visiting.has(node.value)) fail(`Cyclic constant "${node.value}".`, node);
      visiting.add(node.value);
      const value = bindConstant(evaluate(entry.expr, undefined, undefined, entry.ordinal), entry.type, entry.token);
      visiting.delete(node.value);
      values.set(node.value, value);
      return value;
    }
    if (node.kind === 'unary') {
      const operand = evaluate(node.value, locals, fn, ordinal);
      if (operand.kind !== 'int') fail('Unary +, - and ^ require an integer.', node.operator);
      const result = node.operator.kind === '-' ? -operand.value : node.operator.kind === '^' ? ~operand.value : operand.value;
      if (operand.typed) checkInt(result, node.operator);
      return scalar('int', result, operand.typed);
    }
    let left = evaluate(node.first, locals, fn, ordinal);
    for (const { operator, right: next } of node.rest) {
      const right = evaluate(next, locals, fn, ordinal);
      if (operator.kind === '<<' || operator.kind === '>>') {
        if (left.kind !== 'int' || right.kind !== 'int' || right.value < 0n) {
          fail('Shift requires an integer and a non-negative integer count.', operator);
        }
        let result;
        if (operator.kind === '<<') {
          if (left.value === 0n) result = 0n;
          else {
            // Reject excessive shifts before constructing a huge bigint.
            if (right.value >= BigInt(limits.constantBits)) fail('Untyped integer exceeds the browser compiler limit (32768 bits).', operator);
            result = left.value << right.value;
            if (result.toString(2).replace('-', '').length > limits.constantBits) fail('Untyped integer exceeds the browser compiler limit (32768 bits).', operator);
          }
        } else {
          result = right.value >= BigInt(limits.constantBits) ? (left.value < 0n ? -1n : 0n) : left.value >> right.value;
        }
        if (left.typed) checkInt(result, operator);
        left = scalar('int', result, left.typed);
        continue;
      }
      if (left.kind === 'bool' || right.kind === 'bool') fail('Arithmetic and bitwise operators do not accept bool.', operator);
      if (left.kind !== right.kind) fail('Cannot mix string and integer operands.', operator);
      const typed = left.typed || right.typed;
      if (left.kind === 'string') {
        if (operator.kind !== '+') fail('Only + is supported between strings.', operator);
        if (left.value.length + right.value.length > limits.stringBytes) {
          fail('Use at most 240 bytes per string after concatenation.', next);
        }
        left = scalar('string', [...left.value, ...right.value], typed);
      } else {
        if (typed) {
          checkInt(left.value, operator);
          checkInt(right.value, next);
        }
        let result;
        switch (operator.kind) {
          case '+': result = left.value + right.value; break;
          case '-': result = left.value - right.value; break;
          case '*': result = left.value * right.value; break;
          case '&': result = left.value & right.value; break;
          case '|': result = left.value | right.value; break;
          case '^': result = left.value ^ right.value; break;
          case '&^': result = left.value & ~right.value; break;
          case '/':
          case '%':
            if (right.value === 0n) fail('Constant division or remainder by zero.', next);
            // BigInt, like Go integer arithmetic, truncates division toward zero.
            result = operator.kind === '/' ? left.value / right.value : left.value % right.value;
            break;
          default: fail('Unsupported constant operator.', operator);
        }
        if (typed) checkInt(result, operator);
        else if (result.toString(2).replace('-', '').length > limits.constantBits) {
          fail('Untyped integer exceeds the browser compiler limit (32768 bits).', operator);
        }
        left = scalar('int', result, typed);
      }
    }
    return left;
  }

  function checkedString(arg, locals, fn) {
    const string = evaluate(arg, locals, fn);
    if (string.kind !== 'string') fail('Expected a string argument.', arg);
    if (string.value.includes(0)) fail('AMX strings cannot contain NUL bytes.', arg);
    return string.value;
  }

  function checkedCvarName(arg, locals, fn) {
    const bytes = checkedString(arg, locals, fn);
    if (!/^[a-z][a-z0-9_]{0,62}$/i.test(String.fromCharCode(...bytes))) {
      fail('Use a constant ConVar name: a letter followed by up to 62 letters, digits or underscores.', arg);
    }
    return bytes;
  }

  function cvarIntDefault(arg, locals, fn) {
    const value = evaluate(arg, locals, fn);
    // GoldSrc engines store the parsed numeric field as a 32-bit float.
    if (value.kind !== 'int' || value.value < -16777216n || value.value > 16777216n) {
      fail('Use a constant integer ConVar default from -16777216 to 16777216.', arg);
    }
    return [...encoder.encode(value.value.toString())];
  }

  function checkedTaskId(arg, locals, fn) {
    const value = evaluate(arg, locals, fn);
    if (value.kind !== 'int' || value.value <= 0n) fail('Use a positive constant integer task ID.', arg);
    return Number(checkInt(value.value, arg));
  }

  function checkedTaskExecutions(arg, locals, fn) {
    const value = evaluate(arg, locals, fn);
    if (value.kind !== 'int' || value.value < 1n || value.value > BigInt(maxTaskExecutions)) {
      fail(`Use a constant task execution count from 1 to ${maxTaskExecutions}.`, arg);
    }
    return Number(value.value);
  }

  function taskDelayCell(arg, locals, fn) {
    const value = evaluate(arg, locals, fn);
    if (value.kind !== 'int' || value.value < 100n || value.value > BigInt(maxTaskDelayMs)) {
      fail('Use a constant task delay from 100 to 3600000 milliseconds.', arg);
    }
    const f32 = new DataView(new ArrayBuffer(cellBytes));
    f32.setFloat32(0, Number(value.value) / 1000, true);
    return f32.getInt32(0, true);
  }

  function checkedAssetPath(arg, kind, locals, fn) {
    const bytes = checkedString(arg, locals, fn);
    const path = String.fromCharCode(...bytes);
    if (!/^[a-z0-9_.-]+(?:\/[a-z0-9_.-]+)*$/i.test(path) || path.split('/').some(part => part === '.' || part === '..')) {
      fail('Use a relative asset path without traversal, spaces or backslashes.', arg);
    }
    if (kind === 'model' && !/^models\/.+\.mdl$/i.test(path)) fail('Use a models/ path ending in .mdl.', arg);
    if (kind === 'sound' && (/^sound\//i.test(path) || !/\.wav$/i.test(path))) fail('Use a WAV path relative to sound/, without the sound/ prefix.', arg);
    return bytes;
  }

  function variableBinding(name, locals, fn) {
    if (locals.has(name)) return locals.get(name);
    if (fn.parameter?.value === name && name !== '_') return { kind: 'player', frame: firstPawnParameter, valueType: 'int' };
    const global = globals.get(name);
    return global?.kind === 'global' ? global : undefined;
  }

  function bindingOperand(binding) {
    if (binding.kind === 'slot') binding.read = true;
    return binding.kind === 'global' ? { address: binding.address } : { frame: binding.frame };
  }

  function runtimeReference(node, locals, fn) {
    if (node.kind !== 'identifier' || node.value === '_') return false;
    const binding = variableBinding(node.value, locals, fn);
    return ['slot', 'parameter', 'player', 'global'].includes(binding?.kind) && binding.valueType === 'int';
  }

  function usesRuntimeValue(node, locals, fn) {
    if (node.kind === 'helperCall') return Boolean(localStringSize(node, locals, fn)) || !isSizeBuiltin(node, locals, fn);
    if (node.kind === 'subscript' || node.kind === 'string-slice') return true;
    if (node.kind === 'group' || node.kind === 'unary') return usesRuntimeValue(node.value, locals, fn);
    if (node.kind === 'sequence') {
      return usesRuntimeValue(node.first, locals, fn) || node.rest.some(({ right }) => usesRuntimeValue(right, locals, fn));
    }
    return runtimeReference(node, locals, fn);
  }

  function emitShift(instructions, operator, rhs, locals, fn) {
    if (usesRuntimeValue(rhs, locals, fn)) {
      const count = integerOperand(rhs, locals, fn, 'A shift count must be an integer.');
      instructions.push(op.PUSH_PRI);
      emitInteger(instructions, count);
      instructions.push({ dynamicShift: operator });
      return;
    }
    const count = evaluate(rhs, locals, fn);
    if (count.kind !== 'int' || count.value < 0n) fail('Shift count must be a non-negative integer.', rhs);
    if (count.value === 0n) return;
    if (operator === '<<') {
      if (count.value >= 32n) instructions.push(op.ZERO_PRI);
      else instructions.push(op.SHL_C_PRI, Number(count.value));
    } else {
      // Arithmetic right shifts past the cell keep only the sign; never
      // let x86 mask an out-of-range shift count back into the low 5 bits.
      instructions.push(op.CONST_ALT, count.value >= 32n ? 31 : Number(count.value), op.SSHR);
    }
  }

  function visibleArray(node, locals, fn) {
    if (node.kind !== 'subscript') return undefined;
    return namedArray(node.name, locals, fn);
  }

  function namedArray(name, locals, fn) {
    const array = locals.has(name) ? locals.get(name)
      : fn.parameter?.value === name ? undefined : globals.get(name);
    return array?.kind === 'array' ? array : undefined;
  }

  function arrayValue(expr, locals, fn) {
    const leaf = expr?.kind === 'test' ? ungroup(expr.value) : expr?.kind === 'boolean' ? expr.token : undefined;
    if (leaf?.kind === 'identifier') return namedArray(leaf.value, locals, fn);
    return undefined;
  }

  function sameArrayType(left, right) {
    return left && right && left.cells === right.cells && left.type.value === right.type.value;
  }

  function arrayAddress(array, primary) {
    if ('frame' in array) return [primary ? op.ADDR_PRI : op.ADDR_ALT, array.frame];
    return [primary ? op.CONST_PRI : op.CONST_ALT, array.address];
  }

  function subscriptAddress(node, locals, fn, forAssignment = false) {
    const array = visibleArray(node, locals, fn);
    if (!array) fail('Index a visible fixed array.', node);
    if (!forAssignment && 'frame' in array) array.read = true;
    const index = integerOperand(node.index, locals, fn, 'An array index must be an integer.');
    if ('immediate' in index) {
      if (index.immediate < 0 || index.immediate >= array.cells) fail('Constant array index is out of bounds.', node.index);
      const offset = index.immediate * cellBytes;
      return 'frame' in array ? { frame: array.frame + offset } : { immediate: array.address + offset };
    }
    const base = arrayAddress(array, false);
    const addressCells = [op.BOUNDS, array.cells - 1, ...base, op.IDXADDR];
    if (forAssignment) return { index, addressCells };
    const instructions = [];
    emitInteger(instructions, index);
    instructions.push(...addressCells);
    return { instructions };
  }

  function readArrayOperand(node, locals, fn) {
    const address = subscriptAddress(node, locals, fn);
    if ('immediate' in address) return { address: address.immediate };
    if ('frame' in address) return address;
    return { instructions: [...address.instructions, op.LOAD_I] };
  }

  // A string subscript has type byte in Go. Only lower it when the source
  // explicitly converts it to int; don't silently mix byte and int variables.
  function stringByteConversion(node, locals, fn) {
    if (node.name !== 'int' || locals.has('int') || fn.parameter?.value === 'int'
      || helpers.has('int') || globals.has('int') || definitions.has('int')
      || node.args.length !== 1) return undefined;
    const subscript = textAtom(node.args[0]);
    if (subscript?.kind !== 'subscript') return undefined;
    const text = localString({ kind: 'identifier', value: subscript.name }, locals);
    if (!text) return undefined;
    const index = integerOperand(subscript.index, locals, fn, 'A string byte index must be an integer.');
    if ('immediate' in index && (index.immediate < 0 || index.immediate >= runtimeTextBytes)) {
      fail('Constant byte index is outside the runtime string capacity.', subscript.index);
    }
    text.read = true;
    const savedIndex = fn.allocateSlot();
    const length = text.frame + runtimeTextLengthOffset;
    const instructions = [];
    emitInteger(instructions, index);
    instructions.push(
      // BOUNDS uses unsigned comparison, rejecting both negatives and oversized indices.
      op.BOUNDS, runtimeTextBytes - 1, op.STOR_S_PRI, savedIndex,
      // Require 0 <= len(s) - 1 - index as well (don't expose the terminator).
      op.CONST_PRI, 1, op.LOAD_S_ALT, length, op.SUB_ALT,
      op.LOAD_S_ALT, savedIndex, op.XCHG, op.SUB_ALT, op.BOUNDS, runtimeTextBytes - 1,
      op.LOAD_S_PRI, savedIndex, op.ADDR_ALT, text.frame, op.IDXADDR, op.LOAD_I,
    );
    return { instructions };
  }

  function integerOperand(node, locals, fn, error) {
    if (node.kind === 'address') fail('Use &local only for a supported native output argument.', node);
    if (!usesRuntimeValue(node, locals, fn)) {
      const value = evaluate(node, locals, fn);
      if (value.kind !== 'int') fail(error, node);
      return { immediate: Number(checkInt(value.value, node)) };
    }
    if (node.kind === 'helperCall') {
      const byteAsInt = stringByteConversion(node, locals, fn);
      if (byteAsInt) return byteAsInt;
      const text = localStringSize(node, locals, fn);
      if (text) {
        text.read = true;
        return { frame: text.frame + runtimeTextLengthOffset };
      }
      return lowerCall(node, 'int', locals, fn);
    }
    if (node.kind === 'string-slice') fail('A string slice is not an integer.', node);
    if (node.kind === 'subscript') {
      if (localString({ kind: 'identifier', value: node.name }, locals)) fail('Convert a string byte explicitly with int(text[index]).', node);
      const elementType = visibleArray(node, locals, fn)?.type.value;
      if (elementType && elementType !== 'int') fail('A ' + elementType + ' array element is not an integer.', node);
      return readArrayOperand(node, locals, fn);
    }
    if (node.kind === 'group') return integerOperand(node.value, locals, fn, error);
    if (node.kind === 'identifier') {
      const binding = variableBinding(node.value, locals, fn);
      if (binding?.valueType !== 'int') fail(error, node);
      return bindingOperand(binding);
    }
    if (node.kind === 'unary') {
      const operand = integerOperand(node.value, locals, fn, error);
      if (node.operator.kind === '+') return operand;
      const instructions = [];
      emitInteger(instructions, operand);
      instructions.push(node.operator.kind === '^' ? op.INVERT : op.NEG);
      return { instructions };
    }
    const startIsRuntime = usesRuntimeValue(node.first, locals, fn);
    // Fold any complete constant prefix before applying signed 32-bit runtime
    // semantics; e.g. 2147483648 - 2147483648 + player is valid.
    const firstDynamic = startIsRuntime ? 0 : node.rest.findIndex(({ right }) => usesRuntimeValue(right, locals, fn));
    const prefix = firstDynamic ? { ...node, rest: node.rest.slice(0, firstDynamic) } : node.first;
    const instructions = [];
    emitInteger(instructions, integerOperand(prefix, locals, fn, error));
    for (const { operator, right } of node.rest.slice(firstDynamic)) {
      if (operator.kind === '<<' || operator.kind === '>>') {
        emitShift(instructions, operator.kind, right, locals, fn);
        continue;
      }
      emitBinary(instructions, operator, right, locals, fn, error);
    }
    return { instructions };
  }

  function emitBinary(instructions, operator, right, locals, fn, error) {
    const kind = operator.kind;
    const division = kind === '/' || kind === '%';
    const rhs = integerOperand(right, locals, fn, error);
    if (division && rhs.immediate === 0) fail('Division or remainder by zero.', right);
    instructions.push(op.PUSH_PRI);
    emitInteger(instructions, rhs);
    instructions.push(op.POP_ALT);
    if (division) {
      instructions.push({ division: kind, left: fn.allocateSlot(), right: fn.allocateSlot() });
    } else {
      instructions.push(...binaryInstructions[kind]);
    }
  }

  function printOperands(format, extra, locals, fn, materialize, readTextArgument) {
    if (localString(format, locals) || visibleNative(ungroup(format), locals, fn)?.result === 'string') {
      fail('Use runtime text as a %s argument, not as the format string.', format);
    }
    const text = checkedString(format, locals, fn);
    const result = [text];
    let argument = 0;
    for (let i = 0; i < text.length; i++) {
      if (text[i] !== 37) continue; // ASCII '%'; literals are unpacked Pawn bytes.
      const specifier = text[++i];
      if (specifier === 37) continue;
      if (specifier !== 100 && specifier !== 115 && specifier !== 102) {
        fail('The AMXX format string supports only %d, %s, %f and %%.', format);
      }
      if (argument === extra.length) fail('Missing argument for a placeholder in the AMXX format string.', format);
      const arg = extra[argument++];
      if (specifier === 115) {
        result.push(readTextArgument(arg));
      } else {
        const operand = specifier === 102 ? floatOperand(arg, locals, fn, false)
          : integerOperand(arg, locals, fn, '%d expects an integer argument.');
        if ('frame' in operand) result.push({ frameAddress: operand.frame });
        else if ('address' in operand) result.push(materialize(operand));
        else if ('immediate' in operand) result.push({ dataCell: operand.immediate });
        else result.push(materialize(operand));
      }
    }
    if (argument !== extra.length) fail('Too many arguments for the AMXX format string.', extra[argument]);
    return result;
  }

  function comparisonOperand(left, right, operator, locals, fn) {
    const leftRuntime = usesRuntimeValue(left, locals, fn);
    const rightRuntime = usesRuntimeValue(right, locals, fn);
    if (!leftRuntime && !rightRuntime) {
      const a = evaluate(left, locals, fn);
      const b = evaluate(right, locals, fn);
      if (a.kind !== 'int' || b.kind !== 'int') fail('Branch comparisons require integers.', operator);
      if (a.typed || b.typed) {
        checkInt(a.value, left);
        checkInt(b.value, right);
      }
      const result = {
        '==': a.value === b.value, '!=': a.value !== b.value, '<': a.value < b.value,
        '<=': a.value <= b.value, '>': a.value > b.value, '>=': a.value >= b.value,
      }[operator.kind];
      return { immediate: result ? 1 : 0 };
    }
    const code = [];
    // Go evaluates calls in lexical order. PRI now holds the right operand
    // and ALT the left, so use the inverse orientation for relational ops.
    const oriented = { '==': '==', '!=': '!=', '<': '>', '<=': '>=', '>': '<', '>=': '<=' };
    emitInteger(code, integerOperand(left, locals, fn, 'Branch comparisons require integers.'));
    code.push(op.PUSH_PRI);
    emitInteger(code, integerOperand(right, locals, fn, 'Branch comparisons require integers.'));
    code.push(op.POP_ALT, compareOpcode[oriented[operator.kind]]);
    return { instructions: code };
  }

  function visibleHelper(node, locals, fn) {
    return node.kind === 'helperCall' && !locals.has(node.name) && fn.parameter?.value !== node.name
      ? helpers.get(node.name) : undefined;
  }

  function visibleNative(node, locals, fn) {
    if (node.kind !== 'helperCall' || locals.has(node.name) || fn.parameter?.value === node.name) return undefined;
    const spec = builtin.get(node.name);
    return spec?.result ? spec : undefined;
  }

  function floatAtom(expr) {
    return expr && ungroup(expr.kind === 'test' ? expr.value : expr.kind === 'boolean' ? expr.token : expr);
  }

  function cvarHandleBinding(node, locals, fn) {
    if (node?.kind !== 'identifier') return undefined;
    const binding = variableBinding(node.value, locals, fn);
    return binding?.kind === 'slot' && binding.valueType === 'cvar-handle' ? binding : undefined;
  }

  function inferredCvarHandle(expr, locals, fn) {
    const node = floatAtom(expr);
    return Boolean(node && (cvarHandleBinding(node, locals, fn) || visibleNative(node, locals, fn)?.result === 'cvar-handle'));
  }

  function cvarHandleOperand(expr, locals, fn) {
    const node = floatAtom(expr);
    const binding = cvarHandleBinding(node, locals, fn);
    if (binding) return bindingOperand(binding);
    if (node && visibleNative(node, locals, fn)?.result === 'cvar-handle') return lowerCall(node, 'cvar-handle', locals, fn);
    fail('Expected a ConVar handle returned by GetCvarPointer, not a raw cell.', node ?? expr);
  }

  function checkedCvarHandleOperand(expr, locals, fn) {
    const instructions = [];
    emitInteger(instructions, cvarHandleOperand(expr, locals, fn));
    // Pass only actual nonzero, server-owned pointers to pointer natives.
    instructions.push(op.PUSH_PRI, op.NOT, op.BOUNDS, 0, op.POP_PRI);
    return { instructions };
  }

  function floatBinding(node, locals, fn) {
    if (node?.kind !== 'identifier') return undefined;
    const binding = variableBinding(node.value, locals, fn);
    return binding?.valueType === 'float32' ? binding : undefined;
  }

  function floatConversion(node, locals, fn) {
    return node?.kind === 'helperCall' && node.name === 'float32'
      && !locals.has(node.name) && !helpers.has(node.name) && !definitions.has(node.name)
      && !globals.has(node.name) && fn.parameter?.value !== node.name;
  }

  function inferredFloat(expr, locals, fn) {
    const node = floatAtom(expr);
    return Boolean(node && (floatBinding(node, locals, fn) || floatConversion(node, locals, fn)
      || (node.kind === 'subscript' && visibleArray(node, locals, fn)?.type.value === 'float32')
      || visibleNative(node, locals, fn)?.result === 'float32'));
  }

  function exactFloatLiteral(node, acceptInteger) {
    node = node && ungroup(node);
    if (node?.kind === 'floating') return node.value;
    if (acceptInteger && node?.kind === 'integer') return { mantissa: node.value, radix: 2, exponent: 0 };
    if (node?.kind === 'unary' && ['+', '-'].includes(node.operator.kind)) {
      const value = exactFloatLiteral(node.value, acceptInteger);
      if (value && node.operator.kind === '-') return { ...value, mantissa: -value.mantissa };
      return value;
    }
  }

  function floatOperand(expr, locals, fn, typedContext = true) {
    const node = floatAtom(expr);
    if (node && visibleNative(node, locals, fn)?.result === 'float32') return lowerCall(node, 'float32', locals, fn);
    const binding = floatBinding(node, locals, fn);
    if (binding) return bindingOperand(binding);
    if (node?.kind === 'subscript' && visibleArray(node, locals, fn)?.type.value === 'float32') return readArrayOperand(node, locals, fn);
    const conversion = floatConversion(node, locals, fn);
    if (conversion && node.args.length !== 1) fail('Expected one literal in float32(...).', node);
    const literal = conversion ? exactFloatLiteral(floatAtom(node.args[0]), true)
      : typedContext ? exactFloatLiteral(node, true) : undefined;
    if (literal) {
      try {
        return { immediate: encodeGoFloat32Constant(literal.mantissa, literal.radix, literal.exponent) };
      } catch (error) {
        if (!(error instanceof RangeError)) throw error;
        fail(error.message, node);
      }
    }
    fail('Expected a float32 value; use float32(literal) for an explicit conversion. Runtime conversions and float operators are not supported yet.', node ?? expr);
  }

  function lowerCall(node, kind, locals, fn) {
    const spec = visibleNative(node, locals, fn);
    if (!spec) return lowerHelperCall(node, kind, locals, fn);
    if (spec.result !== kind) fail(node.name + ' returns ' + spec.result + ', not ' + kind + '.', node);
    if (node.args.length !== spec.arguments) fail('Expected ' + spec.arguments + ' argument(s) for ' + node.name + '.', node);
    if (++callCount > limits.calls) fail('At most 32 calls are supported.', node);
    const instructions = [];
    if (spec.adapter === 'cvar-handle-test') {
      emitInteger(instructions, cvarHandleOperand(node.args[0], locals, fn));
      instructions.push(op.NOT, op.NOT);
      return { instructions };
    }
    if (spec.stringName) {
      const bytes = checkedCvarName(node.args[0], locals, fn);
      return { instructions: [{ resultNative: spec.name, bytes: cellBytes, nameBytes: bytes }] };
    }
    if (spec.argumentTypes) {
      const slots = [];
      for (const [index, arg] of node.args.entries()) {
        const type = spec.argumentTypes[index];
        const numeric = type === 'int' ? integerLeaf(arg, locals, fn) : null;
        if (type === 'int' && !numeric) fail('Generated native argument ' + (index + 1) + ' must be int.', arg.token ?? node);
        if (type === 'bool') instructions.push({ predicate: lowerPredicate(arg, locals, fn) });
        else if (type === 'cstring-in') {
          // A reviewed native reads this address only during the call. A local
          // holds NUL-terminated, unpacked Pawn cells, never a JS/Go pointer.
          const local = localString(arg, locals);
          const value = textAtom(arg);
          if (local) {
            local.read = true;
            instructions.push(op.ADDR_PRI, local.frame);
          } else if (visibleHelper(value, locals, fn)?.result.value === 'string') {
            const temporary = fn.allocateText(value, true);
            instructions.push(...lowerHelperCall(value, 'string', locals, fn, temporary).instructions,
              op.ADDR_PRI, temporary);
          } else {
            const bytes = checkedString(value, locals, fn);
            instructions.push(op.CONST_PRI, { stringData: bytes });
          }
        } else if (type === 'float32-vector-in') {
          const vector = arrayValue(arg, locals, fn);
          if (!vector || vector.type.value !== 'float32' || vector.cells !== 3 || !(vector.frame < 0)) {
            fail('Argument ' + (index + 1) + ' of ' + node.name + ' requires a named local [3]float32 vector.', arg.token ?? node);
          }
          vector.read = true;
          instructions.push(...arrayAddress(vector, true));
        } else if (type === 'float32-vector-out') {
          const address = floatAtom(arg);
          const target = address?.kind === 'address' && ungroup(address.value);
          const vector = target?.kind === 'identifier' && locals.get(target.value);
          if (vector?.kind !== 'array' || vector.type.value !== 'float32' || vector.cells !== 3 || !(vector.frame < 0)) {
            fail('Argument ' + (index + 1) + ' of ' + node.name + ' requires & followed by a local [3]float32 vector.', address ?? node);
          }
          vector.read = true;
          instructions.push(...arrayAddress(vector, true));
        } else if (type.startsWith('int-array-out:')) {
          const address = floatAtom(arg);
          const target = address?.kind === 'address' && ungroup(address.value);
          const binding = target?.kind === 'identifier' && locals.get(target.value);
          const cells = Number(type.slice('int-array-out:'.length));
          if (binding?.kind !== 'array' || binding.type.value !== 'int' || binding.cells !== cells || binding.frame >= 0) {
            fail('Argument ' + (index + 1) + ' of ' + node.name + ' requires & followed by a local [' + cells + ']int array.', address ?? node);
          }
          binding.read = true;
          instructions.push(...arrayAddress(binding, true));
        } else if (type === 'int-out' || type === 'float32-out') {
          const outType = type === 'int-out' ? 'int' : 'float32';
          const address = floatAtom(arg);
          const target = address?.kind === 'address' && ungroup(address.value);
          const binding = target?.kind === 'identifier' && locals.get(target.value);
          if (binding?.kind !== 'slot' || binding.valueType !== outType || binding.frame >= 0) {
            fail('Argument ' + (index + 1) + ' of ' + node.name + ' requires & followed by a local ' + outType + ' variable.', address ?? node);
          }
          binding.read = true; // Taking an address is a use, not a read of its value.
          instructions.push(op.ADDR_PRI, binding.frame);
        } else if (type === 'cvar-handle') {
          emitInteger(instructions, checkedCvarHandleOperand(arg, locals, fn));
        } else if (type === 'enum-selector') {
          const values = spec.enumSelector?.index === index && spec.enumSelector.values;
          const operand = integerOperand(integerLeaf(arg, locals, fn), locals, fn, 'Use an integer enum selector.');
          if (!values || !values.includes(operand.immediate)) {
            fail('Argument ' + (index + 1) + ' of ' + node.name + ' must be a constant enum selector: ' + (values ?? []).join(', ') + '.', arg.token ?? node);
          }
          emitInteger(instructions, operand);
        } else if (type === 'float32') emitInteger(instructions, floatOperand(arg, locals, fn));
        else emitInteger(instructions, integerOperand(numeric, locals, fn, 'Generated native argument must be int.'));
        if (node.args.length === 1) instructions.push(op.PUSH_PRI);
        else {
          const slot = fn.allocateSlot();
          instructions.push(op.STOR_S_PRI, slot);
          slots.push(slot);
        }
      }
      for (const slot of slots.reverse()) instructions.push(op.PUSH_S, slot);
      instructions.push({ resultNative: spec.name, bytes: node.args.length * cellBytes });
      // Pawn natives can return a nonzero mask; Go bool values must be 0 or 1.
      if (kind === 'bool') instructions.push(op.NOT, op.NOT);
      return { instructions };
    }
    // A native slot argument is passed by value rather than the address used
    // for a variadic %d.
    for (const arg of node.args) {
      const numeric = integerLeaf(arg, locals, fn);
      if (!numeric) fail(node.name + ' expects an integer slot.', node);
      emitInteger(instructions, integerOperand(numeric, locals, fn, node.name + ' expects an integer slot.'));
      instructions.push(op.PUSH_PRI);
    }
    const defaults = spec.defaultCells ?? [];
    for (const cell of defaults) instructions.push(op.PUSH_C, cell);
    instructions.push({ resultNative: spec.name, bytes: (node.args.length + defaults.length) * cellBytes });
    if (kind === 'bool') instructions.push(op.NOT, op.NOT);
    return { instructions };
  }

  function paddedText(text, token) {
    if (text.length > runtimeTextBytes) fail('Local strings may hold at most 63 bytes.', token);
    return [...text, ...Array(runtimeTextCells - text.length).fill(0), text.length];
  }

  function lowerHelperCall(node, kind, locals, fn, destination) {
    const helper = visibleHelper(node, locals, fn);
    if (!helper || helper.result.value !== kind) {
      fail('Expected a visible Go Lab helper function returning ' + kind + '.', node);
    }
    const count = helper.paramTypes.length;
    if (node.args.length !== count) fail('Expected ' + count + ' argument(s) for ' + helper.name + '.', node);
    if (++callCount > limits.calls) fail('At most 32 calls are supported.', node);
    const instructions = [];
    const argumentSlots = [];
    // Preserve lexical evaluation, then satisfy Pawn's reversed push order.
    for (let i = 0; i < count; i++) {
      const expr = node.args[i];
      const type = helper.paramTypes[i].value;
      if (type === 'bool') instructions.push({ predicate: lowerPredicate(expr, locals, fn) });
      else if (type === 'string') {
        const source = localString(expr, locals);
        if (source) {
          source.read = true;
          instructions.push(op.ADDR_PRI, source.frame);
        } else {
          const value = textAtom(expr);
          if (visibleHelper(value, locals, fn)?.result.value === 'string') {
            const temporary = fn.allocateText(value, true);
            instructions.push(...lowerHelperCall(value, 'string', locals, fn, temporary).instructions,
              op.ADDR_PRI, temporary);
          } else {
            const text = paddedText(checkedString(value, locals, fn), value);
            instructions.push(op.CONST_PRI, { stringData: text });
          }
        }
      } else {
        const numeric = integerLeaf(expr, locals, fn);
        if (!numeric) fail('Helper int arguments must be integers.', node);
        emitInteger(instructions, integerOperand(numeric, locals, fn, 'Helper int arguments must be integers.'));
      }
      if (count === 1 && destination === undefined) instructions.push(op.PUSH_PRI);
      else {
        const slot = fn.allocateSlot();
        instructions.push(op.STOR_S_PRI, slot);
        argumentSlots.push(slot);
      }
    }
    if (destination !== undefined) instructions.push(op.ADDR_PRI, destination, op.PUSH_PRI);
    for (const slot of argumentSlots.reverse()) instructions.push(op.PUSH_S, slot);
    // The string result pointer is the last ABI parameter, so it must be
    // pushed first. A single argument needs a spill when there is a result.
    instructions.push(op.PUSH_C, (count + Number(destination !== undefined)) * cellBytes, op.CALL, { helper: helper.name });
    fn.edges?.add(helper);
    return { instructions };
  }

  function conditionSource(node) {
    return node.token ?? node.operator ?? (node.kind === 'not' ? conditionSource(node.operand) :
      node.first ? conditionSource(node.first) : node);
  }

  function ungroup(node) {
    while (node.kind === 'group') node = node.value;
    return node;
  }

  function boolSlot(value, locals, fn) {
    value = ungroup(value);
    const binding = value.kind === 'identifier' ? variableBinding(value.value, locals, fn) : undefined;
    return binding?.valueType === 'bool' ? binding : undefined;
  }

  function boolConstant(node, locals, fn) {
    node = ungroup(node);
    if (node.kind !== 'identifier' || fn.parameter?.value === node.value) return undefined;
    if (locals.has(node.value)) {
      const binding = locals.get(node.value);
      return binding.kind === 'bool' ? binding : undefined;
    }
    const binding = values.get(node.value);
    return binding?.kind === 'bool' ? binding : undefined;
  }

  function integerLeaf(expr, locals, fn) {
    if (expr.kind === 'test' && !boolSlot(expr.value, locals, fn) && !boolConstant(expr.value, locals, fn)
      && visibleHelper(ungroup(expr.value), locals, fn)?.result.value !== 'bool'
      && visibleNative(ungroup(expr.value), locals, fn)?.result !== 'bool'
      && visibleArray(ungroup(expr.value), locals, fn)?.type.value !== 'bool') return expr.value;
    if (expr.kind === 'boolean' && !boolSlot(expr.token, locals, fn) && !boolConstant(expr.token, locals, fn)) {
      const name = expr.token.value;
      if (locals.has(name) || definitions.has(name) || globals.has(name) || fn.parameter?.value === name) return expr.token;
    }
    return undefined;
  }

  function lowerPredicate(condition, locals, fn) {
    switch (condition.kind) {
      case 'compare': {
        const { left, operator, right } = condition;
        if (inferredString(left, locals, fn) || inferredString(right, locals, fn)) {
          const leftLocal = localString(left, locals);
          const rightLocal = localString(right, locals);
          if (!leftLocal && !rightLocal) {
            const result = evaluate(condition, locals, fn);
            return { immediate: Number(result.value) };
          }
          if (leftLocal) leftLocal.read = true;
          if (rightLocal) rightLocal.read = true;
          const args = [
            leftLocal ? { frameAddress: leftLocal.frame } : checkedString(textAtom(left), locals, fn),
            rightLocal ? { frameAddress: rightLocal.frame } : checkedString(textAtom(right), locals, fn),
          ];
          if (leftLocal && leftLocal === rightLocal) {
            return { immediate: Number(['==', '<=', '>='].includes(operator.kind)) };
          }
          if (++callCount > limits.calls) fail('At most 32 calls are supported.', operator);
          return { instructions: [{ resultNative: 'strcmp', bytes: 3 * cellBytes, stringArguments: args },
            op.CONST_ALT, 0, compareOpcode[operator.kind]] };
        }
        const arrayLeft = arrayValue(left, locals, fn);
        const arrayRight = arrayValue(right, locals, fn);
        if (arrayLeft || arrayRight) {
          if (!['==', '!='].includes(operator.kind)) fail('Fixed arrays can only be compared with == or !=.', operator);
          if (!sameArrayType(arrayLeft, arrayRight)) fail('Compared arrays must have the same size and element type.', operator);
          if (arrayLeft.type.value === 'float32') fail('Equality for float32 arrays is not supported.', operator);
          if ('frame' in arrayLeft) arrayLeft.read = true;
          if ('frame' in arrayRight) arrayRight.read = true;
          if (arrayLeft === arrayRight) return { immediate: Number(operator.kind === '==') };
          return { arrayCells: arrayLeft.cells, instructions: [
            ...arrayAddress(arrayLeft, true), ...arrayAddress(arrayRight, false),
            op.CMPS, arrayLeft.cells * cellBytes, op.NOT,
            ...(operator.kind === '!=' ? [op.NOT] : []),
          ] };
        }
        const a = integerLeaf(left, locals, fn);
        const b = integerLeaf(right, locals, fn);
        if (a && b) return comparisonOperand(a, b, operator, locals, fn);
        if (a || b) fail('Cannot compare bool with a non-bool value.', operator);
        if (operator.kind !== '==' && operator.kind !== '!=') fail('Use == or != to compare bool values.', operator);
        return { logical: 'equals', opcode: compareOpcode[operator.kind], terms: [
          lowerPredicate(left, locals, fn), lowerPredicate(right, locals, fn),
        ] };
      }
      case 'boolean': {
        const { token } = condition;
        const binding = boolSlot(token, locals, fn);
        if (binding) {
          return bindingOperand(binding);
        }
        const constant = boolConstant(token, locals, fn);
        if (constant) return { immediate: constant.value ? 1 : 0 };
        if (locals.has(token.value) || definitions.has(token.value) || globals.has(token.value) || helpers.has(token.value) || fn.parameter?.value === token.value) {
          fail('This condition name shadows the predeclared boolean.', token);
        }
        return { immediate: token.value === 'true' ? 1 : 0 };
      }
      case 'test': {
        const node = ungroup(condition.value);
        if (visibleArray(node, locals, fn)?.type.value === 'bool') return readArrayOperand(node, locals, fn);
        if (visibleNative(node, locals, fn)?.result === 'bool' || visibleHelper(node, locals, fn)?.result.value === 'bool') return lowerCall(node, 'bool', locals, fn);
        const constant = boolConstant(node, locals, fn);
        if (constant) return { immediate: constant.value ? 1 : 0 };
        const binding = boolSlot(node, locals, fn);
        if (!binding) fail('Use a bool variable, a named bool constant, a boolean literal or an integer comparison as the condition.', condition.token);
        return bindingOperand(binding);
      }
      case 'not':
        return { logical: 'not', operand: lowerPredicate(condition.operand, locals, fn) };
      default:
        return { logical: condition.kind, terms: [condition.first, ...condition.rest].map(term => lowerPredicate(term, locals, fn)) };
    }
  }

  for (const { token } of definitions.values()) evaluate(token);
  for (const { token, expr, type, ordinal } of blankPackageConstants) {
    bindConstant(evaluate(expr, undefined, undefined, ordinal), type, token);
  }
  const dataInitializers = [];
  for (const global of globals.values()) {
    global.address = dataInitializers.length * cellBytes;
    if (global.kind === 'array') {
      if (definitions.has(global.type.value)) fail('The package array element type is shadowed by a constant.', global.type);
      packageArrayCells(global);
      const initialized = Array(global.cells).fill(0);
      for (const { index, value } of checkedArrayEntries(global.literal, global.cells, global.type)) {
        const v = evaluate(value);
        if (v.kind !== global.type.value) fail('Array literal value does not match type ' + global.type.value + '.', conditionSource(value));
        initialized[index] = Number(v.kind === 'int' ? checkInt(v.value, conditionSource(value)) : v.value);
      }
      dataInitializers.push(...initialized);
      continue;
    }

    const value = global.expr ? evaluate(global.expr) : undefined;
    const type = global.type?.value ?? value.kind;
    if (global.type && definitions.has(type)) fail('The package variable type is shadowed by a constant.', global.type);
    if (type !== 'int' && type !== 'bool') fail('Only int and bool package variables are supported.', global.token);
    if (value && value.kind !== type) fail('Package initializer does not match type ' + type + '.', global.token);
    global.valueType = type;
    dataInitializers.push(!value ? 0 : type === 'bool' ? Number(value.value) : Number(checkInt(value.value, global.token)));
  }

  function storeBinding(binding, operand) {
    return binding.kind === 'global' ? { kind: 'store', address: binding.address, operand }
      : { kind: 'store', destination: binding.frame, operand };
  }

  function lowerFunction(fn) {
    if (fn.parameterType && definitions.has('int')) fail('"int" names a constant here, not the predeclared type.', fn.parameterType);
    let frameSize = 0;
    fn.allocateSlot = () => -(frameSize += cellBytes);
    fn.edges ??= new Set();
    let localArrayCells = 0;
    let runtimeTextBuffers = 0;
    const allocateText = (token, storeLength) => {
      if (++runtimeTextBuffers > maxRuntimeTextBuffers) fail('At most 8 runtime text buffers per function are supported.', token);
      frameSize += storeLength ? runtimeTextValueBytes : runtimeTextLengthOffset;
      return -frameSize;
    };
    fn.allocateText = allocateText;
    const parameters = new Map(fn.params);
    const prologue = [];
    for (const [name, argument] of parameters) {
      if (argument.valueType !== 'string') continue;
      const frame = allocateText(fn.token, true);
      if (argument.borrowedCString) {
        // AMXX FP_STRING owns exactly the source's cells including NUL.
        // Never MOVS the whole frame from this borrowed temporary.
        prologue.push({ kind: 'array-zero', frame, cells: runtimeTextCells });
        prologue.push({ kind: 'call', name: 'copy', args: [{ frameAddress: frame }, runtimeTextBytes, { frame: argument.frame }],
          resultFrame: frame + runtimeTextLengthOffset });
      } else {
        // Go copies the parameter value. Copy this target's owned string
        // storage so assignment in the helper can't change the caller.
        prologue.push({ kind: 'text-param', pointer: argument.frame, frame });
      }
      parameters.set(name, { kind: 'string-slot', valueType: 'string', frame });
    }
    const hiddenResult = fn.result?.value === 'string'
      ? firstPawnParameter + fn.paramTypes.length * cellBytes : undefined;
    const returnText = hiddenResult !== undefined ? allocateText(fn.result, true) : undefined;
    function lowerBlock(body, parent = new Map(), withinLoop = false, breakable = withinLoop) {
      const locals = new Map(parent);
      const ownedSlots = [];
      const actions = [];
      const materialize = operand => {
        frameSize += cellBytes;
        actions.push({ kind: 'store', destination: -frameSize, operand });
        return { frameAddress: -frameSize };
      };
      const readTextNative = (value, spec, frameAddress, storeLength) => {
        if (fn.result) fail('Call AMX Mod X text getters from callbacks, not private helpers.', value);
        if (value.args.length !== spec.arguments) fail('Expected ' + spec.arguments + ' argument(s) for ' + value.name + '.', value);
        if (++callCount > limits.calls) fail('At most 32 calls are supported.', value);
        const args = [];
        if (spec.adapter !== 'cstring-out' && spec.adapter !== 'cvar-handle-text') throw new Error('Unsupported runtime text adapter: ' + spec.name);
        for (const [i, expression] of value.args.entries()) {
          if (spec.argumentTypes[i] === 'cvar-handle') {
            args.push({ frame: materialize(checkedCvarHandleOperand(expression, locals, fn)).frameAddress });
            continue;
          }
          if (spec.argumentTypes[i] === 'cstring-in') {
            args.push(readTextArgument(expression));
            continue;
          }
          const index = integerLeaf(expression, locals, fn);
          if (!index) fail(value.name + ' expects an integer slot.', value);
          const slot = integerOperand(index, locals, fn, value.name + ' expects an integer slot.');
          args.push('immediate' in slot ? slot.immediate : 'frame' in slot ? { frame: slot.frame }
            : { frame: materialize(slot).frameAddress });
        }
        // In a = Getter(a), read the old value before writing the new one.
        const aliasesInput = args.some(arg => arg?.frameAddress === frameAddress);
        const output = aliasesInput ? allocateText(value, true) : frameAddress;
        args.push({ frameAddress: output }, runtimeTextBytes);
        // Ensure every cell can be copied safely, not just the native result.
        actions.push({ kind: 'array-zero', frame: output, cells: runtimeTextCells });
        actions.push({ kind: 'call', name: spec.name, args, resultFrame: storeLength ? output + runtimeTextLengthOffset : undefined });
        if (aliasesInput) actions.push({ kind: 'text-copy', sourceFrame: output, destination: frameAddress });
      };
      const readTextArgument = expression => {
        const value = ungroup(expression);
        const local = localString(value, locals);
        if (local) {
          local.read = true;
          return { frameAddress: local.frame };
        }
        if (value.kind === 'string-slice' || visibleHelper(value, locals, fn)?.result.value === 'string') {
          const frameAddress = allocateText(value, true);
          storeText(frameAddress, value, value);
          return { frameAddress };
        }
        const spec = visibleNative(value, locals, fn);
        if (spec?.result !== 'string') return checkedString(expression, locals, fn);
        const frameAddress = allocateText(value, false);
        readTextNative(value, spec, frameAddress, false);
        return { frameAddress };
      };
      const stringTerms = expr => {
        const term = textAtom(expr);
        if (term?.kind === 'sequence' && term.rest.every(({ operator }) => operator.kind === '+')) {
          return [term.first, ...term.rest.map(({ right }) => right)].flatMap(stringTerms);
        }
        return [term];
      };
      const concatText = (destination, terms, token) => {
        const scratch = allocateText(token, true);
        const sources = terms.map(term => {
          const slot = localString(term, locals);
          if (slot) {
            slot.read = true;
            return { frameAddress: slot.frame };
          }
          const spec = visibleNative(term, locals, fn);
          if (spec?.result === 'string') {
            const frameAddress = allocateText(term, true);
            readTextNative(term, spec, frameAddress, true);
            return { frameAddress };
          }
          const text = checkedString(term, locals, fn);
          if (text.length > runtimeTextBytes) fail('Local strings may hold at most 63 bytes.', term);
          return { text };
        });
        callCount += sources.length;
        if (callCount > limits.calls) fail('At most 32 calls are supported.', token);
        actions.push({ kind: 'text-concat', destination, scratch, sources });
      };
      const storeText = (destination, expr, token) => {
        const value = textAtom(expr);
        if (value?.kind === 'string-slice') {
          const source = localString({ kind: 'identifier', value: value.name }, locals);
          if (!source) fail('Slice a named local string in this target.', value);
          source.read = true;
          const readBound = (bound, defaultOperand) => {
            if (!bound) return defaultOperand;
            const operand = integerOperand(bound, locals, fn, 'A slice bound must be an integer.');
            if ('immediate' in operand && (operand.immediate < 0 || operand.immediate > runtimeTextBytes)) {
              fail('Constant slice bound is outside the runtime string capacity.', bound);
            }
            return operand;
          };
          const low = readBound(value.low, { immediate: 0 });
          const high = readBound(value.high, { frame: source.frame + runtimeTextLengthOffset });
          if ('immediate' in low && 'immediate' in high && low.immediate > high.immediate) {
            fail('The low slice bound cannot exceed the high bound.', value);
          }
          actions.push({ kind: 'text-slice', source: source.frame, destination, low, high,
            scratch: allocateText(value, true), from: fn.allocateSlot(), to: fn.allocateSlot(), cursor: fn.allocateSlot() });
          return;
        }
        if (value?.kind === 'sequence') {
          const terms = stringTerms(value);
          if (terms.length > 1 && terms.some(term => localString(term, locals) || visibleNative(term, locals, fn)?.result === 'string')) {
            concatText(destination, terms, token);
            return;
          }
        }
        if (value && visibleHelper(value, locals, fn)?.result.value === 'string') {
          actions.push({ kind: 'discard-result', operand: lowerHelperCall(value, 'string', locals, fn, destination) });
          return;
        }
        const spec = value && visibleNative(value, locals, fn);
        if (spec?.result === 'string') {
          readTextNative(value, spec, destination, true);
          return;
        }
        const source = localString(value, locals);
        if (source) {
          source.read = true;
          if (source.frame !== destination) actions.push({ kind: 'text-copy', sourceFrame: source.frame, destination });
          return;
        }
        const text = value ? checkedString(value, locals, fn) : [];
        actions.push({ kind: 'text-copy', sourceBytes: paddedText(text, value ?? token), destination });
      };
      for (const { kind, name, args, expr, type, token, condition, yes, no, body: nested, post, bound, index, element, operator, value, tag, cases, fallback, assetType, indexed, length, literal, ordinal, targets, values, newNames } of body) {
        if (kind === 'scope') {
          actions.push(...lowerBlock(nested, locals, withinLoop, breakable));
          continue;
        }
        if (kind === 'break' || kind === 'continue') {
          if (kind === 'continue' && !withinLoop) fail('Use continue only inside a range loop or for loop.', token);
          if (kind === 'break' && !breakable) fail('Use break only inside a range loop, for loop or integer switch.', token);
          actions.push({ kind });
          continue;
        }
        if (kind === 'for') {
          const predicate = condition ? lowerPredicate(condition, locals, fn) : undefined;
          const counter = fn.allocateSlot();
          actions.push({ kind: 'for', token, predicate, counter, count: limits.forIterations,
            body: lowerBlock(nested, locals, true), post: lowerBlock(post, locals) });
          continue;
        }
        if (kind === 'range') {
          const ranged = ungroup(bound);
          const array = ranged.kind === 'identifier' ? visibleArray({ kind: 'subscript', name: ranged.value }, locals, fn) : undefined;
          if (!array && element) fail('Only fixed array range supports two iteration variables.', element);
          if (array && 'frame' in array) array.read = true;
          const operand = array ? { immediate: array.cells } : integerOperand(bound, locals, fn, 'Range requires an int bound or named fixed array.');
          const runtime = 'immediate' in operand ? undefined : operand;
          const count = runtime ? limits.rangeIterations : Math.max(0, operand.immediate);
          if (count > limits.rangeIterations) fail('Integer range permits at most 64 iterations.', bound);
          const counter = fn.allocateSlot();
          const boundSlot = runtime ? fn.allocateSlot() : undefined;
          const scope = new Map(locals);
          let indexSlot;
          if (index && index.value !== '_') {
            frameSize += cellBytes;
            indexSlot = { kind: 'slot', frame: -frameSize, token: index, valueType: 'int', read: false };
            scope.set(index.value, indexSlot);
          }
          let copy;
          let elementSlot;
          if (array && element && element.value !== '_') {
            // A two-value range over an array evaluates it by value once.
            // No copy is needed when the second value is absent or blank.
            localArrayCells += array.cells;
            if (localArrayCells > limits.localArrayCells) fail('At most 128 local array cells per function are supported, including range snapshots.', token);
            frameSize += array.cells * cellBytes;
            copy = { source: arrayAddress(array, true), frame: -frameSize, bytes: array.cells * cellBytes };
            elementSlot = { kind: 'slot', frame: fn.allocateSlot(), token: element, valueType: array.type.value, read: false };
            scope.set(element.value, elementSlot);
          }
          const steps = lowerBlock(nested, scope, true);
          for (const slot of [indexSlot, elementSlot]) {
            if (slot && !slot.read) fail('Loop variable "' + slot.token.value + '" is declared but not read.', slot.token);
          }
          actions.push({ kind: 'range', token, count, runtime, boundSlot, counter, index: indexSlot?.frame, element: elementSlot?.frame, copy, body: steps });
          continue;
        }
        if (kind === 'switch') {
          const operand = tag ? integerOperand(tag, locals, fn, 'Switch expression must be an integer.') : undefined;
          let slot;
          if (operand) {
            frameSize += cellBytes;
            slot = -frameSize;
          }
          const seen = new Set();
          const branches = cases.map(clause => ({
            values: clause.values.map(expr => {
              if (!tag) return lowerPredicate(expr, locals, fn);
              const value = evaluate(expr, locals, fn);
              if (value.kind !== 'int') fail('Case values must be constant integers.', expr);
              const cell = Number(checkInt(value.value, expr));
              if (seen.has(cell)) fail('Duplicate integer case value.', expr);
              seen.add(cell);
              return cell;
            }),
            body: lowerBlock(clause.body, locals, withinLoop, true),
          }));
          actions.push({ kind: 'switch', slot, operand, cases: branches, fallback: fallback && lowerBlock(fallback, locals, withinLoop, true) });
          continue;
        }
        if (kind === 'return') {
          let operand;
          if (returnText !== undefined) {
            storeText(returnText, expr, token);
            actions.push({ kind: 'return', sourceFrame: returnText, hiddenResult });
            continue;
          }
          if (expr && fn.result.value === 'bool') operand = lowerPredicate(expr, locals, fn);
          else if (expr) {
            const numeric = integerLeaf(expr, locals, fn);
            if (!numeric) fail('This helper must return an integer.', token);
            operand = integerOperand(numeric, locals, fn, 'This helper must return an integer.');
          }
          actions.push({ kind: 'return', operand });
          continue;
        }
        if (kind === 'if') {
          const predicate = lowerPredicate(condition, locals, fn);
          actions.push({ kind: 'branch', predicate, yes: lowerBlock(yes, locals, withinLoop, breakable), no: lowerBlock(no, locals, withinLoop, breakable) });
          continue;
        }
        if (kind === 'local-array') {
          if (locals.has(type.value) || definitions.has(type.value) || fn.parameter?.value === type.value) {
            fail('The local array element type is shadowed.', type);
          }
          const cells = sizedArrayLength(length, literal, locals, fn);
          localArrayCells += cells;
          if (localArrayCells > limits.localArrayCells) fail('At most 128 local array cells per function are supported.', token);
          const frame = -(frameSize += cells * cellBytes);
          const array = { kind: 'array', type, cells, frame, token, read: false };
          actions.push({ kind: 'array-zero', frame, cells });
          // The name is not in scope within its own literal. Values execute in
          // source order even when their constant keys are out of order.
          for (const { index, value } of checkedArrayEntries(literal, cells, type, locals, fn)) {
            const numeric = integerLeaf(value, locals, fn);
            if (type.value === 'int' && !numeric) fail('An int array accepts only integer elements.', conditionSource(value));
            const operand = type.value === 'bool' ? lowerPredicate(value, locals, fn)
              : type.value === 'float32' ? floatOperand(value, locals, fn) : integerOperand(numeric, locals, fn, 'An int array accepts only integer elements.');
            actions.push({ kind: 'store', destination: frame + index * cellBytes, operand });
          }
          locals.set(name, array);
          ownedSlots.push(array);
          continue;
        }
        if (kind === 'array-set') {
          const address = subscriptAddress(indexed, locals, fn, true);
          const array = visibleArray(indexed, locals, fn);
          const numeric = integerLeaf(expr, locals, fn);
          if (array.type.value === 'int' && !numeric) fail('An int array accepts only integer elements.', expr.token ?? indexed);
          const operand = array.type.value === 'bool' ? lowerPredicate(expr, locals, fn)
            : array.type.value === 'float32' ? floatOperand(expr, locals, fn) : integerOperand(numeric, locals, fn, 'An int array accepts only integer elements.');
          actions.push('immediate' in address ? { kind: 'store', address: address.immediate, operand }
            : 'frame' in address ? { kind: 'store', destination: address.frame, operand } : { kind: 'array-set', ...address, operand });
          continue;
        }
        if (kind === 'const') {
          // Evaluate first: a local name's scope begins after its ConstSpec.
          const value = bindConstant(evaluate(expr, locals, fn, ordinal), type, token, locals, fn);
          if (name !== '_') locals.set(name, value);
          continue;
        }
        if (kind === 'mutate') {
          const local = variableBinding(name, locals, fn);
          if (local?.kind === 'string-slot' && operator.kind === '+=') {
            concatText(local.frame, [{ kind: 'identifier', value: name, start: token.start }, ...stringTerms(value)], token);
            continue;
          }
          if (!['slot', 'parameter', 'global'].includes(local?.kind) || local.valueType !== 'int') {
            fail('Mutation requires a previously declared int variable.', token);
          }
          // Keep the entire RHS grouped and evaluate it only once. The
          // implicit target load is not an explicit use of the variable.
          const instructions = local.kind === 'global' ? [op.LOAD_PRI, local.address] : [op.LOAD_S_PRI, local.frame];
          const kind = operator.kind === '++' ? '+' : operator.kind === '--' ? '-' : operator.kind.slice(0, -1);
          if (kind === '<<' || kind === '>>') emitShift(instructions, kind, value, locals, fn);
          else emitBinary(instructions, { ...operator, kind }, value, locals, fn, 'Mutation requires an integer operand.');
          actions.push(storeBinding(local, { instructions }));
          continue;
        }
        if (kind === 'parallel-assign') {
          // Evaluate all expressions against the original variables, in order.
          // Then commit writes left to right, even for repeated destinations.
          const writes = [];
          const declared = [];
          for (let i = 0; i < targets.length; i++) {
            const target = targets[i];
            const rhs = values[i];
            const isNew = newNames.has(target.value);
            const binding = target.value === '_' || isNew ? undefined : variableBinding(target.value, locals, fn);
            if (inferredString(rhs, locals, fn) || binding?.kind === 'string-slot' || inferredFloat(rhs, locals, fn) || binding?.valueType === 'float32' || inferredCvarHandle(rhs, locals, fn) || binding?.valueType === 'cvar-handle') {
              fail('Parallel assignment supports only int and bool expressions.', target);
          }
          if (target.value !== '_' && !isNew && !['slot', 'parameter', 'global'].includes(binding?.kind)) {
              fail('Parallel assignment requires a previously declared scalar variable.', target);
            }
            const numeric = integerLeaf(rhs, locals, fn);
            const valueType = binding?.valueType ?? (numeric ? 'int' : 'bool');
            if (valueType === 'int' && !numeric) fail('Cannot assign a boolean value to an int variable.', target);
            const operand = valueType === 'bool' ? lowerPredicate(rhs, locals, fn)
              : integerOperand(numeric, locals, fn, 'Parallel assignment supports only int and bool expressions.');
            const frame = fn.allocateSlot();
            actions.push({ kind: 'store', destination: frame, operand });
            if (binding) writes.push(storeBinding(binding, { frame }));
            if (isNew) declared.push([target.value, { kind: 'slot', frame, token: target, valueType, read: false }]);
          }
          for (const [name, slot] of declared) { locals.set(name, slot); ownedSlots.push(slot); }
          actions.push(...writes);
          continue;
        }
        if (kind === 'var' || kind === 'assign') {
          const sourceArray = arrayValue(expr, locals, fn);
          let targetArray = kind === 'assign' ? namedArray(name, locals, fn) : undefined;
          if (sourceArray || targetArray) {
            if (kind === 'var' && sourceArray && !type) {
              localArrayCells += sourceArray.cells;
              if (localArrayCells > limits.localArrayCells) fail('At most 128 local array cells per function are supported.', token);
              frameSize += sourceArray.cells * cellBytes;
              targetArray = { kind: 'array', type: sourceArray.type, cells: sourceArray.cells, frame: -frameSize, token, read: false };
              locals.set(name, targetArray);
              ownedSlots.push(targetArray);
            }
            if (!sameArrayType(targetArray, sourceArray)) fail('Array assignment requires matching named fixed arrays.', token);
            if ('frame' in sourceArray) sourceArray.read = true;
            if (sourceArray !== targetArray) actions.push({ kind: 'array-copy', source: sourceArray, sourceCode: arrayAddress(sourceArray, true),
              targetCode: arrayAddress(targetArray, false), bytes: sourceArray.cells * cellBytes });
            continue;
          }
          let local = variableBinding(name, locals, fn);
          const stringSource = inferredString(expr, locals, fn);
          if (kind === 'var' && (type?.value === 'string' || !type && stringSource)) {
            if (type && (locals.has('string') || definitions.has('string') || helpers.has('string') || fn.parameter?.value === 'string')) {
              fail('"string" names a declaration here, not the predeclared type.', type);
            }
            const frame = allocateText(token, true);
            storeText(frame, expr, token);
            const binding = { kind: 'string-slot', valueType: 'string', frame, token, read: false };
            locals.set(name, binding);
            ownedSlots.push(binding);
            continue;
          }
          if (kind === 'assign' && local?.kind === 'string-slot') {
            storeText(local.frame, expr, token);
            continue;
          }
          if (stringSource) fail('Cannot assign a string value to a non-string variable.', token);
          if (kind === 'assign') {
            if (!['slot', 'parameter', 'global'].includes(local?.kind)) fail('Only previously declared variables may be assigned.', token);
          }
          if (type && (locals.has(type.value) || definitions.has(type.value) || helpers.has(type.value) || fn.parameter?.value === type.value)) {
            fail('"' + type.value + '" names a declaration here, not the predeclared type.', type);
          }
          const existingType = local?.valueType ?? 'int';
          const floatSource = inferredFloat(expr, locals, fn);
          const cvarHandleSource = inferredCvarHandle(expr, locals, fn);
          if (kind === 'var' && !type && exactFloatLiteral(floatAtom(expr), false)) {
            fail('An untyped float literal defaults to float64, which this target does not support. Use var name float32 or float32(literal).', token);
          }
          const numericExpr = expr && !floatSource && !cvarHandleSource ? integerLeaf(expr, locals, fn) : undefined;
          const valueType = kind === 'assign' ? existingType : type?.value ?? (floatSource ? 'float32' : cvarHandleSource ? 'cvar-handle' : numericExpr ? 'int' : 'bool');
          if (cvarHandleSource && valueType !== 'cvar-handle') fail('Cannot assign an opaque ConVar handle to ' + valueType + '.', token);
          if (floatSource && valueType !== 'float32') fail('Cannot assign float32 to ' + valueType + '.', token);
          let operand = { immediate: 0 };
          if (expr) {
            if (valueType === 'bool') operand = lowerPredicate(expr, locals, fn);
            else if (valueType === 'float32') operand = floatOperand(expr, locals, fn);
            else if (valueType === 'cvar-handle') operand = cvarHandleOperand(expr, locals, fn);
            else {
              if (!numericExpr) fail('Cannot assign a boolean value to an int variable.', token);
              operand = integerOperand(numericExpr, locals, fn, 'Only int and bool local variables are supported.');
            }
          }
          if (kind === 'var') {
            frameSize += cellBytes;
            local = { kind: 'slot', frame: -frameSize, token, valueType, read: false };
            locals.set(name, local);
            ownedSlots.push(local);
          }
          actions.push(storeBinding(local, operand));
          continue;
        }
        let operands;
        if (assetType) {
          operands = [checkedAssetPath(args[0], assetType, locals, fn)];
        } else if (name === 'set_task') {
          if (!functions.has('TaskTick')) fail('Declare func TaskTick(taskId int) in a plugin that schedules tasks.', token);
          // With no array data, the forward receives just the task ID.
          const repeat = args.length === 3 ? checkedTaskExecutions(args[2], locals, fn) : 0;
          operands = [taskDelayCell(args[0], locals, fn), taskCallback, checkedTaskId(args[1], locals, fn),
            [], 0, repeat ? fixedRepeatTaskFlag : [], repeat];
        } else if (name === 'remove_task') {
          operands = [checkedTaskId(args[0], locals, fn), 0]; // Only this plugin's task.
        } else if (name === 'create_cvar') {
          operands = [checkedCvarName(args[0], locals, fn), cvarIntDefault(args[1], locals, fn), 0, [], 0, 0, 0, 0];
        } else if (name === 'register_plugin') {
          operands = args.map(arg => checkedString(arg, locals, fn));
          operands.push([], []); // Optional URL and description.
        } else if (name === 'client_print') {
          const [recipient, format, ...extra] = args;
          if (locals.has(recipient.value)) fail('The callback player argument is shadowed here.', recipient);
          operands = [{ frame: firstPawnParameter }, printChat, ...printOperands(format, extra, locals, fn, materialize, readTextArgument)];
        } else {
          const [format, ...extra] = args;
          operands = printOperands(format, extra, locals, fn, materialize, readTextArgument);
        }
        actions.push({ kind: 'call', name, args: operands });
      }
      for (const local of ownedSlots) {
        if (!local.read) fail('Local variable "' + local.token.value + '" is declared but not read.', local.token);
      }
      return actions;
    }
    const actions = [...prologue, ...lowerBlock(fn.body, parameters)];
    return { name: fn.name, frameSize, actions, exported: !fn.result };
  }
  const callbacksForEmission = [...functions.values()].map(lowerFunction);
  const helpersForEmission = [...helpers.values()].map(lowerFunction);
  function visit(helper, path) {
    if (path.has(helper)) fail('Recursive helper functions are not supported.', helper.token);
    if (helper.visited) return;
    path.add(helper);
    for (const next of helper.edges) visit(next, path);
    path.delete(helper);
    helper.visited = true;
  }
  for (const helper of helpers.values()) visit(helper, new Set());
  const lowered = [...callbacksForEmission, ...helpersForEmission];
  if ([...helpers.values()].some(fn => fn.result.value === 'string' || fn.paramTypes.some(type => type.value === 'string'))) {
    // Recursion was checked above. Sum the largest possible chain of frames,
    // leaving room for return addresses, arguments, expression pushes and AMX.
    const sizes = new Map(lowered.map(fn => [fn.name, fn.frameSize]));
    const memo = new Map();
    function peak(fn) {
      if (!memo.has(fn)) memo.set(fn, sizes.get(fn.name) + 256
        + Math.max(0, ...[...(fn.edges ?? [])].map(peak)));
      return memo.get(fn);
    }
    for (const fn of [...functions.values(), ...helpers.values()]) {
      if (peak(fn) > amxStackBytes - 512) fail('String helper call chain exceeds the AMX stack budget.', fn.token);
    }
  }
  checkRangeWork(lowered, token => fail('The loop body exceeds the estimated 16,384-cell execution budget.', token));
  return { functions: lowered, dataInitializers };
}

export function parseGoSubset(source) {
  return parseGoProgram(source).functions;
}

function checkRangeWork(functions, fail) {
  function firstRange(actions) {
    for (const action of actions) {
      if (action.kind === 'range' || action.kind === 'for') return action.token;
      if (action.kind === 'switch') {
        for (const body of [...action.cases.map(item => item.body), action.fallback ?? []]) {
          const found = firstRange(body);
          if (found) return found;
        }
      }
      if (action.kind === 'branch') {
        const found = firstRange(action.yes) ?? firstRange(action.no);
        if (found) return found;
      }
    }
  }
  const witness = functions.map(fn => firstRange(fn.actions)).find(Boolean);
  if (!witness) return;
  const byName = new Map(functions.map(fn => [fn.name, fn]));
  const memo = new Map();
  function fnCost(fn) {
    if (!memo.has(fn)) memo.set(fn, 8 + blockCost(fn.actions));
    return memo.get(fn);
  }
  function valueCost(operand) {
    if (!operand) return 2;
    if (operand.logical === 'not') return 1 + valueCost(operand.operand);
    if (operand.logical) return operand.terms.reduce((cost, term) => cost + 2 + valueCost(term), 0);
    if (operand.instructions) {
      return operand.instructions.reduce((cost, cell) => {
        if (typeof cell !== 'object') return cost + 1;
        return cost + (cell.predicate ? valueCost(cell.predicate) : cell.division ? 48 : cell.dynamicShift ? 31 : cell.resultNative ? 9 : cell.stringData ? 1 : 1 + fnCost(byName.get(cell.helper)));
      }, operand.arrayCells ?? 0);
    }
    return 2;
  }
  function blockCost(actions) {
    return actions.reduce((sum, action) => {
      if (action.kind === 'for') return sum + 10 + valueCost(action.predicate)
        + action.count * (12 + valueCost(action.predicate) + blockCost(action.body) + blockCost(action.post));
      if (action.kind === 'range') return sum + 16 + (action.runtime ? 10 + valueCost(action.runtime) : 0) + (action.copy ? action.count + 8 : 0) + action.count * (16 + (action.copy ? 8 : 0) + blockCost(action.body));
      if (action.kind === 'switch') {
        return sum + (action.operand ? 2 + valueCost(action.operand) : 0)
          + action.cases.reduce((cost, clause) => cost + 4 + clause.values.reduce(
            (checks, value) => checks + (action.operand ? 7 : 2 + valueCost(value)), 0), 0)
          + Math.max(blockCost(action.fallback ?? []), ...action.cases.map(clause => blockCost(clause.body)));
      }
      if (action.kind === 'branch') return sum + 4 + valueCost(action.predicate) + Math.max(blockCost(action.yes), blockCost(action.no));
      if (action.kind === 'array-zero') return sum + 5 + action.cells;
      if (['text-copy', 'text-param'].includes(action.kind) || action.hiddenResult !== undefined) return sum + runtimeTextCells + 9;
      if (action.kind === 'text-slice') return sum + 80 + runtimeTextCells * 25 + valueCost(action.low) + valueCost(action.high);
      if (action.kind === 'text-concat') return sum + 2 * runtimeTextCells + 15 + action.sources.length * (runtimeTextCells + 16);
      if (action.kind === 'array-copy') return sum + 6 + action.source.cells;
      if (action.kind === 'array-set') return sum + 8 + action.addressCells.length + valueCost(action.index) + valueCost(action.operand);
      if (action.kind === 'call') return sum + 8 + 4 * action.args.length;
      return sum + 4 + valueCost(action.operand);
    }, 0);
  }
  // Estimate executable Pawn cells, conservatively including both short-circuit
  // operands, loop bookkeeping, and callees. This is not a wall-clock limit.
  if (functions.some(fn => fnCost(fn) > limits.rangeWork)) fail(witness);
}

function endsInReturn(body) {
  const last = body.at(-1);
  if (!last) return false;
  if (last.kind === 'return') return true;
  if (last.kind === 'scope') return endsInReturn(last.body);
  if (last.kind === 'switch') return Boolean(last.fallback) &&
    [last.fallback, ...last.cases.map(clause => clause.body)].every(body => endsInReturn(body) && !breaksSwitch(body));
  if (last.kind !== 'if' && last.kind !== 'branch') return false;
  return endsInReturn(last.yes) && endsInReturn(last.no);
}

function breaksSwitch(body) {
  return body.some(item => item.kind === 'break'
    || item.kind === 'scope' && breaksSwitch(item.body)
    || ['if', 'branch'].includes(item.kind) && (breaksSwitch(item.yes) || breaksSwitch(item.no)));
}

function emitInteger(code, operand, emitPredicate, emitDivision, emitResultNative, emitDynamicShift) {
  if ('frame' in operand) code.push(op.LOAD_S_PRI, operand.frame);
  else if ('address' in operand) code.push(op.LOAD_PRI, operand.address);
  else if ('immediate' in operand) code.push(op.CONST_PRI, operand.immediate);
  else for (const instruction of operand.instructions) {
    if (emitPredicate && typeof instruction === 'object' && instruction.predicate) emitPredicate(instruction.predicate);
    else if (emitDivision && typeof instruction === 'object' && instruction.division) emitDivision(instruction);
    else if (emitResultNative && typeof instruction === 'object' && instruction.resultNative) emitResultNative(instruction);
    else if (emitDynamicShift && typeof instruction === 'object' && instruction.dynamicShift) emitDynamicShift(instruction.dynamicShift);
    else code.push(instruction);
  }
}

function emitImage(functions, dataInitializers) {
  const code = [op.HALT, 0];
  const data = [...dataInitializers];
  const nativeNames = [];
  const strings = new Map();
  const integers = new Map();
  function integerAddress(value) {
    if (integers.has(value)) return integers.get(value);
    const address = data.length * 4;
    data.push(value);
    integers.set(value, address);
    return address;
  }
  function stringAddress(bytes) {
    const key = bytes.join(',');
    if (strings.has(key)) return strings.get(key);
    const address = data.length * 4;
    data.push(...bytes, 0); // Unpacked Pawn string: one byte value per 32-bit cell.
    strings.set(key, address);
    return address;
  }
  function emitReturn(frameSize, operand) {
    if (operand) emitPredicate(operand);
    if (frameSize) code.push(op.STACK, frameSize);
    if (!operand) code.push(op.ZERO_PRI);
    code.push(op.RETN);
  }
  function emitDivision({ division, left, right }) {
    function absolutePri() {
      code.push(op.CONST_ALT, 0, op.JSGEQ, 0);
      const nonNegative = code.length - 1;
      code.push(op.NEG);
      code[nonNegative] = code.length * cellBytes;
    }
    // Pawn signed division rounds down. Work in unsigned magnitudes so even
    // abs(MinInt32) fits, then restore Go's quotient or dividend sign.
    code.push(op.STOR_S_ALT, left, op.STOR_S_PRI, right, op.LOAD_S_PRI, left);
    absolutePri();
    code.push(op.PUSH_PRI, op.LOAD_S_PRI, right);
    absolutePri();
    code.push(op.POP_ALT, op.UDIV_ALT); // A zero divisor raises AMX_ERR_DIVIDE.
    if (division === '%') code.push(op.MOVE_PRI);
    code.push(op.PUSH_PRI, op.LOAD_S_PRI, left);
    if (division === '/') code.push(op.LOAD_S_ALT, right, op.XOR);
    code.push(op.CONST_ALT, 0, op.JSGEQ, 0);
    const nonNegative = code.length - 1;
    code.push(op.POP_PRI, op.NEG, op.JUMP, 0);
    const done = code.length - 1;
    code[nonNegative] = code.length * cellBytes;
    code.push(op.POP_PRI);
    code[done] = code.length * cellBytes;
  }
  function emitDynamicShift(direction) {
    // PRI holds the count and the original value is saved on the stack.
    code.push(op.CONST_ALT, 0, op.JSGEQ, 0);
    const nonNegative = code.length - 1;
    code.push(op.BOUNDS, 0); // Any negative count fails this unsigned check.
    code[nonNegative] = code.length * cellBytes;
    code.push(op.CONST_ALT, 32, op.JSGEQ, 0);
    const saturated = code.length - 1;
    code.push(op.POP_ALT, op.XCHG, direction === '<<' ? op.SHL : op.SSHR, op.JUMP, 0);
    const done = code.length - 1;
    code[saturated] = code.length * cellBytes;
    code.push(op.POP_PRI);
    if (direction === '<<') code.push(op.ZERO_PRI);
    else code.push(op.CONST_ALT, 31, op.SSHR);
    code[done] = code.length * cellBytes;
  }
  let nativeCallSites = 0;
  function emitResultNative({ resultNative, bytes, nameBytes, stringArguments }) {
    if (!nativeNames.includes(resultNative)) nativeNames.push(resultNative);
    nativeCallSites++;
    if (nameBytes) code.push(op.PUSH_C, stringAddress(nameBytes));
    if (stringArguments) {
      // The third strcmp argument is ignorecase=false, followed by both
      // strings in reverse stack order. C strcmp orders unsigned bytes.
      code.push(op.PUSH_C, 0);
      for (const arg of [...stringArguments].reverse()) {
        if (Array.isArray(arg)) code.push(op.PUSH_C, stringAddress(arg));
        else code.push(op.ADDR_PRI, arg.frameAddress, op.PUSH_PRI);
      }
    }
    code.push(op.PUSH_C, bytes, op.SYSREQ_C, nativeNames.indexOf(resultNative),
      op.STACK, bytes + cellBytes);
  }
  function emitPredicate(predicate) {
    if (!predicate.logical) {
      emitInteger(code, predicate, emitPredicate, emitDivision, emitResultNative, emitDynamicShift);
      return;
    }
    if (predicate.logical === 'not') {
      emitPredicate(predicate.operand);
      code.push(op.NOT);
      return;
    }
    if (predicate.logical === 'equals') {
      emitPredicate(predicate.terms[0]);
      code.push(op.PUSH_PRI);
      emitPredicate(predicate.terms[1]);
      code.push(op.POP_ALT, predicate.opcode);
      return;
    }
    const jump = predicate.logical === 'all' ? op.JZER : op.JNZ;
    const pending = [];
    predicate.terms.forEach((term, i) => {
      if (i !== 0) {
        code.push(jump, 0);
        pending.push(code.length - 1);
      }
      emitPredicate(term);
    });
    const target = code.length * cellBytes;
    for (const placeholder of pending) code[placeholder] = target;
  }
  function emitActions(actions, frameSize, loop) {
    for (const action of actions) {
      if (action.kind === 'break' || action.kind === 'continue') {
        code.push(op.JUMP, 0);
        loop[action.kind].push(code.length - 1);
        continue;
      }
      if (action.kind === 'for') {
        const context = { break: [], continue: [] };
        code.push(op.ZERO_PRI, op.STOR_S_PRI, action.counter);
        const test = code.length * cellBytes;
        if (action.predicate) {
          emitPredicate(action.predicate);
          code.push(op.JZER, 0);
          context.break.push(code.length - 1);
        }
        // Test the Go condition first so a loop ending at exactly 64 runs
        // normally, but never start a 65th body on the single server thread.
        code.push(op.LOAD_S_PRI, action.counter, op.BOUNDS, action.count - 1, op.INC_S, action.counter);
        emitActions(action.body, frameSize, context);
        const next = code.length * cellBytes;
        for (const fix of context.continue) code[fix] = next;
        emitActions(action.post, frameSize, context);
        code.push(op.JUMP, test);
        const end = code.length * cellBytes;
        for (const fix of context.break) code[fix] = end;
        continue;
      }
      if (action.kind === 'range') {
        const context = { break: [], continue: [] };
        if (action.runtime) {
          emitPredicate(action.runtime);
          // Negative range bounds perform no iterations. Check the positive
          // case before it can consume more than the static work estimate.
          code.push(op.CONST_ALT, 0, op.JSGEQ, 0, op.ZERO_PRI);
          code[code.length - 2] = code.length * cellBytes;
          code.push(op.BOUNDS, action.count, op.STOR_S_PRI, action.boundSlot);
        }
        if (action.copy) code.push(...action.copy.source, op.ADDR_ALT, action.copy.frame, op.MOVS, action.copy.bytes);
        code.push(op.CONST_PRI, 0, op.STOR_S_PRI, action.counter);
        const test = code.length * cellBytes;
        code.push(op.LOAD_S_PRI, action.counter);
        if (action.runtime) code.push(op.LOAD_S_ALT, action.boundSlot);
        else code.push(op.CONST_ALT, action.count);
        code.push(compareOpcode['<'], op.JZER, 0);
        context.break.push(code.length - 1);
        if (action.index !== undefined) code.push(op.LOAD_S_PRI, action.counter, op.STOR_S_PRI, action.index);
        if (action.copy) code.push(op.LOAD_S_PRI, action.counter, op.ADDR_ALT, action.copy.frame, op.IDXADDR, op.LOAD_I, op.STOR_S_PRI, action.element);
        emitActions(action.body, frameSize, context);
        const next = code.length * cellBytes;
        for (const fix of context.continue) code[fix] = next;
        code.push(op.INC_S, action.counter, op.JUMP, test);
        const end = code.length * cellBytes;
        for (const fix of context.break) code[fix] = end;
        continue;
      }
      if (action.kind === 'switch') {
        if (action.operand) {
          emitPredicate(action.operand);
          code.push(op.STOR_S_PRI, action.slot);
        }
        const context = { break: [], continue: loop?.continue };
        for (const clause of action.cases) {
          const matches = [];
          for (const value of clause.values) {
            if (action.operand) code.push(op.LOAD_S_PRI, action.slot, op.CONST_ALT, value, compareOpcode['==']);
            else emitPredicate(value);
            code.push(op.JNZ, 0);
            matches.push(code.length - 1);
          }
          code.push(op.JUMP, 0);
          const next = code.length - 1;
          for (const target of matches) code[target] = code.length * cellBytes;
          emitActions(clause.body, frameSize, context);
          code.push(op.JUMP, 0);
          context.break.push(code.length - 1);
          code[next] = code.length * cellBytes;
        }
        if (action.fallback) emitActions(action.fallback, frameSize, context);
        for (const target of context.break) code[target] = code.length * cellBytes;
        continue;
      }
      if (action.kind === 'return') {
        if (action.hiddenResult !== undefined) {
          code.push(op.ADDR_PRI, action.sourceFrame, op.LOAD_S_ALT, action.hiddenResult, op.MOVS, runtimeTextValueBytes);
        }
        emitReturn(frameSize, action.operand);
        continue;
      }
      if (action.kind === 'branch') {
        emitPredicate(action.predicate);
        code.push(op.JZER, 0);
        const falseTarget = code.length - 1;
        emitActions(action.yes, frameSize, loop);
        if (action.no.length) {
          code.push(op.JUMP, 0);
          const endTarget = code.length - 1;
          code[falseTarget] = code.length * cellBytes;
          emitActions(action.no, frameSize, loop);
          code[endTarget] = code.length * cellBytes;
        } else {
          code[falseTarget] = code.length * cellBytes;
        }
        continue;
      }
      if (action.kind === 'text-slice') {
        const { source, destination, low, high, scratch, from, to, cursor } = action;
        // Evaluate both bounds once, in source order, before checking either.
        emitPredicate(low);
        code.push(op.STOR_S_PRI, from);
        emitPredicate(high);
        code.push(op.STOR_S_PRI, to, op.BOUNDS, runtimeTextBytes,
          op.LOAD_S_ALT, source + runtimeTextLengthOffset, op.SUB_ALT, op.BOUNDS, runtimeTextBytes,
          op.LOAD_S_PRI, from, op.BOUNDS, runtimeTextBytes, op.LOAD_S_ALT, to, op.SUB_ALT,
          op.BOUNDS, runtimeTextBytes, op.STOR_S_PRI, scratch + runtimeTextLengthOffset,
          op.ZERO_PRI, op.STOR_S_PRI, cursor, op.ADDR_ALT, scratch, op.FILL, runtimeTextLengthOffset);
        const test = code.length * cellBytes;
        code.push(op.LOAD_S_PRI, from, op.LOAD_S_ALT, to, compareOpcode['<'], op.JZER, 0);
        const done = code.length - 1;
        code.push(op.LOAD_S_PRI, from, op.ADDR_ALT, source, op.IDXADDR, op.LOAD_I, op.PUSH_PRI,
          op.LOAD_S_PRI, cursor, op.ADDR_ALT, scratch, op.IDXADDR, op.MOVE_ALT, op.POP_PRI, op.STOR_I,
          op.INC_S, from, op.INC_S, cursor, op.JUMP, test);
        code[done] = code.length * cellBytes;
        code.push(op.ADDR_PRI, scratch, op.ADDR_ALT, destination, op.MOVS, runtimeTextValueBytes);
        continue;
      }
      if (action.kind === 'text-concat') {
        const { destination, scratch, sources } = action;
        code.push(op.ZERO_PRI);
        for (const source of sources) {
          if ('frameAddress' in source) code.push(op.LOAD_S_ALT, source.frameAddress + runtimeTextLengthOffset);
          else code.push(op.CONST_ALT, source.text.length);
          code.push(op.ADD);
        }
        // Reject overflow before building the result or modifying the target.
        code.push(op.BOUNDS, runtimeTextBytes, op.STOR_S_PRI, scratch + runtimeTextLengthOffset,
          op.ZERO_PRI, op.ADDR_ALT, scratch, op.FILL, runtimeTextLengthOffset);
        for (const source of sources) {
          code.push(op.PUSH_C, 0); // AMXX add(..., max=0) takes the full source.
          if ('frameAddress' in source) code.push(op.ADDR_PRI, source.frameAddress, op.PUSH_PRI);
          else code.push(op.PUSH_C, stringAddress(source.text));
          code.push(op.PUSH_C, runtimeTextBytes, op.ADDR_PRI, scratch, op.PUSH_PRI);
          emitResultNative({ resultNative: 'add', bytes: 4 * cellBytes });
        }
        code.push(op.ADDR_PRI, scratch, op.ADDR_ALT, destination, op.MOVS, runtimeTextLengthOffset + cellBytes);
        continue;
      }
      if (action.kind === 'text-param') {
        code.push(op.LOAD_S_PRI, action.pointer, op.ADDR_ALT, action.frame, op.MOVS, runtimeTextValueBytes);
        continue;
      }
      if (action.kind === 'discard-result') {
        emitPredicate(action.operand);
        continue;
      }
      if (action.kind === 'text-copy') {
        if ('sourceFrame' in action) code.push(op.ADDR_PRI, action.sourceFrame);
        else code.push(op.CONST_PRI, stringAddress(action.sourceBytes));
        code.push(op.ADDR_ALT, action.destination, op.MOVS, runtimeTextLengthOffset + cellBytes);
        continue;
      }
      if (action.kind === 'array-copy') {
        code.push(...action.sourceCode, ...action.targetCode, op.MOVS, action.bytes);
        continue;
      }
      if (action.kind === 'array-zero') {
        code.push(op.ZERO_PRI, op.ADDR_ALT, action.frame, op.FILL, action.cells * cellBytes);
        continue;
      }
      if (action.kind === 'array-set') {
        // Evaluate the LHS index before the RHS, but delay the bounds check
        // and store until both expressions have been evaluated.
        emitPredicate(action.index);
        code.push(op.PUSH_PRI);
        emitPredicate(action.operand);
        code.push(op.POP_ALT, op.PUSH_PRI, op.MOVE_PRI, ...action.addressCells,
          op.MOVE_ALT, op.POP_PRI, op.STOR_I);
        continue;
      }
      if (action.kind === 'store') {
        const { destination, address, operand } = action;
        emitPredicate(operand);
        if (address !== undefined) code.push(op.STOR_PRI, address);
        else code.push(op.STOR_S_PRI, destination);
        continue;
      }
      const { name, args } = action;
      // A Pawn variadic numeric argument is passed by reference; the format
      // native dereferences either a DATA cell or a saved callback frame slot.
      const slots = args.map(arg => Array.isArray(arg) ? stringAddress(arg)
        : typeof arg === 'object' && 'dataCell' in arg ? integerAddress(arg.dataCell) : arg);
      for (const arg of slots.reverse()) {
        if (typeof arg === 'number') code.push(op.PUSH_C, arg);
        else if ('frameAddress' in arg) code.push(op.ADDR_PRI, arg.frameAddress, op.PUSH_PRI);
        else code.push(op.PUSH_S, arg.frame);
      }
      emitResultNative({ resultNative: name, bytes: slots.length * cellBytes });
      if (action.resultFrame !== undefined) code.push(op.STOR_S_PRI, action.resultFrame);
    }
  }
  const publicAddresses = new Map();
  const helperAddresses = new Map();
  for (const fn of functions) {
    const addresses = fn.exported ? publicAddresses : helperAddresses;
    addresses.set(fn.name, code.length * cellBytes);
    code.push(op.PROC);
    if (fn.frameSize) code.push(op.STACK, -fn.frameSize);
    emitActions(fn.actions, fn.frameSize);
    // Keep an epilogue at the end even when all paths return: the bytecode
    // verifier still requires every jump target to name an instruction.
    if (!endsInReturn(fn.actions) || fn.actions.at(-1)?.kind !== 'return') emitReturn(fn.frameSize);
  }
  for (let i = 0; i < code.length; i++) {
    if (typeof code[i] === 'object') {
      code[i] = 'stringData' in code[i] ? stringAddress(code[i].stringData) : helperAddresses.get(code[i].helper);
    }
  }

  // Stock amx_FindPublic binary searches a name-sorted table.
  const publicNames = [...publicAddresses.keys()].sort();
  const names = new Map();
  const publics = 56;
  const natives = publics + publicNames.length * 8;
  const libraries = natives + nativeNames.length * 8;
  const nametable = libraries;
  let nameEnd = nametable + 2;
  for (const name of [...publicNames, ...nativeNames]) {
    const bytes = encoder.encode(name);
    names.set(name, { bytes, offset: nameEnd });
    nameEnd += bytes.length + 1;
  }
  const cod = (nameEnd + 3) & ~3;
  const dat = cod + code.length * 4;
  const hea = dat + data.length * 4;
  const stp = hea + amxStackBytes;
  const image = new Uint8Array(hea);
  const view = new DataView(image.buffer);
  view.setUint32(0, hea, true);
  view.setUint16(4, 0xf1e0, true);
  view.setUint8(6, 8);
  view.setUint8(7, 8);
  view.setUint16(8, 0x10, true); // AMX_FLAG_NOCHECKS, uncompressed inner cells, no debug.
  view.setUint16(10, 8, true);
  [cod, dat, hea, stp, -1, publics, natives, libraries, libraries, libraries, nametable]
    .forEach((value, i) => view.setInt32(12 + i * 4, value, true));
  publicNames.forEach((name, i) => {
    view.setUint32(publics + i * 8, publicAddresses.get(name), true);
    view.setUint32(publics + i * 8 + 4, names.get(name).offset, true);
  });
  nativeNames.forEach((name, i) => view.setUint32(natives + i * 8 + 4, names.get(name).offset, true));
  view.setUint16(nametable, Math.max(...[...names.keys()].map(name => name.length)), true);
  for (const { bytes, offset } of names.values()) image.set(bytes, offset);
  code.forEach((value, i) => view.setInt32(cod + i * 4, value, true));
  data.forEach((value, i) => view.setInt32(dat + i * 4, value, true));
  return { image, stp, publicNames, nativeNames, nativeCallSites, codeBytes: dat - cod, dataBytes: hea - dat };
}

// Widths in operand cells for exactly the instruction subset this emitter
// writes. The display is decoded from the serialized CODE, not from Go AST.
const instruction = new Map([
  [op.BOUNDS, ['BOUNDS', 1]],
  [op.LOAD_I, ['LOAD.I', 0]],
  [op.STOR_I, ['STOR.I', 0]],
  [op.XCHG, ['XCHG', 0]],
  [op.SHL, ['SHL', 0]],
  [op.ADDR_ALT, ['ADDR.ALT', 1]],
  [op.MOVS, ['MOVS', 1]],
  [op.CMPS, ['CMPS', 1]],
  [op.FILL, ['FILL', 1]],
  [op.MOVE_ALT, ['MOVE.ALT', 0]],
  [op.IDXADDR, ['IDXADDR', 0]],
  [op.HALT, ['HALT', 1]],
  [op.PROC, ['PROC', 0]],
  [op.LOAD_S_ALT, ['LOAD.S.ALT', 1]],
  [op.STOR_S_ALT, ['STOR.S.ALT', 1]],
  [op.MOVE_PRI, ['MOVE.PRI', 0]],
  [op.POP_PRI, ['POP.PRI', 0]],
  [op.JSGEQ, ['JSGEQ', 1]],
  [op.UDIV_ALT, ['UDIV.ALT', 0]],
  [op.LOAD_S_PRI, ['LOAD.S.PRI', 1]],
  [op.CONST_PRI, ['CONST.PRI', 1]],
  [op.CONST_ALT, ['CONST.ALT', 1]],
  [op.INC_S, ['INC.S', 1]],
  [op.ADDR_PRI, ['ADDR.PRI', 1]],
  [op.LOAD_PRI, ['LOAD.PRI', 1]],
  [op.STOR_PRI, ['STOR.PRI', 1]],
  [op.STOR_S_PRI, ['STOR.S.PRI', 1]],
  [op.PUSH_PRI, ['PUSH.PRI', 0]],
  [op.POP_ALT, ['POP.ALT', 0]],
  [op.ADD, ['ADD', 0]],
  [op.SUB_ALT, ['SUB.ALT', 0]],
  [op.SMUL, ['SMUL', 0]],
  [op.NEG, ['NEG', 0]],
  [op.CALL, ['CALL', 1]],
  [op.JUMP, ['JUMP', 1]],
  [op.JZER, ['JZER', 1]],
  [op.JNZ, ['JNZ', 1]],
  [op.AND, ['AND', 0]],
  [op.OR, ['OR', 0]],
  [op.XOR, ['XOR', 0]],
  [op.INVERT, ['INVERT', 0]],
  [op.SHL_C_PRI, ['SHL.C.PRI', 1]],
  [op.SSHR, ['SSHR', 0]],
  [op.NOT, ['NOT', 0]],
  [compareOpcode['=='], ['EQ', 0]],
  [compareOpcode['!='], ['NEQ', 0]],
  [compareOpcode['<'], ['SLESS', 0]],
  [compareOpcode['<='], ['SLEQ', 0]],
  [compareOpcode['>'], ['SGRTR', 0]],
  [compareOpcode['>='], ['SGEQ', 0]],
  [op.PUSH_C, ['PUSH.C', 1]],
  [op.PUSH_S, ['PUSH.S', 1]],
  [op.SYSREQ_C, ['SYSREQ.C', 1]],
  [op.STACK, ['STACK', 1]],
  [op.ZERO_PRI, ['ZERO.PRI', 0]],
  [op.RETN, ['RETN', 0]],
]);

function formatListing(image) {
  const view = new DataView(image.buffer, image.byteOffset, image.byteLength);
  const u32 = (offset) => view.getUint32(offset, true);
  const cod = u32(12);
  const dat = u32(16);
  const entryBytes = view.getUint16(10, true);
  const publicNames = new Map();
  const nativeNames = [];
  const decoder = new TextDecoder();
  const readName = (entry) => {
    const start = u32(entry + 4);
    const end = image.indexOf(0, start);
    if (start >= cod || end < start || end >= cod) throw new Error('Emitter produced a bad AMX symbol.');
    return decoder.decode(image.subarray(start, end));
  };

  const natives = u32(36);
  for (let entry = u32(32); entry < natives; entry += entryBytes) {
    publicNames.set(u32(entry), readName(entry));
  }
  for (let entry = natives; entry < u32(40); entry += entryBytes) {
    nativeNames.push(readName(entry));
  }

  const rows = [];
  for (let cursor = cod; cursor < dat;) {
    const offset = cursor - cod;
    const opcode = u32(cursor);
    const spec = instruction.get(opcode);
    if (!spec || cursor + (1 + spec[1]) * 4 > dat) {
      throw new Error(`Emitter produced an unrecognized or truncated instruction at ${offset}.`);
    }
    const [mnemonic, operandCells] = spec;
    const operands = [];
    for (let i = 0; i < operandCells; i++) operands.push(view.getInt32(cursor + (i + 1) * 4, true));
    const label = publicNames.get(offset);
    const native = opcode === op.SYSREQ_C ? nativeNames[operands[0]] : undefined;
    const comment = [label && `public ${label}`, native && `native ${native}`].filter(Boolean).join(', ');
    const address = '0x' + offset.toString(16).toUpperCase().padStart(4, '0');
    const operation = `${address}  ${mnemonic.padEnd(Math.max(10, mnemonic.length + 1))}${operands.join(', ')}`;
    rows.push(comment ? `${operation.padEnd(27)} ; ${comment}` : operation.trimEnd());
    cursor += (1 + operandCells) * 4;
  }
  return rows.join('\n');
}

export async function compileGoToAmxx(source) {
  const { functions, dataInitializers } = parseGoProgram(source);
  const { image, stp, publicNames, nativeNames, nativeCallSites, codeBytes, dataBytes } = emitImage(functions, dataInitializers);
  const stream = new Blob([image]).stream().pipeThrough(new CompressionStream('deflate'));
  const compressed = new Uint8Array(await new Response(stream).arrayBuffer());
  const file = new Uint8Array(24 + compressed.length);
  const view = new DataView(file.buffer);
  file.set([0x58, 0x58, 0x4d, 0x41]); // XXMA (little-endian AMXX magic).
  view.setUint16(4, 0x0300, true);
  view.setUint8(6, 1);
  view.setUint8(7, 4);
  [compressed.length, image.length, stp, 24].forEach((value, i) => view.setUint32(8 + i * 4, value, true));
  file.set(compressed, 24);
  return { file, publicNames, nativeNames, codeBytes, dataBytes, callCount: nativeCallSites, listing: formatListing(image) };
}

export const helloGo = `package main

// PluginInit is exported to AMX Mod X as plugin_init.
func PluginInit() {
    RegisterPlugin("Go Hello", "0.1", "HLDS.run")
    ServerPrint("Hello, World!")
}
`;


export const constantsGo = `package main

const player = "Player"
const greeting = "Hello, " + player
const pluginName = "Go " + "Constants"

func PluginInit() {
    RegisterPlugin(pluginName, "0.2", "HLDS.run")
    ServerPrint(greeting + "!")
    ServerPrint("AMXX " + ("folds " + "strings"))
}
`;


export const scopedConstantsGo = `package main

const (
    pluginName string = "Go Scoped Constants"
    label = "global"
)

func PluginInit() {
    RegisterPlugin(pluginName, "0.3", "HLDS.run")
    ServerPrint(label)

    const (
        label string = "local"
        message = label + " greeting"
    )
    ServerPrint(message)
}
`;


export const welcomeGo = `package main

func PluginInit() {
    RegisterPlugin("Go Welcome", "1.0", "HLDS.run")
}

func ClientPutInServer(player int) {
    const greeting = "Welcome to the server!"
    ClientPrint(player, greeting)
}
`;

export const formattedGo = `package main

const maxSlots int = 0x20
const reserved = 2
const available = maxSlots - reserved
const label = "public slots"

func PluginInit() {
    RegisterPlugin("Go Formatted Output", "1.0", "HLDS.run")
    ServerPrint("%s: %d / %d (100%% configured)", label, available, maxSlots)
}

func ClientPutInServer(player int) {
    ClientPrint(player, "Welcome! Your slot is %d.", player)
}
`;
