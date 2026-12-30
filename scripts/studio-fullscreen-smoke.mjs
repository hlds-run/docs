import assert from 'node:assert/strict';
import { join } from 'node:path';
import { chromium } from 'playwright';

const url=process.env.MODEL_VIEWER_URL;
assert(url,'Specify MODEL_VIEWER_URL for the built Asset Studio.');
const executablePath=process.env.MODEL_VIEWER_CHROMIUM;
const shots=process.env.STUDIO_FULLSCREEN_SCREENSHOTS;
const browser=await chromium.launch({
  ...(executablePath ? { executablePath } : {}),
  args:['--use-angle=swiftshader','--enable-unsafe-swiftshader'],
});
const sizes=[
  [1920,1080,true,false],
  [1366,768,true,false],
  [1024,600,false,false],
  [768,1024,false,true],
  [390,844,false,true],
  [320,568,false,true],
  [568,320,false,true],
];

async function layout(viewport, width, height, controls, expectFooter=true) {
  const size=await viewport.evaluate(el=>{
    const foot=el.querySelector('.studio-viewport__footer');
    const stage=el.querySelector('.studio-viewport__stage');
    const bounds=el.getBoundingClientRect();
    return {width:bounds.width,height:bounds.height,stage:stage.clientHeight,hasFooter:!!foot,dock:foot?.clientHeight??0,
      overflowing:!!foot&&(foot.scrollHeight>foot.clientHeight+1||foot.scrollWidth>foot.clientWidth+1),
      scrollable:!!foot&&getComputedStyle(foot).overflowY!=='visible'};
  });
  assert.equal(size.width,width);
  assert.equal(size.height,height);
  assert.equal(size.hasFooter,expectFooter,'The map settings must not create a footer; the model transport still needs one.');
  assert(!size.overflowing&&!size.scrollable,'The dock itself must not scroll or clip its controls.');
  assert(size.stage>=height*.54,'The viewport must reserve most of the height for the scene: '+JSON.stringify(size));
  for(const control of controls){
    const hit=await control.evaluate(el=>{
      const r=el.getBoundingClientRect();
      const bounds={x:r.x,y:r.y,w:r.width,h:r.height};
      const name=el.getAttribute('aria-label')||el.tagName;
      if(!(r.width>0&&r.height>0&&r.top>=0&&r.left>=0&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1))
        return {ok:false,name,bounds,reason:'outside viewport'};
      const under=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
      return {ok:under===el||el.contains(under),name,bounds,hit:under?.outerHTML.slice(0,160)};
    });
    assert(hit.ok, 'A primary control is clipped, off-screen or covered: '+JSON.stringify(hit));
  }
  return size;
}

async function enter(page,viewport,native) {
  await viewport.getByRole('button',{name:'Full screen',exact:true}).click();
  await page.waitForFunction(mode=>[...document.querySelectorAll('.studio-viewport')].some(el=>el.dataset.viewportDisplay===mode),native?'native':'expanded');
}
async function leave(viewport) {
  await viewport.getByRole('button',{name:'Exit full screen'}).click();
  await viewport.getByRole('button',{name:'Full screen',exact:true}).waitFor();
}

