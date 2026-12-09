// amxx-opcodes.mjs
// Opcode numbers and widths follow AMX Mod X 1.10.0.5490's amx.cpp
// (OPCODE and amx_BrowseRelocate) and compiler/libpc300/sc6.c.
// Descriptions are original summaries of the VM's register/stack effects.
export const AMXX_SOURCE = 'https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/amx.cpp';
const rows = [
  ['none', 0, 'Invalid opcode. Not an instruction.'],
  ['load.pri', 1, 'Load a cell at a DATA byte offset into PRI.', 'data'],
  ['load.alt', 1, 'Load a cell at a DATA byte offset into ALT.', 'data'],
  ['load.s.pri', 1, 'Load a cell at a frame-relative byte offset into PRI.', 'frame'],
  ['load.s.alt', 1, 'Load a cell at a frame-relative byte offset into ALT.', 'frame'],
  ['lref.pri', 1, 'Read an address from DATA, then load the cell at that address into PRI.', 'data'],
  ['lref.alt', 1, 'Read an address from DATA, then load the cell at that address into ALT.', 'data'],
  ['lref.s.pri', 1, 'Read an address from the stack frame, then load the cell it points to into PRI.', 'frame'],
  ['lref.s.alt', 1, 'Read an address from the stack frame, then load the cell it points to into ALT.', 'frame'],
  ['load.i', 0, 'Replace the DATA address in PRI with the cell found there.'],
  ['lodb.i', 1, 'Read the requested number of bytes at PRI, zero-extend them, and write the value to PRI.', 'size'],
  ['const.pri', 1, 'Load the immediate cell into PRI.', 'immediate'],
  ['const.alt', 1, 'Load the immediate cell into ALT.', 'immediate'],
  ['addr.pri', 1, 'Compute FRM plus the operand byte offset and store that address in PRI.', 'frame'],
  ['addr.alt', 1, 'Compute FRM plus the operand byte offset and store that address in ALT.', 'frame'],
  ['stor.pri', 1, 'Store PRI at a DATA byte offset.', 'data'],
  ['stor.alt', 1, 'Store ALT at a DATA byte offset.', 'data'],
  ['stor.s.pri', 1, 'Store PRI in the current stack frame at the given byte offset.', 'frame'],
  ['stor.s.alt', 1, 'Store ALT in the current stack frame at the given byte offset.', 'frame'],
  ['sref.pri', 1, 'Store PRI indirectly through the address read from a DATA cell.', 'data'],
  ['sref.alt', 1, 'Store ALT indirectly through the address read from a DATA cell.', 'data'],
  ['sref.s.pri', 1, 'Store PRI indirectly through the address read from a stack-frame cell.', 'frame'],
  ['sref.s.alt', 1, 'Store ALT indirectly through the address read from a stack-frame cell.', 'frame'],
  ['stor.i', 0, 'Store PRI at the DATA address held in ALT.'],
  ['strb.i', 1, 'Store the requested low bytes of PRI at the DATA address in ALT.', 'size'],
  ['lidx', 0, 'Load DATA[ALT + PRI × 4] into PRI for a 32-bit cell array.'],
  ['lidx.b', 1, 'Load DATA[ALT + (PRI << operand)] into PRI.', 'shift'],
  ['idxaddr', 0, 'Compute ALT + PRI × 4 in PRI without loading from that address.'],
  ['idxaddr.b', 1, 'Compute ALT + (PRI << operand) in PRI without loading from that address.', 'shift'],
  ['align.pri', 1, 'Adjust the byte position in PRI for the VM host’s byte order.', 'size'],
  ['align.alt', 1, 'Adjust the byte position in ALT for the VM host’s byte order.', 'size'],
  ['lctrl', 1, 'Read the selected VM control register into PRI.', 'control'],
  ['sctrl', 1, 'Set a writable VM control register from PRI.', 'control'],
  ['move.pri', 0, 'Copy ALT into PRI.'],
  ['move.alt', 0, 'Copy PRI into ALT.'],
  ['xchg', 0, 'Exchange PRI and ALT.'],
  ['push.pri', 0, 'Push PRI onto the stack.'],
  ['push.alt', 0, 'Push ALT onto the stack.'],
  ['push.r', 1, 'Push PRI onto the stack repeatedly, using the operand as the count.', 'count'],
  ['push.c', 1, 'Push an immediate cell onto the stack.', 'immediate'],
  ['push', 1, 'Push the cell at a DATA byte offset onto the stack.', 'data'],
  ['push.s', 1, 'Push the cell at a stack-frame byte offset onto the stack.', 'frame'],
  ['pop.pri', 0, 'Pop a cell from the stack into PRI.'],
  ['pop.alt', 0, 'Pop a cell from the stack into ALT.'],
  ['stack', 1, 'Save the old stack pointer in ALT and add the signed byte delta to the stack pointer.', 'delta'],
  ['heap', 1, 'Save the old heap pointer in ALT and advance the heap by the signed byte delta.', 'delta'],
  ['proc', 0, 'Save the caller’s frame pointer and establish the callee’s stack frame.'],
  ['ret', 0, 'Restore the caller’s frame and return without removing arguments.'],
  ['retn', 0, 'Restore the caller’s frame, return, and remove the arguments and their byte-count cell.'],
  ['call', 1, 'Push the return address and call the function at the given CODE byte offset.', 'code'],
  ['call.pri', 0, 'Push the return address and call the CODE byte offset held in PRI.'],
  ['jump', 1, 'Jump to the given CODE byte offset.', 'code'],
  ['jrel', 1, 'Jump by a signed byte displacement measured from the end of this instruction.', 'relative'],
  ['jzer', 1, 'Jump if PRI is zero.', 'code'],
  ['jnz', 1, 'Jump if PRI is nonzero.', 'code'],
  ['jeq', 1, 'Jump if PRI equals ALT.', 'code'],
  ['jneq', 1, 'Jump if PRI does not equal ALT.', 'code'],
  ['jless', 1, 'Jump if unsigned PRI is less than unsigned ALT.', 'code'],
  ['jleq', 1, 'Jump if unsigned PRI is less than or equal to unsigned ALT.', 'code'],
  ['jgrtr', 1, 'Jump if unsigned PRI is greater than unsigned ALT.', 'code'],
  ['jgeq', 1, 'Jump if unsigned PRI is greater than or equal to unsigned ALT.', 'code'],
  ['jsless', 1, 'Jump if signed PRI is less than signed ALT.', 'code'],
  ['jsleq', 1, 'Jump if signed PRI is less than or equal to signed ALT.', 'code'],
  ['jsgrtr', 1, 'Jump if signed PRI is greater than signed ALT.', 'code'],
  ['jsgeq', 1, 'Jump if signed PRI is greater than or equal to signed ALT.', 'code'],
  ['shl', 0, 'Shift PRI left by the bit count in ALT.'],
  ['shr', 0, 'Shift PRI right by ALT, filling the high bits with zeros.'],
  ['sshr', 0, 'Shift PRI right by ALT, replicating PRI’s sign bit.'],
  ['shl.c.pri', 1, 'Shift PRI left by the immediate bit count.', 'shift'],
  ['shl.c.alt', 1, 'Shift ALT left by the immediate bit count.', 'shift'],
  ['shr.c.pri', 1, 'Shift PRI right by the immediate bit count, filling with zeros.', 'shift'],
  ['shr.c.alt', 1, 'Shift ALT right by the immediate bit count, filling with zeros.', 'shift'],
  ['smul', 0, 'Multiply the signed cells PRI and ALT; put the result in PRI.'],
  ['sdiv', 0, 'Divide signed PRI by ALT; put the floored quotient in PRI and the remainder in ALT.'],
  ['sdiv.alt', 0, 'Divide signed ALT by PRI; put the floored quotient in PRI and the remainder in ALT.'],
  ['umul', 0, 'Multiply the unsigned cells PRI and ALT; put the result in PRI.'],
  ['udiv', 0, 'Divide unsigned PRI by ALT; put the quotient in PRI and the remainder in ALT.'],
  ['udiv.alt', 0, 'Divide unsigned ALT by PRI; put the quotient in PRI and the remainder in ALT.'],
  ['add', 0, 'Add ALT to PRI.'],
  ['sub', 0, 'Subtract ALT from PRI.'],
  ['sub.alt', 0, 'Subtract PRI from ALT and write the result into PRI.'],
  ['and', 0, 'Write the bitwise AND of PRI and ALT into PRI.'],
  ['or', 0, 'Write the bitwise OR of PRI and ALT into PRI.'],
  ['xor', 0, 'Write the bitwise XOR of PRI and ALT into PRI.'],
  ['not', 0, 'Set PRI to 1 if it was zero, or to 0 otherwise.'],
  ['neg', 0, 'Negate the signed cell in PRI.'],
  ['invert', 0, 'Invert every bit in PRI.'],
  ['add.c', 1, 'Add the immediate signed cell to PRI.', 'immediate'],
  ['smul.c', 1, 'Multiply PRI by the immediate signed cell.', 'immediate'],
  ['zero.pri', 0, 'Set PRI to zero.'],
  ['zero.alt', 0, 'Set ALT to zero.'],
  ['zero', 1, 'Set a cell at the given DATA byte offset to zero.', 'data'],
  ['zero.s', 1, 'Set a cell at the given frame-relative byte offset to zero.', 'frame'],
  ['sign.pri', 0, 'Sign-extend the low byte of PRI to a full cell.'],
  ['sign.alt', 0, 'Sign-extend the low byte of ALT to a full cell.'],
  ['eq', 0, 'Set PRI to 1 if PRI equals ALT, or 0 otherwise.'],
  ['neq', 0, 'Set PRI to 1 if PRI differs from ALT, or 0 otherwise.'],
  ['less', 0, 'Set PRI to 1 if unsigned PRI is less than unsigned ALT, or 0 otherwise.'],
  ['leq', 0, 'Set PRI to 1 if unsigned PRI is less than or equal to unsigned ALT, or 0 otherwise.'],
  ['grtr', 0, 'Set PRI to 1 if unsigned PRI is greater than unsigned ALT, or 0 otherwise.'],
  ['geq', 0, 'Set PRI to 1 if unsigned PRI is greater than or equal to unsigned ALT, or 0 otherwise.'],
  ['sless', 0, 'Set PRI to 1 if signed PRI is less than signed ALT, or 0 otherwise.'],
  ['sleq', 0, 'Set PRI to 1 if signed PRI is less than or equal to signed ALT, or 0 otherwise.'],
  ['sgrtr', 0, 'Set PRI to 1 if signed PRI is greater than signed ALT, or 0 otherwise.'],
  ['sgeq', 0, 'Set PRI to 1 if signed PRI is greater than or equal to signed ALT, or 0 otherwise.'],
  ['eq.c.pri', 1, 'Set PRI to 1 if PRI equals the immediate cell, or 0 otherwise.', 'immediate'],
  ['eq.c.alt', 1, 'Set PRI to 1 if ALT equals the immediate cell, or 0 otherwise.', 'immediate'],
  ['inc.pri', 0, 'Increment PRI.'],
  ['inc.alt', 0, 'Increment ALT.'],
  ['inc', 1, 'Increment the cell at a DATA byte offset.', 'data'],
  ['inc.s', 1, 'Increment the cell at a frame-relative byte offset.', 'frame'],
  ['inc.i', 0, 'Increment the cell at the DATA address in PRI.'],
  ['dec.pri', 0, 'Decrement PRI.'],
  ['dec.alt', 0, 'Decrement ALT.'],
  ['dec', 1, 'Decrement the cell at a DATA byte offset.', 'data'],
  ['dec.s', 1, 'Decrement the cell at a frame-relative byte offset.', 'frame'],
  ['dec.i', 0, 'Decrement the cell at the DATA address in PRI.'],
  ['movs', 1, 'Copy an operand-sized byte range from the DATA address in PRI to the address in ALT.', 'size'],
  ['cmps', 1, 'Compare operand-sized byte ranges at the DATA addresses in ALT and PRI; store the comparison result in PRI.', 'size'],
  ['fill', 1, 'Fill the operand-sized range at the DATA address in ALT with copies of the PRI cell.', 'size'],
  ['halt', 1, 'Stop the VM with the operand’s result or error code.', 'immediate'],
  ['bounds', 1, 'Raise a bounds error if unsigned PRI exceeds the immediate maximum index.', 'immediate'],
  ['sysreq.pri', 0, 'Call the native whose table index is in PRI, using the stack arguments. Put its result in PRI.'],
  ['sysreq.c', 1, 'Call the native at the immediate table index, using the stack arguments. Put its result in PRI.', 'native'],
  ['file', 'legacy', 'Obsolete inline source-file record. Stock AMXX v8 uses a separate debug block.'],
  ['line', 'legacy', 'Obsolete inline source-line record. Stock AMXX v8 uses a separate debug block.'],
  ['symbol', 'legacy', 'Obsolete inline debug-symbol record. Stock AMXX v8 uses a separate debug block.'],
  ['srange', 'legacy', 'Obsolete inline debug-symbol range. Stock AMXX v8 uses a separate debug block.'],
  ['jump.pri', 0, 'Jump to the CODE byte offset held in PRI.'],
  ['switch', 1, 'Use PRI to choose a target from the case table at the given CODE offset.', 'table'],
  ['casetbl', 'cases', 'Case-table data: record count, default CODE target, and pairs of case value and CODE target.', 'cases'],
  ['swap.pri', 0, 'Exchange PRI with the top cell of the stack without changing the stack pointer.'],
  ['swap.alt', 0, 'Exchange ALT with the top cell of the stack without changing the stack pointer.'],
  ['pushaddr', 1, 'Push the address FRM plus the operand’s byte offset, not the value stored there.', 'frame'],
  ['nop', 0, 'Continue without changing the VM state.'],
  ['sysreq.d', 1, 'Direct native call through a host function address. Normally a runtime form, not a native-table index.', 'host'],
  ['symtag', 'legacy', 'Obsolete inline debug tag record. Stock AMXX v8 uses a separate debug block.'],
  ['break', 0, 'Notify the VM’s debugger hook if attached; otherwise continue execution.'],
  ['float.mul', 0, 'Multiply two stacked Pawn float arguments and return the float cell in PRI.'],
  ['float.div', 0, 'Divide the first stacked Pawn float argument by the second and return the float cell in PRI.'],
  ['float.add', 0, 'Add two stacked Pawn float arguments and return the float cell in PRI.'],
  ['float.sub', 0, 'Subtract the second stacked Pawn float argument from the first and return the float cell in PRI.'],
  ['float.to', 0, 'Convert the first stacked integer argument to a Pawn float cell and return it in PRI.'],
  ['float.round', 0, 'Round the first stacked Pawn float argument using the second argument as the rounding mode and return an integer cell in PRI.'],
  ['float.cmp', 0, 'Compare two stacked Pawn float arguments; set PRI to −1, 0, or 1.'],
];

