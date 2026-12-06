import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeGoFloat32Constant as encode, parseGoFloatLiteral } from '../src/lib/go-amxx-float-constant.mjs';

test('rounds decimal ties and their neighbors once, directly to binary32', () => {
  const tie = 1000000059604644775390625n;
  assert.equal(encode(tie * 10n - 1n, 10, -25) >>> 0, 0x3f800000);
  assert.equal(encode(tie, 10, -24) >>> 0, 0x3f800000);
  assert.equal(encode(tie * 10n + 1n, 10, -25) >>> 0, 0x3f800001);
  assert.equal(encode(-(tie * 10n + 1n), 10, -25) >>> 0, 0xbf800001);
  assert.equal(encode(16777219n, 2, -24) >>> 0, 0x3f800002);
});

test('rounds subnormals, drops constant negative zero, and handles exponent carry', () => {
  assert.equal(encode(-1n, 2, -150), 0);
  assert.equal(encode(-1n, 2, -149) >>> 0, 0x80000001);
  assert.equal(encode(3n, 2, -150), 2);
  assert.equal(encode((1n << 24n) - 1n, 2, -150) >>> 0, 0x00800000);
  assert.equal(encode((1n << 25n) - 1n, 2, -24) >>> 0, 0x40000000);
});

test('distinguishes maximum finite values and overflow after rounding', () => {
  assert.equal(encode((1n << 24n) - 1n, 2, 104) >>> 0, 0x7f7fffff);
  assert.equal(encode((1n << 26n) - 3n, 2, 102) >>> 0, 0x7f7fffff);
  assert.throws(() => encode((1n << 25n) - 1n, 2, 103), /overflows/);
  assert.throws(() => encode(-1n, 10, 10 ** 6), /overflows/);
  assert.equal(encode(-1n, 10, -(10 ** 6)), 0);
  assert.throws(() => encode(1n << 512n, 2, 0), /mantissa/);
});

test('parses exact Go decimal, exponent and hexadecimal literal forms', () => {
  for (const [source, expected] of [
    ['09.5', 9.5], ['0_9e+0_1', 90], ['.1_25', 0.125], ['2.', 2],
    ['0x_1.4p+0', 1.25], ['0X.8P-1', 0.25], ['0x2p1', 4],
  ]) {
    const { mantissa, radix, exponent } = parseGoFloatLiteral(source);
    const bits = new DataView(new ArrayBuffer(4));
    bits.setInt32(0, encode(mantissa, radix, exponent));
    assert.equal(bits.getFloat32(0), expected, source);
  }
  for (const source of ['1', '.', '1_.2', '1._2', '1.e', '0x1.2', '0x_.1p0', '0x1p+_2']) {
    assert.equal(parseGoFloatLiteral(source), undefined, source);
  }
});
