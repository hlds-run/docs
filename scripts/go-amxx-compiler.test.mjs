import assert from 'node:assert/strict';
import test from 'node:test';
import { inflateSync } from 'node:zlib';
import { compileGoToAmxx, constantsGo, formattedGo, helloGo, scopedConstantsGo, welcomeGo } from '../src/lib/go-amxx-compiler.mjs';
import { goAmxxExamples } from '../src/lib/go-amxx-examples.mjs';

// Expected values mirrored independently from AMX Mod X 1.10.0.5490 amx.cpp.
const opcodeByName = { CMPS: 118, MOVS: 117, 'ADDR.ALT': 14, FILL: 119, XCHG: 35, SHL: 65, 'LOAD.I': 9, 'STOR.I': 23, IDXADDR: 27, 'MOVE.ALT': 34, BOUNDS: 121, 'LOAD.S.ALT': 4, 'STOR.S.ALT': 18, 'MOVE.PRI': 33, 'POP.PRI': 42, JSGEQ: 64, 'UDIV.ALT': 77, HALT: 120, PROC: 46, 'LOAD.PRI': 1, 'STOR.PRI': 15, 'LOAD.S.PRI': 3, 'CONST.PRI': 11, 'STOR.S.PRI': 17, 'ADDR.PRI': 13, 'PUSH.PRI': 36, 'PUSH.C': 39, 'PUSH.S': 41, 'SYSREQ.C': 123, STACK: 44, 'ZERO.PRI': 89, RETN: 48, 'POP.ALT': 43, ADD: 78, 'SUB.ALT': 80, SMUL: 72, NEG: 85, 'CONST.ALT': 12, 'INC.S': 110, CALL: 49, JUMP: 51, JZER: 53, JNZ: 54, AND: 81, OR: 82, XOR: 83, NOT: 84, INVERT: 86, 'SHL.C.PRI': 68, SSHR: 67, EQ: 95, NEQ: 96, SLESS: 101, SLEQ: 102, SGRTR: 103, SGEQ: 104 };
const widthByOpcode = { 118: 2, 117: 2, 14: 2, 119: 2, 35: 1, 65: 1, 9: 1, 23: 1, 27: 1, 34: 1, 121: 2, 4: 2, 18: 2, 33: 1, 42: 1, 64: 2, 77: 1, 120: 2, 46: 1, 1: 2, 15: 2, 3: 2, 11: 2, 17: 2, 13: 2, 36: 1, 39: 2, 41: 2, 123: 2, 44: 2, 89: 1, 48: 1, 43: 1, 78: 1, 80: 1, 72: 1, 85: 1, 12: 2, 110: 2, 49: 2, 51: 2, 53: 2, 54: 2, 81: 1, 82: 1, 83: 1, 84: 1, 86: 1, 67: 1, 68: 2, 95: 1, 96: 1, 101: 1, 102: 1, 103: 1, 104: 1 };
const expects = [
  helloGo,
  constantsGo,
  scopedConstantsGo,
  formattedGo,
  'package main\nfunc PluginInit() {}',
  'package main\nfunc PluginInit() { ServerPrint("first"); RegisterPlugin("second", "0.1", "lab"); ServerPrint("last") }',
];

function verifyListing(result) {
  const wrapper = Buffer.from(result.file);
  const expandedSize = wrapper.readUInt32LE(12);
  const imageOffset = wrapper.readUInt32LE(20);
  const image = inflateSync(wrapper.subarray(imageOffset));
  assert.equal(image.length, expandedSize);
  const cod = image.readUint32LE(12);
  const dat = image.readUint32LE(16);
  const names = (from, to) => Array.from({ length: (to - from) / 8 }, (_, i) => {
    const start = image.readUint32LE(from + i * 8 + 4);
    return image.toString('utf8', start, image.indexOf(0, start));
  });
  const publics = image.readUint32LE(32);
  const natives = image.readUint32LE(36);
  const libraries = image.readUint32LE(40);
  const pubLabels = names(publics, natives);
  const nativeLabels = names(natives, libraries);
  const pubByAddress = new Map(pubLabels.map((name, i) => [image.readUint32LE(publics + i * 8), name]));

  let pc = cod;
  for (const line of result.listing.split('\n')) {
    const match = line.match(/^0x([0-9A-F]{4}) {2}([A-Z.]+)(?: +(-?\d+))?(?: +; (.+))?$/);
    assert.ok(match, line);
    const [, offset, mnemonic, operand, annotation] = match;
    const byteOffset = Number.parseInt(offset, 16);
    assert.equal(byteOffset, pc - cod);
    const opcode = image.readInt32LE(pc);
    assert.equal(opcodeByName[mnemonic], opcode);
    const width = widthByOpcode[opcode];
    const value = width === 2 ? image.readInt32LE(pc + 4) : undefined;
    assert.equal(operand !== undefined ? Number(operand) : undefined, value);
    const thenPublic = pubByAddress.get(byteOffset);
    const thenNative = opcode === 123 ? nativeLabels[value] : undefined;
    assert.equal(annotation, thenPublic ? 'public ' + thenPublic : thenNative ? 'native ' + thenNative : undefined);
    pc += width * 4;
  }
  assert.equal(pc, dat, 'walk every CODE cell exactly once');
  return { pubLabels, nativeLabels };
}

test('disassembles the final serialized bytes and annotates symbols from their tables', async () => {
  for (const source of expects) verifyListing(await compileGoToAmxx(source));
});

test('empty bodies still report the loader prologue, public entry, and return', async () => {
  const empty = await compileGoToAmxx(expects[4]);
  assert.match(empty.listing, /^0x0000  HALT +0\n0x0008  PROC +; public plugin_init\n0x000C  ZERO\.PRI\n0x0010  RETN$/);
});


test('local groups, typed constants and shadowing emit the same artifact as literal calls', async () => {
  const cases = [
    [scopedConstantsGo, `
package main
func PluginInit() {
  RegisterPlugin("Go Scoped Constants", "0.3", "HLDS.run")
  ServerPrint("global")
  ServerPrint("local greeting")
}
`.trimStart()],
    [`
package main
const (
  greeting string = later
  later = "outer"
)
func PluginInit() {
  ServerPrint(greeting)
  const greeting string = greeting + "!"
  ServerPrint(greeting)
  const (copy = greeting; ending string = copy + "?")
  ServerPrint(ending)
}
`.trimStart(), 'package main\nfunc PluginInit() { ServerPrint("outer"); ServerPrint("outer!"); ServerPrint("outer!?") }'],
  ];

  for (const [source, literal] of cases) {
    const actual = await compileGoToAmxx(source);
    const expected = await compileGoToAmxx(literal);
    assert.deepEqual(actual.file, expected.file);
    assert.equal(actual.listing, expected.listing);
    verifyListing(actual);
  }
});

test('rejects invalid local declarations rather than emitting a partial plugin', async () => {
  const cases = [
    ['ServerPrint(later); const later = "x"', /not yet in scope/],
    ['const first = later; const later = "x"', /not yet in scope/],
    ['const value = "a"; const value = "b"', /Duplicate constant "value"/],
    ['const value int = "a"', /Expected type int/],
    ['const (first; second = "a")', /needs a preceding expression/],
    ['ServerPrint("%d", iota)', /only available in a const declaration/],
    ['const string = "x"; const message string = "y"', /not the predeclared type/],
  ];
  for (const [body, error] of cases) {
    await assert.rejects(compileGoToAmxx(`package main\nfunc PluginInit() { ${body} }`), error);
  }
});


test('exports name-sorted callbacks and forwards the actual Pawn argument to client_print', async () => {
  const sources = [
    welcomeGo,
    `package main
func ClientPutInServer(slot int) { ClientPrint(slot, "Welcome to the server!") }
func PluginInit() { RegisterPlugin("Go Welcome", "1.0", "HLDS.run") }`,
  ];
  for (const source of sources) {
    const result = await compileGoToAmxx(source);
    verifyListing(result);
    assert.deepEqual(result.publicNames, ['client_putinserver', 'plugin_init']);
    assert.equal(result.callCount, 2);
    assert.match(result.listing, /PUSH\.S +12/);
    const image = inflateSync(result.file.subarray(24));
    const i32 = position => image.readInt32LE(position);
    const code = i32(12), data = i32(16), publics = i32(32);
    let pc = code + i32(publics); // client_putinserver, first in sorted table.
    const stringAddress = i32(pc + 8);
    assert.deepEqual(Array.from({ length: 14 }, (_, i) => i32(pc + i * 4)), [
      46, 39, stringAddress, 39, 3, 41, 12, 39, 12, 123,
      result.nativeNames.indexOf('client_print'), 44, 16, 89,
    ]);
    const str = [];
    for (let cursor = data + stringAddress; i32(cursor) !== 0; cursor += 4) str.push(i32(cursor));
    assert.equal(Buffer.from(str).toString(), 'Welcome to the server!');
  }
});

test('rejects invalid callback signatures and misdirected player prints', async () => {
  const cases = [
    ['func ClientPutInServer() {}', /one player argument/],
    ['func ClientPutInServer(slot string) {}', /one int argument/],
    ['func ClientPutInServer(slot int, other int) {}', /Unexpected callback argument/],
    ['func ClientPutInServer(slot int) { ClientPrint(other, "x") }', /Pass the callback player argument/],
    ['func ClientPutInServer(slot int) { ClientPrint(slot, "%i") }', /format string/],
    ['func ClientPutInServer(slot int) { const slot = "x" }', /Duplicate constant/],
    ['func ClientPutInServer(slot int) { ServerPrint(slot) }', /not a constant string/],
    ['func ClientPutInServer(slot int) { RegisterPlugin("a", "b", "c") }', /from PluginInit/],
    ['func ClientPutInServer(slot int) {}\nfunc ClientPutInServer(slot int) {}', /Duplicate callback/],
    ['func ClientPutInServer(_ int) { ClientPrint(_, "x") }', /named player argument/],
    ['const int = "x"\nfunc ClientPutInServer(slot int) {}', /not the predeclared type/],
  ];
  for (const [source, error] of cases) {
    await assert.rejects(compileGoToAmxx('package main\nfunc PluginInit() {}\n' + source), error);
  }
  await assert.rejects(compileGoToAmxx('package main\nfunc PluginInit() { ClientPrint(slot, "x") }'), /named player argument/);
});

function programParts(result) {
  const image = inflateSync(result.file.subarray(24));
  const cell = address => image.readInt32LE(address);
  const codeOffset = cell(12);
  return {
    code: Array.from({ length: result.codeBytes / 4 }, (_, n) => cell(codeOffset + n * 4)),
    data: Array.from({ length: result.dataBytes / 4 }, (_, n) => cell(cell(16) + n * 4)),
  };
}

test('folds signed integers, typed and inferred aliases, and Go literal bases', async () => {
  const from = await compileGoToAmxx(`package main
const (
  Base int = Later
  Later = 0x_20
  Min = -(0b1_000 + 0o2 + 06)
)
func PluginInit() {
  const Base = Base - 1
  const Value int = (Base + 0_7) - 0X2
  ServerPrint("%d %d %d", Value, Min, 9_000)
}
`);
  const direct = await compileGoToAmxx('package main\nfunc PluginInit() { ServerPrint("%d %d %d", 36, -16, 9000) }');
  assert.deepEqual(from.file, direct.file);
  const boundaries = await compileGoToAmxx(`package main
const A int = -2147483648
const B int = (2147483648 - 1)
const C = 100000000000000000000 - 99999999999999999999
func PluginInit() { ServerPrint("%d %d %d", A, B, C) }
`);
  assert.deepEqual(programParts(boundaries).data.slice(-3), [-2147483648, 2147483647, 1]);
  verifyListing(boundaries);
});

test('passes format values by reference, and the chat recipient by value', async () => {
  const result = await compileGoToAmxx(`package main
func PluginInit() { ServerPrint("%d %s %%", -25, "100% configured") }
func ClientPutInServer(slot int) { ClientPrint(slot, "%d", (slot)) }
`);
  const { code, data } = programParts(result);
  const cString = address => {
    const start = address / 4;
    return Buffer.from(data.slice(start, data.indexOf(0, start))).toString();
  };
  const stdout = code.indexOf(123); // SYSREQ.C followed by native index.
  const [string, int, format, bytes] = [code[stdout - 7], code[stdout - 5], code[stdout - 3], code[stdout - 1]];
  assert.equal(bytes, 12);
  assert.equal(cString(format), '%d %s %%');
  assert.equal(cString(string), '100% configured');
  assert.equal(data[int / 4], -25);
  assert.deepEqual(code.slice(stdout, stdout + 4), [123, 0, 44, 16]);
  const chat = code.lastIndexOf(123);
  const chatFormat = code[chat - 7];
  assert.deepEqual(code.slice(chat - 11, chat + 4), [13, 12, 36, 39, chatFormat, 39, 3, 41, 12, 39, 16, 123, 1, 44, 20]);
  assert.equal(cString(chatFormat), '%d');
  verifyListing(result);
});

test('checks integer ranges, operand types, and every format placeholder', async () => {
  const cases = [
    ['const number int = 0x80000000', /overflows/],
    ['const int = 1; const number int = 2', /not the predeclared type/],
    ['const maximum int = 2147483647; const bad = maximum + 1 - 1', /overflows/],
    ['const minimum int = -2147483648; const bad = -minimum', /overflows/],
    ['const bad = "a" + 1', /Cannot mix/],
    ['const bad = "a" - "b"', /Only \+/],
    ['const bad = 09', /Invalid Go integer literal/],
    ['const bad = 0x', /Invalid Go integer literal/],
    ['const bad = 1__2', /Invalid Go integer literal/],
    ['const bad = 2--1', /Separate statements/],
    ['ServerPrint("%d", 2147483648)', /overflows/],
    ['ServerPrint("%d", "x")', /expects an integer/],
    ['ServerPrint("%s", -2)', /Expected a string argument/],
    ['ServerPrint("%d",)', /Missing argument/],
    ['ServerPrint("literal", 3)', /Too many arguments/],
    ['ServerPrint("%n")', /format string supports only/],
    ['ServerPrint("%")', /format string supports only/],
    ['RegisterPlugin("x", "y", "z", 1)', /Expected exactly 3/],
    [`ServerPrint("${'%d'.repeat(17)}", ${Array(17).fill(1).join(', ')})`, /At most 16 format arguments/],
  ];
  for (const [body, error] of cases) {
    await assert.rejects(compileGoToAmxx(`package main\nfunc PluginInit() { ${body} }`), error, body);
  }
  await compileGoToAmxx('package main\nfunc PluginInit() { ServerPrint("100%% ready") }');
});

