import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { readFile } from 'node:fs/promises';
import sharp from 'sharp';
import { createStudioDemo } from '../src/lib/model-viewer/studio-demo.mjs';
const url=process.env.MODEL_VIEWER_URL;
assert(url,'Specify MODEL_VIEWER_URL for the built Asset Studio.');
const executablePath=process.env.MODEL_VIEWER_CHROMIUM;
const browser=await chromium.launch({
  ...(executablePath ? { executablePath } : {}),
  args:['--use-angle=swiftshader','--enable-unsafe-swiftshader'],
});
async function drag(page, locator, dx, dy) {
  const box=await locator.boundingBox(); assert(box);
  const x=box.x+box.width/2,y=box.y+Math.min(box.height/2,80);
  await page.mouse.move(x,y); await page.mouse.down();
  await page.mouse.move(x+dx,y+dy,{steps:5}); await page.mouse.up();
}
try {
  const page=await browser.newPage({viewport:{width:1440,height:930}});
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  await page.goto(url);
  await page.getByRole('button',{name:'Try the sample model'}).click();
  const model=page.getByRole('tabpanel',{name:/^Models/});
  const inspector=model.getByRole('complementary',{name:'Model properties'});
  const view=model.getByRole('region',{name:'Model 3D viewport'});
  const canvas=view.getByLabel('Interactive GoldSrc model preview');
  const inspectorDivider=model.getByRole('separator',{name:'Resize model properties'});
  await inspectorDivider.waitFor();
  const width=(await inspector.boundingBox()).width;
  await drag(page,inspectorDivider,-65,0);
  await page.waitForFunction(size=>document.querySelector('#studio-model-properties').clientWidth>=size+55,width);
  await inspectorDivider.press('Enter');
  assert.equal((await inspector.boundingBox()).width,width);
  const height=(await canvas.boundingBox()).height;
  const canvasDivider=model.getByRole('separator',{name:'Resize model viewport'});
  await canvasDivider.press('Shift+ArrowDown');
  assert((await canvas.boundingBox()).height>=height+38);
  await canvasDivider.press('Enter');
  assert.equal((await canvas.boundingBox()).height,height);

  const menu=page.getByRole('menu',{name:'Model viewport settings'});
  await canvas.click({button:'right'});
  await menu.waitFor();
  await menu.getByRole('menuitemradio',{name:'Wireframe'}).click();
  assert.equal(await view.locator('[data-viewport-surface]').getAttribute('data-surface-mode'),'wireframe');
  await canvas.press('Shift+F10');
  await menu.waitFor();
  await menu.getByRole('menuitemradio',{name:'Textured'}).click();
  await canvas.press('Shift+F10');
  await menu.waitFor();
  await menu.getByRole('menuitemradio',{name:'Textured'}).press('Escape');
  assert(await canvas.evaluate(el=>document.activeElement===el));

  await view.getByRole('button',{name:'Full screen',exact:true}).click();
  await page.waitForFunction(()=>document.fullscreenElement?.dataset.viewportDisplay==='native');
  const dock=view.locator('.studio-viewport__footer');
  const fh=(await dock.boundingBox()).height;
  const ch=(await canvas.boundingBox()).height;
  const divider=view.getByRole('separator',{name:'Resize animation controls'});
  const defaultHeight=Number(await divider.getAttribute('aria-valuenow'));
  await divider.press('Shift+ArrowUp');
  assert.equal(Number(await divider.getAttribute('aria-valuenow')),defaultHeight+40);
  await page.waitForFunction(({fh,ch})=>{
    const active=document.fullscreenElement;
    return active?.querySelector('.studio-viewport__footer')?.getBoundingClientRect().height>=fh+24
      && active.querySelector('canvas')?.getBoundingClientRect().height<=ch-24;
  },{fh,ch});
  assert(await dock.evaluate(el=>el.scrollHeight<=el.clientHeight+1 && getComputedStyle(el).overflowY==='visible'));
  await canvas.click({button:'right'});
  await menu.waitFor();
  await menu.getByRole('menuitemcheckbox',{name:'Grid',exact:true}).click();
  assert.equal(await menu.count(),0);
  await view.getByRole('button',{name:'Exit full screen'}).click();
  await page.waitForFunction(()=>document.fullscreenElement===null);
  const frame=async()=>{
    await canvas.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    return canvas.screenshot();
  };
  await inspector.getByRole('combobox',{name:'Camera',exact:true}).selectOption('firstPerson');
  await inspector.getByRole('combobox',{name:'Start position',exact:true}).waitFor();
  await inspector.getByRole('combobox',{name:'Start position',exact:true}).selectOption('outside');
  const outside=await frame();
  assert(outside.length>2000,'A first-person fallback still draws a scene.');
  await inspector.getByRole('combobox',{name:'Camera',exact:true}).selectOption('orbit');
  await inspector.getByText('Edit model',{exact:true}).click();
  await inspector.getByRole('combobox',{name:'Section',exact:true}).selectOption('hitboxes');
  await view.getByText(/Hitbox · .+ · Group/).waitFor();
  const bounds=inspector.getByRole('spinbutton',{name:'Maximum X',exact:true});
  const oldBound=Number(await bounds.inputValue());
  const oldHitbox=await frame();
  await bounds.fill(String(oldBound+32));
  assert(!(await frame()).equals(oldHitbox),'Editing Min/Max changes the actual highlighted box before Apply.');
  await bounds.fill(String(oldBound));
  const handle=view.getByRole('button',{name:'Resize Maximum X',exact:true});
  await handle.scrollIntoViewIfNeeded();
  await drag(page,handle,34,12);
  await page.waitForFunction(value=>Number(document.querySelector('[aria-label="Maximum X"]')?.value)!==value,oldBound);
  const dragged=Number(await bounds.inputValue());
  await handle.press('ArrowUp');
  assert(Math.abs(Number(await bounds.inputValue())-dragged-0.1)<0.001,'Keyboard resize uses bone-local model units.');
  await bounds.fill(String(oldBound));
  await inspector.getByText('Edit model',{exact:true}).click();

  const opts=view.getByRole('button',{name:'Viewer options'});
  await opts.click();
  const options=view.getByRole('region',{name:'Viewer options'});
  await options.getByText('Background and capture',{exact:true}).click();
  await options.getByRole('combobox',{name:'Viewport background'}).selectOption('transparent');
  const pngPromise=page.waitForEvent('download');
  await options.getByRole('button',{name:'Save PNG',exact:true}).click();
  const png=await pngPromise;
  const { data }=await sharp(await readFile(await png.path())).ensureAlpha().raw().toBuffer({resolveWithObject:true});
  let transparent=0,opaque=0;
  for(let i=3;i<data.length;i+=4){if(data[i]===0)transparent++;if(data[i]===255)opaque++;}
  assert(transparent>100 && opaque>100,'Clean model PNG must contain transparent background and opaque model pixels.');
  const gifPromise=page.waitForEvent('download');
  await options.getByRole('button',{name:'Save animation GIF',exact:true}).click();
  const gif=await gifPromise;
  const gifMeta=await sharp(await readFile(await gif.path()),{animated:true}).metadata();
  assert(gifMeta.format==='gif' && gifMeta.pages>=10,'GIF contains multiple actual animation frames.');

  await model.locator('input[accept=".mdl"]:not([data-model-companions])').setInputFiles({
    name:'prop-robot.mdl',mimeType:'application/octet-stream',buffer:Buffer.from(createStudioDemo())
  });
  const host=model.getByRole('tab',{name:/studio-survey-robot[.]mdl/});
  await host.click();
  await inspector.getByText('Prop attachment',{exact:true}).click();
  const prop=inspector.getByRole('combobox',{name:'Prop model'});
  const withoutProp=await frame();
  await prop.selectOption({label:'prop-robot.mdl'});
  await inspector.getByRole('combobox',{name:'Host mount point'}).waitFor();
  assert(!(await frame()).equals(withoutProp),'Mounted prop changes rendered model geometry.');
  assert.deepEqual(errors,[]);
  console.log('Workbench: pointer and keyboard resizing, orientation, dock, context menu, camera, hitbox draft, capture and mount pass.');
} finally { await browser.close(); }