try {
  for(const [width,height,native,touch] of sizes){
    const page=await browser.newPage({viewport:{width,height},hasTouch:touch,isMobile:touch,colorScheme:width%3===0?'dark':'light'});
    const errors=[];
    page.on('pageerror',err=>errors.push(err.message));
    if(!native)await page.addInitScript(()=>{Element.prototype.requestFullscreen=()=>Promise.reject(new Error('Forced expanded fallback for test'));});
    if(width===1024) await page.addInitScript(()=>{HTMLElement.prototype.showPopover=undefined;});
    await page.goto(url);
    if(width===320){
      const command=page.locator('.asset-command');
      const library=page.getByRole('navigation',{name:'Studio mobile workflow'}).getByRole('button',{name:'Files',exact:true});
      const open=command.getByRole('button',{name:'Open assets',exact:true});
      await library.waitFor();
      const bounds=await Promise.all([command.boundingBox(),library.boundingBox(),open.boundingBox()]);
      const [bar,lib,importButton]=bounds;
      assert(bar && lib && importButton && lib.x>=0 && lib.x+lib.width<=width+1 && importButton.x+importButton.width<=bar.x+bar.width+1,
        'Both labeled commands must fit at 320px.');
      await library.tap();
      const drawer=page.getByRole('region',{name:'Local Content Browser'});
      await drawer.getByLabel('Content source').waitFor();
      await page.keyboard.press('Escape');
      await drawer.waitFor({state:'hidden'});
      assert(await library.evaluate(el=>document.activeElement===el),'Library returns focus to the launcher.');
    }
    await page.getByRole('button',{name:'Try the sample model'}).click();
    const viewport=page.locator('#asset-panel-models .studio-viewport');
    const seq=viewport.getByLabel('Sequence',{exact:true});
    await seq.selectOption('1');
    await enter(page,viewport,native);
    const previous=viewport.getByRole('button',{name:'Previous frame'});
    const play=viewport.getByRole('button',{name:'Play',exact:true});
    const next=viewport.getByRole('button',{name:'Next frame'});
    const scrub=viewport.getByRole('slider',{name:'Animation frame'});
    const options=viewport.getByRole('button',{name:'Viewer options'});
    const buttonClose=viewport.getByRole('button',{name:'Exit full screen'});
    const modelSize=await layout(viewport,width,height,[seq,previous,play,next,scrub,options,buttonClose]);
    for(const button of [previous,play,next]){
      assert.equal((await button.textContent()).trim(),'','Transport uses icons, not visible text.');
      assert.equal(await button.locator('svg').count(),1);
      assert(await button.getAttribute('title'));
    }
    await next.click();
    assert.equal(Number(await scrub.inputValue()),1);
    await previous.click();
    assert.equal(Number(await scrub.inputValue()),0);
    await play.click();
    await viewport.getByRole('button',{name:'Pause',exact:true}).click();
    await scrub.press('End');
    assert(Number(await scrub.inputValue())>1);
    await options.click();
    const panel=viewport.getByRole('region',{name:'Viewer options'});
    await panel.waitFor();
    await panel.getByRole('combobox',{name:'Speed'}).selectOption('1.5');
    await panel.getByRole('combobox',{name:'Camera preset'}).selectOption('top');
    await panel.getByRole('button',{name:'Measure',exact:true}).click();
    await panel.waitFor({state:'hidden'});
    const exitMeasure=viewport.getByRole('button',{name:'Exit measurement'});
    await exitMeasure.click();
    if(shots)await page.screenshot({path:join(shots,'model-'+width+'x'+height+'.png')});
    if(!native){
      await options.click();
      await options.press('Escape');
      assert.equal(await options.getAttribute('aria-expanded'),'false');
      assert.equal(await viewport.getAttribute('data-viewport-display'),'expanded');
    }
    await leave(viewport);

    if(width===1920||width===390||width===568||width===320){
      await page.getByRole('tab',{name:/^Maps/}).click();
      await page.getByRole('button',{name:'Try a layout sample'}).click();
      const map=page.locator('#asset-panel-maps .studio-viewport');
      await map.locator('[data-map-ready="true"]').waitFor();
      await enter(page,map,native);
      const movement=map.getByRole('group',{name:'Map movement'});
      const mapInfo=map.getByRole('button',{name:'Map viewport settings'});
      const mapSize=await layout(map,width,height,[...((await movement.isVisible())?await movement.getByRole('button').all():[]),mapInfo,map.getByRole('button',{name:'Exit full screen'})],false);
      assert(await mapInfo.evaluate(e=>!!e.closest('[data-viewport-surface]')),'Map settings must be inside the rendered surface.');
      if(width<=700) assert.ok(mapSize.stage>=height-1,'phone map must fill the screen beneath the overlay controls');
      const coordinates=map.getByLabel('Camera position in GoldSrc units');
      const before=await coordinates.innerText();
      if(await movement.isVisible()) await movement.getByRole('button',{name:'Move up'}).tap();
      else {
        await map.getByLabel('Interactive GoldSrc map').focus();
        await page.keyboard.down('KeyE');
        try { await page.waitForFunction(old=>document.querySelector('.bsp-coordinates')?.textContent.trim()!==old.trim(),before); }
        finally { await page.keyboard.up('KeyE'); }
      }
      assert.notEqual((await coordinates.innerText()).trim(),before.trim());
      await mapInfo.click();
      await map.getByRole('region',{name:'Map viewport settings'}).getByText(/224 triangles.*7 embedded/).waitFor();
      await mapInfo.click();
      if(shots)await page.screenshot({path:join(shots,'map-'+width+'x'+height+'.png')});
      await leave(map);
      console.log(width+'×'+height+': '+modelSize.stage+'px model, '+mapSize.stage+'px map; no dock scrolling');
    } else console.log(width+'×'+height+': '+modelSize.stage+'px model; no dock scrolling');
    assert.deepEqual(errors,[]);
    await page.close();
  }
} finally { await browser.close(); }