test('every Go Lab example compiles to an AMXX file with the intended symbols', async (t) => {
  const cases = {
    'hello-world': [false, ['register_plugin', 'server_print'], 2],
    'startup-checklist': [false, ['register_plugin', 'server_print'], 4],
    'plugin-metadata': [false, ['register_plugin'], 1],
    'string-constants': [false, ['register_plugin', 'server_print'], 3],
    'local-constants': [false, ['register_plugin', 'server_print'], 3],
    'public-slots': [true, ['register_plugin', 'server_print', 'client_print'], 3],
    'queue-capacity': [false, ['server_print'], 1],
    'signed-runtime-division': [false, ['server_print'], 6],
    'signed-offset': [false, ['server_print'], 1],
    'local-copies': [true, ['server_print'], 3],
    'queue-limit': [false, ['server_print'], 3],
    'queue-budget-helper': [false, ['server_print'], 1],
    'queue-budget-floor': [false, ['server_print'], 1],
    'queue-policy-constants': [false, ['server_print'], 1],
    'helper-evaluation-order': [false, ['server_print'], 4],
    'map-state': [false, ['register_plugin', 'server_print'], 4, ['client_putinserver', 'plugin_cfg', 'plugin_end', 'plugin_init']],
    'map-assets': [false, ['precache_model', 'precache_sound', 'register_plugin', 'server_print'], 4, ['plugin_init', 'plugin_precache']],
    'map-lifecycle': [false, ['server_print', 'register_plugin'], 5, ['plugin_cfg', 'plugin_end', 'plugin_init', 'plugin_precache']],
    'queue-switch-init': [false, ['server_print'], 2],
    'queue-switch-predicates': [false, ['server_print'], 3],
    'queue-switch': [false, ['server_print'], 3],
    'queue-ready-bool': [false, ['server_print'], 2],
    'queue-if-init': [false, ['server_print'], 2],
    'queue-admission-helper': [false, ['server_print'], 1],
    'queue-bit-shifts': [false, ['server_print'], 1],
    'queue-bitmasks': [false, ['server_print'], 1],
    'queue-compare-flags': [false, ['server_print'], 1],
    'queue-counter-updates': [false, ['server_print'], 1],
    'queue-range': [false, ['server_print'], 1],
    'raw-string': [false, ['server_print'], 1],
    'unicode-console': [false, ['server_print'], 1],
    'scan-live-slots': [true, ['server_print', 'is_user_connected', 'get_maxplayers'], 5],
    'variable-bit-shifts': [false, ['server_print'], 3],
    'concat-runtime-strings': [false, ['add', 'server_print'], 10],
    'generated-server-scalars': [false, ['clamp', 'is_dedicated_server', 'is_linux_server', 'server_print'], 8, ['plugin_cfg', 'plugin_init']],
    'generated-player-scalars': [true, ['is_user_bot', 'is_user_hltv', 'is_user_alive', 'is_user_connecting', 'is_user_authorized', 'get_user_userid', 'get_user_health', 'get_user_armor', 'get_user_frags', 'get_user_deaths', 'server_print'], 11],
    'generated-string-forwards': [false, ['copy', 'strcmp', 'server_print'], 7, ['client_authorized', 'client_remove', 'plugin_init']],
    'generated-byte-classification': [false, ['isdigit', 'isalpha', 'is_char_lower', 'isspace', 'is_char_upper', 'isalnum', 'is_char_mb', 'server_print'], 9, ['plugin_cfg', 'plugin_init']],
    'generated-player-origin': [true, ['get_user_origin', 'server_print'], 2],
    'generated-vector-basis': [false, ['vector_to_angle', 'angle_vector', 'server_print'], 5, ['plugin_cfg', 'plugin_init']],
    'generated-vector-lengths': [false, ['vector_length', 'vector_distance', 'get_distance_f', 'server_print'], 4, ['plugin_cfg', 'plugin_init']],
    'generated-config-lifecycle': [false, ['server_print', 'get_cvar_float'], 5, ['OnAutoConfigsBuffered', 'OnConfigsExecuted', 'plugin_cfg', 'plugin_init']],
    'generated-inverse-trig': [false, ['floatatan', 'floatacos', 'floatasin', 'floatatan2', 'server_print'], 5, ['plugin_cfg', 'plugin_init']],
    'generated-extended-float': [false, ['float', 'floatlog', 'floatsinh', 'floatcosh', 'floattanh', 'server_print'], 6, ['plugin_cfg', 'plugin_init']],
    'generated-numeric-prefix': [false, ['strtol', 'server_print', 'strtof'], 8, ['plugin_cfg', 'plugin_init']],
    'generated-text-inspection': [false, ['strlen', 'get_char_bytes', 'strfind', 'server_print', 'strcmp', 'strncmp', 'str_to_num', 'str_to_float'], 10, ['plugin_cfg', 'plugin_init']],
    'generated-cvar-bounds': [false, ['create_cvar', 'get_cvar_pointer', 'set_pcvar_bounds', 'get_pcvar_bounds', 'server_print'], 11, ['plugin_cfg', 'plugin_init']],
    'generated-cvar-value-roundtrip': [false, ['create_cvar', 'get_cvar_pointer', 'set_pcvar_num', 'get_pcvar_num', 'server_print', 'set_pcvar_bool', 'get_pcvar_string', 'set_pcvar_float', 'get_pcvar_float', 'set_pcvar_string'], 14, ['plugin_cfg', 'plugin_init']],
    'generated-cvar-handles': [false, ['get_cvar_pointer', 'server_print', 'get_pcvar_num', 'get_pcvar_float', 'get_pcvar_bool', 'get_pcvar_flags'], 9, ['plugin_cfg', 'plugin_init']],
    'generated-float32-selectors': [false, ['floatsin', 'floatcos', 'floattan', 'floatround', 'server_print'], 6, ['plugin_cfg', 'plugin_init']],
    'generated-float32-math': [false, ['floatmul', 'floatpower', 'floatadd', 'floatsqroot', 'floatdiv', 'floatabs', 'floatfract', 'floatcmp', 'server_print'], 9, ['plugin_cfg', 'plugin_init']],
    'generated-player-roster': [true, ['get_players', 'server_print'], 2],
    'generated-flag-and-version-text': [false, ['read_flags', 'get_flags', 'num_to_str', 'get_amxx_verstring', 'server_print'], 6, ['plugin_cfg', 'plugin_init']],
    'map-rotation-preview': [false, ['register_plugin', 'get_mapname', 'get_localinfo', 'equali', 'is_map_valid', 'server_print'], 15, ['plugin_cfg', 'plugin_init']],
    'generated-player-network-stats': [true, ['get_user_ping', 'server_print'], 2],
    'generated-float32-cells': [false, ['floatstr', 'floatadd', 'floatsub', 'get_cvar_float', 'server_print'], 5, ['plugin_cfg', 'plugin_init']],
    'generated-capability-lookups': [false, ['get_user_msgid', 'is_module_loaded', 'is_plugin_loaded', 'get_user_msgname', 'server_print'], 12, ['plugin_cfg', 'plugin_init']],
    'generated-mixed-output': [true, ['get_cvar_string', 'get_localinfo', 'get_modname', 'server_print', 'get_user_info'], 6],
    'generated-mixed-input': [false, ['contain', 'containi', 'equal', 'equali', 'server_print'], 7],
    'generated-string-input': [false, ['get_mapname', 'is_map_valid', 'cvar_exists', 'read_flags', 'server_print'], 7],
    'slice-runtime-strings': [false, ['server_print'], 2],
    'string-helper-values': [false, ['server_print', 'add'], 4],
    'index-runtime-string-bytes': [false, ['server_print'], 1],
    'compare-local-strings': [false, ['strcmp', 'server_print'], 6],
    'local-runtime-strings': [false, ['server_print', 'get_mapname'], 3],
    'runtime-text-getters': [true, ['get_mapname', 'server_print', 'get_user_name'], 5],
    'fixed-repeat-task': [false, ['set_task', 'server_print'], 2, ['go_lab_task_tick', 'plugin_init']],
    'one-shot-task': [false, ['register_plugin', 'set_task', 'remove_task', 'server_print'], 6, ['go_lab_task_tick', 'plugin_cfg', 'plugin_init']],
    'local-scratch-array': [false, ['server_print'], 2],
    'fixed-array-sizes': [false, ['server_print'], 1],
    'fixed-array-range': [false, ['server_print'], 1],
    'fixed-array-literals': [false, ['server_print'], 1],
    'fixed-array-values': [false, ['server_print'], 3],
    'standard-for-loops': [false, ['server_print'], 1],
    'iota-constant-groups': [false, ['server_print'], 1],
    'multi-name-short-declaration': [false, ['server_print'], 2],
    'inferred-fixed-array-lengths': [false, ['server_print'], 1],
    'parallel-scalar-assignment': [false, ['server_print'], 2],
    'integer-convar': [true, ['register_plugin', 'create_cvar', 'get_cvar_num', 'server_print'], 6, ['client_putinserver', 'plugin_cfg', 'plugin_init']],
    'per-slot-bool': [true, ['register_plugin', 'is_user_connected', 'server_print'], 4, ['client_disconnected', 'client_putinserver', 'plugin_init']],
    'per-slot-array': [true, ['register_plugin', 'server_print'], 3, ['client_disconnected', 'client_putinserver', 'plugin_init']],
    'player-native-getters': [true, ['get_playersnum', 'server_print', 'is_user_connected'], 6],
    'player-departure': [false, ['register_plugin', 'server_print'], 2, ['client_disconnected', 'plugin_init']],
    'player-welcome': [true, ['register_plugin', 'client_print'], 2],
    'player-help': [true, ['register_plugin', 'server_print', 'client_print'], 4],
  };

  assert.deepEqual(goAmxxExamples.map(example => example.id).sort(), Object.keys(cases).sort());
  assert.equal(new Set(goAmxxExamples.map(example => example.source)).size, goAmxxExamples.length);
  for (const { id, title, description, source } of goAmxxExamples) {
    await t.test(title, async () => {
      assert.ok(description);
      const [join, expectedNatives, expectedCalls, expectedPublics] = cases[id];
      const result = await compileGoToAmxx(source);
      const wrapper = Buffer.from(result.file);
      assert.equal(wrapper.toString('ascii', 0, 4), 'XXMA');
      assert.equal(wrapper.readUInt16LE(4), 0x0300);
      assert.equal(wrapper[6], 1, 'one AMX image');
      assert.equal(wrapper[7], 4, 'four bytes per Pawn cell');
      const imageOffset = wrapper.readUInt32LE(20);
      assert.equal(wrapper.length - imageOffset, wrapper.readUInt32LE(8), 'compressed read ends at EOF');
      assert.equal(inflateSync(wrapper.subarray(imageOffset)).readUInt16LE(4), 0xf1e0, 'inner AMX magic');
      const { pubLabels, nativeLabels } = verifyListing(result);
      assert.deepEqual(pubLabels, expectedPublics ?? (join ? ['client_putinserver', 'plugin_init'] : ['plugin_init']));
      assert.deepEqual(nativeLabels, expectedNatives);
      assert.equal(result.callCount, expectedCalls);
      if (join) assert.match(result.listing, ['local-copies', 'per-slot-array', 'per-slot-bool', 'player-native-getters', 'generated-player-scalars', 'generated-player-network-stats', 'generated-player-origin'].includes(id) ? /LOAD\.S\.PRI +12/ : ['scan-live-slots', 'integer-convar', 'generated-player-roster'].includes(id) ? /ADDR\.PRI +12/ : /PUSH\.S +12/, 'use the actual player slot');
    });
  }
});

test('folds signed integer arithmetic with Go precedence and associativity', async () => {
  const result = await compileGoToAmxx(`package main
const multiplier int = 4
const quotient = -7 / 3
const remainder = -7 % 3
const wide = 2147483648 * 2 / 4
func PluginInit() {
  ServerPrint("%d %d %d %d %d %d %d %d", 3+multiplier*5, (3+multiplier)*5, quotient, remainder, 21/3*2, 20%3*3, 7%-3, wide)
}
`);
  assert.deepEqual(programParts(result).data.slice(-8), [23, 35, -2, -1, 14, 6, 1, 1073741824]);
  verifyListing(result);
});

test('rejects invalid constant operations and bounds repeated bigint expansion', async () => {
  const invalid = [
    ['const A = 1 / (2-2)', /division or remainder by zero/],
    ['const A = 1 % 0', /division or remainder by zero/],
    ['const A = "cat" * "dog"', /Only \+/],
    ['const A int = -2147483648; const B = A / -1', /overflows/],
    ['const A int = 1073741824; const B = A * 2 / 2', /overflows/],
    ['const A int = 2; const B = A / 2147483648', /overflows/],
    ['const A = 2; const B = 2 ** A', /Expected a string, integer/],
  ];
  for (const [declaration, error] of invalid) {
    await assert.rejects(compileGoToAmxx(`package main\n${declaration}\nfunc PluginInit() {}`), error);
  }
  const growth = Array.from({ length: 25 }, (_, i) =>
    `const C${i} = ${i ? `C${i-1} * C${i-1}` : '2'}`).join('\n');
  await assert.rejects(compileGoToAmxx(`package main\n${growth}\nfunc PluginInit() {}`), /browser compiler limit/);
});

