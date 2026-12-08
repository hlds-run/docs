import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const url = process.argv[2] ?? 'http://127.0.0.1:49161/docs/tools/pawn-dictionary/';
const origin = new URL(url).origin;
const browser = await chromium.launch({
  ...(process.env.CHROMIUM_EXECUTABLE ? { executablePath: process.env.CHROMIUM_EXECUTABLE } : {}),
  ...(process.env.CHROMIUM_SINGLE_PROCESS === '1' ? { args: ['--single-process', '--no-zygote'] } : {}),
});
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 }, serviceWorkers: 'block' });
  page.setDefaultTimeout(15_000);
  const external = [], errors = [], nonGET = [];
  await page.context().route('**/*', route => {
    const req = route.request();
    if (new URL(req.url()).origin !== origin) { external.push(req.url()); return route.abort(); }
    if (req.method() !== 'GET' || req.postData() || req.url().includes('private_dictionary_fixture')) nonGET.push(req.url());
    return route.continue();
  });
  page.on('pageerror', e => errors.push(String(e)));
  const button = name => page.getByRole('button', { name, exact: true });
  const editable = page.getByRole('textbox', { name: 'Original Pawn source', exact: true });
  const lintPanel = page.getByRole('region', { name: 'Pawn lint results' });
  await page.goto(url);
  await editable.waitFor();
  await button('Load example').click();
  await page.waitForFunction(() => document.querySelector('[aria-label="Original Pawn source"]')?.textContent.includes('Welcome to the server!'));
  assert.ok(await editable.locator('.cm-line span[class]').count() > 5, 'Pawn should use token highlighting');
  await button('Extract dictionary').click();
  await page.getByText('2 dictionary entries · 3 call sites updated', { exact: true }).waitFor();
  const dictionary = page.getByRole('textbox',{ name: 'Generated AMXX dictionary', exact: true });
  assert.equal(await dictionary.getAttribute('aria-readonly'), 'true');
  assert.match(await dictionary.innerText(), /\[en\][\s\S]+Players online: %d/);
  const tabs = page.getByRole('tablist', { name: 'Preview', exact: true });
  await tabs.getByRole('tab', { name: 'Dictionary', exact: true }).press('ArrowRight');
  const rewritten = page.getByRole('textbox', { name: 'Rewritten Pawn source', exact: true });
  assert.match(await rewritten.innerText(), /register_dictionary[\s\S]+%L/);
  const generated = await rewritten.innerText();
  assert.ok(generated.includes('g_PawnDictionaryReady ? client_print(id, print_chat, "%L", LANG_PLAYER'));
  assert.ok(generated.includes(': client_print(id, print_chat, "Welcome to the server!")'));
  assert.ok(await rewritten.locator('.cm-line span[class]').count() > 5);
  for (const [label, expected, contents] of [['Download dictionary', 'dict_welcome.txt', /\[en\]/],
    ['Download rewritten .sma', 'welcome.localized.sma', /register_dictionary/]]) {
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('link',{ name: label, exact: true }).click()]);
    assert.equal(download.suggestedFilename(), expected);
    assert.match(await readFile(await download.path(), 'utf8'), contents);
  }
  await page.getByRole('checkbox', { name: 'Lint while typing' }).uncheck();
  await editable.click();
  await editable.press('Control+a');
  await page.keyboard.insertText('#include <amxmodx>\n\npublic plugin_init()\n{\nserver_print("private_dictionary_fixture %s");\n}\n');
  await button('Lint').click();
  await lintPanel.getByRole('link', { name: 'amxx.literal-format', exact: true }).waitFor();
  assert.ok(await editable.locator('.cm-lintRange-error').count() > 0);
  await lintPanel.getByRole('button').first().click();
  assert.equal(await editable.evaluate(el => el === document.activeElement), true);
  await button('Format').click();
  await page.getByText('Formatted the original. Undo to restore it.', { exact: true }).waitFor();
  assert.match(await editable.innerText(), /\n    server_print/);
  await editable.press('Control+z');
  assert.match(await editable.innerText(), /\nserver_print/);
  await button('Word wrap').click();
  assert.equal(await button('Word wrap').getAttribute('aria-pressed'), 'true');
  assert.match(await editable.getAttribute('class'), /cm-lineWrapping/);
  await page.setViewportSize({ width: 390, height: 850 });
  assert.equal(await page.locator('.dict-editors').evaluate(el => getComputedStyle(el).gridTemplateColumns.split(' ').length), 1);
  assert.deepEqual(errors, []);
  assert.deepEqual(external, []);
  assert.deepEqual(nonGET, []);
  const persisted = await page.evaluate(() => JSON.stringify([Object.entries(localStorage), Object.entries(sessionStorage)]));
  assert.doesNotMatch(persisted, /private_dictionary_fixture/);
  console.log('Dictionary workbench: highlighting, tabs, lint, formatting and undo, local downloads, mobile, privacy passed.');
} finally { await browser.close(); }
