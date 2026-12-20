import assert from 'node:assert/strict';
import { copyFile, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join, relative, sep } from 'node:path';
import { tmpdir } from 'node:os';
import { chromium } from 'playwright';
import { createStudioSpriteDemo } from '../src/lib/goldsrc-assets/studio-sprite.mjs';

const url=process.env.MODEL_VIEWER_URL;
assert(url,'Set MODEL_VIEWER_URL to the running Asset Studio URL.');
const stock=process.env.STUDIO_STOCK_HUD_LIST;
const root=await mkdtemp(join(tmpdir(),'studio-hud-folder-'));
const game=join(root,'Game'), cstrike=join(game,'cstrike','sprites'), valve=join(game,'valve','sprites');
await Promise.all([mkdir(cstrike,{recursive:true}),mkdir(valve,{recursive:true})]);
const demo=Buffer.from(createStudioSpriteDemo());
await Promise.all([
  writeFile(join(cstrike,'weapon_aaa.txt'),'2\nweapon 640 test_atlas 0 0 17 20\ncrosshair 640 reticle 0 0 12 12\n'),
  writeFile(join(cstrike,'weapon_bbb.txt'),'2\nweapon 640 test_atlas 0 0 10 10\nammo 640 missing_fixture 0 0 10 10\n'),
  writeFile(join(cstrike,'test_atlas.spr'),demo),
  writeFile(join(valve,'reticle.spr'),demo),
  writeFile(join(valve,'unused_corrupt.spr'),Buffer.alloc(32)),
]);
if (stock) await Promise.all([
  copyFile(stock,join(cstrike,'weapon_deagle.txt')),
  ...['320hud2','640hud7','640hud10','640hud11'].map(stem=>copyFile(join(dirname(stock),stem+'.spr'),join(cstrike,stem+'.spr'))),
  copyFile(join(dirname(stock),'crosshairs.spr'),join(valve,'crosshairs.spr')),
]);

// CDP native directory assignment waits for a Chromium input event that can
// stall in headless CI. Exercise the same change handler with the same FileList
// shape by default; keep native path enumeration as an opt-in browser check.
async function selectSpritesFolder(input, directory) {
  assert.equal(await input.evaluate(el=>el.webkitdirectory),true);
  if (process.env.STUDIO_NATIVE_DIRECTORY_PICKER === '1') {
    await input.setInputFiles(directory);
    return;
  }
  async function collect(parent) {
    const entries = await readdir(parent,{withFileTypes:true});
    return (await Promise.all(entries.map(async entry=>{
      const path=join(parent,entry.name);
      if (entry.isDirectory()) return collect(path);
      if (!entry.isFile()) return [];
      const scoped=relative(directory,path).split(sep).join('/');
      return [{name:entry.name,path:basename(directory)+'/'+scoped,base64:(await readFile(path)).toString('base64')}];
    }))).flat();
  }
  await input.evaluate((el,files)=>{
    const transfer=new DataTransfer();
    for (const {name,path,base64} of files) {
      const file=new File([Uint8Array.from(atob(base64),c=>c.charCodeAt(0))],name);
      Object.defineProperty(file,'webkitRelativePath',{value:path});
      transfer.items.add(file);
    }
    el.files=transfer.files;
    el.dispatchEvent(new Event('input',{bubbles:true,composed:true}));
    el.dispatchEvent(new Event('change',{bubbles:true}));
  },await collect(directory));
}