test('allocates local integer cells, preserves assignment order and passes frame addresses', async () => {
  const built = await compileGoToAmxx([
    'package main',
    'func PluginInit() {}',
    'func ClientPutInServer(player int) {',
    '  var count int',
    '  ServerPrint("%d", count)',
    '  count = player',
    '  copy := (count)',
    '  count = 8',
    '  ClientPrint(player, "%d %d", copy, count)',
    '}',
  ].join('\n'));
  const { code, data } = programParts(built);
  const stack = 44, constant = 11, store = 17, load = 3, address = 13;
  assert.deepEqual(code, [
    120, 0, 46, 89, 48, 46, stack, -8,
    constant, 0, store, -4,
    address, -4, 36, 39, 0, 39, 8, 123, 0, stack, 12,
    load, 12, store, -4,
    load, -4, store, -8,
    constant, 8, store, -4,
    address, -4, 36, address, -8, 36, 39, 12, 39, 3, 41, 12, 39, 20, 123, 1, stack, 24,
    stack, 8, 89, 48,
  ]);
  assert.equal(Buffer.from(data).toString().replaceAll('\0', '|'), '%d|%d %d|');
  assert.equal(built.callCount, 2);
  verifyListing(built);
});

test('rejects invalid local declarations, use before declaration and accidental folding', async () => {
  const cases = [
    ['var x float64', /Only int, bool, string and float32 local/],
    ['var x = "value"; x = 1', /Expected a string argument/],
    ['var x int; x = 1', /declared but not read/],
    ['x = 1; var x int', /previously declared/],
    ['var x int; x := 1', /Duplicate local/],
    ['const x = 1; x = 2', /previously declared/],
    ['var x int; const y = x', /not a constant/],
    ['var x int; ServerPrint("%d", x / 0)', /by zero/],
    ['ServerPrint("%d", x); var x int', /not yet in scope/],
    ['var x int = 0x80000000', /overflows/],
  ];
  for (const [body, error] of cases) {
    await assert.rejects(compileGoToAmxx('package main\nfunc PluginInit() { '+body+' }'), error);
  }
  await compileGoToAmxx('package main\nconst x = 7\nfunc PluginInit() { var x int = x; ServerPrint("%d", x) }');
});

test('lowers runtime arithmetic and stores each variadic value in its own frame slot', async () => {
  const built = await compileGoToAmxx([
    'package main',
    'func PluginInit() {}',
    'func ClientPutInServer(player int) {',
    '  x := 2147483648 - 2147483648 + player',
    '  x = -x * 3 + 5',
    '  ClientPrint(player, "%d %d", x - player, 7 - x)',
    '}',
  ].join('\n'));
  const { code } = programParts(built);
  assert.deepEqual(code, [
    120, 0, 46, 89, 48, 46, 44, -12,
    11, 0, 36, 3, 12, 43, 78, 17, -4,
    3, -4, 85, 36, 11, 3, 43, 72, 36, 11, 5, 43, 78, 17, -4,
    3, -4, 36, 3, 12, 43, 80, 17, -8,
    11, 7, 36, 3, -4, 43, 80, 17, -12,
    13, -12, 36, 13, -8, 36, 39, 0, 39, 3, 41, 12, 39, 20, 123, 0, 44, 24,
    44, 12, 89, 48,
  ]);
  verifyListing(built);
});

test('emits ordered signed comparisons and byte-addressed branch targets', async () => {
  const built = await compileGoToAmxx([
    'package main',
    'func PluginInit() {}',
    'func ClientPutInServer(player int) {',
    '  if ((player < -1)) { ServerPrint("negative") } else if (player) >= 1 {',
    '    ServerPrint("positive")',
    '  } else { ServerPrint("boundary") }',
    '  ServerPrint("always")',
    '}',
  ].join('\n'));
  const { code } = programParts(built);
  assert.deepEqual(code.slice(6, 14), [3, 12, 36, 11, -1, 43, 103, 53], 'PRI holds -1 and ALT holds player; -1 > player');
  const opcodes = new Map();
  for (let cursor = 0; cursor < code.length;) {
    const opcode = code[cursor];
    const width = widthByOpcode[opcode];
    opcodes.set(4 * cursor, { opcode, operand: width === 2 ? code[cursor + 1] : undefined });
    cursor += width;
  }
  const jumps = [...opcodes.entries()].filter(([, op]) => op.opcode === 51 || op.opcode === 53);
  assert.deepEqual(jumps.map(([_, { opcode }]) => opcode), [53, 51, 53, 51]);
  for (const [from, { operand }] of jumps) assert.ok(operand > from && opcodes.has(operand));
  assert.equal(opcodes.get(jumps[0][1].operand).opcode, 3, 'false goes to the next comparison');
  assert.equal(jumps[1][1].operand, jumps[3][1].operand, 'both true branches skip to the same continuation');
  assert.equal(built.callCount, 4);
  verifyListing(built);
});

test('allows real lexical block scope and rejects leaking or shadowing the player destination', async () => {
  await compileGoToAmxx([
    'package main',
    'func PluginInit() {',
    '  x := 1',
    '  if x < 2 {',
    '    x := x + 3',
    '    ServerPrint("%d", x)',
    '  } else { x = 7 }',
    '  ServerPrint("%d", x)',
    '}',
  ].join('\n'));
  for (const [body, error] of [
    ['if 1 < 2 { x := 3 }; ServerPrint("%d", x)', /declared but not read/],
    ['if 1 < 2 { x := 3; ServerPrint("%d", x) }; ServerPrint("%d", x)', /Unknown constant "x"/],
    ['if "one" < 2 {}', /operands of the same type/],
    ['if 1 {}', /comparison.*condition/],
    ['if 1 == 1 { RegisterPlugin("x", "1", "x") }', /outside a branch/],
    ['if '+ '('.repeat(40) +'1 == 1'+ ')'.repeat(40)+' {}', /Conditions may nest/],
  ]) {
    await assert.rejects(compileGoToAmxx('package main\nfunc PluginInit() { '+body+' }'), error);
  }
  await assert.rejects(compileGoToAmxx('package main\nfunc PluginInit() {}\nfunc ClientPutInServer(player int) { if player > 1 { player := 2; ClientPrint(player, "x") } }'), /player argument is shadowed/);
});

test('calls forward-declared helpers across Pawn frames without exporting them', async () => {
  const built = await compileGoToAmxx([
    'package main',
    'func PluginInit() { ServerPrint("%d", score(5, 2)) }',
    'func score(total, spent int) int { return doubled(total - spent) }',
    'func doubled(x int) int { return x * 2 }',
  ].join('\n'));
  const { code, data } = programParts(built);
  assert.deepEqual(built.publicNames, ['plugin_init']);
  assert.deepEqual(built.nativeNames, ['server_print']);
  assert.deepEqual(code.slice(5, 23), [11,5,17,-4,11,2,17,-8,41,-8,41,-4,39,8,49,code[20],17,-12],
    'arguments are evaluated lexically, then pushed in reversed order with their byte count');
  assert.equal(code[code[20]/4], 46);
  const score = code[20] / 4;
  assert.deepEqual(code.slice(score, score+10), [46,3,12,36,3,16,43,80,36,39]);
  const double = code[score+12] / 4;
  assert.deepEqual(code.slice(double), [46,3,12,36,11,2,43,72,48]);
  assert.equal(Buffer.from(data).toString().replaceAll('\0','|'), '%d|');
  verifyListing(built);
});

test('rejects unsafe or invalid helper calls and allows unnamed-value parameters', async () => {
  const cases = [
    ['func a(x int) int { return a(x) }', 'a(1)', /Recursive helper/],
    ['func a(x int) int { return b(x) }; func b(x int) int { return a(x) }', 'a(1)', /Recursive helper/],
    ['func a(x int) int { return x }', 'a()', /Expected 1 argument/],
    ['func a(x int) int { return x }', 'a("1")', /arguments must be integers/],
    ['func a() int { return "one" }', 'a()', /return an integer/],
    ['func a(x float32) int { return 1 }', 'a(1)', /Only int, bool and string parameters/],
    ['func a(x, x int) int { return x }', 'a(1,2)', /Duplicate helper parameter/],
    ['func a(x int) int { if x > 0 { return x } }', 'a(1)', /Every path through a helper/],
    ['func a(x int) int { return x }', 'PluginInit()', /visible Go Lab helper/],
  ];
  for (const [decl, call, diagnostic] of cases) {
    await assert.rejects(compileGoToAmxx(['package main', decl,
      'func PluginInit() { ServerPrint("%d", '+call+') }'].join('\n')), diagnostic);
  }
  await compileGoToAmxx('package main\nfunc a(_ int, n int,) int { return n }\nfunc PluginInit() { ServerPrint("%d", a(1, 2,)) }');
  await assert.rejects(compileGoToAmxx('package main\nconst x = a()\nfunc a() int { return 1 }\nfunc PluginInit() {}'), /runtime values, not constants/);
});

test('returns from a helper branch while releasing its local stack slots', async () => {
  const built = await compileGoToAmxx([
    'package main',
    'func PluginInit() { ServerPrint("%d", limited(5)) }',
    'func limited(x int) int {',
    '  x = x - 1',
    '  remaining := x',
    '  if remaining < 0 { return 0 }',
    '  return remaining',
    '}',
  ].join('\n'));
  const { code } = programParts(built);
  const target = code[code.indexOf(49)+1]/4;
  assert.deepEqual(code.slice(target, target+3), [46,44,-4]);
  const jz = code.indexOf(53, target);
  assert.deepEqual(code.slice(jz+2, jz+7), [11,0,44,4,48], 'early return releases one cell');
  assert.deepEqual(code.slice(code[jz+1]/4), [3,-4,44,4,48], 'normal return also releases one cell');
  verifyListing(built);
});

test('accepts returns in both branches and bare callback returns, not stray values', async () => {
  await compileGoToAmxx('package main\nfunc a(x int) int { if x > 0 { return 1 } else { return 0 } }\nfunc PluginInit() { if a(5) == 1 { return }; ServerPrint("skipped") }');
  await assert.rejects(compileGoToAmxx('package main\nfunc a(x int) int { if x > 0 { return 1 } }\nfunc PluginInit() {}'), /Every path through/);
  await assert.rejects(compileGoToAmxx('package main\nfunc a() int { ServerPrint("x"); return 0 }\nfunc PluginInit() {}'), /calls belong in callbacks/);
  await assert.rejects(compileGoToAmxx('package main\nfunc PluginInit() { return 1 }'), /callbacks cannot return a value/);
});

test('emits short-circuit boolean jumps with Go precedence', async () => {
  const built = await compileGoToAmxx([
    'package main',
    'func PluginInit() {}',
    'func ClientPutInServer(player int) {',
    '  if player > 2 || true && !(player == 1) { ServerPrint("match") }',
    '}',
  ].join('\n'));
  const { code } = programParts(built);
  // OR must skip the whole conjunction. AND must skip the negated comparison.
  const cursor = 6;
  assert.deepEqual(code.slice(cursor, cursor+24), [
    3,12,36,11,2,43,101,54,108,11,1,53,108,3,12,36,11,1,43,95,84,53,148,39,
  ]);
  assert.equal(code[108/4], 53, 'both short-circuit paths arrive at the if dispatch');
  verifyListing(built);
});

test('accepts nested conditions but does not coerce integers or shadowed booleans', async () => {
  await compileGoToAmxx('package main\nfunc PluginInit() { if !false && ((1 + 2) > 2 || false) { ServerPrint("yes") } }');
  for (const [body, diagnostic] of [
    ['if !1 < 2 {}', /boolean literal, a bool variable or a parenthesized/],
    ['if true && 3 {}', /boolean literal or an integer comparison/],
    ['const true = 0; if true {}', /shadows the predeclared boolean/],
  ]) {
    await assert.rejects(compileGoToAmxx('package main\nfunc PluginInit() { '+body+' }'), diagnostic);
  }
});

test('stores zero-valued and computed bool locals in frame cells', async () => {
  const built = await compileGoToAmxx([
    'package main',
    'func PluginInit() {',
    '  var paused bool',
    '  ready := !paused && 5 > 1',
    '  copy := ready',
    '  paused = true',
    '  ready = !paused',
    '  if copy && !ready { ServerPrint("ready before pause") }',
    '}',
  ].join('\n'));
  const { code } = programParts(built);
  assert.deepEqual(code.slice(2, 16), [46,44,-12,11,0,17,-4,3,-4,84,53,64,11,1]);
  assert.deepEqual(code.slice(15, 23), [1,17,-8,3,-8,17,-12,11]);
  assert.equal(built.callCount, 1);
  verifyListing(built);
});

test('enforces bool assignments, leaves int truthiness disabled and respects shadowing', async () => {
  for (const [body, diagnostic] of [
    ['var ready bool = 1; if ready {}', /bool variable.*condition/],
    ['var count int = true; ServerPrint("%d", count)', /Cannot assign a boolean/],
    ['var ready bool; ready = 7; if ready {}', /bool variable.*condition/],
    ['var ready bool; ServerPrint("%d", ready)', /not a constant/],
    ['var count int = 1; if count {}', /bool variable.*condition/],
  ]) {
    await assert.rejects(compileGoToAmxx('package main\nfunc PluginInit() { '+body+' }'), diagnostic);
  }
  await compileGoToAmxx('package main\nfunc PluginInit() { var true int = 3; x := true; ServerPrint("%d", x) }');
  await compileGoToAmxx('package main\nfunc PluginInit() { var true bool; true = false; if !true { ServerPrint("local") } }');
});

test('if initializers shadow locally, evaluate once and remain visible into else if', async () => {
  const built = await compileGoToAmxx([
    'package main',
    'func PluginInit() {',
    '  count := 2',
    '  if count := count + 1; count > 4 { ServerPrint("%d", count) } else if ready := count == 3; ready {',
    '    ServerPrint("%d", count)',
    '  }',
    '  if count = count + 1; count == 3 { ServerPrint("%d", count) }',
    '}',
  ].join('\n'));
  const { code } = programParts(built);
  assert.deepEqual(code.slice(2, 5), [46, 44, -12], 'outer count, scoped count and scoped ready have separate frame cells');
  assert.equal(built.callCount, 3);
  assert.match(built.listing, /STOR\.S\.PRI -12/);
  verifyListing(built);

  for (const [body, diagnostic] of [
    ['if free := 2; free > 0 {}; ServerPrint("%d", free)', /Unknown constant "free"/],
    ['if free := 2 free > 0 {}', /initializer and the condition/],
    ['if unused := 2; true {}', /declared but not read/],
  ]) {
    await assert.rejects(compileGoToAmxx('package main\nfunc PluginInit() { '+body+' }'), diagnostic);
  }
  await compileGoToAmxx('package main\nfunc limit(x int) int { if y := x + 1; y > 0 { return y } else { return 0 } }\nfunc PluginInit() { ServerPrint("%d", limit(1)) }');
});

