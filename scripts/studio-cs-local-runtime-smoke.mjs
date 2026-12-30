import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {PINNED_CS_RUNTIME} from '../src/lib/goldsrc-assets/studio-cs-playtest-runtime.mjs';
import {createStudioWorkshopMap} from '../src/lib/goldsrc-assets/studio-bsp-workshop.mjs';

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
  const guideHref=await help.getAttribute('href');
  assert.equal(guideHref,new URL('.',url).pathname+'?guide=1#local-cs-playtest');
  const guidePage=await browser.newPage();
  await guidePage.goto(new URL(guideHref,url).href);
  const guide=guidePage.locator('#local-cs-playtest');
  await guide.waitFor({state:'visible'});
  assert.match(await guide.innerText(),/Linux x86-64/);
  assert.match(await guide.locator('#local-cs-playtest-ru').innerText(),/return without saving/);
  assert.equal(await guidePage.locator('.studio-redesign').count(),0,'The guide opens without the workbench covering its content.');
  await guidePage.close();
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
  await page.close();
  for(const [width,filename] of [[1440,'2000$.bsp'],[390,'Workshop Yard.bsp']]){
    const viewer=await browser.newPage({viewport:{width,height:900},hasTouch:width<500});
    await viewer.goto(url);
    await viewer.getByRole('tab',{name:/^Maps/}).click();
    const panel=viewer.getByRole('tabpanel',{name:/^Maps/});
    const picker=panel.getByLabel('Map files',{exact:true});
    const mapBytes=Buffer.from(createStudioWorkshopMap());
    const open=async name=>{
      await picker.setInputFiles({name,mimeType:'application/octet-stream',buffer:mapBytes});
      await panel.getByRole('heading',{name,exact:true}).waitFor();
    };
    const unavailable=panel.getByRole('status').filter({hasText:'Play in CS unavailable.'});
    const play=panel.getByRole('button',{name:'Play in CS',exact:true});
    await open(filename);
    await unavailable.waitFor();
    assert.match(await unavailable.innerText(),/You can still use Walk below\./);
    assert.equal(await play.count(),1,'The workbench retains the action position.');
    assert(await play.isDisabled(),'Invalid map names cannot launch Play in CS.');
    const viewport=panel.getByRole('region',{name:'Map 3D viewport',exact:true});
    await viewport.getByRole('button',{name:'Walk',exact:true}).click();
    await viewport.locator('[data-map-navigation="walk"][data-map-ready="true"]').waitFor();
    await panel.getByRole('heading',{name:filename,exact:true}).waitFor();
    await open('tir_pigeon.bsp');
    await play.waitFor();
    assert(await play.isEnabled());
    await unavailable.waitFor({state:'hidden'});
    await viewer.close();
  }
  console.log('Unsafe BSP names explain why Play in CS is unavailable and keep Walk usable at desktop and mobile widths.');
} finally { await browser.close(); }
