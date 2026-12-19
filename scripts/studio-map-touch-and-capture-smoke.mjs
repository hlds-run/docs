import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import sharp from 'sharp';
const url=process.env.MODEL_VIEWER_URL;
assert(url,'Specify MODEL_VIEWER_URL for the built Asset Studio');
const executablePath=process.env.MODEL_VIEWER_CHROMIUM;
const browser=await chromium.launch({
  ...(executablePath ? { executablePath } : {}),
  args:['--use-angle=swiftshader','--enable-unsafe-swiftshader'],
});
async function open(page) {
  await page.goto(url);
  await page.getByRole('tab',{name:/^Maps/}).click();
  await page.getByRole('button',{name:'Try a layout sample'}).click();
  const map=page.getByRole('region',{name:'Map 3D viewport',exact:true});
  await map.locator('[data-map-ready="true"]').waitFor();
  return map;
}
try {
  const page=await browser.newPage({viewport:{width:1370,height:940}});
  const map=await open(page);
  const pngButton=map.getByRole('button',{name:'Save map PNG',exact:true});
  async function save(){
    const wait=page.waitForEvent('download');await pngButton.click();
    const download=await wait;
    assert(download.suggestedFilename().endsWith('.png'));
    return sharp(await readFile(await download.path())).raw().toBuffer({resolveWithObject:true});
  }
  const old=await save();
  assert(old.info.width>200 && old.info.height>150);
  const context=map.getByRole('button',{name:'Map viewport settings',exact:true});
  await context.click();
  const ao=page.getByRole('region',{name:'Map viewport settings',exact:true}).getByRole('checkbox',{name:'Ambient occlusion',exact:true});
  assert.equal(await ao.isChecked(),false);
  await ao.press('Space');await page.waitForFunction(()=>[...document.querySelectorAll('label')].some(l=>l.textContent.includes('Ambient occlusion') && l.querySelector('input')?.checked));
  await context.click();
  const withAO=await save();
  assert.deepEqual(withAO.info,old.info);
  assert(!withAO.data.equals(old.data),'AO must change actual captured pixels.');
  await context.click();await ao.press('Space');
  await page.waitForFunction(()=>[...document.querySelectorAll('label')].some(l=>l.textContent.includes('Ambient occlusion') && !l.querySelector('input')?.checked));
  await context.click();
  assert((await save()).data.equals(old.data),'Disabling AO restores the original map PNG.');

  const phone=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  const mobileMap=await open(phone);
  await mobileMap.getByRole('button',{name:'Walk',exact:true}).tap();
  const touch=mobileMap.getByRole('group',{name:'Touch movement controls',exact:true});
  await touch.waitFor();
  const canvas=mobileMap.getByLabel('Interactive GoldSrc map');
  await touch.getByRole('button',{name:'Jump',exact:true}).scrollIntoViewIfNeeded();
  const rect=await canvas.boundingBox(), stick=await touch.getByRole('group',{name:'Movement joystick'}).boundingBox();
  assert(rect&&stick);
  const coordinate=mobileMap.getByLabel('Camera position in GoldSrc units');
  const atStart=await coordinate.innerText();
  const scrollY=await phone.evaluate(()=>window.scrollY);
  const client=await phone.context().newCDPSession(phone);
  const left={id:1,x:stick.x+stick.width/2,y:stick.y+stick.height*.2};
  const right={id:2,x:rect.x+rect.width*.76,y:rect.y+Math.max(46,Math.min(rect.height*.3,210))};
  await client.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[left]});
  await client.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[left,right]});
  await client.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[left,{...right,x:right.x-30}]});
  await phone.waitForFunction(start=>document.querySelector('.bsp-coordinates')?.innerText.trim()!==start.trim(),atStart);
  await client.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  assert.equal(await phone.evaluate(()=>window.scrollY),scrollY,'Walk gestures must not scroll the page.');
  await phone.setViewportSize({width:568,height:320});
  for (const name of ['Jump','Toggle crouch']) {
    const box=await touch.getByRole('button',{name,exact:true}).boundingBox();
    assert(box && box.width>=44 && box.height>=44,'Landscape touch targets stay at least 44 px.');
  }
  console.log('Map screenshots, optional AO and two-thumb Walk passed.');
} finally { await browser.close(); }