test('integer range uses an independent counter and fixes break and continue targets', async () => {
  const built = await compileGoToAmxx([
    'package main',
    'func PluginInit() {',
    '  sum := 0',
    '  for i := range 6 { if i == 1 { continue }; if i == 4 { break }; sum = sum + i; i = 9 }',
    '  for range -1 { ServerPrint("unreachable") }',
    '  ServerPrint("%d", sum)',
    '}',
  ].join('\n'));
  const { code } = programParts(built);
  assert.deepEqual(code.slice(5, 24), [
    11,0,17,-4,11,0,17,-8,3,-8,12,6,101,53,code[19],3,-8,17,-12,
  ]);
  assert.match(built.listing, /CONST\.ALT +0/);
  const starts = new Map();
  for (let at=0; at<code.length; at+=widthByOpcode[code[at]]) starts.set(at*4,{opcode:code[at],operand:code[at+1]});
  const jumps = [...starts].filter(([,row]) => row.opcode===51);
  assert.ok(jumps.some(([,row]) => starts.get(row.operand)?.opcode===110), 'continue must land on increment');
  assert.ok(jumps.some(([offset,row]) => row.operand>offset && row.operand===code[19]), 'break must leave the loop');
  assert.ok(jumps.some(([offset,row]) => row.operand<offset && row.operand===52), 'jump back to the condition, not initialization');
  assert.equal(built.callCount, 2);
  verifyListing(built);
});

test('rejects excessive range work and keeps range variables scoped', async () => {
  for (const [body, diagnostic] of [
    ['for i := range 65 { ServerPrint("%d",i) }', /at most 64/],
    ['for range "four" {}', /int bound/],
    ['for range 64 { for range 64 { ServerPrint("x") } }', /execution budget/],
    ['for i := range 3 { ServerPrint("%d",i) }; ServerPrint("%d",i)', /Unknown constant "i"/],
    ['continue', /only inside a range loop/],
    ['break', /only inside a range loop/],
  ]) {
    await assert.rejects(compileGoToAmxx('package main\nfunc PluginInit() { '+body+' }'), diagnostic);
  }
  await compileGoToAmxx('package main\nfunc PluginInit() { const n = 3; for range n { for range 2 { break }; continue } }');
});

test('mutates local ints in statements and if initializers with grouping and placement', async () => {
  const built = await compileGoToAmxx([
    'package main',
    'func PluginInit() {',
    '  x := 3',
    '  y := 2',
    '  x += y',
    '  x *= 1 + y',
    '  x -= 1 + y',
    '  x++ // comment at the end of the statement',
    '  x--',
    '  if x++; x > 0 { ServerPrint("%d", x) }',
    '}',
  ].join('\n'));
  assert.match(built.listing, /SMUL/);
  assert.match(built.listing, /SUB\.ALT/);
  assert.equal(built.callCount, 1);
  verifyListing(built);
});

test('rejects invalid mutation targets or use of increment as a value', async () => {
  for (const [body, diagnostic] of [
    ['var ready bool; ready++; if ready {}', /previously declared int/],
    ['const count = 2; count += 1', /previously declared int/],
    ['count++', /previously declared int/],
    ['count := 1; count += "x"; ServerPrint("%d", count)', /integer operand/],
    ['count := 1; ServerPrint("%d", count++)', /Expected "\)"/],
    ['count := 1; count++', /declared but not read/],
  ]) {
    await assert.rejects(compileGoToAmxx('package main\nfunc PluginInit() { '+body+' }'), diagnostic);
  }
  await compileGoToAmxx('package main\nfunc increment(x int) int { x++; return x }\nfunc PluginInit() { ServerPrint("%d", increment(1)) }');
});

test('compares booleans, nested predicates and parenthesized integer expressions', async () => {
  const built = await compileGoToAmxx([
    'package main',
    'func PluginInit() {',
    '  x := 2',
    '  ready := (1 + x) > (2)',
    '  var paused bool',
    '  needsAttention := ready != paused',
    '  if !paused == (ready && needsAttention) && true == false == false { ServerPrint("yes") }',
    '}',
  ].join('\n'));
  assert.ok(programParts(built).code.includes(84), "AMXX OP_NOT canonicalizes boolean cells to 0 or 1");
  assert.match(built.listing, /\bEQ\b/);
  assert.match(built.listing, /\bNEQ\b/);
  verifyListing(built);
  await compileGoToAmxx('package main\nfunc PluginInit() { var true int = 4; if true == 4 { ServerPrint("int") } }');
});

test('rejects ordered bool comparisons and mixed types without treating 0 as false', async () => {
  for (const [body, diagnostic] of [
    ['if true < false {}', /Use == or != to compare bool/],
    ['if true == 1 {}', /Cannot compare bool/],
    ['if (1 < 2) != 0 {}', /Cannot compare bool/],
    ['if 1 < 2 < 3 {}', /Cannot compare bool/],
    ['if (1 + 2) == true {}', /Cannot compare bool/],
  ]) {
    await assert.rejects(compileGoToAmxx('package main\nfunc PluginInit() { '+body+' }'), diagnostic);
  }
});

test('supports Go bitwise precedence, signed complement and clearing bits', async () => {
  const built = await compileGoToAmxx([
    'package main',
    'func PluginInit() {',
    '  mask := 13',
    '  cleared := mask &^ 4',
    '  inverted := ^mask',
    '  mask &^= 4',
    '  mask ^= 3',
    '  mask &= 15',
    '  mask |= 8',
    '  ServerPrint("%d %d %d %d", cleared, inverted, mask, 1 | 2 & 4)',
    '}',
  ].join('\n'));
  assert.match(built.listing, /\bINVERT\b/);
  assert.match(built.listing, /\bAND\b/);
  assert.match(built.listing, /\bOR\b/);
  assert.match(built.listing, /\bXOR\b/);
  verifyListing(built);

  const source = (expr) => 'package main\nfunc PluginInit() { ServerPrint("%d %d %d", '+expr+') }';
  assert.deepEqual(
    (await compileGoToAmxx(source('^0, (2 | 4) &^ 2, 1 | 2 & 4'))).file,
    (await compileGoToAmxx(source('-1, 4, 1'))).file,
  );
  for (const body of ['ServerPrint("%s", ^"text")', 'var ready bool; ready |= 1; if ready {}']) {
    await assert.rejects(compileGoToAmxx('package main\nfunc PluginInit() { '+body+' }'));
  }
});

test('supports constant-count shifts, Go precedence and signed 32-bit shift saturation', async () => {
  const built = await compileGoToAmxx([
    'package main',
    'func PluginInit() {',
    '  x := 3',
    '  x <<= 2',
    '  x >>= 1',
    '  y := -x',
    '  ServerPrint("%d %d %d %d", x << 32, y >> 80, x >> 32, y >> 2)',
    '}',
  ].join('\n'));
  assert.match(built.listing, /SHL\.C\.PRI +2/);
  assert.match(built.listing, /CONST\.ALT +31/);
  assert.match(built.listing, /\bSSHR\b/);
  assert.match(built.listing, /\bZERO\.PRI\b/);
  verifyListing(built);

  const source = (expr) => 'package main\nfunc PluginInit() { ServerPrint("%d %d %d %d", '+expr+') }';
  assert.deepEqual(
    (await compileGoToAmxx(source('1 + 1 << 2, -3 >> 1, 1 << 40 >> 40, -1 >> 999999'))).file,
    (await compileGoToAmxx(source('5, -2, 1, -1'))).file,
  );
  for (const [body, diagnostic] of [
    ['x := 1; ServerPrint("%d", x >> -1)', /non-negative/],
    ['ServerPrint("%d", 1 << -1)', /non-negative/],
    ['ServerPrint("%d", 1 << 999999)', /32768 bits/],
    ['const x int = 1; ServerPrint("%d", x << 31)', /signed 32-bit Pawn cell/],
  ]) {
    await assert.rejects(compileGoToAmxx('package main\nfunc PluginInit() { '+body+' }'), diagnostic);
  }
});

test('supports int and bool helper arguments, boolean returns and nested predicates', async () => {
  const built = await compileGoToAmxx([
    'package main',
    'func PluginInit() {',
    '  available := allowed(3, 8, false && negate(true))',
    '  if available { ServerPrint("%d", score(available || negate(false), 3)) }',
    '}',
    'func allowed(count, limit int, paused bool) bool { return !paused && count < limit }',
    'func negate(ready bool) bool { return !ready }',
    'func score(ready bool, count int) int { if ready { return count }; return 0 }',
  ].join('\n'));
  assert.deepEqual(built.publicNames, ['plugin_init']);
  assert.match(built.listing, /\bJNZ\b/);
  assert.match(built.listing, /\bJZER\b/);
  assert.match(built.listing, /\bCALL\b/);
  verifyListing(built);

  await compileGoToAmxx('package main\nfunc PluginInit() { for range 2 { if allowed(true || false) { ServerPrint("x") } } }\nfunc allowed(ready bool) bool { ready = !ready; return !ready }');
});
test('rejects helper signature mismatches, recursion and bad returns', async () => {
  for (const [source, diagnostic] of [
    ['func check(x bool) bool { return x }; func PluginInit() { if check(1) {} }', /Use a bool variable/],
    ['func check(x bool) bool { return x }; func PluginInit() { ServerPrint("%d", check(true)) }', /returning int/],
    ['func check(x int) bool { return x }; func PluginInit() {}', /Use a bool variable/],
    ['func check(x bool) int { return x }; func PluginInit() {}', /must return an integer/],
    ['func check(x bool) bool { return check(x) }; func PluginInit() {}', /Recursive helper/],
  ]) {
    await assert.rejects(compileGoToAmxx('package main\n'+source), diagnostic);
  }
});

test('supports package and local bool constants, including forward references and shadowing', async () => {
  const built = await compileGoToAmxx([
    'package main',
    'const enabled bool = valid && !false',
    'const valid = ("a" < "z") && 3 < 8',
    'func PluginInit() {',
    '  const local = enabled == true',
    '  if local { ServerPrint("on") }',
    '  if other := local; other { ServerPrint("copy") }',
    '  const true bool = false',
    '  if !true && check(enabled) { ServerPrint("shadowed") }',
    '}',
    'func check(value bool) bool { return value }',
  ].join('\n'));
  assert.equal(built.callCount, 3);
  assert.match(built.listing, /\bCALL\b/);
  verifyListing(built);

  for (const [body, diagnostic] of [
    ['const x = false && 3', /logical operators require bool/],
    ['const x = true + 1', /do not accept bool/],
    ['const x int = true', /got bool/],
    ['const x = false && check(true)', /runtime values, not constants/],
    ['const x = true > false', /Use == or != to compare bool/],
  ]) {
    await assert.rejects(compileGoToAmxx('package main\nfunc PluginInit() { '+body+' }\nfunc check(x bool) bool { return x }'), diagnostic);
  }
  await assert.rejects(compileGoToAmxx('package main\nconst a = b\nconst b = !a\nfunc PluginInit() {}'), /Cyclic constant/);
});

test('supports an integer switch with case scope, default placement, and loop control', async () => {
  const built = await compileGoToAmxx([
    'package main',
    'func PluginInit() {',
    '  total := 0',
    '  for i := range 4 {',
    '    switch i {',
    '    default: total += 10',
    '    case 0, 1:',
    '      increment := i + 1',
    '      total += increment',
    '      if i == 1 { break }',
    '    case 2: continue',
    '    }',
    '    total += 2',
    '  }',
    '  ServerPrint("%d", total)',
    '}',
  ].join('\n'));
  assert.equal(built.callCount, 1);
  assert.match(built.listing, /\bJNZ\b/);
  verifyListing(built);

  const main = 'func PluginInit() { ServerPrint("%d", grade(2)) }';
  await compileGoToAmxx('package main\n' + main + '\nfunc grade(level int) int { switch level { case 2: return 1; default: return 0 } }');
  for (const [body, diagnostic] of [
    ['switch 1 { case 1: case 2-1: }', /Duplicate integer case/],
    ['switch 1 { default: default: }', /only one default/],
    ['switch 0 { case 0: continue }', /only inside a range loop/],
    ['switch 1 { case 1: fallthrough }', /Fallthrough is not supported/],
    ['switch 1 { case 1: n := 0; ServerPrint("%d", n); default: ServerPrint("%d", n) }', /Unknown constant "n"/],
    ['x := 1; switch x { case x: }', /not a constant/],
    ['switch 1 { case ' + [...Array(33).keys()].join(',') + ': }', /At most 32 case values/],
  ]) {
    await assert.rejects(compileGoToAmxx('package main\nfunc PluginInit() { '+body+' }'), diagnostic);
  }
  await assert.rejects(compileGoToAmxx('package main\n' + main + '\nfunc grade(level int) int { switch level { case 2: if level == 2 { break }; return 1; default: return 0 } }'), /Every path through a helper/);
});

test('supports tagless switch, short-circuit case order and bool helper expressions', async () => {
  const built = await compileGoToAmxx([
    'package main',
    'func PluginInit() {',
    '  x := 3',
    '  switch {',
    '  default: ServerPrint("default")',
    '  case x == 0, (x > 0 && allowed(x)): ServerPrint("yes")',
    '  case true: ServerPrint("not reached")',
    '  }',
    '}',
    'func allowed(value int) bool { return value < 8 }',
  ].join('\n'));
  assert.equal(built.callCount, 3);
  assert.match(built.listing, /\bCALL\b/);
  assert.match(built.listing, /\bJNZ\b/);
  verifyListing(built);

  await assert.rejects(compileGoToAmxx('package main\nfunc PluginInit() { switch { case 1: } }'), /Use a bool variable/);
  await assert.rejects(compileGoToAmxx('package main\nfunc PluginInit() { switch { case true: for range 64 { for range 64 { ServerPrint("x") } } } }'), /execution budget/);
});

