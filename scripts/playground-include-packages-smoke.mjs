import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { decodeWorkspace, encodeWorkspace } from '../src/lib/playground-share.mjs';

const url = process.argv[2] ?? 'http://127.0.0.1:4321/docs/tools/pawn-playground/';
const browser = await chromium.launch({
  ...(process.env.CHROMIUM_EXECUTABLE ? { executablePath: process.env.CHROMIUM_EXECUTABLE } : {}),
  ...(process.env.CHROMIUM_SINGLE_PROCESS === '1' ? { args: ['--single-process', '--no-zygote'] } : {}),
});
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  page.setDefaultTimeout(15_000);
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(url).origin });
  const errors = [];
  page.on('pageerror', error => errors.push(String(error)));
  await page.goto(url);
  const pkg = page.getByRole('checkbox', { name: 'Enable ReAPI', exact: true });
  const tree = page.locator('#pg-explorer .pg-tree-file');
  await pkg.waitFor();
  await page.locator('#pg-settings-compiler:not(:disabled)').waitFor({ state: 'attached' });
  assert.equal(await tree.count(), 1);
  const editor = page.getByRole('textbox', { name: 'Edit plugin.sma', exact: true });
  const packageOption = page.locator('[role=option] .cm-completionLabel').filter({hasText:/^reapi$/i});
  assert.equal(await page.locator('#pg-explorer .pg-project > summary').count(), 0);
  assert.equal(await tree.first().isVisible(), true);
  async function checkKeyword(prefix, label) {
    await editor.press('Control+Home');
    await page.keyboard.type(prefix);
    const option = page.locator('[role=option] .cm-completionLabel').filter({hasText: new RegExp('^' + label + '$')});
    await option.waitFor();
    await option.click();
    assert.ok((await editor.innerText()).startsWith(prefix.startsWith('switch') ? 'switch (1) { default' : label));
    await editor.press('Control+z');
    await editor.press('Control+z');
  }
  await checkKeyword('#inc', '#include');
  await checkKeyword('#defin', '#define');
  await checkKeyword('switch (1) { def', 'default');
  async function checkCompletion(expectReapi) {
    await editor.press('Control+Home');
    await page.keyboard.insertText(expectReapi ? '#include <r' : '#include <am');
    await editor.press('Control+Space');
    if (expectReapi) {
      await packageOption.waitFor();
      assert.equal(await packageOption.count(), 1);
    } else {
      await page.locator('[role=option] .cm-completionLabel').filter({hasText:/^amxmodx$/i}).waitFor();
      assert.equal(await packageOption.count(), 0);
    }
    await editor.press('Escape');
    await editor.press('Control+z');
  }
  await checkCompletion(false);
  // A checkbox changes compiler inputs, not the editor or Explorer.
  await pkg.click();
  await page.getByText(/^ReAPI enabled\. Add #include/).waitFor();
  assert.equal(await pkg.isChecked(), true);
  assert.equal(await tree.count(), 1);
  assert.doesNotMatch(await page.locator('.cm-content').innerText(), /#include <reapi>/);
  await checkCompletion(true);
  await page.getByRole('button', { name: 'Insert #include in build entry' }).click();
  assert.match(await page.locator('.cm-content').innerText(), /#include <reapi>/);
  const originalSource = await editor.innerText();
  const mixedSource = '#include <amxmodx>\n#include <reapi>\npublic plugin_init() {\n  server_print("is_rehlds=%i", is_rehlds());\n  server_print("is_rehlds=%s");\n}\n';
  const replaceSource = async (source) => {
    await editor.click();
    await editor.press('Control+a');
    await page.keyboard.insertText(source);
  };
  const currentCompiler = 'amxx-1.10.0.5490';
  async function selectCompiler(primary, comparison = '') {
    await page.getByRole('button', { name: 'Compiler settings', exact: true }).click();
    const settings = page.getByRole('dialog', { name: 'Compiler settings', exact: true });
    await settings.getByLabel('Primary compiler').selectOption(primary);
    await settings.getByLabel('Compare with').selectOption(comparison);
    await settings.getByRole('button', { name: 'Close settings' }).click();
  }
  async function checkSuggestions(source, present, absent) {
    await replaceSource(source);
    await editor.press('Control+Space');
    const options = page.locator('[role=option] .cm-completionLabel');
    for (const header of present) {
      await options.filter({ hasText: new RegExp('^' + header + '$') }).waitFor();
    }
    for (const header of absent) {
      assert.equal(await options.filter({ hasText: new RegExp('^' + header + '$') }).count(), 0, header);
    }
    await editor.press('Escape');
  }
  await checkSuggestions('#include <', ['json', 'nvault', 'reapi'], ['ns2amx']);
  await checkSuggestions('set_task', ['set_task', 'set_task_ex'], []);
  await selectCompiler('amxx-1.8.2', currentCompiler);
  await checkSuggestions('#tryinclude "', ['ns2amx', 'nvault', 'reapi'], ['json']);
  await checkSuggestions('set_task', ['set_task'], ['set_task_ex']);
  await checkSuggestions('plugin_', ['plugin_init', 'plugin_precache'], []);
  for (const alias of ['nova', 'go-amxx-wasi-0.2.0']) {
    await selectCompiler(alias);
    await checkSuggestions('#include <', ['json', 'nvault'], ['ns2amx']);
    await checkSuggestions('set_task', ['set_task', 'set_task_ex'], []);
  }
  await selectCompiler(currentCompiler);

  await replaceSource(mixedSource);
  const marker = editor.locator('.cm-lintRange-error');
  await marker.waitFor();
  assert.equal(await marker.count(), 1);
  await page.getByRole('tab', {name: /^Pawn lint/}).click();
  const formatFinding = page.getByRole('button', {name: /amxx\.literal-format.*only 0 supplied/});
  await formatFinding.waitFor();
  assert.match(await formatFinding.innerText(), /server_print format describes 1 variadic arguments/);
  for (const inc of ['reapi', '"reapi.inc"']) {
    await replaceSource(mixedSource.replace('<reapi>', inc));
    await formatFinding.waitFor();
    assert.equal(await marker.count(), 1);
  }
  const easy = page.getByRole('checkbox', {name:'Enable AmxxEasyHttp',exact:true});
  await easy.click();
  await page.getByText(/^AmxxEasyHttp enabled/).waitFor();
  await replaceSource(mixedSource.replace('#include <reapi>', '#include reapi\n#include "easy_http.inc"'));
  await formatFinding.waitFor();
  assert.equal(await marker.count(), 1);
  await easy.click();
  await page.getByText(/^AmxxEasyHttp disabled/).waitFor();
  await replaceSource(mixedSource.replace('=%s");', '=%s", "yes");'));
  await formatFinding.waitFor({state:'hidden'});
  await page.getByRole('button', {name:'Lint',exact:true}).click();
  await page.getByText(/^Lint found no issues/).waitFor();
  await replaceSource(originalSource);
  const compile = page.getByRole('button', { name: 'Compile', exact: true });
  await compile.click();
  await page.getByRole('link', { name: 'Download .amxx', exact: true }).waitFor();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download workspace ZIP' }).click();
  const bytes = await readFile(await (await download).path());
  assert.ok(bytes.includes(Buffer.from('reapi_engine_const.inc')));
  const link = page.getByRole('button', { name: 'Copy link', exact: true });
  await link.click();
  await page.waitForFunction(async () => (await navigator.clipboard.readText()).includes('#workspace='));
  const share = await page.evaluate(() => navigator.clipboard.readText());
  const restored = await decodeWorkspace(new URL(share).hash);
  assert.deepEqual(restored.files.map(file => file.name), ['plugin.sma']);
  assert.equal(restored.options.includePackages[0].id, 'reapi');
  await page.goto(share);
  await page.reload();
  await page.getByText(/^Shared workspace loaded/).waitFor();
  assert.equal(await pkg.isChecked(), true);
  assert.equal(await tree.count(), 1);
  await compile.click();
  await page.getByRole('link', { name: 'Download .amxx', exact: true }).waitFor();
  await pkg.click();
  await page.getByText(/^ReAPI disabled/).waitFor();
  assert.equal(await pkg.isChecked(), false);
  assert.match(await page.locator('.cm-content').innerText(), /#include <reapi>/);
  await checkCompletion(false);
  await compile.click();
  await page.getByText(/^Build failed/).waitFor();
  assert.match(await page.locator('.pg-console').innerText(), /cannot read from file.*reapi/i);

  // The old layout already contains loose copies; exact bytes may be moved.
  const bundle = await page.evaluate(async () => (await fetch('/docs/playground-includes/reapi.json')).json());
  const mainOnly = restored.files[0];
  const navigate = async (files, options = {}) => {
    const fragment = await encodeWorkspace({ files, compiler: restored.compiler, options });
    await page.goto(new URL(url).origin + new URL(url).pathname + '?fixture=packages' + fragment);
    await page.reload();
    await page.getByText(/^Shared workspace loaded/).waitFor();
    await pkg.waitFor();
  };
  await navigate([mainOnly, bundle.files[0]]);
  assert.equal(await tree.count(), 2);
  await pkg.click();
  await page.getByText(/^ReAPI enabled/).waitFor();
  assert.equal(await tree.count(), 1);
  await navigate([mainOnly, { ...bundle.files[0], source: '// local changes\n' }]);
  await pkg.click();
  await page.getByText(/conflicts with an existing file or folder/).waitFor();
  assert.equal(await pkg.isChecked(), false);
  assert.equal(await tree.count(), 2);
  assert.deepEqual(errors, []);
  console.log('Real browser Playground package toggles, compilation, ZIP, share, and safe legacy conversion passed');
} finally { await browser.close(); }
