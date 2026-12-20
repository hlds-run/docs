import test from 'node:test';
import assert from 'node:assert/strict';
import { searchWorkspace, workspaceSearchQueryLimit } from '../src/lib/playground-workspace-search.mjs';
const fs = (...entries) => entries.map(([name, source]) => ({ name, source }));

test('search is literal and returns current file paths and UTF-16 locations', () => {
  const result = searchWorkspace(fs(['inc/a.inc', '// 😀A+B(a+b)\r\n\tA+B'], ['other/a.inc', '<script>a+b</script>']), 'a+b');
  assert.equal(result.count, 4);
  assert.deepEqual(result.groups.map(g => [g.file, g.matches.map(m => [m.line, m.column, m.text])]), [
    ['inc/a.inc', [[1, 6, 'A+B'], [1, 10, 'a+b'], [2, 2, 'A+B']]], ['other/a.inc', [[1, 9, 'a+b']]],
  ]);
  assert.equal(result.groups[1].matches[0].before, '<script>');
  assert.equal(searchWorkspace(fs(['test.sma', 'A+B a+b']), 'a+b', { matchCase: true }).count, 1);
});

test('preserves significant edge spaces but ignores whitespace-only and oversize searches', () => {
  const files = fs(['plugin.sma', 'a + b\na+b\n']);
  assert.equal(searchWorkspace(files, ' + ').groups[0].matches[0].column, 2);
  for (const query of ['   ', '\n', 'x'.repeat(workspaceSearchQueryLimit + 1)])
    assert.deepEqual(searchWorkspace(files, query), { groups: [], count: 0, truncated: false });
});

test('caps results exactly and clips long excerpts around a match', () => {
  const files = fs(['first.sma', 'a'.repeat(90) + 'find' + 'b'.repeat(100)], ['next.inc', 'find find']);
  const result = searchWorkspace(files, 'find', { limit: 2 });
  assert.equal(result.count, 2);
  assert.equal(result.truncated, true);
  assert.equal(result.groups[0].matches[0].before, '…' + 'a'.repeat(56));
  assert.equal(result.groups[0].matches[0].after, 'b'.repeat(72) + '…');
  assert.equal(searchWorkspace(files, 'find', { limit: 3 }).truncated, false);
});

test('folder-scoped search includes nested files but not sibling path prefixes', () => {
  const files = fs(['plugin.sma', 'target'], ['lib/a.inc', 'target'], ['lib/ui/a.inc', 'target'],
    ['lib_extra/a.inc', 'target'], ['Lib/b.inc', 'target']);
  const scoped = searchWorkspace(files, 'target', { folder: 'lib', limit: 2 });
  assert.equal(scoped.count, 2);
  assert.equal(scoped.truncated, false);
  assert.deepEqual(scoped.groups.map(group => group.file), ['lib/a.inc', 'lib/ui/a.inc']);
  assert.equal(searchWorkspace(files, 'target', { folder: '' }).count, 5);
  assert.equal(searchWorkspace(files, 'target', { folder: 'empty' }).count, 0);
});

test('whole word separates Pawn names, including the public sigil, and keeps UTF-16 columns', () => {
  const files = fs(['lib/a.inc', '// 😀 player Player player_id @player player2 (player)'], ['lib_extra/a.inc', 'player']);
  const whole = { wholeWord: true, folder: 'lib' };
  const names = searchWorkspace(files, 'player', whole);
  assert.deepEqual(names.groups[0].matches.map(m => [m.column, m.text]), [
    [7, 'player'], [14, 'Player'], [48, 'player'],
  ]);
  assert.equal(searchWorkspace(files, 'player', {...whole, matchCase: true}).count, 2);
  assert.equal(searchWorkspace(files, '@player', whole).count, 1);
  assert.equal(searchWorkspace(files, 'player', {...whole, limit: 3}).truncated, false);
});

test('whole word respects Unicode comment words and literal punctuation', () => {
  const files = fs(['plugin.sma', '\u0440\u043e\u0441\u0442 \u043f\u0440\u0438\u0440\u043e\u0441\u0442 \u0440\u043e\u0441\u0442\u043e\u043a A+B xA+B A+Bx A+B:next']);
  const opts = {wholeWord: true};
  assert.equal(searchWorkspace(files, '\u0440\u043e\u0441\u0442', opts).count, 1);
  assert.equal(searchWorkspace(files, 'A+B', opts).count, 2);
  assert.equal(searchWorkspace(files, 'A+B:', opts).count, 1);
});