test('supports scoped initializers in both switch forms', async () => {
  const built = await compileGoToAmxx([
    'package main',
    'func PluginInit() {',
    '  x := 3',
    '  switch x := x + 1; x { case 4: ServerPrint("%d", x); default: ServerPrint("miss") }',
    '  switch x++; { case x == 4: ServerPrint("%d", x) }',
    '}',
  ].join('\n'));
  assert.equal(built.callCount, 3);
  assert.match(built.listing, /\bJNZ\b/);
  verifyListing(built);

  for (const [body, diagnostic] of [
    ['switch x := 1; x {}; ServerPrint("%d", x)', /Unknown constant "x"/],
    ['switch x := 1 { case 1: }', /after the switch initializer/],
    ['switch x := 1; 0 { case 0: }', /declared but not read/],
  ]) {
    await assert.rejects(compileGoToAmxx('package main\nfunc PluginInit() { '+body+' }'), diagnostic);
  }
});

test('enforces lifecycle callback signatures and forbids register_plugin outside init', async () => {
  for (const name of ['PluginPrecache', 'PluginCfg', 'PluginEnd']) {
    await assert.rejects(compileGoToAmxx('package main\nfunc PluginInit() {}\nfunc '+name+'(player int) {}'), /Unexpected callback argument/);
    await assert.rejects(compileGoToAmxx('package main\nfunc PluginInit() {}\nfunc '+name+'() { RegisterPlugin("a", "1", "b") }'), /Call RegisterPlugin from PluginInit/);
    await assert.rejects(compileGoToAmxx('package main\nfunc PluginInit() {}\nfunc '+name+'() int { return 1 }'), /Callbacks cannot return a value/);
  }
});

test('accepts asset precache only in PluginPrecache and checks static paths', async () => {
  const built = await compileGoToAmxx('package main\nfunc PluginInit() {}\nfunc PluginPrecache() { PrecacheModel("models/fixture.mdl"); PrecacheSound("door.wav") }');
  assert.deepEqual(built.nativeNames, ['precache_model', 'precache_sound']);
  verifyListing(built);

  await assert.rejects(compileGoToAmxx('package main\nfunc PluginInit() { PrecacheModel("models/fixture.mdl") }'), /only be called from PluginPrecache/);
  const source = call => 'package main\nfunc PluginInit() {}\nfunc PluginPrecache() { '+call+' }';
  for (const [call, diagnostic] of [
    ['PrecacheModel("../models/fixture.mdl")', /without traversal/],
    ['PrecacheModel("sprites/fixture.spr")', /models\/ path/],
    ['PrecacheSound("sound/player/step.wav")', /without the sound\/ prefix/],
    ['PrecacheSound("step.mp3")', /WAV path/],
    ['PrecacheSound("door.wav", "extra")', /exactly 1 argument/],
  ]) {
    await assert.rejects(compileGoToAmxx(source(call)), diagnostic);
  }
});

test('stores int and bool package state in distinct initialized data cells', async () => {
  const built = await compileGoToAmxx([
    'package main',
    'var score int = base',
    'var active = false',
    'const base = 7',
    'func PluginInit() {',
    '  score += 1',
    '  active = score > 0',
    '  if active { ServerPrint("%d %d", score, readScore()) }',
    '  score := 3',
    '  ServerPrint("%d", score)',
    '}',
    'func readScore() int { return score }',
  ].join('\n'));
  assert.match(built.listing, /STOR\.PRI +0/);
  assert.match(built.listing, /STOR\.PRI +4/);
  assert.match(built.listing, /LOAD\.PRI +0/);
  assert.match(built.listing, /LOAD\.PRI +4/);
  assert.match(built.listing, /STOR\.S\.PRI/);
  verifyListing(built);

  for (const [source, diagnostic] of [
    ['var score = "seven"; func PluginInit() {}', /Only int and bool package/],
    ['var score int = false; func PluginInit() {}', /does not match type/],
    ['var score int = 7; var other = score; func PluginInit() {}', /package variable is not a constant/],
    ['var score = 0; const score = 3; func PluginInit() {}', /Duplicate package declaration/],
    ['var active bool; func PluginInit() { active = 1 }', /Use a bool variable/],
  ]) {
    await assert.rejects(compileGoToAmxx('package main\n'+source), diagnostic);
  }
});

test('spills both helper arguments before the reversed Pawn ABI push', async () => {
  const built = await compileGoToAmxx([
    'package main',
    'var counter int',
    'func PluginInit() { ServerPrint("%d %d %d", counter, concat(step(), step()), counter) }',
    'func step() int { counter++; return counter }',
    'func concat(left, right int) int { return 10 * left + right }',
  ].join('\n'));
  const { code } = programParts(built);
  assert.deepEqual(code.slice(5, 24), [
    1,0,17,-4,39,0,49,code[12],17,-8,39,0,49,code[18],17,-12,41,-12,41,
  ]);
  assert.equal(code[12], code[18], 'both side-effecting calls invoke step before concat');
  assert.match(built.listing, /STOR\.PRI +0/);
  verifyListing(built);
});

test('runtime division and remainder follow Go for signed 32-bit cells', async () => {
  const built = await compileGoToAmxx([
    'package main', 'var left int', 'var right int',
    'var quotient int', 'var remainder int',
    'func PluginInit() { quotient = left; quotient /= right; remainder = left % right }',
  ].join('\n'));
  verifyListing(built);
  const { code } = programParts(built);
  // Execute just the integer instruction subset this test emits. The
  // separate ReHLDS fixture verifies the real AMX opcode implementation.
  function run(a, b) {
    const data = [a, b, 0, 0];
    const slots = new Map(), stack = [];
    let pri = 0, alt = 0, pc = 2;
    for (let budget = 100; budget > 0; budget--) {
      const op = code[pc++];
      switch (op) {
        case 46: break;
        case 44: pc++; break;
        case 1: pri = data[code[pc++] / 4]; break;
        case 15: data[code[pc++] / 4] = pri; break;
        case 3: pri = slots.get(code[pc++]); break;
        case 4: alt = slots.get(code[pc++]); break;
        case 12: alt = code[pc++]; break;
        case 17: slots.set(code[pc++], pri); break;
        case 18: slots.set(code[pc++], alt); break;
        case 33: pri = alt; break;
        case 36: stack.push(pri); break;
        case 42: pri = stack.pop(); break;
        case 43: alt = stack.pop(); break;
        case 48: assert.equal(stack.length, 0); return data.slice(2);
        case 51: pc = code[pc] / 4; break;
        case 64: { const to = code[pc++] / 4; if (pri >= alt) pc = to; break; }
        case 77: {
          if (pri === 0) throw RangeError('division by zero');
          const x = alt >>> 0, y = pri >>> 0;
          pri = Math.trunc(x / y) | 0;
          alt = (x % y) | 0;
          break;
        }
        case 83: pri ^= alt; break;
        case 85: pri = (-pri) | 0; break;
        case 89: pri = 0; break;
        default: assert.fail('Unexpected opcode '+op);
      }
    }
    assert.fail('No RETN within the execution budget.');
  }
  const values = [-2147483648, -2147483647, -65535, -7, -3, -1, 0, 1, 3, 7, 65535, 2147483647];
  for (const a of values) {
    for (const b of values.filter(n => n !== 0)) {
      const expected = [BigInt(a) / BigInt(b), BigInt(a) % BigInt(b)].map(n => Number(BigInt.asIntN(32, n)));
      assert.deepEqual(run(a, b), expected, a+' / '+b);
    }
    assert.throws(() => run(a, 0), /division by zero/);
  }
  await assert.rejects(compileGoToAmxx('package main\nfunc PluginInit() { x := 3; x %= 1 - 1; ServerPrint("%d", x) }'), /by zero/);
});

test('exports client_disconnected and reads only the first AMXX argument', async () => {
  const built = await compileGoToAmxx('package main\nfunc PluginInit() {}\nfunc ClientDisconnected(slot int) { ServerPrint("%d", slot) }');
  assert.deepEqual(built.publicNames, ['client_disconnected', 'plugin_init']);
  assert.match(built.listing, /ADDR\.PRI +12/);
  verifyListing(built);

  for (const [decl, reason] of [
    ['ClientDisconnected() {}', /Declare one player argument/],
    ['ClientDisconnected(slot bool) {}', /ClientDisconnected requires one int/],
    ['ClientDisconnected(slot int, drop bool) {}', /Unexpected callback argument/],
    ['ClientDisconnected(slot int) { ClientPrint(slot, "bye") }', /ClientPrint requires the named player argument of ClientPutInServer/],
  ]) {
    await assert.rejects(compileGoToAmxx('package main\nfunc PluginInit() {}\nfunc '+decl), reason);
  }
});

test('allocates fixed package arrays and bounds-checks dynamic indexing', async () => {
  const built = await compileGoToAmxx([
    'package main', 'var scalar int = 2', 'var items [3]int', 'var end int = 7',
    'func PluginInit() { items[1] = 3 }',
    'func ClientPutInServer(id int) { items[id] = items[id] + scalar + end; ServerPrint("%d", items[id]) }',
  ].join('\n'));
  const { data } = programParts(built);
  assert.deepEqual(data.slice(0, 5), [2,0,0,0,7]);
  assert.match(built.listing, /STOR\.PRI +8/);
  assert.match(built.listing, /BOUNDS +2/);
  assert.match(built.listing, /IDXADDR[\s\S]*STOR\.I/);
  assert.match(built.listing, /IDXADDR[\s\S]*LOAD\.I/);
  verifyListing(built);

  for (const [declaration, body, error] of [
    ['var data [0]int', '', /length from 1 to 64/],
    ['var data [65]int', '', /length from 1 to 64/],
    ['var data [2]string', '', /Only int, bool and float32 elements/],
    ['var data [2]int', 'data[-1] = 1', /out of bounds/],
    ['var data [2]int', 'ServerPrint("%d", data[2])', /out of bounds/],
    ['var data [2]int', 'data[true] = 1', /index must be an integer/],
    ['var data int', 'data[0] = 1', /visible fixed array/],
    ['var data [2]int', 'data := 2; ServerPrint("%d", data); data[0] = 1', /visible fixed array/],
  ]) {
    await assert.rejects(compileGoToAmxx('package main\n'+declaration+'\nfunc PluginInit() { '+body+' }'), error);
  }
});

test('lowers typed engine getters and their Pawn argument and return ABI', async () => {
  const built = await compileGoToAmxx('package main\nfunc PluginInit() { if IsUserConnected(1) { ServerPrint("%d", GetPlayersNum()) } }');
  const { code } = programParts(built);
  assert.deepEqual(built.nativeNames, ['is_user_connected', 'get_playersnum', 'server_print']);
  assert.deepEqual(code.slice(5, 14), [11,1,36,39,4,123,0,44,8]);
  const defaultFlag = code.indexOf(123, 14);
  assert.deepEqual(code.slice(defaultFlag - 4, defaultFlag + 4), [39,0,39,4,123,1,44,8]);
  assert.equal(built.callCount, 3);
  verifyListing(built);

  for (const [body, error] of [
    ['GetPlayersNum()', /Use the return value/],
    ['ServerPrint("%d", GetPlayersNum(1))', /Expected 0 argument/],
    ['if IsUserConnected(true) {}', /integer slot/],
    ['ServerPrint("%d", IsUserConnected(1))', /returns bool, not int/],
    ['if GetPlayersNum() {}', /Use a bool variable/],
    ['const count = GetPlayersNum()', /runtime values, not constants/],
  ]) {
    await assert.rejects(compileGoToAmxx('package main\nfunc PluginInit() { '+body+' }'), error);
  }
});

test('uses fixed bool arrays in assignments, comparisons and short-circuit conditions', async () => {
  const built = await compileGoToAmxx([
    'package main', 'var enabled [33]bool',
    'func PluginInit() { enabled[0] = true }',
    'func ClientPutInServer(id int) { if !enabled[id] && IsUserConnected(id) { enabled[id] = true }; if enabled[id] == enabled[0] { ServerPrint("%d", id) } }',
  ].join('\n'));
  assert.match(built.listing, /BOUNDS +32/);
  assert.match(built.listing, /LOAD\.I[\s\S]*NOT/);
  assert.match(built.listing, /STOR\.I/);
  verifyListing(built);

  for (const [body, error] of [
    ['enabled[0] = 1', /bool variable/],
    ['ServerPrint("%d", enabled[0])', /bool array element is not an integer/],
    ['if enabled[0] == 1 {}', /Cannot compare bool/],
    ['if enabled[0] < true {}', /Use == or !=/],
  ]) {
    await assert.rejects(compileGoToAmxx('package main\nvar enabled [2]bool\nfunc PluginInit() { '+body+' }'), error);
  }
  await assert.rejects(compileGoToAmxx('package main\nvar enabled [2]int\nfunc PluginInit() { enabled[0] = true }'), /only integer elements/);
});

test('evaluates a runtime integer range bound once and checks its work cap', async () => {
  const built = await compileGoToAmxx([
    'package main', 'var calls int',
    'func bound() int { calls++; return GetMaxPlayers() }',
    'func PluginInit() {',
    '  total := 0',
    '  for i := range bound() { if i == 1 { continue }; if i > 2 { break }; total += i }',
    '  ServerPrint("%d %d", total, calls)',
    '}',
  ].join('\n'));
  assert.equal((built.listing.match(/\bCALL\b/g) ?? []).length, 1);
  assert.match(built.listing, /JSGEQ[\s\S]*ZERO\.PRI[\s\S]*BOUNDS +64/);
  assert.match(built.listing, /native get_maxplayers/);
  assert.match(built.listing, /LOAD\.S\.ALT/);
  verifyListing(built);

  await assert.rejects(compileGoToAmxx('package main\nfunc PluginInit() { n := 2; for range n { for range n { ServerPrint("x") } } }'), /execution budget/);
});

