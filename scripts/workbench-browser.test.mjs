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
    const select = page.getByLabel('Compiler', { exact: true });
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
    for (const control of [compile, settings, select, download]) {
      const box = await control.boundingBox();
      assert.ok(box.height >= 28 && box.height <= 33, JSON.stringify(box));
    }
    assert.ok((await download.boundingBox()).width <= 33);
    assert.ok((await select.boundingBox()).width <= 245);
    await settings.click();
    assert.equal(await page.getByRole('dialog', { name: 'Compiler settings' }).isVisible(), true);
    const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await phone.goto(new URL('tools/pawn-playground/', url).href);
    const phoneSelect = phone.getByLabel('Compiler', { exact: true });
    await phoneSelect.waitFor(wait);
    assert.ok((await phoneSelect.boundingBox()).height >= 44);
    const phoneSettings = phone.getByRole('button', { name: 'Compiler settings', exact: true });
    assert.ok((await phoneSettings.boundingBox()).width >= 44);
    assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), true);
    await phone.close();
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});
