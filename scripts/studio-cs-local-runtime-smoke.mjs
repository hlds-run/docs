import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {PINNED_CS_RUNTIME} from '../src/lib/goldsrc-assets/studio-cs-playtest-runtime.mjs';

const url=process.env.MODEL_VIEWER_URL;
assert(url,'Specify MODEL_VIEWER_URL for the built Asset Studio');
const browser=await chromium.launch({
  executablePath:process.env.MODEL_VIEWER_CHROMIUM || undefined,
  args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']
});
try {
  const page=await browser.newPage({viewport:{width:1300,height:940}});
  const errors=[], hosted=[];
  page.on('pageerror',error=>errors.push(String(error)));
  await page.route(/\/studio-cs-runtime(?:\/|\?)/,route=>{
    hosted.push(route.request().url());
    return route.abort();
  });
  await page.goto(url);
  await page.getByRole('tab',{name:/^Maps/}).click();
  const launch=page.getByRole('button',{name:'Play in CS',exact:true});
  assert.equal(await launch.count(),0,'Play in CS is offered only for a loaded BSP');
  await page.getByRole('button',{name:'Try a layout sample'}).click();
  const map=page.getByRole('region',{name:'Map 3D viewport',exact:true});
  const surface=map.locator('[data-map-ready="true"]');
  await surface.waitFor();
  const mapName=page.getByRole('heading',{name:/Workshop Yard/});
  await mapName.waitFor();
  await launch.click();
  const dialog=page.getByRole('dialog',{name:'Play in Counter-Strike'});
  const chooser=dialog.getByLabel('Pinned Counter-Strike runtime folder');
  const help=dialog.getByRole('link',{name:/Setup and build instructions/});
  assert.equal(await help.getAttribute('href'),new URL('.',url).pathname+'#local-cs-playtest');
  const guide=page.locator('#local-cs-playtest');
  assert.match(await guide.innerText(),/Linux x86-64/);
  assert.match(await guide.locator('#local-cs-playtest-ru').innerText(),/return without saving/);
  assert.equal(await dialog.getByLabel('Counter-Strike game folder').count(),0);
  // Seven deterministic fake files. No native picker, external files, or
  // executable engine data are needed to exercise the built user flow.
  await chooser.evaluate((input,names)=>{
    const selection=new DataTransfer();
    for(const name of names)selection.items.add(new File(['CI fake runtime'],name));
    input.files=selection.files;
    input.dispatchEvent(new Event('change',{bubbles:true}));
  },Object.keys(PINNED_CS_RUNTIME));
  await dialog.getByRole('alert').filter({hasText:/does not match the pinned build/}).waitFor();
  assert.equal(await dialog.locator('iframe').count(),0);
  assert.equal(await dialog.getByLabel('Counter-Strike game folder').count(),0);
  await page.keyboard.press('Escape');
  await dialog.waitFor({state:'hidden'});
  await mapName.waitFor();
  assert.equal(await launch.evaluate(button=>document.activeElement===button),true);
  const walk=map.getByRole('button',{name:'Walk',exact:true});
  const here=map.getByRole('button',{name:'Walk here',exact:true});
  await walk.click();
  assert.equal(await surface.getAttribute('data-map-navigation'),'walk');
  await map.getByLabel('Interactive GoldSrc map').press('KeyN');
  assert.equal(await surface.getAttribute('data-map-navigation'),'fly');
  await here.click();
  assert.equal(await surface.getAttribute('data-map-navigation'),'walk');
  assert.deepEqual(hosted,[]);
  assert.deepEqual(errors,[]);
  console.log('Default local Play in CS rejects a fake folder before an iframe or hosted requests; Escape preserves the sample and Walk controls.');
} finally { await browser.close(); }
