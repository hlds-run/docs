import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const browser=await chromium.launch({executablePath:process.env.MODEL_VIEWER_CHROMIUM,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const errors=[];
async function open(page) {
  page.on('pageerror',error=>errors.push(String(error)));
  await page.goto(process.env.MODEL_VIEWER_URL);
  await page.getByRole('tab',{name:/^Maps/}).click();
  await page.getByRole('button',{name:'Try a layout sample'}).click();
  await page.locator('[data-map-ready="true"]').waitFor();
  return page.locator('.studio-viewport[aria-label="Map 3D viewport"]');
}
async function fillsScreen(page,map) {
  await map.locator('canvas').scrollIntoViewIfNeeded();
  await page.waitForFunction(()=>{
    const canvas=document.querySelector('[data-viewport-play="true"] canvas');
    const box=canvas?.getBoundingClientRect();
    return box&&Math.abs(box.width-innerWidth)<2&&Math.abs(box.height-innerHeight)<2;
  });
}
try {
  const page=await browser.newPage({viewport:{width:1280,height:800}});
  const map=await open(page);
  const play=map.getByRole('button',{name:'Play full screen',exact:true});
  await play.click();
  await fillsScreen(page,map);
  await map.locator('canvas').waitFor();
  await page.waitForFunction(()=>document.pointerLockElement instanceof HTMLCanvasElement);
  assert(await page.evaluate(()=>document.fullscreenElement?.dataset.viewportPlay==='true'));
  const canvas=map.locator('canvas');
  const before=await canvas.screenshot();
  // Headless Chromium establishes real pointer lock but CDP coordinates
  // do not represent the relative hardware mouse stream under lock.
  await canvas.evaluate(el=>{
    const event=new MouseEvent('mousemove',{bubbles:true,buttons:0});
    Object.defineProperties(event,{movementX:{value:90},movementY:{value:32}});
    el.dispatchEvent(event);
  });
  await page.waitForTimeout(200);
  assert(!(await canvas.screenshot()).equals(before),'mouse look without left dragging changes actual rendered frame');
  // Headless Chromium may not route system Escape. Explicit native lock loss
  // covers the event path browsers use when they consume the Escape gesture.
  await page.evaluate(()=>document.exitPointerLock());
  await page.waitForFunction(()=>!document.pointerLockElement&&!document.fullscreenElement);
  await page.waitForFunction(()=>document.activeElement?.getAttribute('aria-label')==='Play full screen');
  assert.equal(await map.getAttribute('data-viewport-display'),'inline');

  await map.getByRole('button',{name:'Full screen',exact:true}).click();
  await page.waitForFunction(()=>!!document.fullscreenElement);
  assert.equal(await map.getAttribute('data-viewport-play'),'false');
  assert.equal(await page.evaluate(()=>document.pointerLockElement),null);
  await map.getByRole('button',{name:'Exit full screen',exact:true}).click();
  await page.waitForFunction(()=>!document.fullscreenElement);

  const fallback=await browser.newPage({viewport:{width:1150,height:730}});
  await fallback.addInitScript(()=>{
    window.studioPlayRequests=[];
    Element.prototype.requestPointerLock=function(){
      window.studioPlayRequests.push('pointer');
      return Promise.reject(new Error('Pointer denied by fixture'));
    };
    Element.prototype.requestFullscreen=function(){
      window.studioPlayRequests.push('screen');
      return Promise.reject(new Error('Fullscreen denied by fixture'));
    };
  });
  const fm=await open(fallback);
  await fm.getByRole('button',{name:'Play full screen',exact:true}).click();
  await fillsScreen(fallback,fm);
  assert.equal(await fm.getAttribute('data-viewport-display'),'expanded');
  assert.equal(await fm.getAttribute('data-viewport-pointer'),'fallback');
  assert.deepEqual(await fallback.evaluate(()=>window.studioPlayRequests),['pointer','screen']);
  await fallback.keyboard.press('Escape');
  await fallback.waitForFunction(()=>document.activeElement?.getAttribute('aria-label')==='Play full screen');
  assert.equal(await fm.getAttribute('data-viewport-display'),'inline');
  assert.deepEqual(errors,[]);
  console.log('Play native fullscreen/pointer lock, unheld mouse look, lock loss, editor fullscreen, denied APIs and fallback Escape passed');
} finally { await browser.close(); }
