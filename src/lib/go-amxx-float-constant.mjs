// The Go constant is exact until conversion. Parsing through Number first can
// round halfway cases twice and produce the adjacent binary32 value.
// https://go.dev/ref/spec#Representability

const normalSignificand = 1n << 23n;
const signBit = 1n << 31n;
const fractionBits = 23;

function bitLength(value) {
  return value.toString(2).length;
}

function roundedQuotient(numerator, denominator, shift) {
  if (shift >= 0) numerator <<= BigInt(shift);
  else denominator <<= BigInt(-shift);
  const quotient = numerator / denominator;
  const twiceRemainder = (numerator % denominator) * 2n;
  return quotient + BigInt(twiceRemainder > denominator ||
    (twiceRemainder === denominator && (quotient & 1n) !== 0n));
}

// Inputs are already tokenized. The mantissa is a signed integer; scaleBase
// distinguishes decimal literals (10) from hexadecimal literals (2). Keep
// exponent work bounded even if the source asks for a very large power.
export function encodeGoFloat32Constant(mantissa, scaleBase, scale) {
  if (typeof mantissa !== 'bigint' || !Number.isSafeInteger(scale) || ![2, 10].includes(scaleBase)) {
    throw new TypeError('Expected a BigInt mantissa and a safe radix and exponent.');
  }
  if (mantissa === 0n) return 0;
  let numerator = mantissa < 0n ? -mantissa : mantissa;
  const sign = mantissa < 0n ? signBit : 0n;
  if (bitLength(numerator) > 512) throw new RangeError('Float constant mantissa exceeds 512 bits.');
  if (scale > 1024) throw new RangeError('Float constant overflows float32.');
  // Even the largest admitted numerator divided by 2**1025 rounds to zero.
  if (scale < -1024) return 0;
  let denominator = 1n;
  if (scale > 0) numerator *= BigInt(scaleBase) ** BigInt(scale);
  if (scale < 0) denominator = BigInt(scaleBase) ** BigInt(-scale);

  let exponent = bitLength(numerator) - bitLength(denominator);
  const powerIsAboveValue = exponent < 0
    ? (numerator << BigInt(-exponent)) < denominator
    : numerator < (denominator << BigInt(exponent));
  if (powerIsAboveValue) exponent -= 1;

  // Rounded Go constants cannot denote negative zero.
  if (exponent < -126) {
    const fraction = roundedQuotient(numerator, denominator, 149);
    return fraction === 0n ? 0 : Number(BigInt.asIntN(32, sign | fraction));
  }
  if (exponent > 127) throw new RangeError('Float constant overflows float32.');
  let significand = roundedQuotient(numerator, denominator, fractionBits - exponent);
  if (significand === 2n * normalSignificand) {
    significand = normalSignificand;
    exponent += 1;
  }
  if (exponent > 127) throw new RangeError('Float constant overflows float32.');
  const bits = sign | (BigInt(exponent + 127) << BigInt(fractionBits)) | (significand - normalSignificand);
  return Number(BigInt.asIntN(32, bits));
}

const decimalDigits = '[0-9](?:_?[0-9])*';
const hexDigits = '[0-9a-fA-F](?:_?[0-9a-fA-F])*';
const decimalFloat = new RegExp(
  `^(?:(${decimalDigits})\\.(${decimalDigits})?|\\.(${decimalDigits})|(${decimalDigits})(?=[eE]))(?:[eE]([+-]?${decimalDigits}))?$`,
);
const hexFloat = new RegExp(
  `^0[xX](?:_?(${hexDigits})(?:\\.(${hexDigits})?)?|\\.(${hexDigits}))[pP]([+-]?${decimalDigits})$`,
);

export function parseGoFloatLiteral(text) {
  const match = (text.slice(0, 2).toLowerCase() === '0x' ? hexFloat : decimalFloat).exec(text);
  if (!match) return undefined;
  const hex = text.slice(0, 2).toLowerCase() === '0x';
  const whole = (match[1] ?? (!hex ? match[4] : undefined) ?? '').replaceAll('_', '');
  const fractional = (match[2] ?? match[3] ?? '').replaceAll('_', '');
  const exponent = Number((match[hex ? 4 : 5] ?? '0').replaceAll('_', ''));
  // Keep the exponent finite, including for literals with thousands of digits.
  const scaled = Math.max(-65536, Math.min(65536, exponent)) - fractional.length * (hex ? 4 : 1);
  return { mantissa: BigInt((hex ? '0x' : '') + whole + fractional), radix: hex ? 2 : 10, exponent: scaled };
}