export const AMXX_OPCODES = Object.freeze(rows.map(([mnemonic, operandCount, description, operandType], opcode) =>
  Object.freeze({ opcode, mnemonic, operandCount, description, ...(operandType ? { operandType } : {}) })));

// amxx-inspect.mjs

export const MAX_AMXX_BYTES = 8 * 1024 * 1024;
const MAX_IMAGE_BYTES = 16 * 1024 * 1024;
const MAX_MEMORY_BYTES = 48 * 1024 * 1024;
const MAX_INSTRUCTIONS = 100_000;
const MAX_NAMES = 20_000;
const MAX_CASE_ROWS = 50_000;
const HEADER_BYTES = 56;
const CELL_BYTES = 4;
const FLAG_DEBUG = 2;
const FLAG_COMPACT = 4;
const FLAG_NOCHECKS = 16;
const text = new TextDecoder();

function invalid(message) {
  throw new Error(message);
}

const viewOf = (bytes) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
const hex = (n) => '0x' + (n >>> 0).toString(16);
const aligned = (n) => n % CELL_BYTES === 0;
const bufferOf = (input) => input instanceof Uint8Array ? input :
  input instanceof ArrayBuffer ? new Uint8Array(input) : invalid('Expected an AMXX file as bytes.');

function terminated(bytes, at, end, limit, label) {
  const max = Math.min(end, at + limit + 1);
  let stop = at;
  while (stop < max && bytes[stop] !== 0) stop++;
  if (stop === max) invalid(`Missing or oversized ${label}.`);
  return [text.decode(bytes.subarray(at, stop)), stop + 1];
}

