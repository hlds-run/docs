import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSelection, parseSource } from './pawn.mjs';

import { sdkReleases } from './sdk.mjs';
import { extractRelease } from './extract.mjs';

const extract = options => extractRelease(sdkReleases().find(release => release.sdk === 'amxx'), options);

test('pinned declarations preserve kind, line and parameter documentation', () => {
  const records = extract();
  const [print, admin, init] = ['client_print', 'is_user_admin', 'plugin_init'].map(name => records.find(record => record.name === name));
  assert.equal(print.signature, 'native client_print(index, type, const message[], any:...);');
  assert.equal(print.location.line, 413);
  assert.match(print.params[1].description, /amxconst.inc/);
  assert.deepEqual([print.kind, admin.kind, init.kind], ['native', 'stock', 'forward']);
});

test('selection supports multiline signatures and rejects preprocessor syntax', () => {
  const fixture = '/**\n * Description.\n */\nnative example(\n  value\n);';
  assert.equal(parseSelection(fixture, 'sample.inc', 1).signature, fixture.slice(fixture.indexOf('native')));
  assert.throws(() => parseSelection(fixture.replace('value', '#if FLAG'), 'sample.inc', 1), /sample.inc:4: unsupported parameter/);
});

test('documentation preserves entries and paragraphs while joining wrapped prose', () => {
  const record = parseSelection(`/**
 * A summary that wraps
 * across source lines.
 *
 * A second paragraph.
 *
 * @param flags     Filtering flags:
 *                    FIRST - first choice
 *                      with a longer description
 *                    SECOND - second choice
 * @param value     Value to match
 * @return          1 on success
 *                  0 otherwise
 * @note Examples:
 *       - First example
 *       - Second example
 * @note Another note.
 * @error If the value is invalid, an error
 *        is thrown.
 *
 *        Recover by entering a valid value.
 * @extra More details.
 */
native example(flags, value);`, 'sample.inc', 1);

  assert.equal(record.documentation, 'A summary that wraps across source lines.\n\nA second paragraph.');
  assert.deepEqual(record.params, [
    { name: 'flags', description: 'Filtering flags:\nFIRST - first choice with a longer description\nSECOND - second choice' },
    { name: 'value', description: 'Value to match' },
  ]);
  assert.equal(record.returns, '1 on success\n0 otherwise');
  assert.deepEqual(record.notes, [
    { tag: 'note', text: 'Examples:\n- First example\n- Second example' },
    { tag: 'note', text: 'Another note.' },
    { tag: 'error', text: 'If the value is invalid, an error is thrown.\n\nRecover by entering a valid value.' },
    { tag: 'extra', text: 'More details.' },
  ]);
});

