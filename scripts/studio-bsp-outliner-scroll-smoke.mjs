import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { createStudioBspDemo, parseStudioBsp } from '../src/lib/goldsrc-assets/studio-bsp.mjs';
import { REGAMEDLL_FGD_URL } from '../src/lib/goldsrc-assets/studio-fgd.mjs';

const url=process.env.MODEL_VIEWER_URL;
assert(url,'Set MODEL_VIEWER_URL to the running Asset Studio URL.');
const executablePath=process.env.MODEL_VIEWER_CHROMIUM;
const stock=process.env.STUDIO_OUTLINER_STOCK_BSP;

function fixture() {
  const bsp=Buffer.from(createStudioBspDemo());
  const entities=Buffer.from('{"classname" "worldspawn"}\n'+Array.from({length:952},(_,i)=>
    '{"classname" "'+(i%3===0 ? 'info_player_start' : 'info_target')+'" "targetname" "test-'+i+'" "origin" "0 0 42"}\n'
  ).join('')+'\0');
  const output=Buffer.concat([bsp,entities]);
  output.writeInt32LE(bsp.length,4);output.writeInt32LE(entities.length,8);
  return output;
}
const bytes=stock ? await readFile(stock) : fixture();
const entities=parseStudioBsp(bytes).entities;
assert(entities.length >= 100);
const last=entities.at(-1), penultimate=entities.at(-2);
const browser=await chromium.launch({
  ...(executablePath ? {executablePath} : {}),
  args:['--use-angle=swiftshader','--enable-unsafe-swiftshader'],
});
try {
  for (const width of [1440,390]) {
    const page=await browser.newPage({viewport:{width,height:900},hasTouch:width<500});
    const errors=[];
    page.on('pageerror',reason=>errors.push(reason.message));
    await page.route(REGAMEDLL_FGD_URL, route=>route.fulfill({ contentType:'text/plain',headers:{'access-control-allow-origin':'*'},
      body:'@PointClass = info_player_start : "Player start" []' }));
    await page.goto(url);
    await page.getByRole('tab',{name:/^Maps/}).click();
    const panel=page.getByRole('tabpanel',{name:/^Maps/});
    await panel.getByLabel('Map files',{exact:true}).setInputFiles({name:'outliner-fixture.bsp',mimeType:'application/octet-stream',buffer:bytes});
    const outliner=panel.getByRole(width<500?'tabpanel':'region',{name:'Outliner',exact:true});
    const list=outliner.getByRole('list',{name:'Map entities'});
    await outliner.getByRole('status').filter({hasText:entities.length+' matches'}).waitFor();
    assert.equal(await outliner.getByRole('button',{name:/Next entities|Previous entities/}).count(),0);
    const row=(entity)=>list.locator('button[data-entity-index="'+entity.index+'"]');
    assert(await list.getByRole('listitem').count()<30);
    assert.equal(await row(last).count(),0,'far rows must not mount initially');

    await row(entities[0]).focus();
    await page.keyboard.press('End');
    await row(last).waitFor();
    assert.equal(await row(last).evaluate(el=>document.activeElement===el),true);
    assert.equal(await row(last).locator('..').getAttribute('aria-posinset'),String(entities.length));
    assert.equal(await row(last).locator('..').getAttribute('aria-setsize'),String(entities.length));
    await page.keyboard.press('ArrowUp');
    assert.equal(await row(penultimate).evaluate(el=>document.activeElement===el),true);
    await page.keyboard.press('Home');
    await row(entities[0]).waitFor();
    assert.equal(await row(entities[0]).evaluate(el=>document.activeElement===el),true);
    await outliner.locator('.bsp-entity-scroll').evaluate(el=>{el.scrollTop=el.scrollHeight;});
    await row(last).waitFor();
    assert(await list.getByRole('listitem').count()<30);
    assert.equal(await row(entities[0]).evaluate(el=>document.activeElement===el),true,'manual scroll leaves keyboard focus usable');
    await row(last).click();
    await panel.getByRole('heading',{name:'Details',exact:true}).waitFor();
    if (width<500) await panel.getByRole('tab',{name:'Outliner',exact:true}).click();
    await row(last).waitFor();
    assert.equal(await row(last).getAttribute('aria-pressed'),'true');
    const filter=outliner.getByRole('searchbox',{name:'Class filter'});
    await filter.fill('not-an-entity-class');
    await outliner.getByText('No entities match the class filter.').waitFor();
    await outliner.getByRole('status').filter({hasText:'0 matches'}).waitFor();
    await filter.fill(last.classname);
    await row(last).waitFor();
    assert.equal(await row(last).getAttribute('aria-pressed'),'true');
    await filter.fill('');
    await row(last).waitFor();
    assert.equal(await row(last).getAttribute('aria-pressed'),'true');
    assert(await list.getByRole('listitem').count()<30);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'Outliner must not cause horizontal overflow.');
    assert.deepEqual(errors,[]);
    await page.close();
  }
  console.log('Outliner '+entities.length+' entities: 1440/390 px virtual scroll, bounded rows, keyboard, filter and selection passed.');
} finally { await browser.close(); }
