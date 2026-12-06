import test from 'node:test';
import assert from 'node:assert/strict';
import { parseQuickNavigation, rankQuickFiles } from '../src/lib/playground-quick-navigation.mjs';

test('Quick Open parses a file, line and optional column, including the current file', () => {
  assert.deepEqual(parseQuickNavigation(' ui/menu.inc:20:3 '), { query: 'ui/menu.inc', position: { line: 20, column: 3 } });
  assert.deepEqual(parseQuickNavigation(':15'), { query: '', position: { line: 15, column: 1 } });
  for (const query of ['menu.inc:0', ':3:0', ':9007199254740992', 'menu.inc'])
    assert.deepEqual(parseQuickNavigation(query), { query, position: null });
});

const workspace = ['plugin.sma', 'docs/menu.inc', 'addons/ui/menu.inc', 'addons/ui/menu_helpers.inc'].map(name => ({ name }));
const names = rows => rows.map(row => row.name);
test('Quick Open ranks exact basenames, fuzzy abbreviations and paths', () => {
  assert.deepEqual(names(rankQuickFiles(workspace, 'menu.inc', ['addons/ui/menu.inc'])).slice(0, 2), ['addons/ui/menu.inc', 'docs/menu.inc']);
  assert.deepEqual(names(rankQuickFiles(workspace, 'mhlp')), ['addons/ui/menu_helpers.inc']);
  assert.deepEqual(names(rankQuickFiles(workspace, 'UI\\MENU.INC')).slice(0, 1), ['addons/ui/menu.inc']);
  assert.deepEqual(names(rankQuickFiles(workspace, 'does-not-exist')), []);
});
test('recent files go first only when ranked equally', () => {
  assert.equal(rankQuickFiles(workspace, '', ['addons/ui/menu.inc'])[0], workspace[2]);
  assert.equal(rankQuickFiles(workspace, 'plugin.sma', ['addons/ui/menu.inc'])[0], workspace[0]);
});
