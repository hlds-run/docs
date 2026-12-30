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
  const mapErrors=[];
  page.on('pageerror',error=>mapErrors.push(error.message));
  page.on('console',message=>{if(message.type()==='error' && /webgl|shader/i.test(message.text()))mapErrors.push(message.text());});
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
  const settings=page.getByRole('region',{name:'Map viewport settings',exact:true});
  const gamma=settings.getByRole('slider',{name:'Gamma',exact:true});
  assert.equal(await gamma.inputValue(),'2','New map viewports default to gamma 2.0.');
  await gamma.fill('1');
  assert.equal(await gamma.inputValue(),'1');
  await settings.getByRole('button',{name:'Reset appearance',exact:true}).click();
  assert.equal(await gamma.inputValue(),'2','Reset restores the requested default.');
  assert.equal(await settings.getByRole('slider',{name:'Brightness',exact:true}).inputValue(),'1');
  const ao=settings.getByRole('checkbox',{name:'Ambient occlusion',exact:true});
  assert.equal(await ao.isChecked(),false);
  await ao.press('Space');await page.waitForFunction(()=>[...document.querySelectorAll('label')].some(l=>l.textContent.includes('Ambient occlusion') && l.querySelector('input:enabled')?.checked));
  await context.click();
  const withAO=await save();
  assert.deepEqual(withAO.info,old.info);
  assert(!withAO.data.equals(old.data),'AO must change actual captured pixels.');
  await context.click();await ao.press('Space');
  await page.waitForFunction(()=>[...document.querySelectorAll('label')].some(l=>l.textContent.includes('Ambient occlusion') && l.querySelector('input:enabled')?.checked===false));
  await context.click();
  assert((await save()).data.equals(old.data),'Disabling AO restores the original map PNG.');

  const orbit=map.getByRole('button',{name:'Orthographic Orbit',exact:true});
  const fly=map.getByRole('button',{name:'Fly',exact:true});
  await orbit.click();
  const orbitBase=await save();
  await context.click();
  assert.equal(await ao.isEnabled(),true,'Orbit exposes ambient occlusion');
  await ao.press('Space');await context.click();
  const orbitAO=await save();
  assert.deepEqual(orbitAO.info,orbitBase.info);
  let darkened=0, brightened=0;
  for(let i=0;i<orbitAO.data.length;i+=orbitAO.info.channels){
    const delta=orbitAO.data[i]+orbitAO.data[i+1]+orbitAO.data[i+2]-orbitBase.data[i]-orbitBase.data[i+1]-orbitBase.data[i+2];
    if(delta<-8) darkened++;
    if(delta>8) brightened++;
  }
  assert.ok(darkened>30 && brightened===0,'Orthographic AO darkens actual contact pixels only');
  await fly.click();
  assert(!(await save()).data.equals(old.data),'Returning to Fly preserves the enabled perspective AO');
  await orbit.click();
  assert((await save()).data.equals(orbitAO.data),'Returning to Orbit restores the same occlusion for the unchanged pose');
  await map.getByRole('button',{name:'Wireframe',exact:true}).click();
  const wireWithAO=await save();
  await context.click();
  assert.equal(await ao.isDisabled(),true,'Wireframe still excludes AO');
  await context.click();
  await map.getByRole('button',{name:'Textured',exact:true}).click();
  await context.click();await ao.press('Space');await context.click();
  assert((await save()).data.equals(orbitBase.data),'Disabling AO in Orbit restores the original map PNG');
  await map.getByRole('button',{name:'Wireframe',exact:true}).click();
  assert((await save()).data.equals(wireWithAO.data),'Wireframe pixels do not change with AO enabled');
  assert.deepEqual(mapErrors,[]);
  console.log(`Orbit orthographic AO darkened ${darkened} pixels with no brightening; switching Fly/Orbit, off, and wireframe passed.`);

  const phone=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  const mobileMap=await open(phone);
  await mobileMap.getByRole('button',{name:'Orthographic Orbit',exact:true}).click();
  async function saveMobileMap(){
    const wait=phone.waitForEvent('download');
    await mobileMap.getByRole('button',{name:'Save map PNG',exact:true}).click();
    const download=await wait;
    return sharp(await readFile(await download.path())).raw().toBuffer({resolveWithObject:true});
  }
  const mobileOrbitBase=await saveMobileMap();
  const mobileSettings=mobileMap.getByRole('button',{name:'Map viewport settings',exact:true});
  const mobileAO=phone.getByRole('region',{name:'Map viewport settings',exact:true}).getByRole('checkbox',{name:'Ambient occlusion',exact:true});
  await mobileSettings.click();
  await mobileAO.press('Space');await mobileSettings.click();
  const mobileOrbitAO=await saveMobileMap();
  assert(mobileOrbitAO.info.width<=390 && mobileOrbitAO.info.width>=250);
  assert(!mobileOrbitAO.data.equals(mobileOrbitBase.data),'390px Orbit PNG must also show the effect');
  await mobileSettings.click();await mobileAO.press('Space');await mobileSettings.click();
  assert((await saveMobileMap()).data.equals(mobileOrbitBase.data),'mobile Orbit restores the original PNG');
  await mobileMap.getByRole('button',{name:'Fly',exact:true}).click();
  const touch=mobileMap.getByRole('group',{name:'Touch movement controls',exact:true});
  await touch.waitFor();
  const canvas=mobileMap.getByLabel('Interactive GoldSrc map');
  const coordinate=mobileMap.getByLabel('Camera position in GoldSrc units');
  const client=await phone.context().newCDPSession(phone);
  const position=async()=>[...(await coordinate.innerText()).matchAll(/[XYZ] (-?[\d.]+)/g)].map(m=>Number(m[1]));
  const altitude=async()=> (await position())[2];
  async function finger(locator,id) {
    await locator.scrollIntoViewIfNeeded();
    const box=await locator.boundingBox();
    assert(box);
    return { id,x:box.x+box.width/2,y:box.y+box.height/2 };
  }
  async function useTouch(type,...touchPoints) {
    await client.send('Input.dispatchTouchEvent',{type,touchPoints});
  }
  const up=await finger(touch.getByRole('button',{name:'Fly up',exact:true}),3);
  const beforeUp=await altitude();
  // Record the first visible motion rather than sampling after an arbitrary
  // wall-clock delay: SwiftShader and physical phones render at different rates.
  await phone.evaluate(()=>{
    const output=document.querySelector('.bsp-coordinates');
    window.studioFlyFirstAltitude=null;
    const observer=new MutationObserver(()=>{
      const altitude=Number(output.textContent.match(/Z (-?[\d.]+)/)?.[1]);
      if (Number.isFinite(altitude)) {
        window.studioFlyFirstAltitude=altitude;
        observer.disconnect();
      }
    });
    observer.observe(output,{subtree:true,characterData:true,childList:true});
  });
  await useTouch('touchStart',up);
  await phone.waitForFunction(begin=>Number(document.querySelector('.bsp-coordinates')?.textContent.match(/Z (-?[\d.]+)/)?.[1])>begin+10,beforeUp);
  const firstRise=(await phone.evaluate(()=>window.studioFlyFirstAltitude))-beforeUp;
  assert(firstRise>0 && firstRise<6,`First mobile Fly step should ease in; got ${firstRise} units`);
  await useTouch('touchEnd');
  await phone.waitForTimeout(600);
  const coastEnd=await altitude();
  await phone.waitForTimeout(200);
  assert.equal(await altitude(),coastEnd,'Fly settles after the control is released.');
  const down=await finger(touch.getByRole('button',{name:'Fly down',exact:true}),4);
  await useTouch('touchStart',down);
  await phone.waitForFunction(begin=>Number(document.querySelector('.bsp-coordinates')?.textContent.match(/Z (-?[\d.]+)/)?.[1])<begin-8,coastEnd);
  await useTouch('touchCancel');
  await phone.waitForTimeout(600);
  const cancelled=await altitude();
  await phone.waitForTimeout(200);
  assert.equal(await altitude(),cancelled,'Fly settles after pointer cancellation.');

  async function twoThumbs(mode) {
    const rect=await canvas.boundingBox(),stick=await touch.getByRole('group',{name:'Movement joystick'}).boundingBox();
    assert(rect&&stick);
    const atStart=await coordinate.innerText();
    const scrollY=await phone.evaluate(()=>window.scrollY);
    const left={id:1,x:stick.x+stick.width/2,y:stick.y+stick.height*.2};
    const right={id:2,x:rect.x+rect.width*.76,y:rect.y+Math.max(46,Math.min(rect.height*.3,210))};
    await useTouch('touchStart',left);
    await useTouch('touchStart',left,right);
    await useTouch('touchMove',left,{...right,x:right.x-30});
    await phone.waitForFunction(start=>document.querySelector('.bsp-coordinates')?.innerText.trim()!==start.trim(),atStart);
    await useTouch('touchEnd');
    assert.equal(await phone.evaluate(()=>window.scrollY),scrollY,`${mode} gestures must not scroll the page.`);
  }
  const rendering=mobileMap.getByRole('combobox',{name:'Map render mode',exact:true});
  for (const mode of ['textured','solid','wireframe']) {
    await rendering.selectOption(mode);
    await touch.getByRole('group',{name:'Movement joystick'}).scrollIntoViewIfNeeded();
    await twoThumbs(`Fly / ${mode}`);
  }
  // Give Chromium a separate pointer sequence after the multi-touch drag.
  const walk=mobileMap.getByRole('button',{name:'Walk',exact:true});
  await walk.click();
  await walk.and(mobileMap.locator('[aria-pressed="true"]')).waitFor();
  await touch.getByRole('button',{name:'Jump',exact:true}).scrollIntoViewIfNeeded();
  await twoThumbs('Walk');
  await phone.setViewportSize({width:568,height:320});
  for (const [mode,actions] of [['Walk',['Jump','Toggle crouch']],['Fly',['Fly up','Fly down']]]) {
    await mobileMap.getByRole('button',{name:mode,exact:true}).click();
    for (const name of actions) {
      const box=await touch.getByRole('button',{name,exact:true}).boundingBox();
      assert(box && box.width>=44 && box.height>=44,'Landscape touch targets stay at least 44 px.');
    }
  }
  console.log('Map screenshots, optional AO and two-thumb Fly/Walk passed.');
} finally { await browser.close(); }
