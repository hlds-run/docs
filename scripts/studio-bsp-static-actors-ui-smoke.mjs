import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createStudioBspDemo} from '../src/lib/goldsrc-assets/studio-bsp.mjs';
import {createStudioDemo} from '../src/lib/model-viewer/studio-demo.mjs';

const url=process.env.MODEL_VIEWER_URL;
assert(url,'Set MODEL_VIEWER_URL to the running Asset Studio URL.');
const actors=[
  {classname:'hostage_entity',model:'models/hostage.mdl',origin:'-32 0 32',angle:'270',sequence:'0'},
  {classname:'cycler_sprite',model:'models/chick.mdl',origin:'32 0 16',angle:'0'},
];
function mapWithActors(rows) {
  const initial=Buffer.from(createStudioBspDemo({embeddedTrim:true}));
  const at=initial.readInt32LE(4), size=initial.readInt32LE(8);
  const source=initial.toString('utf8',at,at+size).replace(/\0+$/,'');
  const text=source+'\n'+rows.map(entry=>'{\n'+Object.entries(entry).map(([k,v])=>'"'+k+'" "'+v+'"').join('\n')+'\n}').join('\n')+'\n\0';
  const lump=Buffer.from(text);
  initial.writeInt32LE(initial.length,4);
  initial.writeInt32LE(lump.length,8);
  return Buffer.concat([initial,lump]);
}
const mdl=Buffer.from(createStudioDemo());
const paths=actors.map(row=>row.model);
const files=Object.fromEntries(paths.map(key=>[key,{bytes:mdl.length}]));
const seen=[];
const browser=await chromium.launch({executablePath:process.env.MODEL_VIEWER_CHROMIUM || undefined,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const page=await browser.newPage({viewport:{width:1370,height:840}});
try {
 await page.route('**/stock-assets/v1/**',async route=>{
  const key=new URL(route.request().url()).pathname.split('/stock-assets/v1/')[1];
  seen.push(key);
  if(key==='manifest.json')return route.fulfill({json:{version:1,maps:{},files}});
  assert.ok(paths.includes(key),'unexpected stock request '+key);
  return route.fulfill({body:mdl});
 });
 await page.goto(url);
 await page.getByRole('tab',{name:/^Maps/}).click();
 assert.ok(seen.every(key=>key==='manifest.json'),'opening Maps does not download actors');
 await page.getByLabel('Map files',{exact:true}).first().setInputFiles({name:'actors-smoke.bsp',mimeType:'application/octet-stream',buffer:mapWithActors(actors)});
 const status=page.locator('[data-map-static-actors]');
 await status.filter({hasText:'2 static entity models rendered'}).waitFor();
 assert.deepEqual(seen.filter(key=>key.endsWith('.mdl')).sort(),[...paths].sort());
 // A map change must load actors into the new 3D scene, not leave a
 // pre-flush actor request attached to the outgoing map's viewport.
 await page.getByLabel('Map files',{exact:true}).first().setInputFiles({
  name:'actors-second.bsp',mimeType:'application/octet-stream',
  buffer:mapWithActors([{...actors[0],origin:'64 0 32'}]),
 });
 await page.getByRole('heading',{name:'actors-second.bsp',exact:true}).waitFor();
 await status.filter({hasText:'1 static entity models rendered'}).waitFor();
 assert.equal(seen.filter(key=>key==='models/hostage.mdl').length,2);
 await page.getByRole('searchbox',{name:'Class filter'}).fill('hostage_entity');
 await page.getByRole('button',{name:/hostage_entity/}).first().click();
 await page.getByRole('button',{name:'Show in 3D'}).click();
 const canvas=page.getByLabel('Interactive GoldSrc map');
 await canvas.scrollIntoViewIfNeeded();
 const first=await canvas.screenshot();
 await page.waitForTimeout(500);
 assert(!(await canvas.screenshot()).equals(first),'The map-selected sequence must play its own pose frames.');
 assert.equal(seen.filter(key=>key==='models/hostage.mdl').length,2,'Animation must not fetch per-frame files.');
 await page.getByRole('button',{name:'Map viewport settings',exact:true}).click();
 await page.getByRole('checkbox',{name:'Static entity models',exact:true}).uncheck();
 await status.waitFor({state:'detached'});
 await page.getByRole('searchbox',{name:'Class filter'}).fill('hostage_entity');
 await page.getByRole('button',{name:/hostage_entity/}).first().waitFor();
 console.log('PASS declared authored actor previews load on demand and can be disabled without losing entities.');
} finally { await browser.close(); }
