import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { amxxHeaderValid, compileJob } from '../public/playground-runtime/compile-job.mjs';
import { loadCompiler } from './playground-test-compilers.mjs';

const compiler = 'amxx-1.10.0.5490';
const root = new URL('../src/content/docs/tutorials/', import.meta.url);

const includes = JSON.parse(gunzipSync(await readFile(new URL(
  '../public/playground-runtime/amxx-1.10.0.5490/includes.json.gz', import.meta.url,
))));

for (const slug of ['lab', 'visibility-grid', 'slot-cache', 'debug-trace', 'sound-lab']) {
  test('Block Wallhack tutorial compiles: ' + slug, async () => {
    const body = await readFile(new URL('block-wallhack-' + slug + '.md', root), 'utf8');
    const snippets = [...body.matchAll(/^\x60{3}pawn[^\n]*\n([\s\S]*?)^\x60{3}$/gm)];
    assert.equal(snippets.length, 1, 'Expected exactly one complete Pawn example');
    const result = await compileJob({
      id: 1, compiler, source: snippets[0][1], includes: [], options: { warningsAsErrors: true },
    }, { getIncludes: async () => includes, loadCompiler });
    assert.ok(result.ok, result.log.join('\n'));
    assert.ok(amxxHeaderValid(new Uint8Array(result.artifact)));
  });
}