/**
 * Read one stock AMXX v0x0300 container. Never execute it. A streaming cap
 * commits at most the image size declared by the bounded section table.
 * `deflate` is RFC 1950 (zlib wrapped), not a raw DEFLATE stream.
 */
async function unpack(input) {
  const bytes = bufferOf(input);
  if (bytes.length > MAX_AMXX_BYTES) invalid('The AMXX file exceeds the 8 MiB input limit.');
  if (bytes.length < 7 || bytes[0] !== 88 || bytes[1] !== 88 || bytes[2] !== 77 || bytes[3] !== 65) {
    invalid('Not a stock AMXX file (expected the XXMA container signature).');
  }
  const header = viewOf(bytes);
  const containerVersion = header.getUint16(4, true);
  if (containerVersion !== 0x300) invalid(`Unsupported AMXX container version ${hex(containerVersion)}.`);
  const count = bytes[6];
  const tableEnd = 7 + count * 17;
  if (count < 1 || tableEnd > bytes.length) invalid('Incomplete AMXX section table.');
  let section;
  const ranges = [];
  for (let at = 7; at < tableEnd; at += 17) {
    const cellBytes = bytes[at];
    const packedBytes = header.getUint32(at + 1, true);
    const imageBytes = header.getUint32(at + 5, true);
    const memoryBytes = header.getUint32(at + 9, true);
    const offset = header.getUint32(at + 13, true);
    if (offset < tableEnd || packedBytes < 1 || offset + packedBytes > bytes.length) {
      invalid('An AMXX section is outside the file.');
    }
    ranges.push([offset, offset + packedBytes]);
    if (cellBytes !== CELL_BYTES) continue;
    if (section) invalid('Multiple 32-bit images make the AMXX container ambiguous.');
    if (imageBytes < HEADER_BYTES || imageBytes > MAX_IMAGE_BYTES || memoryBytes > MAX_MEMORY_BYTES) {
      invalid('The declared AMXX image or memory size is outside the inspector limits.');
    }
    section = { packedBytes, imageBytes, memoryBytes, offset };
  }
  ranges.sort((a, b) => a[0] - b[0]);
  if (ranges.some((range, i) => i > 0 && range[0] < ranges[i - 1][1])) invalid('AMXX sections overlap.');
  if (!section) invalid('No supported 32-bit image was found in the AMXX file.');
  if (typeof DecompressionStream !== 'function') invalid('This browser does not support local zlib decompression.');
  const packed = bytes.subarray(section.offset, section.offset + section.packedBytes);
  const image = new Uint8Array(section.imageBytes);
  const reader = new Blob([packed]).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
  let length = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      if (length + value.length > image.length) invalid('AMXX section expands past its declared image size.');
      image.set(value, length);
      length += value.length;
    }
  } catch (error) {
    await reader.cancel().catch(() => {});
    if (error?.message === 'AMXX section expands past its declared image size.') throw error;
    invalid('The AMXX zlib section is corrupt or truncated.');
  } finally {
    reader.releaseLock();
  }
  if (length !== image.length) invalid('The inflated AMXX section size does not match the header.');
  return { image, containerVersion, ...section };
}

