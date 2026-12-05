/**
 * A deliberately small Go-source frontend and direct AMX/AMXX backend.
 * No generated Pawn; no host compiler or WASM runtime is needed to emit .amxx.
 * The wire format and instruction ABI are pinned in ../README.md.
 */
const encoder = new TextEncoder();
const limits = Object.freeze({ sourceChars: 8192, calls: 32, constants: 32, nesting: 16, stringBytes: 240 });
const keywords = new Set(
  'break default func interface select case defer go map struct chan else goto package switch const fallthrough if range type continue for import return var'.split(' '),
);
const op = { HALT: 120, PROC: 46, PUSH_C: 39, PUSH_S: 41, SYSREQ_C: 123, STACK: 44, ZERO_PRI: 89, RETN: 48 };
const callbacks = new Map([
  ['PluginInit', 'plugin_init'],
  ['ClientPutInServer', 'client_putinserver'],
]);
const firstPawnParameter = 12; // saved frame, return address, parameter byte count
const printChat = 3; // print_chat in amxconst.inc
const builtin = new Map([
  ['RegisterPlugin', { name: 'register_plugin', arguments: 3 }],
  ['ServerPrint', { name: 'server_print', arguments: 1 }],
  ['ClientPrint', { name: 'client_print', arguments: 2 }],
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
    if (previous && ['identifier', 'string', ')', '}'].includes(previous.kind)) emit(';', offset);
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
    if ('(){};,+='.includes(ch)) { emit(ch, start); continue; }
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

export function parseGoSubset(source) {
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
    const start = peek();
    if (depth > limits.nesting) fail('String expressions may nest at most 16 levels.');
    const parts = [];
    do {
      if (parts.length) consume('+');
      const atom = peek();
      if (atom.kind === '(') {
        consume('(');
        parts.push(expression(depth + 1));
        consume(')', undefined, 'Expected ")" to close the string expression.');
      } else if (atom.kind === 'string' || atom.kind === 'identifier') {
        consume(atom.kind);
        parts.push(atom);
      } else {
        fail('Expected a string literal, a named string constant, or "(...)".', atom);
      }
    } while (peek().kind === '+');
    return { kind: 'concat', parts, start: start.start };
  }

  consume('package', undefined, 'Start with package main.');
  consume('identifier', 'main', 'Only package main is supported.');
  consume(';', undefined, 'Put declarations on a new line after package main.');

  const definitions = new Map();
  const functions = new Map();
  let constantCount = 0;
  let callCount = 0;
  let registered = false;
  let activeFunction;

  function readConstSpec(scope) {
    const name = consume('identifier', undefined, 'Expected a name in a string constant declaration.');
    if (name.value === '_' || callbacks.has(name.value) || builtin.has(name.value)) {
      fail(`"${name.value}" is reserved by this target.`, name);
    }
    const names = scope === 'package' ? definitions : activeFunction.localNames;
    if (names.has(name.value)) fail(`Duplicate constant "${name.value}".`, name);
    if (++constantCount > limits.constants) fail('At most 32 named constants are supported.', name);
    const type = peek().kind === 'identifier'
      ? consume('identifier', 'string', 'Only the string type is supported for a constant annotation.')
      : undefined;
    if (peek().kind === ';' || peek().kind === ')') {
      fail('Each constant needs an explicit string expression. Implicit values and iota are not supported.', name);
    }
    consume('=', undefined, 'Expected "=" after the constant name or its string type.');
    const expr = expression();
    if (scope === 'package') {
      definitions.set(name.value, { token: name, expr, type });
    } else {
      activeFunction.localNames.add(name.value);
      activeFunction.body.push({ kind: 'const', name: name.value, expr, type });
    }
  }

  function readConst(scope) {
    consume('const');
    if (peek().kind !== '(') {
      readConstSpec(scope);
      return;
    }
    consume('(');
    while (peek().kind !== ')') {
      readConstSpec(scope);
      // Go permits omitting a semicolon directly before a closing parenthesis.
      if (peek().kind !== ')') consume(';', undefined, 'Separate constants in a group with newlines or semicolons.');
    }
    consume(')');
  }

  while (peek().kind !== 'eof') {
    if (peek().kind === 'const') {
      readConst('package');
    } else {
      consume('func', undefined, 'Expected a string constant or a supported AMX Mod X callback.');
      const declaration = consume('identifier', undefined, 'Expected a callback name.');
      if (!callbacks.has(declaration.value)) fail('Supported callbacks are PluginInit and ClientPutInServer.', declaration);
      if (functions.has(declaration.value)) fail(`Duplicate callback "${declaration.value}".`, declaration);
      activeFunction = { name: callbacks.get(declaration.value), body: [], localNames: new Set() };
      functions.set(declaration.value, activeFunction);
      consume('(');
      if (declaration.value === 'ClientPutInServer') {
        const parameter = consume('identifier', undefined, 'Declare one player argument, for example player int.');
        if (callbacks.has(parameter.value) || builtin.has(parameter.value)) fail('Choose a player argument name that is not an API name.', parameter);
        activeFunction.parameter = parameter;
        activeFunction.localNames.add(parameter.value);
        activeFunction.parameterType = consume('identifier', 'int', 'ClientPutInServer requires one int argument.');
        if (peek().kind === ',') consume(',');
      }
      consume(')', undefined, 'Unexpected callback argument. PluginInit takes none; ClientPutInServer takes one int.');
      consume('{', undefined, 'Callbacks cannot return a value.');
      while (peek().kind !== '}') {
        if (peek().kind === 'const') {
          readConst('local');
        } else {
          const identifier = consume('identifier', undefined, 'Expected a string constant or an AMX Mod X API call.');
          const spec = builtin.get(identifier.value);
          if (!spec) fail('Unsupported AMX Mod X API call; only RegisterPlugin, ServerPrint and ClientPrint are supported.', identifier);
          if (++callCount > limits.calls) fail('At most 32 calls are supported.', identifier);
          if (spec.name === 'register_plugin') {
            if (activeFunction.name !== 'plugin_init') fail('Call RegisterPlugin from PluginInit.', identifier);
            if (registered) fail('RegisterPlugin may only be called once.', identifier);
            registered = true;
          }
          consume('(');
          const args = [];
          for (let i = 0; i < spec.arguments; i++) {
            if (i) consume(',', undefined, `Expected ${spec.arguments} arguments.`);
            if (spec.name === 'client_print' && i === 0) {
              if (!activeFunction.parameter || activeFunction.parameter.value === '_') {
                fail('ClientPrint requires the named player argument of ClientPutInServer.', identifier);
              }
              const recipient = consume('identifier', activeFunction.parameter.value, 'Pass the callback player argument to ClientPrint.');
              args.push({ ...recipient, kind: 'player' });
            } else {
              args.push(expression());
            }
          }
          // A trailing comma is valid in a Go argument list.
          if (peek().kind === ',') consume(',');
          consume(')', undefined, `Expected exactly ${spec.arguments} argument(s).`);
          activeFunction.body.push({ kind: 'call', name: spec.name, args });
        }
        if (peek().kind !== '}') consume(';', undefined, 'Separate statements with a newline or semicolon.');
      }
      consume('}');
    }
    consume(';', undefined, 'Separate top-level declarations with a newline or semicolon.');
  }
  if (!functions.has('PluginInit')) fail('Declare func PluginInit() { ... }.');

  // Evaluate the constant graph only after parsing package scope, as Go allows
  // forward references. Memoization and per-result size limits bound expansion.
  const values = new Map();
  const visiting = new Set();
  function evaluate(node, locals, fn) {
    if (node.kind === 'string') {
      if (node.value.length > limits.stringBytes) fail('Use at most 240 bytes per string.', node);
      return node.value;
    }
    if (node.kind === 'identifier') {
      if (fn?.parameter?.value === node.value && node.value !== '_') fail('The player argument is not a string.', node);
      if (locals?.has(node.value)) return locals.get(node.value);
      if (values.has(node.value)) return values.get(node.value);
      const entry = definitions.get(node.value);
      if (!entry) {
        if (node.value === 'iota') fail('iota is not supported: this target only evaluates string expressions.', node);
        if (fn?.localNames.has(node.value)) fail(`Local constant "${node.value}" is not yet in scope.`, node);
        fail(`Unknown string constant "${node.value}".`, node);
      }
      if (visiting.has(node.value)) fail(`Cyclic string constant "${node.value}".`, node);
      visiting.add(node.value);
      const bytes = evaluate(entry.expr);
      visiting.delete(node.value);
      values.set(node.value, bytes);
      return bytes;
    }
    const result = [];
    for (const part of node.parts) {
      const bytes = evaluate(part, locals, fn);
      if (result.length + bytes.length > limits.stringBytes) fail('Use at most 240 bytes per string after concatenation.', part);
      result.push(...bytes);
    }
    return result;
  }

  function checkDeclaredType(type, locals, fn) {
    if (type && (locals?.has('string') || definitions.has('string') || fn?.parameter?.value === 'string')) {
      fail('"string" names a constant here, not the predeclared type.', type);
    }
  }

  for (const { token, type } of definitions.values()) {
    checkDeclaredType(type);
    evaluate(token);
  }
  return [...functions.values()].map(fn => {
    if (fn.parameterType && definitions.has('int')) fail('"int" names a constant here, not the predeclared type.', fn.parameterType);
    const locals = new Map();
    const calls = [];
    for (const { kind, name, args, expr, type } of fn.body) {
      if (kind === 'const') {
        checkDeclaredType(type, locals, fn);
        // Evaluate first: a local name's scope begins after its ConstSpec.
        locals.set(name, evaluate(expr, locals, fn));
        continue;
      }
      const operands = args.map(arg => {
        if (arg.kind === 'player') return { frame: firstPawnParameter };
        const string = evaluate(arg, locals, fn);
        if (string.includes(0)) fail('AMX strings cannot contain NUL bytes.', arg);
        if ((name === 'server_print' || name === 'client_print') && string.includes(37)) {
          fail('Percent characters are unsupported: AMX prints read a format string.', arg);
        }
        return string;
      });
      if (name === 'register_plugin') operands.push([], []);
      if (name === 'client_print') operands.splice(1, 0, printChat);
      calls.push({ name, args: operands });
    }
    return { name: fn.name, calls };
  });
}

function emitImage(functions) {
  const code = [op.HALT, 0];
  const data = [];
  const nativeNames = [];
  const strings = new Map();
  function stringAddress(bytes) {
    const key = bytes.join(',');
    if (strings.has(key)) return strings.get(key);
    const address = data.length * 4;
    data.push(...bytes, 0); // Unpacked Pawn string: one byte value per 32-bit cell.
    strings.set(key, address);
    return address;
  }
  const publicAddresses = new Map();
  for (const fn of functions) {
    publicAddresses.set(fn.name, code.length * 4);
    code.push(op.PROC);
    for (const { name, args } of fn.calls) {
      if (!nativeNames.includes(name)) nativeNames.push(name);
      // Allocate literal strings in argument order; put operands on Pawn's stack in reverse.
      const slots = args.map(arg => Array.isArray(arg) ? stringAddress(arg) : arg);
      for (const arg of slots.reverse()) {
        if (typeof arg === 'number') code.push(op.PUSH_C, arg);
        else code.push(op.PUSH_S, arg.frame);
      }
      code.push(op.PUSH_C, slots.length * 4, op.SYSREQ_C, nativeNames.indexOf(name),
        op.STACK, (slots.length + 1) * 4);
    }
    code.push(op.ZERO_PRI, op.RETN);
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
  const stp = hea + 4096 * 4;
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
  return { image, stp, publicNames, nativeNames, codeBytes: dat - cod, dataBytes: hea - dat };
}

// Widths in operand cells for exactly the instruction subset this emitter
// writes. The display is decoded from the serialized CODE, not from Go AST.
const instruction = new Map([
  [op.HALT, ['HALT', 1]],
  [op.PROC, ['PROC', 0]],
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
    const operation = `${address}  ${mnemonic.padEnd(10)}${operands.join(', ')}`;
    rows.push(comment ? `${operation.padEnd(27)} ; ${comment}` : operation.trimEnd());
    cursor += (1 + operandCells) * 4;
  }
  return rows.join('\n');
}

export async function compileGoToAmxx(source) {
  const functions = parseGoSubset(source);
  const { image, stp, publicNames, nativeNames, codeBytes, dataBytes } = emitImage(functions);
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
  return { file, publicNames, nativeNames, codeBytes, dataBytes, callCount: functions.reduce((count, fn) => count + fn.calls.length, 0), listing: formatListing(image) };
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
