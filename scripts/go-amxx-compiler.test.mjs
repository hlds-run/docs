import assert from 'node:assert/strict';
import test from 'node:test';
import { inflateSync } from 'node:zlib';
import { compileGoToAmxx, constantsGo, helloGo, scopedConstantsGo } from '../src/lib/go-amxx-compiler.mjs';

// Expected values mirrored independently from AMX Mod X 1.10.0.5490 amx.cpp.
const opcodeByName = { HALT: 120, PROC: 46, 'PUSH.C': 39, 'SYSREQ.C': 123, STACK: 44, 'ZERO.PRI': 89, RETN: 48 };
const widthByOpcode = { 120: 2, 46: 1, 39: 2, 123: 2, 44: 2, 89: 1, 48: 1 };
const expects = [
  helloGo,
  constantsGo,
  scopedConstantsGo,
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
}

test('disassembles the final serialized bytes and annotates symbols from their tables', async () => {
  for (const source of expects) verifyListing(await compileGoToAmxx(source));
});

test('empty bodies still report the loader prologue, public entry, and return', async () => {
  const empty = await compileGoToAmxx(expects[3]);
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
    ['const value int = "a"', /Only the string type/],
    ['const (first = "a"; second)', /explicit string expression/],
    ['const value = iota', /iota is not supported/],
    ['const string = "x"; const message string = "y"', /not the predeclared type/],
  ];
  for (const [body, error] of cases) {
    await assert.rejects(compileGoToAmxx(`package main\nfunc PluginInit() { ${body} }`), error);
  }
});