// The compiler writes signed cells as up to five big-endian groups of
// seven bits (not little-endian LEB128). First group carries the sign;
// at 5 groups only its lower four bits are literal cell bits.
function expandCompact(input, cellCount) {
  const cells = new Int32Array(cellCount);
  let cursor = 0;
  for (let i = 0; i < cellCount; i++) {
    if (cursor === input.length) invalid('Compact AMX cells end before the declared CODE/DATA boundary.');
    const first = input[cursor];
    let value = 0;
    let group = 0;
    let octet;
    do {
      if (++group > 5 || cursor === input.length) invalid('Invalid compact AMX cell encoding.');
      octet = input[cursor++];
      value = (value << 7) | (octet & 127);
    } while (octet & 128);
    if (group === 5 && (first & 127) > 15) invalid('Compact AMX cell does not fit 32 bits.');
    if (group < 5 && (first & 64)) value |= -1 << (group * 7);
    cells[i] = value;
  }
  if (cursor !== input.length) invalid('Compact AMX cells exceed the declared CODE/DATA boundary.');
  return cells;
}

/**
 * Decode already-inflated CODE cells. Static branch offsets are byte
 * offsets relative to CODE, while frame/DATA operands are not branch labels.
 */
export function disassembleCode(cells, { publics = [], natives = [], privateFunctions = [] } = {}) {
  if (!(cells instanceof Int32Array)) invalid('Expected 32-bit CODE cells.');
  if (cells.length > MAX_IMAGE_BYTES / CELL_BYTES) invalid('The CODE cell count exceeds the inspector limit.');
  const publicNames = new Map(publics.map((s) => [s.address, s.name]));
  const byAddress = new Map([...privateFunctions, ...publics].map((s) => [s.address, s.name]));
  const instructions = [];
  const byOffset = new Map();
  const targets = new Set();
  let caseRows = 0;
  for (let at = 0; at < cells.length;) {
    if (instructions.length >= MAX_INSTRUCTIONS) invalid('The plugin exceeds the 100,000 instruction display limit.');
    const offset = at * CELL_BYTES;
    const opcode = cells[at++];
    const definition = AMXX_OPCODES[opcode];
    if (!definition || opcode === 0) invalid(`Unsupported opcode ${hex(opcode)} at CODE+${hex(offset)}.`);
    const { mnemonic, description, operandType, operandCount } = definition;
    if (operandCount === 'legacy') invalid(`Unsupported legacy opcode ${mnemonic} at CODE+${hex(offset)}.`);
    let operandCells = operandCount;
    if (operandCount === 'cases') {
      if (at + 2 > cells.length || cells[at] < 0 ||
          cells[at] > Math.floor((cells.length - at - 2) / 2)) {
        invalid(`Invalid case table at CODE+${hex(offset)}.`);
      }
      caseRows += cells[at];
      if (caseRows > MAX_CASE_ROWS) invalid('The plugin exceeds the 50,000 switch-case limit.');
      operandCells = 2 + 2 * cells[at];
    }
    if (at + operandCells > cells.length) invalid(`Truncated operands for ${mnemonic} at CODE+${hex(offset)}.`);
    const operands = Array.from(cells.subarray(at, at + operandCells));
    at += operandCells;
    const instruction = { offset, opcode, mnemonic, operands, description, size: (operandCells + 1) * CELL_BYTES };
    if (operandType) instruction.operandType = operandType;
    if (byAddress.has(offset)) instruction.functionName = byAddress.get(offset);
    if (publicNames.has(offset)) instruction.publicName = publicNames.get(offset);
    if (operandType === 'code' || operandType === 'table' || operandType === 'relative') {
      const target = operandType === 'relative' ? at * CELL_BYTES + operands[0] : operands[0];
      instruction.target = target;
      if (mnemonic === 'call' && byAddress.has(target)) instruction.targetName = byAddress.get(target);
      targets.add(target);
    } else if (operandType === 'cases') {
      instruction.defaultTarget = operands[1];
      instruction.cases = [];
      targets.add(operands[1]);
      for (let j = 2; j < operands.length; j += 2) {
        instruction.cases.push({ value: operands[j], target: operands[j + 1] });
        targets.add(operands[j + 1]);
      }
    } else if (operandType === 'native' && natives.length) {
      const name = natives[operands[0]]?.name;
      if (name === undefined) invalid(`Native index ${operands[0]} is out of range at CODE+${hex(offset)}.`);
      instruction.nativeName = name;
    }
    byOffset.set(offset, instruction);
    instructions.push(instruction);
  }
  for (const target of targets) {
    if (!byOffset.has(target)) invalid(`Branch target CODE+${hex(target)} is not an instruction boundary.`);
  }
  for (const instruction of instructions) {
    if (instruction.mnemonic === 'switch' && byOffset.get(instruction.target)?.mnemonic !== 'casetbl') {
      invalid(`Switch target CODE+${hex(instruction.target)} is not a case table.`);
    }
    if (targets.has(instruction.offset)) instruction.label = 'L_' + instruction.offset.toString(16).padStart(4, '0');
  }
  return instructions;
}

