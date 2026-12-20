import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { createStudioSpriteDemo } from '../src/lib/goldsrc-assets/studio-sprite.mjs';
import { parseWeaponHud } from '../src/lib/goldsrc-assets/studio-weapon-hud.mjs';

const url = process.env.MODEL_VIEWER_URL ?? 'http://127.0.0.1:49162/docs/tools/goldsrc-asset-studio/';
const browser = await chromium.launch({ executablePath: process.env.MODEL_VIEWER_CHROMIUM || undefined, args:['--no-sandbox'] });
try {
  for (const width of [390, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 844 }, acceptDownloads: true });
    const faults = [];
    page.on('pageerror', error => faults.push(error.message));
    await page.goto(url);
    await page.getByRole('tab', {name:'Sprites', exact:true}).click();
    await page.getByRole('tab', {name:'Weapon HUD', exact:true}).click();
    const editor = page.getByRole('region', {name:'Weapon sprite list editor'});
    await editor.getByRole('button',{name:'Try example'}).click();
    assert.equal(await editor.getByLabel('Width', {exact:true}).inputValue(),'20');
    const config = Buffer.from('2\nweapon 640 test_atlas 0 0 17 20\nweapon_s 640 test_atlas 1 1 20 20\n');
    await editor.getByLabel('Open weapon list').setInputFiles({ name: 'weapon_test.txt', mimeType:'text/plain', buffer:config });
    await editor.getByText('Add test_atlas.spr').waitFor();
    await editor.getByLabel('Add SPR sheets').setInputFiles({ name: 'test_atlas.spr', mimeType:'application/octet-stream', buffer:Buffer.from(createStudioSpriteDemo()) });
    const crop = editor.getByLabel('Preview of the selected HUD crop');
    await crop.waitFor();
    assert.equal(await crop.evaluate(node => node.width),17);
    assert.ok(await crop.evaluate(node => node.getContext('2d').getImageData(0,0,node.width,node.height).data.some(value => value > 0)));
    await editor.locator('svg').scrollIntoViewIfNeeded();
    const overlay = await editor.locator('svg').boundingBox();
    await page.mouse.move(overlay.x + overlay.width*.12, overlay.y + overlay.height*.15);
    await page.mouse.down();
    await page.mouse.move(overlay.x + overlay.width*.49, overlay.y + overlay.height*.55, {steps:4});
    await page.mouse.up();
    assert.notEqual(await editor.getByLabel('Width',{exact:true}).inputValue(),'17');
    await editor.getByLabel('Width',{exact:true}).fill('500');
    assert.equal(await editor.getByRole('button',{name:'Download weapon TXT'}).isDisabled(),true);
    await editor.getByLabel('Width',{exact:true}).fill('12');
    const downloadReady = page.waitForEvent('download');
    await editor.getByRole('button',{name:'Download weapon TXT'}).click();
    const download = await downloadReady;
    assert.equal(download.suggestedFilename(), 'weapon_test.txt');
    const rows = parseWeaponHud(await readFile(await download.path(), 'utf8'));
    assert.equal(rows[0].width,12);
    assert.equal(rows[1].role,'weapon_s');
    assert.ok(await editor.evaluate(el => el.scrollWidth <= el.clientWidth + 2));
    assert.deepEqual(faults, []);
    // Existing views remain reachable without losing in-progress edits.
    await page.getByRole('tab',{name:'View SPR',exact:true}).click();
    await page.getByRole('tab',{name:'Create SPR',exact:true}).click();
    await page.getByRole('tab',{name:'Weapon HUD',exact:true}).click();
    assert.equal(await editor.getByLabel('Width',{exact:true}).inputValue(),'12');
    const chooserReady = page.waitForEvent('filechooser');
    await page.getByRole('button', {name:'Open assets',exact:true}).click();
    await (await chooserReady).setFiles([
      { name: 'weapon_global.txt', mimeType:'text/plain', buffer:config },
      { name: 'test_atlas.spr', mimeType:'application/octet-stream', buffer:Buffer.from(createStudioSpriteDemo()) },
    ]);
    await page.waitForFunction(() => document.querySelector('.hud-inspector label input')?.value === 'weapon_global');
    assert.equal(await editor.getByLabel('Export filename').inputValue(), 'weapon_global');
    if (process.env.STUDIO_STOCK_HUD_LIST && width === 1280) {
      const file = process.env.STUDIO_STOCK_HUD_LIST;
      const original = parseWeaponHud(await readFile(file, 'utf8'));
      await editor.getByLabel('Open weapon list').setInputFiles(file);
      const spritePaths = [...new Set(original.map(row => row.sprite))]
        .map(stem => new URL('./' + stem + '.spr', 'file://' + file).pathname);
      await editor.getByLabel('Add SPR sheets').setInputFiles(spritePaths);
      await editor.getByLabel('Keep out-of-bounds entries when exporting').waitFor();
      assert.equal(await editor.getByRole('button',{name:'Download weapon TXT'}).isDisabled(),true);
      await editor.getByLabel('Keep out-of-bounds entries when exporting').check();
      assert.equal(await editor.getByRole('button',{name:'Download weapon TXT'}).isEnabled(),true);
      const idx = original.findIndex(row => row.resolution === 640 && row.role === 'weapon_s');
      await editor.getByLabel('HUD entries').selectOption({label: await editor.getByLabel('HUD entries').locator('option').nth(idx).innerText()});
      await page.waitForFunction(() => document.querySelector('.hud-crop canvas')?.width === 170);
      assert.equal(await crop.evaluate(node => node.height),45);
      assert.ok(await crop.evaluate(node => node.getContext('2d').getImageData(0,0,node.width,node.height).data.some(value => value > 0)));
    }
    await page.close();
  }
  console.log('Weapon HUD: mobile and desktop import, real SPR pixels, drag crop, validation and download passed');
} finally { await browser.close(); }