test('macro groups preserve paragraphs and examples without changing their route', () => {
  const entry = extract().find(record => record.name === 'LTRIM_LEFT');
  assert.equal(entry.group.id, 'macros-below-are-the-trim-flags-for-strtok2-you-can-specify-how-the-L67');
  assert.equal(entry.group.title, 'Below are the trim flags for strtok2');
  assert.match(entry.group.documentation, /right side\.\n\nThe defines TRIM_INNER/);
  assert.doesNotMatch(entry.group.documentation, /Examples:|str1\[\]/);
  assert.match(entry.group.examples, /^str1\[\] = "  This is  \*  some text  "\nstrtok2\(/);
  assert.match(entry.group.examples, /\n left will be [^\n]+\n\nstr2\[\]/);
  assert.equal(entry.documentation, entry.group.documentation);
});

test('indexes declarations from all pinned includes', () => {
  const diagnostics = [];
  const records = extract({ report: message => diagnostics.push(message) });
  const byFile = Object.groupBy(records, record => record.location.path.split('/').at(-1));
  assert.deepEqual(diagnostics, []);
  assert.equal(Object.keys(byFile).length, 66);
  assert.equal(records.length, 5131);
  assert.equal(byFile['amxmodx.inc'].length, 229);
  assert.equal(byFile['amxmisc.inc'].length, 29);
  assert.equal(byFile['amxconst.inc'].length, 274);
  assert.equal(byFile['amxmodx_version.inc'].length, 3);
  assert.equal(byFile['cellarray.inc'].length, 31);
  const find = name => records.find(record => record.name === name);
  assert.equal(find('ArrayCreate').signature, 'native Array:ArrayCreate(cellsize = 1, reserved = 32);');
  assert.equal(find('print_chat').kind, 'constant');
  assert.equal(find('GetPlayersFlags').kind, 'enum');
  assert.equal(find('AMXX_VERSION_NUM').kind, 'macro');
  assert.match(find('AMXX_VERSION_STR').signature, /"1\.10\.0-manual"/);
  assert.match(find('client_disconnect').deprecation, /Use client_disconnected/);
  assert.equal(find('set_hudmessage').params.at(-1).name, 'color2');
  assert.equal(find('get_players_ex').params[0].name, 'players');
  assert.equal(find('floatatan').params[1].name, 'radix');
  assert.equal(find('fmt').signature, 'native [MAX_FMT_LENGTH]fmt(const format[], any:...);');
  assert.equal(find('EF_StaticDecal').location.line, 204);
  assert.match(find('xs__TaskParam').signature, /^stock xs__TaskParam\[/);
  assert.equal(find('xs__TaskParam').kind, 'variable');
  assert.equal(find('ADMIN_KICK').group.title, 'Admin level constants');
  assert.equal(find('ADMIN_KICK').section.title, 'Admin privilege and authentication constants');
  assert.equal(find('TE_BEAMPOINTS').section.title, 'TempEntity messages for message_begin()');
  assert.equal(find('MEXIT_ALL').section.title, 'Menu properties for using in menu_setprop');
  assert.equal(find('MapName').section, undefined);
  assert.equal(find('FLAG_KICK').group.title, 'Admin authentication behavior flags');
  assert.equal(find('print_chat').group.line, 277);
  assert.equal(records.filter(record => record.group?.id === 'operators').length, 33);
});

test('section tags annotate declaration ranges while preserving symbol documentation', () => {
  const { records, diagnostics } = parseSource(`/**
 * @section Outer section
 *
 * Some context.
 */
native before();
 /** @section Inner section */
 /** The inner native. */
native inside();
 /** @endsection Inner section */
native after();
 /** @endsection */
native outside();
`, 'sample.inc');

  assert.deepEqual(diagnostics, []);
  const [before, inside, after, outside] = records;
  assert.deepEqual(before.section, { title: 'Outer section', description: 'Some context.', line: 1 });
  assert.equal(before.documentation, null);
  assert.equal(inside.section.title, 'Inner section');
  assert.equal(inside.documentation, 'The inner native.');
  assert.equal(after.section, before.section);
  assert.equal(outside.section, undefined);
});

test('missing section delimiters produce diagnostics without labelling unrelated declarations', () => {
  const { records, diagnostics } = parseSource(`/** @endsection */
 /** @section Unfinished */
native outside();
`, 'sample.inc');
  assert.deepEqual(diagnostics, [
    'sample.inc:1: @endsection without a matching @section',
    'sample.inc:2: @section without a matching @endsection',
  ]);
  assert.equal(records[0].section, undefined);
});

test('inline Pawn documentation includes only uninterrupted aligned comment continuations', () => {
  const sources = [
    '#define LIFT 1   // Trigger the lift.',
    '                 // It will not start automatically.',
    '',
    '                 // This comment is separated by a blank line.',
    '#define LIGHT 2  // This is a separate declaration.',
    ' // This comment is not aligned.',
    '#define OTHER 3  /* A block comment is not continued. */',
    '                 // This comment is not part of the block.',
  ];
  for (const newline of ['\n', '\r\n']) {
    const { records } = parseSource(sources.join(newline), 'sample.inc');
    assert.deepEqual(records.map(({ name, documentation }) => [name, documentation]), [
      ['LIFT', 'Trigger the lift. It will not start automatically.'],
      ['LIGHT', 'This is a separate declaration.'],
      ['OTHER', 'A block comment is not continued.'],
    ]);
    assert.deepEqual(records.map(({ location }) => location.line), [1, 5, 7]);
  }
});

test('pinned ReAPI preserves wrapped explanations of lift and player equip spawnflags', () => {
  const records = extractRelease(sdkReleases().find(release => release.sdk === 'reapi'));
  const find = name => records.find(record => record.name === name);
  assert.match(find('SF_PLAT_TOGGLE').documentation, /stepping on it\. It required trigger to do so\.$/);
  assert.match(find('SF_PLAYEREQUIP_USEONLY').documentation, /respawning players, but only react to direct triggering/);
});