function readDebug(image, start, codeBytes) {
  const v = viewOf(image);
  let at = start;
  const end = image.length;
  const need = (n) => { if (at + n > end) invalid('The AMX debug block is truncated.'); };
  const u32 = () => { need(4); const n = v.getUint32(at, true); at += 4; return n; };
  const i32 = () => { need(4); const n = v.getInt32(at, true); at += 4; return n; };
  const u16 = () => { need(2); const n = v.getUint16(at, true); at += 2; return n; };
  const u8 = () => { need(1); return image[at++]; };
  const str = (label) => {
    const [name, next] = terminated(image, at, end, 4096, label);
    at = next;
    return name;
  };
  if (u32() !== end - start || u16() !== 0xf1ef) invalid('Invalid AMX debug block signature or size.');
  const version = u8();
  const vmVersion = u8();
  if (version !== 8 || vmVersion !== 8) invalid(`Unsupported AMX debug format/VM version ${version}/${vmVersion}.`);
  const flags = u16();
  const counts = Array.from({ length: 6 }, u16);
  if (counts.some((n, i) => n > (i === 1 ? 32767 : MAX_NAMES))) invalid('The AMX debug tables exceed the inspector limits.');
  let previousOffset = -1;
  const location = () => {
    const offset = u32();
    if (!aligned(offset) || offset > codeBytes || offset < previousOffset) invalid('Invalid address in AMX debug location table.');
    previousOffset = offset;
    return offset;
  };
  const files = Array.from({ length: counts[0] }, () => ({ offset: location(), name: str('debug source file name') }));
  previousOffset = -1;
  const lines = Array.from({ length: counts[1] }, () => {
    const offset = location();
    const line = i32();
    if (line < 0 || line >= 0x7fffffff) invalid('Invalid source line in AMX debug table.');
    return { offset, line: line + 1 }; // emitted line numbers are zero-based
  });
  const symbols = Array.from({ length: counts[2] }, () => {
    const address = i32();
    const tag = u16();
    const codeStart = u32();
    const codeEnd = u32();
    const ident = u8();
    const classId = u8();
    const dimensionCount = u16();
    if (dimensionCount > 16 || codeStart > codeEnd || codeEnd > codeBytes) invalid('Invalid AMX debug symbol range or dimension count.');
    const name = str('debug symbol name');
    const dimensions = Array.from({ length: dimensionCount }, () => ({ tag: u16(), size: u32() }));
    return { address, tag, codeStart, codeEnd, ident, classId, name, dimensions };
  });
  const tags = Array.from({ length: counts[3] }, () => ({ id: u16(), name: str('debug tag name') }));
  const automatons = Array.from({ length: counts[4] }, () => ({ id: u16(), address: u32(), name: str('debug automaton name') }));
  const states = Array.from({ length: counts[5] }, () => ({ id: u16(), automaton: u16(), name: str('debug state name') }));
  // The stock compiler's debug size calculation reserves more bytes than it
  // writes for some symbol records. The wrapper can include trailing padding.
  // Only metadata described by the six bounded tables is interpreted.
  return { version, vmVersion, flags, files, lines, symbols, tags, automatons, states, parsedBytes: at - start };
}

export async function inspectAmxx(input) {
  const file = await unpack(input);
  const { image } = file;
  const v = viewOf(image);
  const get = (at) => v.getUint32(at, true);
  const size = get(0);
  if (v.getUint16(4, true) !== 0xf1e0) invalid('Not a stock 32-bit AMX image.');
  const version = image[6];
  const vmVersion = image[7];
  if (version !== 8 || vmVersion !== 8) invalid(`Unsupported AMX format/VM version ${version}/${vmVersion} (expected 8/8).`);
  const flags = v.getUint16(8, true);
  if (flags & ~(FLAG_DEBUG | FLAG_COMPACT | FLAG_NOCHECKS)) invalid(`Unsupported AMX flags ${hex(flags)}.`);
  if (v.getUint16(10, true) !== 8) invalid('Unsupported AMX symbol record size.');
  const cod = get(12), dat = get(16), hea = get(20), stp = get(24);
  const entryPoint = v.getInt32(28, true);
  const p = get(32), n = get(36), lib = get(40), pv = get(44), t = get(48), nt = get(52);
  if (!(HEADER_BYTES <= p && p <= n && n <= lib && lib <= pv && pv <= t && t <= nt &&
    nt + 2 <= cod && cod < dat && dat <= hea && hea < stp && stp === file.memoryBytes && stp <= MAX_MEMORY_BYTES &&
    cod <= size && size <= image.length && hea <= MAX_IMAGE_BYTES && [cod, dat, hea, stp].every(aligned))) {
    invalid('Invalid AMX section boundaries.');
  }
  const compact = Boolean(flags & FLAG_COMPACT);
  if (compact ? size > hea : size !== hea) invalid('The AMX CODE/DATA size disagrees with the header.');
  const debugPresent = Boolean(flags & FLAG_DEBUG);
  if (!debugPresent && size !== image.length) invalid('Unexpected trailing bytes after the AMX image.');
  for (const length of [n - p, lib - n, pv - lib, t - pv, nt - t]) {
    if (length % 8 !== 0 || length / 8 > MAX_NAMES) invalid('Invalid AMX symbol table size.');
  }
  const symbol = (at) => {
    const address = get(at);
    const offset = get(at + 4);
    if (offset < nt + 2 || offset >= cod) invalid('Symbol name offset is outside the AMX name table.');
    const [name] = terminated(image, offset, cod, 1024, 'AMX symbol name');
    // Nameless library slot zero is permitted; public/native names are checked below.
    return { address, name };
  };
  const table = (from, to) => Array.from({ length: (to - from) / 8 }, (_, i) => symbol(from + i * 8));
  const publics = table(p, n);
  const natives = table(n, lib).map(({ name }, index) => ({ index, name }));
  const pubvars = table(pv, t);
  const codeBytes = dat - cod, dataBytes = hea - dat;
  const cells = compact ? expandCompact(image.subarray(cod, size), (hea - cod) / CELL_BYTES)
    : Int32Array.from({ length: (hea - cod) / CELL_BYTES }, (_, i) => v.getInt32(cod + i * CELL_BYTES, true));
  const data = new Uint8Array(dataBytes);
  const dataView = viewOf(data);
  for (let at = 0; at < dataBytes; at += CELL_BYTES) dataView.setInt32(at, cells[(codeBytes + at) / CELL_BYTES], true);
  const debug = debugPresent ? readDebug(image, size, codeBytes) : undefined;
  const privateFunctions = debug?.symbols.filter(({ ident, address }) => ident === 9 && address >= 0 && address < codeBytes) ?? [];
  const instructions = disassembleCode(cells.subarray(0, codeBytes / CELL_BYTES), { publics, natives, privateFunctions });
  const starts = new Set(instructions.map((i) => i.offset));
  if (publics.some((s) => !s.name || !starts.has(s.address))) invalid('A public function has an invalid name or CODE address.');
  if (natives.some((s) => !s.name) || (!natives.length && instructions.some((i) => i.mnemonic === 'sysreq.c'))) {
    invalid('An instruction refers to an invalid native table.');
  }
  if (entryPoint !== -1 && !starts.has(entryPoint)) invalid('The AMX entry point is not an instruction boundary.');
  if (debug) {
    let sourceAt = 0, lineAt = 0;
    for (const instruction of instructions) {
      while (sourceAt + 1 < debug.files.length && debug.files[sourceAt + 1].offset <= instruction.offset) sourceAt++;
      while (lineAt + 1 < debug.lines.length && debug.lines[lineAt + 1].offset <= instruction.offset) lineAt++;
      const fileEntry = debug.files[sourceAt];
      const lineEntry = debug.lines[lineAt];
      if (fileEntry?.offset <= instruction.offset && lineEntry?.offset <= instruction.offset && lineEntry.offset >= fileEntry.offset) {
        instruction.source = { file: fileEntry.name, line: lineEntry.line };
      }
    }
  }
  return {
    format: 'AMXX', containerVersion: file.containerVersion, version, vmVersion, flags, cellBytes: CELL_BYTES,
    compact, codeBytes, dataBytes, memoryBytes: file.memoryBytes, imageBytes: file.imageBytes,
    packedBytes: file.packedBytes, codeOffset: cod, dataOffset: dat, entryPoint, publics, natives, pubvars,
    instructions, data, ...(debug ? { debug } : {}),
  };
}