const browser=await chromium.launch({executablePath:process.env.MODEL_VIEWER_CHROMIUM || undefined,args:['--no-sandbox']});
try {
  for (const width of [390,1280]) {
    const page=await browser.newPage({viewport:{width,height:844},hasTouch:width<500});
    const faults=[];
    page.on('pageerror',error=>faults.push(error.message));
    await page.goto(url);
    await page.getByRole('tab',{name:'Sprites',exact:true}).click();
    await page.getByRole('tab',{name:'Weapon HUD',exact:true}).click();
    const editor=page.getByRole('region',{name:'Weapon sprite list editor'});
    const folder=editor.getByLabel('Open sprites folder');
    await selectSpritesFolder(folder,width<500 ? cstrike : game);
    const lists=editor.getByLabel('Weapon lists in folders'), rows=editor.getByLabel('HUD entries');
    const crop=editor.getByLabel('Preview of the selected HUD crop');
    const waitName=value=>page.waitForFunction(value=>document.querySelector('.hud-inspector label input')?.value===value,value);
    await crop.waitFor();
    assert.equal(await crop.evaluate(el=>el.width),17);
    assert.equal(await lists.locator('option').count(),stock?4:3);
    await rows.selectOption({index:1});
    if (width<500) {
      await editor.getByText('Add reticle.spr',{exact:false}).waitFor();
      await selectSpritesFolder(folder,valve);
    }
    await editor.getByText(width<500?'sprites/reticle.spr':'Game/valve/sprites/reticle.spr',{exact:true}).waitFor();
    await editor.getByLabel('Width',{exact:true}).fill('9');
    const labels=await lists.locator('option').allTextContents();
    await lists.selectOption({label:labels[2]});
    await waitName('weapon_bbb');
    await rows.selectOption({index:1});
    await editor.getByText('Add missing_fixture.spr',{exact:false}).waitFor();
    await editor.getByLabel('Add SPR sheets').setInputFiles({name:'missing_fixture.spr',mimeType:'application/octet-stream',buffer:demo});
    await crop.waitFor();
    await lists.selectOption({label:labels[1]});
    await waitName('weapon_aaa');
    assert.equal(await editor.getByLabel('Width',{exact:true}).inputValue(),'9','switching back restores the edited row');
    if (stock) {
      await lists.selectOption({label:labels.find(label=>label.includes('weapon_deagle'))});
      await waitName('weapon_deagle');
      await page.waitForFunction(()=>document.querySelector('.hud-crop canvas')?.width===170);
      assert.equal(await crop.evaluate(el=>el.height),45);
      assert.ok(await crop.evaluate(el=>el.getContext('2d').getImageData(0,0,el.width,el.height).data.some(value=>value>0)));
      await rows.selectOption({index:8});
      await editor.getByText(width<500?'sprites/crosshairs.spr':'Game/valve/sprites/crosshairs.spr',{exact:true}).waitFor();
      await page.waitForFunction(()=>document.querySelector('.hud-crop canvas')?.width===24);
    }
    await editor.getByText('Browse SPR files',{exact:true}).click();
    await editor.getByLabel('Filter sprites').fill('reticle.spr');
    await editor.getByLabel('Sprite file').selectOption({index:1});
    await editor.getByRole('button',{name:'Open in SPR viewer'}).click();
    assert.equal(await page.getByRole('tab',{name:'View SPR',exact:true}).getAttribute('aria-selected'),'true');
    await page.getByText('reticle.spr',{exact:true}).first().waitFor();
    await page.getByRole('button',{name:'Back to Weapon HUD',exact:true}).click();
    await page.getByRole('tab',{name:'Weapon HUD',exact:true,selected:true}).waitFor();
    assert.equal(await editor.getByLabel('Filter sprites').inputValue(),'reticle.spr');
    await lists.selectOption({label:labels[1]});
    await waitName('weapon_aaa');
    assert.equal(await editor.getByLabel('Width',{exact:true}).inputValue(),'9','the HUD draft survives the preview round trip');
    assert(await editor.evaluate(el=>el.scrollWidth<=el.clientWidth+2),'folder controls fit the available viewport');
    assert.deepEqual(faults,[]);
    await page.close();
  }
  console.log('Local sprites directories: desktop/mobile, lazy references and Valve fallback, missing-sheet override, drafts and standalone SPR passed.');
} finally { await browser.close(); await rm(root,{recursive:true,force:true}); }
