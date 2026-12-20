import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { createStudioBspDemo } from '../src/lib/goldsrc-assets/studio-bsp.mjs';

const url=process.env.MODEL_VIEWER_URL;
assert(url,'Specify MODEL_VIEWER_URL for Asset Studio.');
const bsp=Buffer.from(createStudioBspDemo({embeddedTrim:true}));
const map=await readFile(new URL('./fixtures/map-workshop/workshop-yard.map',import.meta.url));
const browser=await chromium.launch({executablePath:process.env.MODEL_VIEWER_CHROMIUM||undefined,
  args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const fixture=(buffer,name)=>({name,mimeType:'application/octet-stream',buffer});
try {
  for(const width of [1440,390,320]) {
    const page=await browser.newPage({viewport:{width,height:900},hasTouch:width<500,serviceWorkers:'block'});
    const faults=[];
    page.on('pageerror',error=>faults.push(error.message));
    await page.route('**/*',route=>{
      const target=new URL(route.request().url());
      if(target.pathname.endsWith('/stock-assets/v1/manifest.json')) return route.fulfill({json:{
        version:1,maps:{de_smoke:{bsp:'maps/de_smoke.bsp',sha256:createHash('sha256').update(bsp).digest('hex')}},files:{'maps/de_smoke.bsp':{bytes:bsp.length}},
      }});
      return target.origin===new URL(url).origin ? route.continue() : route.abort();
    });
    try {
      await page.goto(url);
      await page.getByRole('tab',{name:/^Maps/}).click();
      const panel=page.getByRole('tabpanel',{name:/^Maps/});
      const launcher=panel.getByRole('button',{name:'Open map files',exact:true});
      const picker=panel.getByLabel('Map files',{exact:true});
      const modes=panel.getByRole('tablist',{name:'Map workspace'});
      const inspect=modes.getByRole('tab',{name:'Inspect BSP',exact:true});
      const workshop=modes.getByRole('tab',{name:'Map Workshop',exact:true});
      const open=async(buffer,name)=>{
        const [dialog]=await Promise.all([page.waitForEvent('filechooser'),launcher.press('Enter')]);
        await dialog.setFiles(fixture(buffer,name));
      };
      assert.equal(await launcher.getAttribute('title'),'Open a BSP, MAP source or map archive');
      assert.match(await picker.getAttribute('accept'),/\.bsp,\.map,.*\.zip/);
      const stock=panel.getByLabel('Stock CS 1.6 map',{exact:true});
      await stock.selectOption('de_smoke');
      assert.equal(await panel.getByRole('button',{name:'Open stock map',exact:true}).isEnabled(),true);
      await open(bsp,'launcher-test.bsp');
      const bspHeading=panel.getByRole('heading',{name:'launcher-test.bsp',exact:true});
      await bspHeading.waitFor();
      await open(map,'launcher-test.map');
      const editor=panel.getByRole('region',{name:'Map Workshop editor'});
      const mapHeading=editor.getByRole('heading',{name:'launcher-test.map',exact:true});
      await mapHeading.waitFor();
      assert.equal(await workshop.getAttribute('aria-selected'),'true');
      await editor.getByLabel('MAP texture name',{exact:true}).fill('kept_texture');
      await editor.getByRole('button',{name:'Apply face texture',exact:true}).click();
      await editor.getByText('Local draft · 1 edit(s)',{exact:true}).waitFor();
      await inspect.click();
      await bspHeading.waitFor();
      assert.equal(await stock.inputValue(),'de_smoke');
      await workshop.click();
      await mapHeading.waitFor();
      assert.equal(await editor.getByLabel('MAP texture name',{exact:true}).inputValue(),'kept_texture');
      await editor.getByText('Local draft · 1 edit(s)',{exact:true}).waitFor();
      assert.equal(await launcher.count(),1);
      assert.equal(await panel.getByRole('button',{name:/Open a BSP map|Open MAP source/}).count(),0);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'no horizontal page overflow');
      assert.deepEqual(faults,[]);
    } finally { await page.close(); }
  }
  console.log('Shared map chooser: desktop, 390px and 320px touch passed.');
} finally { await browser.close(); }
