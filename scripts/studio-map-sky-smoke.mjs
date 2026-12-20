import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { readFile } from 'node:fs/promises';
import { createStudioBspDemo } from '../src/lib/goldsrc-assets/studio-bsp.mjs';
import { encodeSkyTga } from '../src/lib/goldsrc-assets/studio-skybox.mjs';

const url=process.env.MODEL_VIEWER_URL;
assert(url,'Set MODEL_VIEWER_URL to the running Asset Studio URL.');
const browser=await chromium.launch({executablePath:process.env.MODEL_VIEWER_CHROMIUM || undefined,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const page=await browser.newPage({viewport:{width:1370,height:840},acceptDownloads:true});
const files={}, requests=[];
const makeSkyMap=()=>{
  const bsp=Buffer.from(createStudioBspDemo({embeddedTrim:true}));
  const entityAt=bsp.readInt32LE(4), entitySize=bsp.readInt32LE(8), texAt=bsp.readInt32LE(20);
  const texture=bsp.indexOf(Buffer.from('TRIM_GREEN'),texAt);
  assert(texture>=texAt);
  bsp.fill(0,texture,texture+16);
  bsp.write('sky',texture);
  const entities=Buffer.from(bsp.toString('utf8',entityAt,entityAt+entitySize).replace(/"classname" "worldspawn"/,'"classname" "worldspawn"\n"skyname" "test_sky"'));
  assert(entities.includes(Buffer.from('test_sky')));
  bsp.writeInt32LE(bsp.length,4);
  bsp.writeInt32LE(entities.length,8);
  return Buffer.concat([bsp,entities]);
};
const bsp=makeSkyMap(), expected=['bk','dn','ft','lf','rt','up'].map(side=>'gfx/env/test_sky'+side+'.tga');
const bytes=Buffer.from(encodeSkyTga(new Uint8ClampedArray(128*128*4).fill(255),128));
for(const key of expected)files[key]={bytes:bytes.length};
try {
  await page.route('**/stock-assets/v1/**',async route=>{
    const key=new URL(route.request().url()).pathname.split('/stock-assets/v1/')[1];
    requests.push(key);
    if(key==='manifest.json') return route.fulfill({json:{version:1,maps:{},files}});
    assert.ok(Object.hasOwn(files,key),'unexpected stock request '+key);
    return route.fulfill({body:bytes});
  });
  await page.goto(url);
  await page.getByRole('tab',{name:/^Maps/}).click();
  assert.ok(requests.every(path=>path==='manifest.json'),'opening Maps alone must not download sky');
  await page.getByLabel('Map files',{exact:true}).first().setInputFiles({name:'sky-smoke.bsp',mimeType:'application/octet-stream',buffer:bsp});
  await page.getByRole('button',{name:'Map viewport settings',exact:true}).click();
  await page.locator('[data-map-sky-status][data-state="loaded"]').filter({hasText:'test_sky'}).waitFor();
  assert.deepEqual(requests.filter(path=>path.endsWith('.tga')).sort(),expected);
  async function frame() {
    const [download]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'Save map PNG',exact:true}).click()]);
    return readFile(await download.path());
  }
  const outside=await frame();
  await page.getByLabel('Load stock skybox',{exact:true}).uncheck();
  await page.locator('[data-map-sky-status]').waitFor({state:'detached'});
  assert.ok((await frame()).equals(outside),'stock sky must not cover the default exterior view');
  console.log('PASS six original sky faces load after BSP starts; stock sky does not cover the exterior view.');
} finally { await browser.close(); }
