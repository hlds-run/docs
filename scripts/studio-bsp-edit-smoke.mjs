import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { createStudioBspDemo, parseStudioBsp } from '../src/lib/goldsrc-assets/studio-bsp.mjs';
import { REGAMEDLL_FGD_URL } from '../src/lib/goldsrc-assets/studio-fgd.mjs';
const url=process.env.MODEL_VIEWER_URL;
assert(url,'Set MODEL_VIEWER_URL to the running Asset Studio URL.');
const stock=process.env.STUDIO_STOCK_EDIT_BSP;
const bytes=stock?await readFile(stock):Buffer.from(createStudioBspDemo({embeddedTrim:true}));
const map=parseStudioBsp(bytes);
const initial=map.spawnEntities[0];
assert(initial);
const browser=await chromium.launch({executablePath:process.env.MODEL_VIEWER_CHROMIUM||undefined,
  args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try {
  for(const width of [1440,390]) {
    const page=await browser.newPage({viewport:{width,height:900},hasTouch:width<500,acceptDownloads:true});
    const faults=[];
    page.on('pageerror',error=>faults.push(error.message));
    await page.route(REGAMEDLL_FGD_URL,route=>route.fulfill({contentType:'text/plain',headers:{'access-control-allow-origin':'*'},body:'@PointClass = info_player_start : "Player start" []'}));
    await page.goto(url);
    await page.getByRole('tab',{name:/^Maps/}).click();
    const panel=page.getByRole('tabpanel',{name:/^Maps/});
    const picker=panel.locator('input[accept=".bsp"]');
    await picker.setInputFiles({name:'spawn-edit-fixture.bsp',mimeType:'application/octet-stream',buffer:bytes});
    await panel.getByRole('button',{name:'Edit player spawns',exact:true}).click();
    const outliner=panel.getByRole(width<500?'tabpanel':'region',{name:'Outliner',exact:true});
    const filter=outliner.getByRole('searchbox',{name:'Class filter'});
    await filter.fill(initial.classname);
    await outliner.locator('button[data-entity-index="'+initial.index+'"]').click();
    const x=panel.getByLabel('Spawn X',{exact:true}), yaw=panel.getByLabel('Spawn Yaw',{exact:true});
    if(width===1440 && stock) {
      const viewport=panel.getByRole('region',{name:'Map 3D viewport',exact:true});
      await viewport.locator('[data-map-ready="true"]').waitFor();
      await viewport.locator('.bsp-editor-actions').getByRole('button',{name:'Player spawn',exact:true}).click();
      const canvas=viewport.getByLabel('Interactive GoldSrc map');
      await canvas.scrollIntoViewIfNeeded();
      const box=await canvas.boundingBox();
      assert(box&&box.height>150);
      await page.mouse.move(box.x+box.width*.5,box.y+10);
      await page.mouse.down();
      await page.mouse.move(box.x+box.width*.5,box.y+box.height-10,{steps:10});
      await page.mouse.up();
      await panel.getByRole('button',{name:'Place on floor in 3D'}).click();
      await viewport.getByText('Click a walkable floor',{exact:false}).waitFor();
      await canvas.click({position:{x:box.width*.53,y:box.height*.52}});
      await viewport.getByText('Click a walkable floor',{exact:false}).waitFor({state:'hidden',timeout:3000});
      assert.notEqual(await x.inputValue(),String(initial.origin[0]),'viewport updates the spawn position');
      await panel.getByRole('button',{name:'Undo spawn edit'}).click();
      assert.equal(await x.inputValue(),String(initial.origin[0]));
    }
    await x.fill('117');await yaw.fill('225');
    await panel.getByRole('button',{name:'Apply spawn transform'}).click();
    assert.equal(await x.inputValue(),'117');
    await panel.getByRole('button',{name:'Undo spawn edit'}).click();
    assert.equal(await x.inputValue(),String(initial.origin[0]));
    await panel.getByRole('button',{name:'Redo spawn edit'}).click();
    assert.equal(await x.inputValue(),'117');
    await panel.getByRole('button',{name:'Clone spawn'}).click();
    assert.equal(await x.inputValue(),'117');
    await panel.getByRole('button',{name:'Add spawn',exact:true}).click();
    await x.waitFor();
    await panel.getByRole('button',{name:'Delete spawn',exact:true}).click();
    const ready=page.waitForEvent('download');
    await panel.getByRole('button',{name:'Download edited BSP'}).click();
    const download=await ready;
    assert.equal(download.suggestedFilename(),'spawn-edit-fixture_edited.bsp');
    const changed=await readFile(await download.path());
    const parsed=parseStudioBsp(changed);
    assert.equal(parsed.spawnEntities.length,map.spawnEntities.length+1);
    assert.equal(parsed.entities[initial.index].origin[0],117);
    assert.equal(parsed.entities[initial.index].fields.find(([key])=>key==='angles')[1].split(' ')[1],'225');
    for(let i=1;i<15;i++){
      const offset=bytes.readInt32LE(4+i*8),len=bytes.readInt32LE(8+i*8);
      assert.equal(changed.readInt32LE(4+i*8),offset);assert.equal(changed.readInt32LE(8+i*8),len);
      assert.deepEqual(changed.subarray(offset,offset+len),bytes.subarray(offset,offset+len));
    }
    if(width<500)await panel.getByRole('tab',{name:'Outliner',exact:true}).click();
    await picker.setInputFiles({name:download.suggestedFilename(),mimeType:'application/octet-stream',buffer:changed});
    await panel.getByRole('button',{name:'Edit player spawns',exact:true}).waitFor();
    await filter.fill(initial.classname);
    await outliner.locator('button[data-entity-index="'+initial.index+'"]').click();
    await panel.getByText(parsed.entities[initial.index].origin.join(' '),{exact:true}).waitFor();
    assert.deepEqual(faults,[]);
    await page.close();
  }
  console.log('Spawn editor desktop/mobile: move and rotate, undo/redo, clone/add/delete, download and reopen passed.');
} finally { await browser.close(); }