test('emits all eight create_cvar cells and a safe name-based integer read', async () => {
  const built = await compileGoToAmxx('package main\nconst name = "go_lab_budget"\nfunc PluginInit() { CreateIntCvar(name, -7); ServerPrint("%d", GetCvarNum(name)) }');
  const { code, data } = programParts(built);
  assert.deepEqual(built.nativeNames, ['create_cvar', 'get_cvar_num', 'server_print']);
  assert.equal(built.callCount, 3);
  assert.match(built.listing, /PUSH\.C +32\n[^\n]*SYSREQ\.C +0[^\n]*create_cvar\n[^\n]*STACK +36/);
  const create = code.indexOf(123);
  const get = code.indexOf(123, create + 1);
  assert.equal(code[create - 3], code[get - 3], 'both native calls take the same name string address');
  const asString = index => Buffer.from(data.slice(index / 4, data.indexOf(0, index / 4))).toString();
  assert.equal(asString(code[create - 3]), 'go_lab_budget');
  assert.equal(asString(code[create - 5]), '-7');
  verifyListing(built);

  for (const [body, error] of [
    ['CreateIntCvar("too long", 7)', /constant ConVar name/],
    ['CreateIntCvar("test", 16777217)', /constant integer ConVar default/],
    ['CreateIntCvar("test", true)', /constant integer ConVar default/],
    ['n := 2; CreateIntCvar("test", n)', /not a constant/],
    ['ServerPrint("%d", GetCvarNum("not a name"))', /constant ConVar name/],
  ]) {
    await assert.rejects(compileGoToAmxx('package main\nfunc PluginInit() { '+body+' }'), error);
  }
  await assert.rejects(compileGoToAmxx('package main\nfunc PluginInit() {}\nfunc PluginCfg() { CreateIntCvar("test", 7) }'), /only be called from PluginInit/);
});

test('guards variable shift counts rather than using x86 masked counts', async () => {
  const built = await compileGoToAmxx([
    'package main', 'var value int', 'var count int',
    'var left int', 'var right int',
    'func PluginInit() { left = value; left <<= count; right = value >> count }',
  ].join('\n'));
  verifyListing(built);

  function run(v, n) {
    const { code } = programParts(built);
    const data = [v, n, 0, 0], stack = [];
    let pri = 0, alt = 0, pc = 2;
    for (let budget = 100; budget > 0; budget--) {
      const op = code[pc++];
      switch (op) {
        case 46: break;
        case 1: pri = data[code[pc++] / 4]; break;
        case 15: data[code[pc++] / 4] = pri; break;
        case 12: alt = code[pc++]; break;
        case 35: [pri, alt] = [alt, pri]; break;
        case 36: stack.push(pri); break;
        case 42: pri = stack.pop(); break;
        case 43: alt = stack.pop(); break;
        case 48: assert.equal(stack.length, 0); return data.slice(2);
        case 51: pc = code[pc] / 4; break;
        case 64: { const to = code[pc++] / 4; if (pri >= alt) pc = to; break; }
        case 65: pri <<= alt; break;
        case 67: pri >>= alt; break;
        case 89: pri = 0; break;
        case 121: if ((pri >>> 0) > code[pc++]) throw RangeError('negative shift'); break;
        default: assert.fail('Unexpected opcode '+op);
      }
    }
    assert.fail('No RETN within the execution budget.');
  }
  for (const v of [-2147483648, -7, -1, 0, 1, 7, 2147483647]) {
    for (const n of [0,1,7,30,31,32,33,64,1000,2147483647]) {
      const expected = n < 32 ? [v << n, v >> n] : [0, v < 0 ? -1 : 0];
      assert.deepEqual(run(v, n), expected);
    }
    assert.throws(() => run(v, -1), /negative shift/);
  }
});

test('emits the one-shot task callback, float delay and plugin-local cancel', async () => {
  const built = await compileGoToAmxx('package main\nfunc PluginInit() { SetTask(200, 101) }\nfunc TaskTick(id int) { ServerPrint("%d", id) }\nfunc PluginCfg() { CancelTask(101) }');
  const { code, data } = programParts(built);
  assert.deepEqual(built.publicNames, ['go_lab_task_tick', 'plugin_cfg', 'plugin_init']);
  assert.deepEqual(built.nativeNames, ['set_task', 'server_print', 'remove_task']);
  assert.match(built.listing, /PUSH\.C +28\n[^\n]*SYSREQ\.C +0[^\n]*set_task\n[^\n]*STACK +32/);
  const set = code.indexOf(123);
  const delay = new DataView(new ArrayBuffer(4));
  delay.setInt32(0, code[set - 3], true);
  assert.equal(delay.getFloat32(0, true), Math.fround(0.2));
  const cb = code[set - 5] / 4;
  assert.equal(Buffer.from(data.slice(cb, data.indexOf(0, cb))).toString(), 'go_lab_task_tick');
  assert.equal(code[set - 7], 101);
  const remove = code.lastIndexOf(123);
  assert.deepEqual(code.slice(remove - 6, remove), [39, 0, 39, 101, 39, 8]);
  assert.match(built.listing, /public go_lab_task_tick[\s\S]*ADDR\.PRI +12/);
  verifyListing(built);

  for (const [body, error] of [
    ['SetTask(200, 1)', /Declare func TaskTick/],
    ['if true { SetTask(200, 1) }', /outside a branch or loop/],
    ['CancelTask(0)', /positive constant integer task ID/],
  ]) {
    await assert.rejects(compileGoToAmxx('package main\nfunc PluginInit() { '+body+' }'), error);
  }
  await assert.rejects(compileGoToAmxx('package main\nfunc PluginInit() { SetTask(99, 1) }\nfunc TaskTick(id int) {}'), /100 to 3600000 milliseconds/);
});

test('zeros stack-local arrays at their declaration and uses frame-relative addressing', async () => {
  const built = await compileGoToAmxx([
    'package main', 'var scratch [3]int',
    'func PluginInit() {',
    '  scratch[0] = 3',
    '  for i := range 3 { const length = 3; var scratch [length]int; scratch[i] = i; ServerPrint("%d", scratch[0]) }',
    '  ServerPrint("%d", scratch[0])',
    '}',
  ].join('\n'));
  assert.match(built.listing, /FILL +12/);
  assert.match(built.listing, /BOUNDS +2[\s\S]*ADDR\.ALT +-/);
  assert.match(built.listing, /STOR\.I/);
  assert.match(built.listing, /STOR\.PRI +0/);
  verifyListing(built);

  for (const [body, error] of [
    ['var a [0]int', /constant local array length/],
    ['var a [64]int; var b [64]int; var c [1]int', /128 local array cells/],
    ['var a [1]int; a[1] = 0', /out of bounds/],
    ['var a [1]int; a[0] = 0', /declared but not read/],
    ['x := 2; var a [x]int', /not a constant/],
    ['var a [1]int = 0', /assign elements separately/],
  ]) {
    await assert.rejects(compileGoToAmxx('package main\nfunc PluginInit() { '+body+' }'), error);
  }
});

test('folds fixed array sizes and UTF-8 string lengths without runtime calls', async () => {
  const built = await compileGoToAmxx([
    'package main', 'const size = cap(slots)', 'var slots [len(label)]bool', 'const label = "dé"',
    'func PluginInit() { var scratch [size]int; const n = len(scratch); for i := range cap(scratch) { ServerPrint("%d %d %d", i, n, len(label)) } }',
  ].join('\n'));
  assert.deepEqual(built.nativeNames, ['server_print']);
  assert.match(built.listing, /FILL +12/);
  verifyListing(built);

  for (const [source, error] of [
    ['var slots [len(slots)]bool; func PluginInit() {}', /Cyclic fixed array length/],
    ['func PluginInit() { ServerPrint("%d", len()) }', /requires one argument/],
    ['func PluginInit() { ServerPrint("%d", cap("text")) }', /cap accepts a named fixed array/],
    ['func PluginInit() { ServerPrint("%d", len(1)) }', /len accepts a named fixed array or a constant string/],
    ['func PluginInit() { len := 2; ServerPrint("%d", len(1)) }', /visible Go Lab helper/],
  ]) {
    await assert.rejects(compileGoToAmxx('package main\n'+source), error);
  }
  const shadow = await compileGoToAmxx('package main\nfunc PluginInit() { ServerPrint("%d", len(3)) }\nfunc len(n int) int { return n + 4 }');
  assert.match(shadow.listing, /\bCALL\b/);
});

