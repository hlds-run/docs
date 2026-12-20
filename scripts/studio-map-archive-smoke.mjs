import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createStudioBspDemo} from '../src/lib/goldsrc-assets/studio-bsp.mjs';
import {createDemoStudioWad} from '../src/lib/goldsrc-assets/studio-wad.mjs';
import {createStudioSourceZip} from '../src/lib/goldsrc-assets/studio-source-zip.mjs';

const url=process.env.MODEL_VIEWER_URL;
assert(url,'Set MODEL_VIEWER_URL to the running Asset Studio URL.');
const map=createStudioBspDemo({embeddedTrim:true});
const wad=Buffer.from(createDemoStudioWad());
const directory=wad.readInt32LE(8), mip=wad.readInt32LE(directory);
for(const at of [mip,directory+16]) { wad.fill(0,at,at+16); wad.write('TILE_GRAY',at); }
const zip=createStudioSourceZip([{name:'alpha.bsp',source:map},{name:'beta.bsp',source:map},{name:'tiles.wad',source:wad}]);
const browser=await chromium.launch({executablePath:process.env.MODEL_VIEWER_CHROMIUM || undefined,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const page=await browser.newPage({viewport:{width:390,height:844}});
const requests=[], errors=[];
page.on('pageerror',error=>errors.push(error.message));
try {
  await page.route('**/stock-assets/v1/**',async route=>{
    const key=new URL(route.request().url()).pathname.split('/stock-assets/v1/')[1];
    requests.push(key);
    if(key==='manifest.json') return route.fulfill({json:{version:1,maps:{},files:{}}});
    return route.fulfill({status:404});
  });
  await page.goto(url);
  await page.getByRole('tab',{name:/^Maps/}).click();
  const [dialog]=await Promise.all([page.waitForEvent('filechooser'),page.getByRole('button',{name:'Open map archive',exact:true}).click()]);
  await dialog.setFiles({name:'two-maps.zip',mimeType:'application/zip',buffer:Buffer.from(zip)});
  const picker=page.getByLabel('Map in archive',{exact:true});
  await picker.waitFor();
  assert.equal(await page.getByRole('heading',{name:'alpha.bsp',exact:true}).count(),0,'multiple maps require an explicit choice');
  const opt=picker.locator('option').filter({hasText:'beta.bsp'});
  await picker.selectOption(await opt.getAttribute('value'));
  await page.getByRole('button',{name:'Open map from archive',exact:true}).click();
  await page.getByRole('heading',{name:'beta.bsp',exact:true}).waitFor();
  await page.getByText('1 from WAD',{exact:false}).first().waitFor();
  assert.equal(await page.getByText('Some map textures are unavailable',{exact:true}).count(),0);
  assert.ok(requests.every(path=>path==='manifest.json'),'archive WAD must take priority over a stock lookup');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'mobile archive import must not overflow');
  const sources=page.getByRole('button',{name:'Map sources',exact:true});
  assert.equal(await sources.getAttribute('aria-expanded'),'false');
  await picker.waitFor({state:'hidden'});
  assert.ok(await sources.evaluate(el=>el.getBoundingClientRect().bottom<=innerHeight),'map and its source toggle must be easy to reach after opening');
  await page.setViewportSize({width:1100,height:840});
  await picker.waitFor({state:'visible'});
  await sources.waitFor({state:'hidden'});
  await page.setViewportSize({width:390,height:844});
  await sources.click();
  assert.equal(await sources.getAttribute('aria-expanded'),'true');
  await picker.waitFor();
  await picker.selectOption('alpha.bsp');
  await page.getByRole('button',{name:'Open map from archive',exact:true}).click();
  await page.getByRole('heading',{name:'alpha.bsp',exact:true}).waitFor();
  await picker.waitFor({state:'hidden'});
  assert.deepEqual(errors,[]);
  console.log('PASS ZIP archive chooses the requested map and applies its WAD locally; mobile sources collapse, reopen and switch maps.');
} finally { await browser.close(); }
