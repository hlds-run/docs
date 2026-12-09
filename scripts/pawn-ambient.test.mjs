import test from 'node:test';
import assert from 'node:assert/strict';
import { ambientGutters, ambientMask, ambientPawn, ambientTokens } from '../src/lib/pawn-ambient.mjs';

test('ambient code stays out of the documentation, navigation and ToC bounds', () => {
  const reading = { left: 1650, right: 3010 };
  assert.deepEqual(ambientGutters(4626, reading), [[0, 1632], [3028, 4626]]);
  const gutters = ambientGutters(2400, { left: 600, right: 1680 }, { sidebarEnd: 360, tocStart: 2150 });
  assert.deepEqual(gutters, [[360, 582], [1698, 2150]]);
  assert.match(ambientMask(gutters, 2400), /transparent 582px, transparent 1698px/);
  assert.deepEqual(ambientGutters(1300, { left: 320, right: 1220 }, { sidebarEnd: 300 }), []);
  assert.deepEqual(ambientGutters(320, null), []);
});

test('Pawn excerpts retain exact text and distinct syntax roles', () => {
  for (const line of ambientPawn) {
    assert.equal(ambientTokens(line).map(x => x.text).join(''), line);
  }
  assert.deepEqual(ambientTokens(ambientPawn[0]).filter(x => x.role !== 'plain').map(x => x.role),
    ['public', 'stock', 'const', 'name', 'string']);
  assert.deepEqual(ambientTokens(ambientPawn[1]).filter(x => x.role !== 'plain').map(x => x.role),
    ['call', 'string', 'string', 'name']);
});
