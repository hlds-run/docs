import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createDemoStudioWad } from '../src/lib/goldsrc-assets/studio-wad.mjs';

const url = process.env.MODEL_VIEWER_URL;
assert(url, 'Specify MODEL_VIEWER_URL for the built Asset Studio');
const bytes = Buffer.from(createDemoStudioWad());
const filename = 'same-name.wad';
const browser = await chromium.launch({
  executablePath: process.env.MODEL_VIEWER_CHROMIUM || undefined,
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
try {
  for (const width of [1440, 390]) {
    const page = await browser.newPage({viewport:{width,height:900}, hasTouch:width<500});
    try {
      await page.addInitScript(name => {
        const original = Blob.prototype.arrayBuffer;
        let reads = 0;
        Blob.prototype.arrayBuffer = async function (...args) {
          if (this instanceof File && this.name === name && ++reads === 2) {
            await new Promise(resolve => { window.completeSecondWadRead = resolve; });
          }
          return original.apply(this, args);
        };
        window.wadReads = () => reads;
      }, filename);
      await page.goto(url);
      const activate = locator => width < 500 ? locator.tap() : locator.click();
      await activate(page.getByRole('tab',{name:/^WAD textures/}));
      const view = page.locator('#studio-wad-panel-view');
      const picker = view.locator('input[accept=".wad"]');
      const put = () => picker.setInputFiles({name:filename, mimeType:'application/octet-stream', buffer:bytes});
      const archives = view.getByLabel('Archive',{exact:true});
      const mip = view.getByLabel('Mip level',{exact:true});
      await put();
      await archives.locator('option').first().waitFor({state:'attached'});
      const source = await archives.inputValue();
      await mip.selectOption('2');
      await put();
      await page.waitForFunction(() => typeof window.completeSecondWadRead === 'function');
      const copy = view.getByRole('button',{name:'Copy to new pack',exact:true});
      await activate(copy);
      await page.getByRole('tab',{name:'Create WAD',selected:true}).waitFor();
      await page.evaluate(() => { window.completeSecondWadRead(); });
      await archives.locator('option').nth(1).waitFor({state:'attached'});
      assert.notEqual(await archives.inputValue(), source, 'the completed import selected a different archive');
      await activate(page.getByRole('button',{name:'Back to Browse WAD',exact:true}));
      await copy.waitFor();
      assert.equal(await archives.inputValue(),source,'Back selects the original archive even with identical filenames');
      assert.equal(await mip.inputValue(),'2','Back restores the preview mip');
      assert.equal(await page.evaluate(() => window.wadReads()),2,'Back never rereads a file');
      console.log(width + 'px: WAD handoff returns to the exact source archive and mip.');
    } finally { await page.close(); }
  }
} finally { await browser.close(); }
