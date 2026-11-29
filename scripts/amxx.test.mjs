import test from 'node:test';
import assert from 'node:assert/strict';
import { extract, parseSelection } from './amxx.mjs';

test('pinned declarations preserve kind, line and parameter documentation', () => {
  const records = extract();
  const [print, admin, init] = ['client_print', 'is_user_admin', 'plugin_init'].map(name => records.find(record => record.name === name));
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

test('indexes public declarations from all five pinned includes', () => {
  const diagnostics = [];
  const records = extract({ report: message => diagnostics.push(message) });
  const byFile = Object.groupBy(records, record => record.location.path.split('/').at(-1));
  assert.deepEqual(diagnostics, []);
  assert.deepEqual(Object.fromEntries(Object.entries(byFile).map(([file, records]) => [file, records.length])), {
    'amxmodx.inc': 229, 'amxmisc.inc': 29, 'amxconst.inc': 272,
    'amxmodx_version.inc': 3, 'cellarray.inc': 31,
  });
  const find = name => records.find(record => record.name === name);
  assert.equal(find('ArrayCreate').signature, 'native Array:ArrayCreate(cellsize = 1, reserved = 32);');
  assert.equal(find('print_chat').kind, 'constant');
  assert.equal(find('GetPlayersFlags').kind, 'enum');
  assert.equal(find('AMXX_VERSION_NUM').kind, 'macro');
  assert.match(find('AMXX_VERSION_STR').signature, /"1\.9\.0-manual"/);
  assert.match(find('client_disconnect').deprecation, /Use client_disconnected/);
  assert.equal(find('set_hudmessage').params.at(-1).name, 'color2');
  assert.equal(find('get_players_ex').params[0].name, 'players');
});
