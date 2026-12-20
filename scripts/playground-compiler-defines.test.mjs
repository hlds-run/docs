import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { compileJob, compilerArgs, amxxHeaderValid } from '../public/playground-runtime/compile-job.mjs';
import { parseCompilerDefines } from '../public/playground-runtime/compiler-defines.mjs';
import { loadCompiler, testCompilers } from './playground-test-compilers.mjs';

test('valid compiler defines are separate decimal NAME=value arguments', () => {
  assert.deepEqual(parseCompilerDefines(), []);
  assert.deepEqual(parseCompilerDefines('DEBUG=1\r\n\r\nOFFSET=-4\r\nSHIFT=+3\r\n'), ['DEBUG=1', 'OFFSET=-4', 'SHIFT=+3']);
  assert.deepEqual(compilerArgs({ defines: 'DEBUG=1\nOFFSET=-4' }).slice(-2), ['DEBUG=1', 'OFFSET=-4']);
  assert.deepEqual(parseCompilerDefines('N=2147483647\nNEG=-2147483648\nn=0'), ['N=2147483647','NEG=-2147483648','n=0']);
  assert.deepEqual(parseCompilerDefines(`${'N'.repeat(31)}=1`), [`${'N'.repeat(31)}=1`]);
});

test('rejects duplicate names, overflow, arbitrary flags, and unsafe or excessive text', () => {
  for (const invalid of [
    '-DDEBUG=1', 'DEBUG', 'DEBUG=', 'DEBUG=0x10', 'DEBUG=1e2', 'DEBUG=1.5', 'DEBUG=1+2',
    'DEBUG=1 -S512', 'DEBUG=$(cmd)', 'DEBUG=1\n@response.cfg', 'DEBUG =1', 'DEBUG= 1',
    ' DEBUG=1', 'DEBUG=1 ', 'DEBUG=1\0', 'DEBUG=1\r', 'DEBUG=1\u2028', 'DEBUG=1\t',
    '5DEBUG=1', 'n-am=1', '\u0442\u0435\u0441\u0442=1', 'DEBUG=1\nDEBUG=2',
    'BIG=2147483648', 'SMALL=-2147483649', `${'N'.repeat(32)}=1`,
    '\n'.repeat(2049), Array.from({ length: 33 }, (_, i) => `V${i}=0`).join('\n'), null,
  ]) {
    assert.throws(() => parseCompilerDefines(invalid), Error, String(invalid));
  }
});

const getIncludes = async compiler => JSON.parse(gunzipSync(await readFile(
  new URL(`../public/playground-runtime/${compiler.includePack ?? compiler.id}/includes.json.gz`, import.meta.url))));
const source = `#include <amxmodx>
#if !defined FEATURE_ON
  #error Compile with FEATURE_ON=1
#endif
#if FEATURE_ON != 1 || OFFSET != -12 || SHIFT != 3 || MIN_VALUE != -2147483648 || MAX_VALUE != 2147483647
  #error Compiler did not receive expected decimal values
#endif
public plugin_init() {
  server_print("%d", OFFSET + SHIFT);
}
`;
const defines = 'FEATURE_ON=1\nOFFSET=-12\nSHIFT=+3\nMIN_VALUE=-2147483648\nMAX_VALUE=2147483647';

for (const { id, label } of testCompilers) {
  test(label + ' exposes CLI defines in conditional compilation and expressions', async () => {
    const build = async value => {
      // The Node adapter writes the compiler's status to process.exitCode.
      const previousExitCode = process.exitCode;
      try {
        return await compileJob({ id: 33, compiler: id, source, includes: [], options: { defines: value } }, { getIncludes, loadCompiler });
      } finally {
        process.exitCode = previousExitCode;
      }
    };
    const good = await build(defines);
    assert.ok(good.ok, good.log.join('\n'));
    assert.ok(amxxHeaderValid(new Uint8Array(good.artifact)));
    const absent = await build('');
    assert.equal(absent.artifact, null);
    assert.match(absent.log.join('\n'), /Compile with FEATURE_ON=1/);
    const wrong = await build(defines.replace('OFFSET=-12', 'OFFSET=-13'));
    assert.equal(wrong.artifact, null);
    assert.match(wrong.log.join('\n'), /did not receive expected decimal values/);
  });
}
