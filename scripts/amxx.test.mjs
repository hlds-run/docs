import test from 'node:test';
import assert from 'node:assert/strict';
import { extract, parseSelection } from './amxx.mjs';

test('pinned declarations preserve kind, line and parameter documentation', () => {
  const [print, admin, init] = extract();
  assert.equal(print.signature, 'native client_print(index, type, const message[], any:...);');
  assert.equal(print.location.line, 411);
  assert.match(print.params[1].description, /amxconst.inc/);
  assert.deepEqual([print.kind, admin.kind, init.kind], ['native', 'stock', 'forward']);
});

test('selection supports multiline signatures and rejects preprocessor syntax', () => {
  const fixture = '/**\n * Description.\n */\nnative example(\n  value\n);';
  assert.equal(parseSelection(fixture, 'sample.inc', 1).signature, fixture.slice(fixture.indexOf('native')));
  assert.throws(() => parseSelection(fixture.replace('value', '#if FLAG'), 'sample.inc', 1), /sample.inc:4: unsupported parameter/);
});
