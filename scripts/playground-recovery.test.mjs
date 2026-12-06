import assert from 'node:assert/strict';
import { test } from 'node:test';
import { workspaceRecoveryKey as key, recoveryBlockedByLink, readWorkspaceRecovery, writeWorkspaceRecovery, maxRecoveryPayload } from '../src/lib/playground-recovery.mjs';

function storage() {
  const values = new Map();
  return { getItem: name => values.get(name) ?? null, setItem: (name, value) => values.set(name, value),
    removeItem: name => values.delete(name) };
}
const workspace = { files: [{ name: 'plugin.sma', source: '// original' }, { name: 'src/logic.sma', source: 'stock test() {}' }],
  compiler: 'amxx-1.10.0.5490', options: { debug: 2 }, active: 'src/logic.sma', entry: 'src/logic.sma',
  tabs: ['plugin.sma', 'src/logic.sma'], folders: ['empty'] };
test('recovery defaults to off and round-trips a versioned opt-in draft, including directories', () => {
  const browser = storage();
  assert.equal(readWorkspaceRecovery(browser).state, 'off');
  assert.equal(writeWorkspaceRecovery(browser, null, 'save', workspace, 1_800_000_000_000), 'saved');
  const current = readWorkspaceRecovery(browser);
  assert.deepEqual(current.draft, { savedAt: 1_800_000_000_000, workspace });
  assert.equal(writeWorkspaceRecovery(browser, current.raw, 'clear'), 'saved');
  const cleared = readWorkspaceRecovery(browser);
  assert.equal(cleared.state, 'on');
  assert.equal(cleared.draft, null);
  assert.equal(writeWorkspaceRecovery(browser, cleared.raw, 'disable'), 'saved');
  assert.equal(browser.getItem(key), null);
});
test('malformed, oversize and invalid editor state never become restore candidates', () => {
  const browser = storage();
  for (const raw of ['{', ' '.repeat(maxRecoveryPayload + 1), '{"version":3,"draft":null}']) {
    browser.setItem(key, raw);
    assert.equal(readWorkspaceRecovery(browser).state, 'invalid');
  }
  const last = browser.getItem(key);
  assert.equal(writeWorkspaceRecovery(browser, last, 'save', { ...workspace, active: 'unknown.inc' }), 'invalid');
  assert.equal(writeWorkspaceRecovery(browser, last, 'save', { ...workspace, files: [{ name: 'plugin.sma', source: 'π'.repeat(300_000) }] }), 'too-large');
  assert.equal(browser.getItem(key), last);
});
test('blocked storage and a newer draft in another tab fail without replacing data', () => {
  const browser = storage();
  writeWorkspaceRecovery(browser, null, 'save', workspace);
  const original = readWorkspaceRecovery(browser);
  assert.equal(writeWorkspaceRecovery(browser, null, 'clear'), 'changed');
  assert.equal(readWorkspaceRecovery(browser).raw, original.raw);
  const unavailable = { getItem() { throw Error('blocked'); } };
  assert.equal(readWorkspaceRecovery(unavailable).state, 'unavailable');
  assert.equal(writeWorkspaceRecovery(unavailable, null, 'save', workspace), 'unavailable');
});
test('shared URLs are detected without decoding or modifying the link', () => {
  assert.equal(recoveryBlockedByLink('#workspace=1.invalid'), true);
  assert.equal(recoveryBlockedByLink('#examples'), false);
  assert.equal(recoveryBlockedByLink(''), false);
});
