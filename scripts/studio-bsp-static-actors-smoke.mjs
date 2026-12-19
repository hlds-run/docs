import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { readFile,writeFile,mkdir } from 'node:fs/promises';
import {join} from 'node:path';
const localPack=process.env.STOCK_MAPS_PACK;
const url=process.env.MODEL_VIEWER_URL;
assert(localPack && url,'Configure STOCK_MAPS_PACK and MODEL_VIEWER_URL for the local stock browser smoke.');
const executablePath=process.env.MODEL_VIEWER_CHROMIUM;
const shots=process.env.STUDIO_MAP_ACTOR_SCREENSHOTS;
if(shots)await mkdir(shots,{recursive:true});
const browser=await chromium.launch({...(executablePath?{executablePath}:{}),args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const page=await browser.newPage({viewport:{width:1370,height:840}});
page.setDefaultTimeout(16000);
const modelFetches=[];
const errors=[];
page.on('pageerror',e=>errors.push(e.message));
await page.route('**/stock-assets/v1/**',async route=>{
 const name=new URL(route.request().url()).pathname.split('stock-assets/v1/')[1];
 assert(name && /^[a-z0-9_./-]+$/i.test(name) && !name.split('/').includes('..'));
 if(/\.mdl$/i.test(name))modelFetches.push(name);
 try { await route.fulfill({body:await readFile(localPack+'/'+name)}); }
 catch { await route.fulfill({status:404}); }
});
try {
 await page.goto(url);
 await page.getByRole('tab',{name:/Maps/}).click();
 await page.getByRole('combobox',{name:'Stock CS 1.6 map',exact:true}).selectOption('cs_italy');
 assert.equal(modelFetches.length,0);
 await page.getByRole('button',{name:'Open stock map',exact:true}).click();
 const map=page.getByRole('tabpanel',{name:/Maps/});
 const rendered=page.locator('[data-map-static-actors]');
 await page.waitForFunction(()=>document.querySelector('[data-map-static-actors]')?.getAttribute('data-actor-indices')==='2,23,24,25,126,137');
 assert.deepEqual(modelFetches.sort(),['models/chick.mdl','models/scientist.mdl','models/scientistt.mdl']);
 assert.equal(await rendered.innerText(),'6 static entity models rendered');
 const outliner=map.getByRole('region',{name:'Outliner'});
 await outliner.getByRole('searchbox',{name:'Class filter'}).fill('hostage_entity');
 await outliner.getByRole('button',{name:/#2 hostage_entity/}).click();
 await map.getByRole('button',{name:'Show in 3D'}).click();
 const canvas=map.getByLabel('Interactive GoldSrc map');
 const before=await canvas.screenshot();
 if(shots)await writeFile(join(shots,'cs_italy-hostage.png'),before);
 await map.getByRole('button',{name:'Map viewport settings',exact:true}).click();
 const setting=map.getByRole('checkbox',{name:'Static entity models',exact:true});
 await setting.uncheck();
 assert.equal(await rendered.count(),0);
 await map.getByRole('button',{name:'Map viewport settings',exact:true}).click();
 const after=await canvas.screenshot();
 if(shots)await writeFile(join(shots,'cs_italy-hostage-markers.png'),after);
 assert(!before.equals(after),'selected hostage mesh must visibly change canvas pixels when disabled');
 for(const [name, ids] of [['cs_assault','151,152,153,154'],['cs_office','51,52,53,54']]){
   const chooser=page.getByRole('combobox',{name:'Stock CS 1.6 map',exact:true});
   const toggle=page.getByRole('button',{name:'Map viewport settings',exact:true});
   await toggle.click();
   await page.getByRole('checkbox',{name:'Static entity models',exact:true}).check();
   await toggle.click();
   modelFetches.length=0;
   await chooser.selectOption(name);
   await page.getByRole('button',{name:'Open stock map',exact:true}).click();
   await page.waitForFunction(ids=>document.querySelector('[data-map-static-actors]')?.getAttribute('data-actor-indices')===ids,ids);
   assert(modelFetches.includes('models/hostage.mdl'));
 }
 assert.deepEqual(errors,[]);
 console.log('PASS real cs_italy: hostages #2 #23 #24 #25 and chickens #126 #137 render, 3 exact model reads, visible selected scene delta, disable restores glyph fallback; cs_assault #151–154 / cs_office #51–54');
}finally{await browser.close();}
