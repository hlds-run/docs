import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createStudioBspDemo} from '../src/lib/goldsrc-assets/studio-bsp.mjs';
import {createDemoStudioWad} from '../src/lib/goldsrc-assets/studio-wad.mjs';
import {createStudioSourceZip} from '../src/lib/goldsrc-assets/studio-source-zip.mjs';

const url=process.env.MODEL_VIEWER_URL;
assert(url,'Set MODEL_VIEWER_URL to the running Asset Studio URL.');
const map=createStudioBspDemo({embeddedTrim:true});
const wad=Buffer.from(createDemoStudioWad());
const directory=wad.readInt32LE(8),mip=wad.readInt32LE(directory);
for(const at of [mip,directory+16]) {wad.fill(0,at,at+16);wad.write('TILE_GRAY',at);}
const zip=Buffer.from(createStudioSourceZip([{name:'de_resolver.bsp',source:map},{name:'tiles.wad',source:wad}]));
const browser=await chromium.launch({executablePath:process.env.MODEL_VIEWER_CHROMIUM||undefined,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const faults=[];
try {
 for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:900}});page.on('pageerror',e=>faults.push(e.message));
  let downloads=0;
  await page.route('**/stock-assets/v1/**',r=>r.request().url().endsWith('manifest.json')?r.fulfill({json:{version:1,maps:{},files:{}}}):r.fulfill({status:404}));
  await page.route('https://gamebanana.com/apiv11/Util/Search/Results?*',r=>{
    const query=new URL(r.request().url()).searchParams.get('_sSearchString');
    const records=query==='de_resolver'?[{_idRow:101,_sName:'de_resolver',_aRootCategory:{_sName:'Maps'},_bHasFiles:true}]:[];
    return r.fulfill({json:{_aRecords:records},headers:{'access-control-allow-origin':'*'}});
  });
  await page.route('https://gamebanana.com/apiv11/Mod/101/ProfilePage',r=>r.fulfill({json:{_aFiles:[{_sFile:'fixture.zip',_nFilesize:zip.length,_sDownloadUrl:'https://gamebanana.com/dl/101',_sAvResult:'clean'}]},headers:{'access-control-allow-origin':'*'}}));
  await page.route('https://gamebanana.com/dl/101',r=>{downloads++;return r.fulfill({body:zip,contentType:'application/zip',headers:{'access-control-allow-origin':'*'}})});
  await page.goto(url);await page.getByRole('tab',{name:/^Maps/}).click();
  const panel=page.getByRole('tabpanel',{name:/^Maps/});
  const input=panel.getByLabel('Online map name',{exact:true});
  await input.fill('de_absent');await panel.getByRole('button',{name:'Find map online',exact:true}).click();
  await panel.getByText('No matching downloadable package found.',{exact:false}).waitFor();
  assert.equal(downloads,0);
  await input.fill('de_resolver');await panel.getByRole('button',{name:'Find map online',exact:true}).click();
  await panel.getByRole('heading',{name:'de_resolver.bsp',exact:true}).waitFor({timeout:60_000});
  await panel.locator('[data-resolver-result]').getByText('Online assets · Map revision unverified').waitFor();
  await panel.locator('[data-map-ready="true"]').waitFor();
  await panel.getByText('1 from WAD',{exact:false}).first().waitFor();
  assert.equal(downloads,1);
  await panel.getByRole('button',{name:'Map sources',exact:true}).click();
  await panel.getByRole('button',{name:'Find matching resources',exact:true}).click();
  await panel.locator('[data-resolver-result]').getByText('Online assets · Geometry CRC matched').waitFor({timeout:60_000});
  await panel.getByText('1 from WAD',{exact:false}).first().waitFor();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'mobile layout must not overflow');
  assert.equal(await panel.getByRole('heading',{name:'de_resolver.bsp',exact:true}).count(),1);
  if(width===1440){
    // The local DEM inspector's separate replay workspace also accepts the
    // original ZIP/RAR/7z package when online lookup cannot download it.
    await page.getByRole('tab',{name:/^Demos/}).click();
    await page.getByRole('tab',{name:'3D replay (CS 1.6)',exact:true}).click();
    const replay=page.getByRole('region',{name:'GoldSrc 3D demo replay'});
    const dem=Buffer.alloc(544);dem.write('HLDEMO');dem.writeUInt32LE(5,8);dem.writeUInt32LE(48,12);dem.write('de_resolver',16);dem.write('cstrike',276);
    await replay.locator('input[accept^=".dem,"]').setInputFiles({name:'fixture.dem',mimeType:'application/octet-stream',buffer:dem});
    await replay.getByRole('checkbox',{name:/Download matching stock game files/}).uncheck();
    await replay.getByRole('checkbox',{name:/Find missing maps in public map archives/}).uncheck();
    assert(await replay.getByRole('button',{name:'Open 3D replay',exact:true}).isDisabled());
    await replay.locator('input[accept^=".bsp,.wad"]').setInputFiles({name:'fixture.zip',mimeType:'application/zip',buffer:zip});
    await replay.getByText('2 game files selected',{exact:false}).waitFor();
    assert(await replay.getByRole('button',{name:'Open 3D replay',exact:true}).isEnabled());
  }
  await page.close();
 }
 assert.deepEqual(faults,[]);
 console.log('PASS online map search, no-results, local archive WAD rendering, exact geometry resource attachment and mobile layout.');
}finally{await browser.close()}