// pawn-recovery.mjs
const recoverPawn = (() => {
/**
 * Conservative Pawn-like recovery from a decoded, stock 32-bit AMXX file.
 *
 * Not a compiler or VM: no input bytecode is executed. Recognizes only complete
 * straight-line procedures. Unsupported routines stay as annotated instructions
 * rather than guessed Pawn control flow. Labels and strings are untrusted text.
 */
const MAX_FUNCTIONS = 192;
const MAX_INSTRUCTIONS_PER_PROCEDURE = 1024;
const MAX_FALLBACK_INSTRUCTIONS = 56;
const MAX_STRING_BYTES = 192;
const CELL = 4;
const hex = (n) => '0x' + (n >>> 0).toString(16);
const signed = (n) => n | 0;
const cell = (n) => Number.isInteger(n) && n >= -0x80000000 && n <= 0xffffffff;
const identifier = (value) => typeof value === 'string' && /^[a-zA-Z_@][a-zA-Z_@0-9]{0,62}$/.test(value);
const safeComment = (value) => String(value).replace(/[\r\n\x00-\x1f\x7f\u2028\u2029]/g, ' ').slice(0, 100);
const nop = new Set(['break', 'nop']);
// Public variables injected by the stock AMXX 1.10 SDK header.
const stockPublicVariables = new Set(['MapName', 'MaxClients', 'NULL_STRING', 'NULL_VECTOR']);
// These names are explicitly interpreted as strings by AMX Mod X 1.10.
const pluginMetadataVariables = new Set(['PluginName', 'PluginVersion', 'PluginAuthor', 'PluginURL', 'PluginDescription']);

// These types and arities come from the stock AMXX 1.10 SDK. Never guess argument
// types from a value merely looking like a valid address or Float cell.
const nativeSpecs = new Map([
  ['register_plugin', { args: ['s', 's', 's', 's', 's'], defaults: ['""', '""'] }],
  ['register_srvcmd', { args: ['s', 's', 'i', 's', 'b'], defaults: ['-1', '""', 'false'] }],
  ['set_task', { args: ['f', 's', 'i', 'a', 'i', 's', 'i'], defaults: ['0', '""', '0', '""', '0'] }],
  ['server_print', { args: ['s'] }],
  ['server_cmd', { args: ['s'] }],
  ['server_exec', { args: [] }],
  ['read_argv_int', { args: ['i'] }],
  ['read_argc', { args: [] }],
  ['get_cvar_num', { args: ['s'] }],
  ['get_cvar_float', { args: ['s'] }],
  ['set_cvar_num', { args: ['s', 'i'] }],
  ['set_cvar_float', { args: ['s', 'f'] }],
  ['set_cvar_string', { args: ['s', 's'] }],
  ['client_print', { args: ['i', 'i', 's'] }],
  ['client_cmd', { args: ['i', 's'] }],
  ['cs_get_user_money', { args: ['i'], include: 'cstrike' }],
  ['get_user_godmode', { args: ['i'], include: 'fun' }],
]);

function pawnString(data, address) {
  if (address < 0 || address % CELL !== 0 || address >= data.byteLength) return null;
  let str = '"';
  for (let i = 0; i <= MAX_STRING_BYTES; i++) {
    const offset = address + CELL * i;
    if (offset > data.byteLength - CELL) return null;
    const byte = data.getUint32(offset, true);
    if (byte === 0) return str + '"';
    if (byte > 255 || i === MAX_STRING_BYTES) return null;  // packed/non-byte data
    if (byte === 0x22 || byte === 0x5e) str += '^' + String.fromCharCode(byte);
    else if (byte === 9) str += '^t';
    else if (byte === 10) str += '^n';
    else if (byte === 13) str += '^r';
    else if (byte >= 32 && byte < 127) str += String.fromCharCode(byte);
    else str += '^x' + byte.toString(16).padStart(2, '0') + ';';
  }
  return null;
}

function floatText(value) {
  const view = new DataView(new ArrayBuffer(CELL));
  view.setInt32(0, value, true);
  const number = view.getFloat32(0, true);
  if (!Number.isFinite(number)) return null;
  if (Object.is(number, -0)) return '-0.0';
  if (!number) return '0.0';
  for (let digits = 1; digits <= 9; digits++) {
    const shortest = Number(number.toPrecision(digits));
    if (Math.fround(shortest) !== number) continue;
    const [significand, exponent] = String(shortest).split('e');
    return (significand.includes('.') ? significand : significand + '.0') +
      (exponent ? 'e' + exponent : '');
  }
  return null;
}

function typedArg(value, type, data) {
  if (type === 's') return pawnString(data, value);
  if (type === 'a') return value >= 0 && value % CELL === 0 && value <= data.byteLength - CELL &&
    data.getUint32(value, true) === 0 ? '""' : null;
  if (type === 'f') return floatText(value);
  if (type === 'b') return value === 0 ? 'false' : value === 1 ? 'true' : null;
  return String(value);
}

// Only report the PUSH.C / SYSREQ.C / STACK convention we can verify.
function nativeEvidence(code, natives) {
  const unknown = new Map();
  let pushes = [];
  for (let i = 0; i < code.length; i++) {
    const ins = code[i];
    if (nop.has(ins.mnemonic)) continue;
    if (ins.mnemonic === 'push.c' && cell(ins.operands?.[0]) && pushes.length < 65) {
      pushes.push(signed(ins.operands[0]));
      continue;
    }
    const name = ins.mnemonic === 'sysreq.c' && natives.get(ins.operands?.[0]);
    if (name && !nativeSpecs.has(name)) {
      const argc = pushes.length - 1;
      const cleanup = code[i + 1];
      const verified = argc >= 0 && pushes.at(-1) === CELL * argc &&
        cleanup?.mnemonic === 'stack' && cleanup.operands?.[0] === CELL * pushes.length;
      const proof = unknown.get(name) ?? { allZero: true, nonzero: null };
      proof.allZero &&= verified && argc === 0;
      if (verified && argc > 0 && proof.nonzero === null) {
        proof.nonzero = { offset: ins.offset, cells: pushes.slice(0, -1).reverse() };
      }
      unknown.set(name, proof);
    }
    pushes = [];
  }
  return unknown;
}

function nativeExpression(ins, pushes, natives, data, zeroArgNatives) {
  const byteCount = pushes.at(-1);
  if (byteCount === undefined || byteCount < 0 || byteCount !== CELL * (pushes.length - 1)) return null;
  const name = natives.get(ins.operands?.[0]);
  const spec = nativeSpecs.get(name);
  if (!spec) {
    return byteCount === 0 && zeroArgNatives.has(name) ? { native: name, text: name + '()' } : null;
  }
  if (spec.args.length !== pushes.length - 1) return null;
  const ordered = pushes.slice(0, -1).reverse();
  // set_task's arbitrary cell array may not be a string; accept only the
  // empty, zero-length form. A nonzero payload requires data-flow recovery.
  if (name === 'set_task' && ordered[4] !== 0) return null;
  const args = spec.args.map((type, i) => typedArg(ordered[i], type, data));
  if (args.some(arg => arg === null)) return null;
  while (spec.defaults?.length && args.length > spec.args.length - spec.defaults.length) {
    const defaultIndex = args.length - (spec.args.length - spec.defaults.length) - 1;
    if (args.at(-1) !== spec.defaults[defaultIndex]) break;
    args.pop();
  }
  return { native: name, text: name + '(' + args.join(', ') + ')' };
}

function recoverProcedure(code, start, end, natives, data, zeroArgNatives) {
  if (end - start > MAX_INSTRUCTIONS_PER_PROCEDURE) return { reason: 'procedure is too large for source recovery' };
  const output = [];
  let constant = null;
  let callResult = false;
  let pushes = [];
  for (let i = start + 1; i < end; i++) {
    const ins = code[i];
    const op = ins.mnemonic;
    const value = ins.operands?.[0];
    if (nop.has(op)) continue;
    if (op === 'push.c' && cell(value) && pushes.length < 65) {
      pushes.push(signed(value));
      continue;
    }
    if (op === 'sysreq.c') {
      const expression = nativeExpression(ins, pushes, natives, data, zeroArgNatives);
      const cleanup = code[i+1];
      if (!expression) return { reason: 'unknown native signature or arguments are not verified immediates' };
      if (i + 1 >= end || cleanup?.mnemonic !== 'stack' ||
          cleanup.operands?.[0] !== CELL * pushes.length) {
        return { reason: 'native call does not have the verified stack cleanup pattern' };
      }
      output.push({ offset: ins.offset, native: expression.native, text: expression.text + ';' });
      pushes = [];
      constant = null;
      callResult = true;
      i++; // STACK parameter-count cell plus argument cells
      continue;
    }
    if (pushes.length) return { reason: 'argument stack can no longer be proved' };
    if (op === 'zero.pri' || (op === 'const.pri' && cell(value))) {
      constant = op === 'zero.pri' ? 0 : signed(value);
      callResult = false;
      continue;
    }
    if (op === 'retn' && (constant !== null || callResult)) {
      if (i + 1 < end && code.slice(i+1, end).some(item => !nop.has(item.mnemonic))) {
        return { reason: 'instructions after return need control-flow analysis' };
      }
      if (callResult) output.at(-1).text = 'return ' + output.at(-1).text;
      else output.push({ offset: ins.offset, text: 'return ' + constant + ';' });
      return { output };
    }
    return { reason: 'unsupported instruction ' + safeComment(op) + ' at ' + hex(ins.offset) };
  }
  return { reason: 'could not prove a procedure return' };
}

function asmLine(ins) {
  const nums = Array.isArray(ins.operands) ? ins.operands.filter(cell).slice(0, 16).map(hex) : [];
  if ((ins.operands?.length ?? 0) > nums.length) nums.push('…');
  const nativeName = identifier(ins.nativeName) ? ' (' + ins.nativeName + ')' : '';
  return '    // ' + hex(ins.offset) + '  ' + safeComment(ins.mnemonic)
    + (nums.length ? ' ' + nums.join(', ') : '') + nativeName;
}

/**
 * @param {{ instructions: {offset:number,mnemonic:string,operands:number[],nativeName?:string}[],
 *           publics: {name:string,address:number}[], natives: {name:string,index:number}[], data: Uint8Array }} inspection
 * @returns {{ source: string, functions: {name:string,address:number,kind:'recovered'|'assembly',firstLine:number,lastLine:number}[],
 *             warnings:string[], recovered:number,total:number }}
 */
function recoverPawn(inspection) {
  const { instructions, publics, natives, data } = inspection ?? {};
  if (!Array.isArray(instructions) || !Array.isArray(publics) || !Array.isArray(natives) || !(data instanceof Uint8Array)) {
    throw new TypeError('Expected decoded AMXX instructions, public/native symbols and a DATA byte view.');
  }
  const lines = [
    '// Pawn-like reconstruction, not the original source.',
    '// Original includes, forward declarations, parameters, comments and return tags are not inferred.',
    '// Known string values represent initialized DATA, not runtime memory.',
    '// Calls may omit trailing values matching stock native defaults.',
  ];
  const body = [];
  const usedNatives = new Set();
  const functions = [];
  const warnings = new Set();
  const nativeNames = new Map(natives.filter(n => Number.isInteger(n?.index) && identifier(n.name)).map(n => [n.index, n.name]));
  const publicNames = new Map();
  for (const pub of publics) {
    if (Number.isInteger(pub?.address) && identifier(pub.name) && !publicNames.has(pub.address)) publicNames.set(pub.address, pub.name);
  }
  const dataView = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const starts = [];
  for (let i = 0; i < instructions.length; i++) {
    if (instructions[i].mnemonic === 'proc') starts.push(i);
  }
  const unknown = nativeEvidence(instructions, nativeNames);
  const ownNames = new Set([...publics, ...(inspection.pubvars ?? [])].map(({ name }) => name));
  for (const start of starts) ownNames.add('sub_' + (instructions[start].offset >>> 0).toString(16));
  const zeroArgNatives = new Set();
  for (const [name, evidence] of unknown) {
    if (evidence.allZero && !ownNames.has(name)) zeroArgNatives.add(name);
  }
  let recovered = 0;
  if (!starts.length) warnings.add('No procedure entries (PROC) were found.');
  if (starts.length > MAX_FUNCTIONS) warnings.add('Only the first ' + MAX_FUNCTIONS + ' procedure entries are shown.');
  for (let i = 0; i < Math.min(starts.length, MAX_FUNCTIONS); i++) {
    const start = starts[i], end = starts[i + 1] ?? instructions.length;
    const address = instructions[start].offset;
    const publicName = publicNames.get(address);
    const name = publicName ?? 'sub_' + (address >>> 0).toString(16);
    const result = recoverProcedure(instructions, start, end, nativeNames, dataView, zeroArgNatives);
    const firstLine = body.length + 1;
    body.push((publicName ? 'public ' : '') + name + '() {  // CODE ' + hex(address));
    if (result.output) {
      recovered++;
      for (const item of result.output) {
        if (item.native) usedNatives.add(item.native);
        body.push('    ' + item.text);
      }
    } else {
      warnings.add('Some procedures require manual inspection; unrecovered bodies are shown as assembly.');
      body.push('    // Not recovered: ' + result.reason + '.');
      const upper = Math.min(end, start + MAX_FALLBACK_INSTRUCTIONS);
      for (let j = start; j < upper; j++) body.push(asmLine(instructions[j]));
      if (upper < end) body.push('    // … ' + (end - upper) + ' instructions omitted; use the assembly view.');
    }
    body.push('}');
    functions.push({ name, address, kind: result.output ? 'recovered' : 'assembly', firstLine, lastLine: body.length });
    body.push('');
  }
  const publicVariables = inspection.pubvars ?? [];
  const includes = new Set();
  for (const name of usedNatives) {
    const spec = nativeSpecs.get(name);
    if (spec) includes.add(spec.include ?? 'amxmodx');
  }
  const metadata = new Map(), duplicates = new Set();
  for (const { name, address } of publicVariables) {
    if (!pluginMetadataVariables.has(name) || duplicates.has(name)) continue;
    if (metadata.has(name)) {
      metadata.delete(name);
      duplicates.add(name);
      continue;
    }
    metadata.set(name, pawnString(dataView, address));
  }
  if (publicVariables.some(({ name }) => stockPublicVariables.has(name)) || metadata.size) includes.add('amxmodx');
  if (includes.size) lines.push('', ...[...includes].sort().map((name) => '#include <' + name + '>'));
  const knownMetadata = [...metadata].filter(([, literal]) => literal !== null);
  if (knownMetadata.length) {
    lines.push('', ...knownMetadata.map(([name, literal]) => 'public stock const ' + name + '[] = ' + literal + ';'));
  }

  for (const name of new Set(nativeNames.values())) {
    if (nativeSpecs.has(name)) continue;
    if (zeroArgNatives.has(name) && usedNatives.has(name)) {
      lines.push('', '// Verified zero arguments; original return tag and provider are unknown.',
        '#if !defined ' + name, 'native ' + name + '();', '#endif');
    } else {
      const evidence = unknown.get(name)?.nonzero;
      lines.push('', '// ' + name + ': native declaration requires the original include or signature.');
      if (evidence) {
        lines.push('// Call at ' + hex(evidence.offset) + ', argument cells in call order (not types or Pawn literals): ' +
          evidence.cells.map(hex).join(', '));
      }
    }
  }
  const renderedPublics = new Set(functions.map(({ address, name }) => address + ':' + name));
  const missingPublic = publics.some(({ address, name }) => !renderedPublics.has(address + ':' + name));
  const missingVariable = publicVariables.some(({ name }) => !stockPublicVariables.has(name) && metadata.get(name) == null);
  const needsReview = !recovered || recovered !== starts.length || missingPublic || missingVariable;
  if (needsReview) {
    if (missingPublic || missingVariable) warnings.add('Some public symbols could not be reconstructed.');
    // An assembly-only procedure has no Pawn implementation here. Prevent
    // accidentally building it as an empty callback with different behavior.
    lines.push('', '#error Incomplete recovery: review the assembly and replace unrecovered declarations before compiling.');
  }
  lines.push('');
  for (const fn of functions) {
    fn.firstLine += lines.length;
    fn.lastLine += lines.length;
  }
  return { source: lines.concat(body).join('\n'), functions, warnings: [...warnings], recovered, total: starts.length };
}

return recoverPawn;
})();

// inspect-worker.mjs

self.onmessage = async ({ data }) => {
  try {
    const inspection = await inspectAmxx(data.buffer);
    let recovery;
    try {
      recovery = recoverPawn(inspection);
    } catch (error) {
      recovery = { source: '', warnings: [error instanceof Error ? error.message : 'Recovery is unavailable for this file.'] };
    }
    const { format, version, vmVersion, flags, codeBytes, dataBytes, publics, natives, instructions, warnings } = inspection;
    self.postMessage({
      id: data.id,
      inspection: { format, version, vmVersion, flags, codeBytes, dataBytes, publics, natives, instructions, warnings },
      recovery,
    });
  } catch (error) {
    self.postMessage({ id: data.id, error: error instanceof Error ? error.message : 'Unable to read this AMXX file.' });
  }
};
