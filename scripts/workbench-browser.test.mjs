import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { chromium } from 'playwright';

const url = process.env.WORKBENCH_BROWSER_URL;
const executablePath = process.env.CHROMIUM_EXECUTABLE || process.env.PLAYGROUND_PAWN_TOOLS_BROWSER;
const wait = { timeout: 30_000 };

test('shared workbench chrome in Pawn Playground and Go to AMXX Lab', { skip: !url }, async () => {
  const browser = await chromium.launch({ executablePath, args: ['--disable-dev-shm-usage'] });
  const errors = [];
  const page = await browser.newPage({ viewport: { width: 1208, height: 955 } });
  page.on('pageerror', error => errors.push(error.message));
  try {
    await page.goto(new URL('tools/go-amxx-lab/', url).href);
    const output = page.getByRole('tab', { name: 'Compiler output', exact: true });
    const listing = page.getByRole('tab', { name: 'Pawn VM instructions', exact: true });
    assert.equal(await page.getByRole('tab', { name: 'plugin.go', exact: true }).getAttribute('aria-selected'), 'true');
    assert.equal(await listing.isDisabled(), true);
    await page.getByRole('button', { name: 'Compile .amxx', exact: true }).click(wait);
    await page.getByText(/^Build succeeded/).waitFor(wait);
    const labDownload = page.getByRole('link', { name: 'Download .amxx', exact: true });
    const labFile = await Promise.all([page.waitForEvent('download', wait), labDownload.click()]);
    assert.equal(labFile[0].suggestedFilename(), 'plugin.amxx');
    await output.focus();
    await output.press('ArrowRight');
    assert.equal(await listing.getAttribute('aria-selected'), 'true');
    assert.equal(await page.getByRole('tabpanel', { name: 'Pawn VM instructions' }).isVisible(), true);
    assert.equal(await page.getByRole('tabpanel', { name: 'Compiler output' }).count(), 0);
    await listing.press('Home');
    assert.equal(await output.getAttribute('aria-selected'), 'true');
    await page.getByRole('button', { name: 'Restore Hello World' }).click();
    const source = page.locator('#source-editor .cm-content');
    await source.press('End');
    // A real source change clears the old artifact and disables the listing.
    await page.keyboard.insertText(' ');
    await page.getByText('Source changed. Compile to create a new file.').waitFor(wait);
    assert.equal(await listing.isDisabled(), true);
    assert.equal(await labDownload.count(), 0);

    await page.goto(new URL('tools/pawn-playground/', url).href);
    const compile = page.getByRole('button', { name: 'Compile', exact: true });
    const settings = page.getByRole('button', { name: 'Compiler settings', exact: true });
    await compile.click(wait);
    await page.getByText(/^Build succeeded/).waitFor(wait);
    const download = page.getByRole('link', { name: 'Download .amxx', exact: true });
    await download.hover();
    assert.equal(await download.locator('.wb-download-tooltip').isVisible(), true);
    await page.mouse.move(0, 0);
    await settings.focus();
    await page.keyboard.press("Tab");
    assert.equal(await download.evaluate(element => document.activeElement === element), true);
    assert.equal(await download.locator(".wb-download-tooltip").isVisible(), true);
    const file = await Promise.all([page.waitForEvent('download', wait), download.click()]);
    assert.equal(file[0].suggestedFilename(), 'plugin.amxx');
    for (const control of [compile, settings, download]) {
      const box = await control.boundingBox();
      assert.ok(box.height >= 28 && box.height <= 33, JSON.stringify(box));
    }
    assert.ok((await download.boundingBox()).width <= 33);
    assert.equal(await page.locator('.pg-console select').count(), 0);
    await settings.click();
    assert.equal(await page.getByRole('dialog', { name: 'Compiler settings' }).isVisible(), true);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});

test('phone Playground keeps build and lint usable without an inline compiler picker', { skip: !url }, async () => {
  const browser = await chromium.launch({ executablePath, args: ['--disable-dev-shm-usage'] });
  try {
    for (const width of [320, 390]) {
      const phone = await browser.newPage({ viewport: { width, height: 780 }, isMobile: true, hasTouch: true });
      const errors = [];
      phone.on('pageerror', error => errors.push(error.message));
      await phone.goto(new URL('tools/pawn-playground/', url).href);
      const panel = phone.getByRole('region', { name: 'Build and analysis', exact: true });
      const button = name => panel.getByRole('button', { name, exact: true });
      const compile = button('Compile');
      const settings = button('Compiler settings');
      const assertFits = async () => {
        for (const selector of ['.pg-console-header', '.pg-console-view:visible']) {
          assert.equal(await panel.locator(selector).evaluate(el => el.scrollWidth <= el.clientWidth + 1), true, selector);
        }
        assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), true);
      };
      await settings.tap(wait);
      const dialog = phone.getByRole('dialog', { name: 'Compiler settings', exact: true });
      const primary = dialog.getByLabel('Primary compiler');
      const stock = await primary.inputValue();
      const alternate = await primary.locator('option:not(:checked)').first().getAttribute('value');
      assert.ok(alternate && alternate !== stock);
      await primary.selectOption(alternate);
      await dialog.getByRole('button', { name: 'Close settings', exact: true }).tap();
      await settings.tap();
      assert.equal(await primary.inputValue(), alternate);
      await primary.selectOption(stock);
      await dialog.getByRole('button', { name: 'Close settings', exact: true }).tap();
      assert.equal(await panel.locator('select').count(), 0);
      assert.ok((await compile.boundingBox()).width <= 100);
      for (const control of [compile, settings, button('Lint'), button('Lint settings')]) {
        const { width, height } = await control.boundingBox();
        assert.ok(width >= 44 && height >= 44, JSON.stringify({ width, height }));
      }
      await compile.tap();
      await panel.getByText(/^Build succeeded/).waitFor(wait);
      const download = panel.getByRole('link', { name: 'Download .amxx', exact: true });
      const [artifact] = await Promise.all([phone.waitForEvent('download', wait), download.tap()]);
      assert.equal(artifact.suggestedFilename(), 'plugin.amxx');
      await assertFits();

      const editor = phone.getByRole('textbox', { name: 'Edit plugin.sma', exact: true });
      await editor.focus();
      await editor.press('Control+a');
      await phone.keyboard.insertText('#include <amxmodx>\npublic plugin_init() {\n    server_print("Unfilled format: %s");\n    no_such_function_with_long_name();\n}\n');
      await compile.tap();
      const diagnostic = panel.getByRole('button', { name: /undefined symbol.*no_such_function/i }).first();
      await diagnostic.waitFor(wait);
      assert.equal(await diagnostic.evaluate(el => getComputedStyle(el).whiteSpace), 'pre-wrap');
      await assertFits();
      await diagnostic.tap();
      await phone.getByRole('button', { name: 'Ln 4, Col 1', exact: true }).waitFor(wait);

      await button('Lint').tap();
      const finding = panel.getByRole('button', { name: /amxx\.literal-format/ }).first();
      await finding.waitFor(wait);
      await panel.getByRole('searchbox', { name: 'Filter lint findings', exact: true }).fill('literal-format');
      await finding.waitFor(wait);
      await assertFits();
      assert.ok((await panel.getByRole('tabpanel', { name: /Pawn lint/ }).boundingBox()).height >= 64);
      await finding.tap();
      await phone.getByRole('button', { name: /^Ln 3, Col \d+$/ }).waitFor(wait);
      assert.deepEqual(errors, []);
      await phone.close();
    }
  } finally {
    await browser.close();
  }
});