test('array range snapshots only when values are requested, with bool and local arrays', async () => {
  const built = await compileGoToAmxx([
    'package main', 'var items [3]int',
    'func PluginInit() {',
    ' for i, old := range items { if i > 0 { continue }; items[i] = old + 1 }',
    ' var flags [2]bool',
    ' for _, flag := range flags { if flag { break } }',
    ' for i, _ := range items { ServerPrint("%d", i) }',
    ' for range flags { break }',
    '}',
  ].join('\n'));
  assert.deepEqual(built.listing.split('\n').filter(line => /\bMOVS\b/.test(line)).map(line => Number(line.match(/MOVS\s+(\d+)/)[1])), [12, 8]);
  verifyListing(built);

  for (const [body, error] of [
    ['for i, v := range 3 {}', /Only fixed array range supports two/],
    ['var data [2]int; for i, i := range data {}', /Duplicate range variable/],
    ['var data [2]int; for i, old := range data { ServerPrint("%d", i) }', /old" is declared but not read/],
    ['var data [64]int; var other [1]int; for _, n := range data { ServerPrint("%d", n) }; for range other { break }', /128 local array cells/],
  ]) {
    await assert.rejects(compileGoToAmxx('package main\nfunc PluginInit() { '+body+' }'), error);
  }
});

test('sets fixed array literal values by source order, fills holes and resolves lexical scopes', async () => {
  const built = await compileGoToAmxx([
    'package main', 'var items = [4]int{1: 5, 9}', 'var flags [2]bool = [2]bool{1: true}',
    'func PluginInit() { items := [2]int{1: items[1], 0: GetMaxPlayers()}; ServerPrint("%d %d", items[0], items[1]) }',
  ].join('\n'));
  assert.deepEqual(programParts(built).data.slice(0, 6), [0,5,9,0,0,1]);
  assert.match(built.listing, /FILL +8[\s\S]*LOAD\.PRI +4[\s\S]*native get_maxplayers/);
  verifyListing(built);

  for (const [body, error] of [
    ['var a [2]int = [3]int{}; ServerPrint("%d", len(a))', /must match the declaration/],
    ['var a = [1]int{true}; ServerPrint("%d", len(a))', /only integer elements/],
    ['a := [2]int{0: 1, 0: 2}; ServerPrint("%d", len(a))', /Duplicate array literal index/],
    ['a := [2]int{2: 1}; ServerPrint("%d", len(a))', /constant index within range/],
    ['a := [2]int{1, 2, 3}; ServerPrint("%d", len(a))', /entry is out of bounds/],
  ]) {
    await assert.rejects(compileGoToAmxx('package main\nfunc PluginInit() { '+body+' }'), error);
  }
  await assert.rejects(compileGoToAmxx('package main\nvar items = [2]int{GetMaxPlayers()}\nfunc PluginInit() {}'), /runtime values, not constants/);
});

test('copies and compares matching fixed arrays with no copy for self-assignment', async () => {
  const built = await compileGoToAmxx([
    'package main', 'var source [2]bool', 'var sink [2]bool',
    'func PluginInit() {',
    '  local := source',
    '  local = local',
    '  if source == local { sink = local }',
    '  if sink != local { ServerPrint("different") }',
    '}',
  ].join('\n'));
  assert.equal((built.listing.match(/\bMOVS +8\b/g) ?? []).length, 2);
  assert.equal((built.listing.match(/\bCMPS +8\b/g) ?? []).length, 2);
  verifyListing(built);

  for (const [body, error] of [
    ['var other [1]int; other = source', /assignment requires matching/],
    ['var other [1]bool; if source == other {}', /must have the same size/],
    ['var other [2]bool; if source < other {}', /only be compared with/],
    ['if source == 0 {}', /must have the same size/],
    ['var spare int = source; ServerPrint("%d", spare)', /assignment requires matching/],
  ]) {
    await assert.rejects(compileGoToAmxx('package main\nvar source [2]bool\nfunc PluginInit() { '+body+' }'), error);
  }
});

test('compiles three-part and condition-only for loops with guarded body and scoped init', async () => {
  const built = await compileGoToAmxx([
    'package main', 'var count int',
    'func PluginInit() {',
    ' for i := 0; i < 4; i++ { if i == 1 { continue }; count += i }',
    ' for count > 0 { count-- }',
    ' for { break }',
    ' for ; count < 0; { count++ }',
    '}',
  ].join('\n'));
  assert.equal((built.listing.match(/\bBOUNDS +63\b/g) ?? []).length, 4);
  verifyListing(built);

  for (const [body, error] of [
    ['for i := 0; i < 4; i++ {}; ServerPrint("%d", i)', /Unknown constant "i"/],
    ['for 4 {}', /Use a bool variable/],
    ['for ; true; i := 0 {}', /post statement needs an assignment/],
    ['for { for { ServerPrint("x") } }', /execution budget/],
  ]) {
    await assert.rejects(compileGoToAmxx('package main\nfunc PluginInit() { '+body+' }'), error);
  }
});

test('repeats constant expressions with the current iota, resets groups and keeps lexical scope', async () => {
  const withIota = await compileGoToAmxx([
    'package main', 'const (first int = 100 + iota; _; third; doubled = third + iota; last)',
    'const zero = iota',
    'func PluginInit() {',
    '  const (a = 1 << iota; b; c)',
    '  const iota = 9',
    '  const (j = iota; k)',
    '  ServerPrint("%d %d %d %d %d %d %d %d", first, third, doubled, last, zero, c, j, k)',
    '}',
  ].join('\n'));
  const expanded = await compileGoToAmxx('package main\nfunc PluginInit() { ServerPrint("%d %d %d %d %d %d %d %d",100,102,105,106,0,4,9,9) }');
  assert.deepEqual(withIota.file, expanded.file);
  verifyListing(withIota);
  const scope = await compileGoToAmxx('package main\nconst iota = 5\nconst (a = iota; b)\nfunc PluginInit() { ServerPrint("%d %d", a, b) }');
  const same = await compileGoToAmxx('package main\nfunc PluginInit() { ServerPrint("%d %d", 5, 5) }');
  assert.deepEqual(scope.file, same.file);
  await assert.rejects(compileGoToAmxx('package main\nconst (_ = 1 << iota; _ = 1/0)\nfunc PluginInit() {}'), /by zero/);
});

test('parallel scalar assignment snapshots operands before writes, including blanks and repeated targets', async () => {
  const built = await compileGoToAmxx([
    'package main', 'var count = 4',
    'func PluginInit() {',
    '  old := count + 1',
    '  ready := true',
    '  count, old, _, ready = old, count, GetMaxPlayers(), !ready',
    '  old, old = 12, 13',
    '  _ = GetMaxPlayers()',
    '  if ready { ServerPrint("unexpected") }; ServerPrint("%d %d", count, old)',
    '}',
  ].join('\n'));
  assert.ok(built.nativeNames.includes('get_maxplayers'));
  assert.equal((built.listing.match(/; native get_maxplayers\b/g) ?? []).length, 2);
  verifyListing(built);

  for (const [body, error] of [
    ['x := 1; x, _ = 2', /one expression per target/],
    ['x := 1; x, _ = 2, 3, 4', /one expression per target/],
    ['x, _ = 2, 3', /previously declared scalar variable/],
    ['x := 1; x, _ = false, 3', /boolean value to an int/],
    ['x := true; x, _ = 1, 3', /bool variable/],
    ['x, _ := 1, 2; x, _ := 3, 4', /at least one new variable/],
  ]) {
    await assert.rejects(compileGoToAmxx('package main\nfunc PluginInit() { '+body+' }'), error);
  }
});

test('infers named fixed array lengths from the largest actual index', async () => {
  const source = `package main
const last = len(values)
var values = [...]int{4: 2, 0: 1, 8}
func PluginInit() {
  local := [...]bool{3: true, false, 0: true}
  var twin [5]bool = [...]bool{0: true, 3: true, false}
  if local == twin { ServerPrint("%d %d %d", last, cap(local), values[1]) }
}`;
  const result = await compileGoToAmxx(source);
  const expanded = await compileGoToAmxx(source.replaceAll('[...]', '[5]'));
  assert.deepEqual(result.file, expanded.file);
  verifyListing(result);
  for (const [prefix, statement, error] of [
    ['', 'x := [...]int{}', /nonempty inferred/],
    ['', 'x := [...]int{64: 1}', /constant index within range/],
    ['', 'x := [...]int{63: 1, 2}', /out of bounds/],
    ['', 'x := [...]bool{1: true, 1: false}', /Duplicate array literal index/],
    ['', 'var x [2]int = [...]int{1}', /length and element type/],
    ['var x = [...]int{cap(x): 1}\n', '', /Cyclic fixed array length/],
  ]) {
    await assert.rejects(compileGoToAmxx('package main\n'+prefix+'func PluginInit() { '+statement+' }'), error);
  }
});

test('multi-name short declarations infer scalar types with Go scope and same-block reuse', async () => {
  const built = await compileGoToAmxx(`package main
var base = 4
func PluginInit() {
  base, ready := base + 1, true
  base, snapshot, _ := 9, base, GetMaxPlayers()
  if ready {
    base, diff := base + 3, base - snapshot
    ServerPrint("%d %d", base, diff)
  }
  ServerPrint("%d %d", base, snapshot)
}`);
  verifyListing(built);
  assert.match(built.listing, /native get_maxplayers/);
  for (const [body, error] of [
    ['x, x := 1, 2', /Repeated target/],
    ['_, _ := 1, 2', /at least one new variable/],
    ['x := 1; x, y := true, false', /boolean value to an int/],
    ['x, RegisterPlugin := 1, 2', /reserved by this target/],
    ['x, y := y, 4', /(?:Unknown constant "y"|"y" is not yet in scope)/],
    ['const x = 1; x, y := 2, 4', /previously declared scalar variable/],
  ]) {
    await assert.rejects(compileGoToAmxx('package main\nfunc PluginInit() { '+body+' }'), error);
  }
});

test('emits the finite task repeat count and validates bounds', async () => {
  const built = await compileGoToAmxx('package main\nfunc PluginInit(){ SetRepeatingTask(250, 201, 3) }\nfunc TaskTick(_ int) {}');
  verifyListing(built);
  const { code, data } = programParts(built);
  const call = code.indexOf(123); // SYSREQ.C
  const flags = code[call - 13] / 4;
  assert.equal(code[call - 15], 3);
  assert.deepEqual(data.slice(flags, flags + 2), ['a'.charCodeAt(0), 0]);
  assert.equal(code[call - 7], 201);
  assert.notDeepEqual(built.file, (await compileGoToAmxx('package main\nfunc PluginInit(){ SetTask(250, 201) }\nfunc TaskTick(_ int) {}')).file);
  for (const [body, error] of [
    ['SetRepeatingTask(250, 201, 0)', /task execution count from 1 to 64/],
    ['SetRepeatingTask(250, 201, 65)', /task execution count from 1 to 64/],
    ['var count int; SetRepeatingTask(250, 201, count)', /not a constant/],
    ['if true { SetRepeatingTask(250, 201, 3) }', /outside a branch or loop/],
  ]) {
    await assert.rejects(compileGoToAmxx('package main\nfunc PluginInit(){ '+body+' }\nfunc TaskTick(_ int) {}'), error);
  }
  await assert.rejects(compileGoToAmxx('package main\nfunc PluginInit(){ SetRepeatingTask(250, 201, 3) }'), /Declare func TaskTick/);
});

test('formats native strings from distinct, bounded caller-frame buffers', async () => {
  const built = await compileGoToAmxx('package main\nfunc PluginInit() { ServerPrint("%s %s", GetMapName(), GetUserName(GetMaxPlayers())) }');
  verifyListing(built);
  assert.deepEqual(built.nativeNames, ['get_mapname', 'get_maxplayers', 'get_user_name', 'server_print']);
  const { code } = programParts(built);
  const callIndices = [];
  for (let i = 0; i < code.length; i += widthByOpcode[code[i]]) {
    if (code[i] === 123) callIndices.push(i);
  }
  const [map, , player, print] = callIndices;
  assert.deepEqual(code.slice(map - 7, map), [39, 63, 13, -256, 36, 39, 8]);
  assert.deepEqual(code.slice(player - 9, player), [39, 63, 13, -512, 36, 41, -516, 39, 12]);
  assert.deepEqual(code.slice(print - 10, print - 4), [13, -512, 36, 13, -256, 36]);

  for (const [body, error] of [
    ['ServerPrint("%s", GetMapName(1))', /Expected 0 argument/],
    ['ServerPrint("%s", GetUserName(true))', /expects an integer slot/],
    ['ServerPrint("%d", GetMapName())', /returns string, not int/],
    ['ServerPrint(GetMapName())', /not as the format string/],
    ['ServerPrint("%s%s%s%s%s%s%s%s%s", GetMapName(), GetMapName(), GetMapName(), GetMapName(), GetMapName(), GetMapName(), GetMapName(), GetMapName(), GetMapName())', /At most 8 runtime text buffers/],
  ]) {
    await assert.rejects(compileGoToAmxx('package main\nfunc PluginInit() { '+body+' }'), error);
  }
});

test('copies local strings and retains byte lengths across native and literal assignments', async () => {
  const built = await compileGoToAmxx(`package main
const suffix = "!"
func PluginInit() {
  var current string
  ServerPrint("%s %d", current, len(current))
  current = GetMapName()
  snapshot := current
  current = "π" + suffix
  ServerPrint("%s %d %s %d", snapshot, len(snapshot), current, len(current))
}`);
  verifyListing(built);
  assert.deepEqual(built.nativeNames, ['server_print', 'get_mapname']);
  assert.equal((built.listing.match(/MOVS +260/g) ?? []).length, 3);
  assert.match(built.listing, /native get_mapname\n[^\n]*STACK +12\n[^\n]*STOR\.S\.PRI +-4/);
  const { data } = programParts(built);
  assert.ok(data.some((x, i) => x === 207 && data[i + 1] === 128 && data[i + 2] === 33 && data[i + 64] === 3));
  for (const [body, error] of [
    ['var x string = 1', /Expected a string argument/],
    ['var x string = "a\\x00b"', /cannot contain NUL/],
    ['var x string = "'+'a'.repeat(64)+'"', /at most 63 bytes/],
    ['var x string; x -= "a"', /previously declared int variable/],
    ['var x string; ServerPrint("%d", cap(x))', /cap accepts a named fixed array/],
    ['var x string; ServerPrint(x)', /not as the format string/],
    ['var x string; x, a := "a", 3; ServerPrint("%d", a)', /only int and bool/],
  ]) {
    await assert.rejects(compileGoToAmxx('package main\nfunc PluginInit() { '+body+' }'), error);
  }
  await compileGoToAmxx('package main\nfunc size() int { s := "hi"; return len(s) }\nfunc PluginInit() { ServerPrint("%d", size()) }');
  await compileGoToAmxx('package main\nfunc PluginInit() { x := "'+'a'.repeat(63)+'"; ServerPrint("%s", x) }');
});


test('orders local strings using case-sensitive byte comparison and folds constant comparisons', async () => {
  const built = await compileGoToAmxx(`package main
func PluginInit() {
  first := "Z"
  other := "π"
  if first < other && other >= "π" && first != "z" { ServerPrint("bytes") }
  if first <= first && "\\x00" < "Z" { ServerPrint("self") }
}`);
  verifyListing(built);
  assert.deepEqual(built.nativeNames, ['strcmp', 'server_print']);
  assert.equal((built.listing.match(/native strcmp/g) ?? []).length, 3);
  assert.match(built.listing, /native strcmp\n[^\n]*STACK +16\n[^\n]*CONST\.ALT +0\n[^\n]*SLESS/);
  for (const [body, error] of [
    ['text := "x"; if text == 2 {}', /Expected a string argument/],
    ['text := "x"; if text == "x\\x00" {}', /cannot contain NUL/],
    ['text := "x"; if text == GetMapName() {}', /runtime values, not constants/],
  ]) {
    await assert.rejects(compileGoToAmxx('package main\nfunc PluginInit() { '+body+' }'), error);
  }
});

test('concatenates owned strings with a checked length and commits the target last', async () => {
  const built = await compileGoToAmxx(`package main
func PluginInit() {
  name := "π"
  name += name + "!"
  ServerPrint("%s %d", name, len(name))
}`);
  verifyListing(built);
  assert.deepEqual(built.nativeNames, ['add', 'server_print']);
  assert.match(built.listing, /BOUNDS +63[\s\S]*native add[\s\S]*MOVS +260[\s\S]*native server_print/);
  assert.equal((built.listing.match(/native add/g) ?? []).length, 3);
  await assert.rejects(compileGoToAmxx('package main\nfunc PluginInit(){ s := "x"; s = s + 3; ServerPrint("%s", s) }'), /Expected a string argument/);
});

test('indexes local strings as UTF-8 bytes with explicit int conversion and length bounds', async () => {
  const built = await compileGoToAmxx(`package main
func PluginInit() {
  text := "π!"
  i := 1
  ServerPrint("%d %d %d", int(text[0]), int(text[i]), int(text[2]))
}`);
  verifyListing(built);
  assert.deepEqual(built.nativeNames, ['server_print']);
  assert.equal((built.listing.match(/BOUNDS +62/g) ?? []).length, 6);
  assert.equal((built.listing.match(/IDXADDR/g) ?? []).length, 3);
  for (const [body, error] of [
    ['text := "x"; ServerPrint("%d", text[0])', /Convert a string byte explicitly/],
    ['text := "x"; ServerPrint("%d", int(text[-1]))', /outside the runtime string capacity/],
    ['text := "x"; ServerPrint("%d", int(text[63]))', /outside the runtime string capacity/],
    ['text := "x"; ServerPrint("%d", int(text[true]))', /index must be an integer/],
  ]) {
    await assert.rejects(compileGoToAmxx('package main\nfunc PluginInit() { '+body+' }'), error);
  }
  // The compiler must not fold the contents or bypass actual-length checking.
  const empty = await compileGoToAmxx('package main\nfunc PluginInit() { var text string; ServerPrint("%d", int(text[0])) }');
  assert.match(empty.listing, /BOUNDS +62[\s\S]*BOUNDS +62[\s\S]*IDXADDR/);
});

test('copies string helper parameters and writes each result to caller-owned storage', async () => {
  const built = await compileGoToAmxx(`package main
func format(text string, loud bool) string {
  if loud { text += "!" }
  return text
}
func first(text string) int { return int(text[0]) }
func fixed() string { return format("ok", true) }
func PluginInit() {
  text := "π"
  before := format(text, true)
  text = format(text, false)
  ServerPrint("%s %s %d %s", before, text, first(text), fixed())
}`);
  verifyListing(built);
  assert.deepEqual(built.nativeNames, ['server_print', 'add']);
  assert.match(built.listing, /LOAD\.S\.PRI +12[^\n]*\n[^\n]*ADDR\.ALT[\s\S]*MOVS +260/);
  assert.match(built.listing, /LOAD\.S\.ALT +20[^\n]*\n[^\n]*MOVS +260/);
  assert.equal((built.listing.match(/\bCALL\b/g) ?? []).length, 5);
  for (const [source, error] of [
    ['func size(s string) int { return len(s) }\nfunc PluginInit(){ServerPrint("%d", size(5))}', /Expected a string argument/],
    ['func copyText(s string) string { return copyText(s) }\nfunc PluginInit(){}', /Recursive helper/],
    ['func noNative() string { return GetMapName() }\nfunc PluginInit(){}', /from callbacks, not private helpers/],
  ]) await assert.rejects(compileGoToAmxx('package main\n'+source), error);
});

test('rejects a chain of individually valid string helpers that exceeds the AMX stack', async () => {
  const functions = Array.from({ length: 10 }, (_, i) =>
    `func h${i}(s string) string { s += "!"; s0 := s; s1 := s0; s2 := s1; s3 := s2; return ${i === 9 ? 's3' : `h${i + 1}(s3)`} }`);
  await assert.rejects(compileGoToAmxx('package main\n' + functions.join('\n') +
    '\nfunc PluginInit(){ ServerPrint("%s", h0("ping")) }'), /String helper call chain exceeds the AMX stack budget/);
});

test('uses the generated native table with explicit Pawn argument order and forward exports', async () => {
  const built = await compileGoToAmxx(`package main
func PluginInit(){ if IsLinuxServer() { ServerPrint("%d", Clamp(7, 1, 6)) } }
func PluginCfg() {}
`);
  verifyListing(built);
  assert.deepEqual(built.publicNames, ['plugin_cfg', 'plugin_init']);
  assert.deepEqual(built.nativeNames, ['is_linux_server', 'clamp', 'server_print']);
  assert.match(built.listing, /PUSH\.S +-12[^\n]*\n[^\n]*PUSH\.S +-8[^\n]*\n[^\n]*PUSH\.S +-4[^\n]*\n[^\n]*PUSH\.C +12[^\n]*\n[^\n]*native clamp/);
  await assert.rejects(compileGoToAmxx('package main\nfunc PluginInit(){ ServerPrint("%d", Clamp(7)) }'), /Expected 3 argument/);
  await assert.rejects(compileGoToAmxx('package main\nfunc PluginInit(){ ServerPrint("%d", Clamp(true, 1, 6)) }'), /must be int/);
});

test('generated string-in natives reject nonstrings and embedded NUL', async () => {
  for (const [argument, expected] of [['1', /Expected a string argument/], ['"a\\x00c"', /NUL/]]) {
    await assert.rejects(compileGoToAmxx(`package main\nfunc PluginInit() { ServerPrint("%d", ReadFlags(${argument})) }`), expected);
  }
});

test('slices named local strings on byte boundaries and copies before updating the source', async () => {
  const built = await compileGoToAmxx(`package main
func PluginInit() {
  s := "π!"
  n := 2
  prefix := s[:n]
  s = s[n:]
  ServerPrint("%s %s %s", prefix, s, s[:])
}`);
  verifyListing(built);
  assert.deepEqual(built.nativeNames, ['server_print']);
  assert.equal((built.listing.match(/BOUNDS +63/g) ?? []).length, 12);
  assert.equal((built.listing.match(/STOR\.I/g) ?? []).length, 3);
  assert.match(built.listing, /BOUNDS +63[\s\S]*JZER[\s\S]*STOR\.I[\s\S]*MOVS +260/);
  for (const [body, error] of [
    ['s := "x"; t := s[2:1]; ServerPrint("%s",t)', /low slice bound/],
    ['s := "x"; t := s[-1:]; ServerPrint("%s",t)', /outside the runtime string capacity/],
    ['s := "x"; t := s[:64]; ServerPrint("%s",t)', /outside the runtime string capacity/],
    ['s := "x"; t := s[:true]; ServerPrint("%s",t)', /bound must be an integer/],
    ['s := "x"; s[:0] = ""', /slice is not an assignment target/],
    ['var s [1]int; t := s[:1]; ServerPrint("%s",t)', /Slice a named local string/],
  ]) await assert.rejects(compileGoToAmxx('package main\nfunc PluginInit() { '+body+' }'), error);
});


test('string forwards reject incompatible arguments, and never bulk-copy borrowed cells', async () => {
  const source = goAmxxExamples.find(e => e.id === 'generated-string-forwards').source;
  await assert.rejects(compileGoToAmxx(source.replace('authID string', 'authID int')), /Expected forward parameter type string/);
  await assert.rejects(compileGoToAmxx(source.replace('dropped bool', 'dropped int')), /Expected forward parameter type bool/);
  const compiled = await compileGoToAmxx(source);
  assert.equal((compiled.listing.match(/native copy/g) ?? []).length, 2);
  assert.doesNotMatch(compiled.listing, / MOVS /);
});

test('keeps float32 cells distinct from int and bool outside reviewed natives', async () => {
  const valid = await compileGoToAmxx(`package main
func PluginInit() {
    var now float32 = GetGameTime()
    copy := (now)
    ServerPrint("%f %f", copy, FloatAdd(copy, FloatStr("1.25")))
}
`);
  assert.deepEqual(verifyListing(valid).nativeLabels, ['get_gametime', 'floatstr', 'floatadd', 'server_print']);
  const reject = (snippet, pattern) => assert.rejects(compileGoToAmxx(`package main
func PluginInit() {
    elapsed := GetGameTime()
    ${snippet}
}
`), pattern);
  await reject('var x int = elapsed', /Cannot assign float32 to int/);
  await reject('var x bool = elapsed', /Cannot assign float32 to bool/);
  await reject('n := 1; elapsed = n', /Expected a float32/);
  await reject('elapsed++', /Mutation requires/);
  await reject('elapsed, _ = 1, elapsed', /Parallel assignment supports only int and bool/);
  await reject('ServerPrint("%d", elapsed)', /integer|run.time|constant/i);
  await reject('ServerPrint("%f", 1)', /Expected a float32/);
  await reject('n := 2; ServerPrint("%f", FloatAdd(elapsed, n))', /Expected a float32/);
  await reject('if elapsed > 0 { ServerPrint("no") }', /integer|run.time|constant/i);
});

test('emits exact binary32 cells for literals in typed assignments, arguments and conversions', async () => {
  const valid = await compileGoToAmxx(`package main
func PluginInit() {
    var a float32 = 1.0000000596046447753906251
    var b float32 = -.25
    b = 0x1p-149
    c := float32(-0x1p-149)
    d := FloatAdd(a, 2)
    ServerPrint("%f %f %f %f", a, b, c, d)
}
`);
  assert.deepEqual(verifyListing(valid).nativeLabels, ['floatadd', 'server_print']);
  const emitted = [...valid.listing.matchAll(/CONST\.PRI\s+(-?\d+)/g)].map(([,cell]) => Number(cell) >>> 0);
  assert.deepEqual(emitted, [0x3f800001, 0xbe800000, 1, 0x80000001, 0x40000000]);
  const compile = (body) => compileGoToAmxx('package main\nfunc PluginInit() { ' + body + ' }');
  await assert.rejects(compile('x := .25; ServerPrint("%f", x)'), /defaults to float64/);
  await assert.rejects(compile('var x int = .25; ServerPrint("%d", x)'), /float32 assignment/);
  await assert.rejects(compile('var x float32 = 0x1p128; ServerPrint("%f", x)'), /overflows float32/);
  await assert.rejects(compile('var x float32 = 0x1.2; ServerPrint("%f", x)'), /Invalid Go floating-point literal/);
  await assert.rejects(compile('var x float32 = 1.0 + 2.0; ServerPrint("%f", x)'), /float operators are not supported/);
  await assert.rejects(compile('n := 1; ServerPrint("%f", float32(n))'), /Runtime conversions/);
  await assert.rejects(compile('float32 := 1; ServerPrint("%f", float32(2))'), /Expected a float32/);
});

test('the int output adapter emits frame addresses, not loaded values', async () => {
  const result = await compileGoToAmxx(`package main
func PluginInit() {}
func ClientPutInServer(player int) {
    var ping int
    var loss int
    if GetUserPing(player, (&ping), &loss) {
        ServerPrint("%d %d", ping, loss)
    }
}
`);
  assert.match(result.listing, /ADDR\.PRI +-4[^\n]*\n[^\n]*STOR\.S\.PRI[^\n]*\n[^\n]*ADDR\.PRI +-8/);
  assert.match(result.listing, /SYSREQ\.C +0 +; native get_user_ping/);
  verifyListing(result);
});

test('native addresses cannot escape or be formed from non-int locals', async () => {
  const invalid = [
    ['var x int; ok := GetUserPing(0, x, &x); ServerPrint("%d", ok)', /requires & followed by a local int/],
    ['var x bool; ok := GetUserPing(0, &x, &x); ServerPrint("%d", ok)', /requires & followed by a local int/],
    ['var x float32; ok := GetUserPing(0, &x, &x); ServerPrint("%d", ok)', /requires & followed by a local int/],
    ['var x [2]int; ok := GetUserPing(0, &x[0], &x[1]); ServerPrint("%d", ok)', /requires & followed by a local int/],
    ['const x = 1; ok := GetUserPing(0, &x, &x); ServerPrint("%d", ok)', /requires & followed by a local int/],
    ['var x int; ServerPrint("%d", &x)', /supported native output argument/],
  ];
  for (const [body, error] of invalid) {
    await assert.rejects(compileGoToAmxx(`package main
func PluginInit() { ${body} }`), error);
  }
  await assert.rejects(compileGoToAmxx(`package main
var global int
func PluginInit() { if GetUserPing(0, &global, &global) {} }
`), /requires & followed by a local int/);
});

test('generated player roster accepts only a local pointer to an exact 32-cell int array', async () => {
  const { source } = goAmxxExamples.find(({ id }) => id === 'generated-player-roster');
  for (const modified of [
    source.replace('[32]int', '[33]int'),
    source.replace('var players [32]int', 'var players [32]bool').replace('players[31] = -9','players[31] = true'),
    source.replace('GetPlayers(&players', 'GetPlayers(players'),
    source.replace('GetPlayers(&players', 'GetPlayers(&players[0]'),
    source.replace('    var players [32]int\n','').replace('func PluginInit()', 'var players [32]int\nfunc PluginInit()'),
  ]) {
    await assert.rejects(compileGoToAmxx(modified), /requires & followed by a local \[32\]int array/);
  }
});

test('generated angle calls require a documented compile-time selector', async () => {
  const { source } = goAmxxExamples.find(({ id }) => id === 'generated-float32-selectors');
  for (const selector of ['3', '-1', 'degreesVariable']) {
    const bad = source.replace('    vertical :=', (selector === 'degreesVariable' ? '    degreesVariable := degrees\n' : '') + '    vertical :=')
      .replace('FloatSin(90.0, degrees)', 'FloatSin(90.0, ' + selector + ')');
    await assert.rejects(compileGoToAmxx(bad), /must be a constant enum selector/);
  }
  await assert.rejects(compileGoToAmxx(source.replace('FloatSin(90.0, degrees)', 'FloatSin(90.0)')), /Expected 2 argument/);
});

test('generated ConVar getters reject forged handles and accept only the tracked local type', async () => {
  const { source } = goAmxxExamples.find(({ id }) => id === 'generated-cvar-handles');
  for (const bad of [source.replace('GetPcvarNum(gravity)', 'GetPcvarNum(1)'),
    source.replace('    asInt :=', '    gravity = 1\n    asInt :='),
    source.replace('gravity := GetCvarPointer', 'var gravity int = GetCvarPointer'),
    source.replace('GetPcvarNum(gravity)', 'GetPcvarNum(gravity + 1)')]) {
    await assert.rejects(compileGoToAmxx(bad), /ConVar handle/);
  }
  const copied = await compileGoToAmxx(source.replace('    asInt := GetPcvarNum(gravity)', '    alias := gravity\n    asInt := GetPcvarNum(alias)'));
  assert.match(copied.listing, /PUSH\.PRI[^\n]*\n[^\n]*NOT[^\n]*\n[^\n]*BOUNDS +0[^\n]*\n[^\n]*POP\.PRI/);
});

test('generated ConVar text access and setters guard handle provenance and preserve typed values', async () => {
  const { source } = goAmxxExamples.find(({ id }) => id === 'generated-cvar-value-roundtrip');
  for (const [pattern, replacement, expected] of [
    ['GetPcvarString(setting)', 'GetPcvarString(1)', /ConVar handle/],
    ['SetPcvarBool(setting, true)', 'SetPcvarBool(1, true)', /ConVar handle/],
    ['SetPcvarNum(setting, -8)', 'SetPcvarNum(setting, true)', /must be int/],
    ['SetPcvarFloat(setting, 2.5)', 'SetPcvarFloat(setting, true)', /float32/],
  ]) await assert.rejects(compileGoToAmxx(source.replace(pattern, replacement)), expected);
});

test('generated ConVar bounds accept only pinned selectors and local float32 output cells', async () => {
  const { source } = goAmxxExamples.find(({ id }) => id === 'generated-cvar-bounds');
  for (const [needle, replacement, expected] of [
    ['GetPcvarBounds(setting, lowerBound', 'GetPcvarBounds(1, lowerBound', /ConVar handle/],
    ['GetPcvarBounds(setting, lowerBound', 'GetPcvarBounds(setting, 2', /constant enum selector/],
    ['var limit float32', 'var limit int', /local float32 variable/],
    ['lowerBound, &limit', 'lowerBound, limit', /local float32 variable/],
    ['lowerBound, true, 2.5', 'lowerBound, true', /Expected 4 argument/],
  ]) await assert.rejects(compileGoToAmxx(source.replace(needle, replacement)), expected);
});

test('generated numeric prefix parsers require an explicit call-only local byte offset', async () => {
  const { source } = goAmxxExamples.find(({ id }) => id === 'generated-numeric-prefix');
  for (const [needle, replacement, expected] of [
    ['&end, 0', 'end, 0', /local int variable/],
    ['&end, 0', '&end', /Expected 3 argument/],
    ['end := -1', 'var end float32', /local int variable/],
  ]) await assert.rejects(compileGoToAmxx(source.replace(needle, replacement)), expected);
});

test('read-only AMXX vector bindings require named local arrays of exactly three float32 cells', async () => {
  const { source } = goAmxxExamples.find(({ id }) => id === 'generated-vector-lengths');
  for (const [needle, replacement, expected] of [
    ['VectorLength(c)', 'VectorLength(c[0])', /local \[3\]float32 vector/],
    ['var c [3]float32', 'var c [4]float32', /local \[3\]float32 vector/],
    ['lenC :=', 'if a == b {}\n    lenC :=', /Equality for float32 arrays/],
  ]) await assert.rejects(compileGoToAmxx(source.replace(needle, replacement)), expected);
});

test('generated AMXX direction conversions reject unvalidated modes and nonlocal output arrays', async () => {
  const { source } = goAmxxExamples.find(({ id }) => id === 'generated-vector-basis');
  for (const [needle, replacement, expected] of [
    ['forward, &basis', '4, &basis', /constant enum selector/],
    ['const forward = 1', 'var forward int = 1', /constant enum selector/],
    ['forward, &basis', 'forward, basis', /requires & followed by a local/],
    ['var basis [3]float32', 'var basis [4]float32', /requires & followed by a local/],
  ]) await assert.rejects(compileGoToAmxx(source.replace(needle, replacement)), expected);
});

test('generated player origins accept only an explicit mode and a local pointer to three int cells', async () => {
  const { source } = goAmxxExamples.find(({ id }) => id === 'generated-player-origin');
  for (const modified of [
    source.replace('[3]int', '[4]int'),
    source.replace('&position', 'position'),
    source.replace('&position', '&position[0]'),
  ]) {
    await assert.rejects(compileGoToAmxx(modified), /requires & followed by a local \[3\]int array/);
  }
  await assert.rejects(compileGoToAmxx(source.replace(', originClient)', ')')), /Expected 3 argument/);
});
