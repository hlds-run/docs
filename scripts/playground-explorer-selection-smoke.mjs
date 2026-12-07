import { chromium } from 'playwright';
import assert from 'node:assert/strict';

const browser = await chromium.launch({
  ...(process.env.CHROMIUM_EXECUTABLE ? { executablePath: process.env.CHROMIUM_EXECUTABLE } : {}),
  ...(process.env.CHROMIUM_SINGLE_PROCESS === '1' ? { args: ['--single-process', '--no-zygote'] } : {}),
});
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await page.goto(process.argv[2] ?? 'http://127.0.0.1:4321/docs/tools/pawn-playground/');
  const tree = page.locator('.pg-tree');
  const row = path => tree.locator(`[data-path="${path}"]`);
  const chosen = () => tree.locator('[data-selected="true"] .pg-tree-file').evaluateAll(rows => rows.map(row => row.dataset.path));
  const confirmation = page.locator('.pg-remove-confirm');
  async function add(path) {
    await page.getByRole('button', { name: 'New file', exact: true }).click();
    await page.locator('#pg-file-name').fill(path);
    await page.locator('#pg-file-name').press('Enter');
    await row(path).waitFor();
  }
  await add('alpha.inc');
  await add('beta.inc');
  await add('gamma.sma');
  await row('gamma.sma').click({ button: 'right' });
  await page.getByRole('menuitem', { name: /Set as (?:build )?entry/i }).click();
  await row('alpha.inc').click();
  await row('gamma.sma').click({ modifiers: ['Shift'] });
  assert.deepEqual(await chosen(), ['alpha.inc', 'beta.inc', 'gamma.sma']);
  await row('beta.inc').click({ modifiers: ['Control'] });
  assert.deepEqual(await chosen(), ['alpha.inc', 'gamma.sma']);
  assert.equal(await row('alpha.inc').getAttribute('aria-current'), 'true');
  await row('gamma.sma').press('Delete');
  await confirmation.getByRole('button', { name: 'Cancel' }).waitFor();
  assert.match(await confirmation.textContent(), /2 selected items/);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => document.activeElement?.dataset.path === 'gamma.sma');
  await row('plugin.sma').click({ modifiers: ['Meta'] });
  assert.deepEqual(await chosen(), ['alpha.inc', 'gamma.sma', 'plugin.sma']);
  await row('plugin.sma').press('Delete');
  assert.match(await confirmation.textContent(), /2 selected items/);
  await confirmation.getByRole('button', { name: 'Delete' }).click();
  await row('gamma.sma').waitFor({ state: 'detached' });
  assert.equal(await row('alpha.inc').count(), 0);
  assert.match(await row('plugin.sma').textContent(), /Entry/);
  await page.waitForFunction(() => document.activeElement?.dataset.path === 'plugin.sma');
  await row('plugin.sma').press('Delete');
  assert.equal(await confirmation.count(), 0);
  await add('dir/a.inc');
  await add('dir/b.inc');
  await row('dir').press('Control+Space');
  await row('dir/a.inc').press('Shift+ArrowDown');
  await row('dir/b.inc').press('Delete');
  assert.match(await confirmation.textContent(), /Remove dir /);
  await confirmation.getByRole('button', { name: 'Delete' }).click();
  await row('dir').waitFor({ state: 'detached' });
  assert.equal(await row('beta.inc').count(), 1);
  console.log('Playground Explorer: range/toggle selection, one confirmation, cancel focus, protected entry, folder deduplication');
} finally {
  await browser.close();
}
