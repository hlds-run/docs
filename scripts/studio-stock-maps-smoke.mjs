import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { chromium } from 'playwright';
import { createDemoStudioWad } from '../src/lib/goldsrc-assets/studio-wad.mjs';
import { createStudioBspDemo } from '../src/lib/goldsrc-assets/studio-bsp.mjs';

const url=process.env.MODEL_VIEWER_URL;
assert(url,'Specify MODEL_VIEWER_URL for the built or local Asset Studio.');
const executablePath=process.env.MODEL_VIEWER_CHROMIUM;
const stock=Buffer.from(createStudioBspDemo({embeddedTrim:true}));
const custom=Buffer.from(stock);
const message=stock.indexOf(Buffer.from('"classname"'));
assert(message>0);
custom[message+2]=0x6d; // Retain a valid BSP and equal size, but a different entity key.
const withStockDependency=Buffer.from(stock);
const listed=withStockDependency.indexOf(Buffer.from('tiles.wad'));
assert(listed>0);
withStockDependency.write('stock.wad',listed);
const wad=Buffer.from(createDemoStudioWad());
const directory=wad.readInt32LE(8), mip=wad.readInt32LE(directory);
for (const at of [mip,directory+16]) { wad.fill(0,at,at+16); wad.write('TILE_GRAY',at); }
const wadSha=createHash('sha256').update(wad).digest('hex');
const manifest={version:1,wads:{'stock.wad':{path:'wads/stock.wad',sha256:wadSha}},maps:{de_smoke:{bsp:'maps/de_smoke.bsp',wad:'maps/de_smoke.wad',sha256:createHash('sha256').update(stock).digest('hex')}},
 files:{'maps/de_smoke.bsp':{bytes:stock.length},'maps/de_smoke.wad':{bytes:wad.length},'wads/stock.wad':{bytes:wad.length}}};
const browser=await chromium.launch({...(executablePath?{executablePath}:{}),args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const fixture=(buffer,name)=>({name,mimeType:'application/octet-stream',buffer});
async function open() {
 const page=await browser.newPage({viewport:{width:1370,height:840}});
 page.setDefaultTimeout(11000);
 const requests=[];
 await page.route('**/stock-assets/v1/**',async route=>{
  const path=new URL(route.request().url()).pathname.split('stock-assets/v1/')[1];
  requests.push(path);
  if(path==='manifest.json') return route.fulfill({json:manifest});
  if(path==='maps/de_smoke.bsp') return route.fulfill({body:stock});
  if(path==='maps/de_smoke.wad') return route.fulfill({body:wad});
  if(path==='wads/stock.wad') {
    assert.equal(new URL(route.request().url()).searchParams.get('v'),wadSha);
    return route.fulfill({body:wad});
  }
  throw Error('Unexpected request: '+path);
 });
 await page.goto(url);
 assert.deepEqual(requests,[],'no stock requests before Maps');
 await page.getByRole('tab',{name:/^Maps/}).click();
 await page.getByLabel('Stock CS 1.6 map',{exact:true}).waitFor();
 assert.deepEqual(requests,['manifest.json'],'chooser prepares manifest only');
 return {page,requests};
}
try {
 {
  const {page,requests}=await open();
  await page.getByLabel('Stock CS 1.6 map',{exact:true}).selectOption('de_smoke');
  await page.getByRole('button',{name:'Open stock map',exact:true}).click();
  await page.getByText('1 texture supplied by the stock subset.',{exact:false}).waitFor();
  assert.deepEqual(requests,['manifest.json','maps/de_smoke.bsp','maps/de_smoke.wad']);
  await page.close();
 }
 {
  const {page,requests}=await open();
  await page.getByLabel('Map files',{exact:true}).setInputFiles(fixture(stock,'renamed.bsp'));
  await page.getByText('1 texture supplied by the stock subset.',{exact:false}).waitFor();
  assert.deepEqual(requests,['manifest.json','maps/de_smoke.wad'],'digest match can recognize renamed maps, with no BSP re-download');
  await page.close();
 }
 {
  const {page,requests}=await open();
  await page.getByLabel('Map files',{exact:true}).setInputFiles(fixture(custom,'de_smoke.bsp'));
  await page.getByText('1 missing',{exact:false}).first().waitFor();
  await page.waitForTimeout(100);
  assert.deepEqual(requests,['manifest.json'],'same-name, same-size custom map must not fetch stock WADs');
  await page.close();
 }
 {
  const {page,requests}=await open();
  await page.locator('.bsp-panel input[accept=".wad"]').setInputFiles(fixture(wad,'tiles.wad'));
  await page.getByLabel('Stock CS 1.6 map',{exact:true}).selectOption('de_smoke');
  await page.getByRole('button',{name:'Open stock map',exact:true}).click();
  await page.getByText('1 from WAD',{exact:false}).first().waitFor();
  assert.deepEqual(requests,['manifest.json','maps/de_smoke.bsp'],'local WAD resolves all needed textures before stock download');
  await page.close();
 }
 {
  const {page,requests}=await open();
  await page.getByLabel('Map files',{exact:true}).setInputFiles(fixture(withStockDependency,'custom.bsp'));
  await page.getByText('Standard WADs supplied 1 texture.',{exact:true}).waitFor();
  assert.equal(await page.getByRole('region',{name:'Missing map dependencies'}).count(),0);
  assert.deepEqual(requests,['manifest.json','wads/stock.wad'],'custom BSP can use an explicitly listed stock archive but not the stock map subset');
  await page.close();
 }
 console.log('PASS lazy stock catalog/setup, one map subset, exact-byte local matching, custom filename rejection, declared standard-WAD fallback, local-WAD priority');
} finally { await browser.close(); }
