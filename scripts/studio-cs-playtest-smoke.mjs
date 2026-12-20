import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {basename} from 'node:path';
const { MODEL_VIEWER_URL:url, MODEL_VIEWER_CHROMIUM:executablePath, STUDIO_CS_GAME_DIR:gameFolder, STUDIO_CS_MAP_BSP:mapFile }=process.env;
assert(url&&mapFile,'Set MODEL_VIEWER_URL and an approved local STUDIO_CS_MAP_BSP.');
const localRuntime=process.env.STUDIO_CS_RUNTIME_DIR;
const badRuntime=process.env.STUDIO_CS_BAD_RUNTIME_DIR;
assert(gameFolder,'Set STUDIO_CS_GAME_DIR to a local fixture containing valve and cstrike.');
const origin=new URL(url).origin;
const browser=await chromium.launch({executablePath,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const page=await browser.newPage({viewport:{width:1370,height:940}});
const errors=[],outbound=[];
page.on('pageerror',err=>errors.push(err.message));
const runtimeRequests=[];
page.on('request',req=>{if(req.url().includes('/studio-cs-runtime/'))runtimeRequests.push(req.url());if(!req.url().startsWith(origin+'/')&&!req.url().startsWith('blob:'))outbound.push(req.url());});
try{
  await page.addInitScript(()=>Object.defineProperty(navigator,'getGamepads',{value:()=>[],configurable:true}));
  await page.goto(url);
  await page.getByRole('tab',{name:/^Maps/}).click();
  await page.getByLabel('Map files',{exact:true}).first().setInputFiles(mapFile);
  const launch=page.getByRole('button',{name:'Play in CS',exact:true});
  await page.getByRole('heading',{name:basename(mapFile),exact:true}).waitFor();
  await launch.click();
  const dialog=page.getByRole('dialog',{name:'Play in Counter-Strike'});
  if(localRuntime){
    const setup=dialog.getByRole('link',{name:/Setup and build instructions/});
    assert.match(await setup.getAttribute('href'),/#local-cs-playtest$/);
    const chooser=dialog.getByLabel('Pinned Counter-Strike runtime folder');
    if(badRuntime){
      await chooser.setInputFiles(badRuntime);
      await dialog.getByRole('alert').waitFor();
      assert.equal(await dialog.locator('iframe').count(),0);
    }
    await chooser.setInputFiles(localRuntime);
  }
  await dialog.getByLabel('Counter-Strike game folder').setInputFiles(gameFolder);
  await dialog.locator('.cs-playtest__frame:not(.cs-playtest__frame--loading)').waitFor({timeout:25000});
  if(await dialog.getByRole('alert').count())throw new Error(await dialog.getByRole('alert').innerText());
  const frame=dialog.frameLocator('iframe');
  assert.equal(await frame.locator('body').evaluate(()=>self.origin),'null');
  await frame.locator('canvas').screenshot();
  await frame.getByRole('button',{name:'Capture mouse'}).click();
  await frame.locator('canvas').evaluate(canvas=>new Promise((resolve,reject)=>{
    const deadline=performance.now()+4000;
    const until=()=>{if(document.pointerLockElement===canvas)resolve();else if(performance.now()>deadline)reject(new Error('pointer lock unavailable'));else setTimeout(until,20);};until();
  }));
  await page.keyboard.press('Escape');
  await dialog.waitFor({state:'hidden',timeout:5000});
  assert.equal(await launch.evaluate(el=>document.activeElement===el),true);
  assert.equal(await page.getByRole('heading',{name:basename(mapFile),exact:true}).count(),1);
  assert.deepEqual(errors,[]);
  // Existing stock/catalog links have unrelated requests; the game frame must
  // have no network source of its own.
  assert(!outbound.some(url=>/xash|cs16|tir_pigeon/i.test(url)));
  console.log('Selected BSP played in an opaque sandbox; pointer capture and Escape returned to the same map.');
  if(localRuntime)assert.deepEqual(runtimeRequests,[]);
}catch(error){ console.log('errors',errors,'outbound',outbound); console.log((await page.locator('body').innerText()).slice(0,1600));throw error; }
finally{await browser.close();}
