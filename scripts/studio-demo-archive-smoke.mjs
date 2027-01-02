import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {gzipSync} from 'node:zlib';
import {createStudioSourceZip} from '../src/lib/goldsrc-assets/studio-source-zip.mjs';
import {createStudioBspDemo} from '../src/lib/goldsrc-assets/studio-bsp.mjs';
const url=process.env.MODEL_VIEWER_URL;assert(url);
function demo(map){const frames=Array.from({length:24},(_,i)=>{const b=Buffer.alloc(9+468);b[0]=1;b.writeFloatLE((i+1)/20,1);b.writeUInt32LE(i+1,5);return b});const end=Buffer.alloc(9);end[0]=5;end.writeFloatLE(1.2,1);const data=Buffer.concat([...frames,end]),offset=544+data.length,b=Buffer.alloc(offset+96);b.write('HLDEMO');b.writeUInt32LE(5,8);b.writeUInt32LE(48,12);b.write(map,16);b.write('cstrike',276);b.writeUInt32LE(offset,540);data.copy(b,544);b.writeUInt32LE(1,offset);const d=offset+4;b.writeUInt32LE(1,d);b.write('Playback',d+4);b.writeFloatLE(1.2,d+76);b.writeUInt32LE(25,d+80);b.writeUInt32LE(544,d+84);b.writeUInt32LE(data.length,d+88);return b;}
const map='de_archive_demo',recording=demo(map),bsp=createStudioBspDemo({embeddedTrim:true});
const one=Buffer.from(createStudioSourceZip([{name:'match.dem',source:recording},{name:map+'.bsp',source:bsp}]));
const multi=Buffer.from(createStudioSourceZip([{name:'alpha.dem',source:demo('de_alpha')},{name:'beta.dem',source:demo('de_beta')}]));
const browser=await chromium.launch({executablePath:process.env.MODEL_VIEWER_CHROMIUM||undefined,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
 for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:900}});const faults=[];page.on('pageerror',e=>faults.push(e.message));
  await page.route('**/stock-assets/v1/**',r=>r.request().url().endsWith('manifest.json')?r.fulfill({json:{version:1,maps:{},files:{}}}):r.fulfill({status:404}));
  await page.goto(url);const picker=page.locator('.asset-drop input[type=file]');
  const acceptsArchives=async input=>{const values=(await input.getAttribute('accept')).split(',');for(const type of ['.dem','.zip','.rar','.7z','.tar','.tgz','.bz2','.xz','.zst','application/zip','application/vnd.rar','application/x-7z-compressed'])assert(values.includes(type),`file picker missing ${type}`);};await acceptsArchives(picker);
  await picker.setInputFiles({name:'one.zip',mimeType:'application/zip',buffer:one});
  await page.getByText(map,{exact:true}).waitFor({timeout:60_000});assert.equal(await page.getByRole('tab',{name:/^Demos/}).getAttribute('aria-selected'),'true');
  await page.getByRole('tab',{name:'3D replay (CS 1.6)',exact:true}).click();const replay=page.getByRole('region',{name:'GoldSrc 3D demo replay'});
  await acceptsArchives(replay.locator('input[type=file]').first());await replay.getByRole('checkbox',{name:/Download matching stock game files/}).uncheck();await replay.getByRole('checkbox',{name:/Find missing maps in public map archives/}).uncheck();await replay.getByText('1 game files selected',{exact:false}).waitFor();assert(await replay.getByRole('button',{name:'Open 3D replay',exact:true}).isEnabled());
  if(width===1440){await replay.getByRole('button',{name:'Open 3D replay',exact:true}).click();await replay.locator('[data-replay-ready]').waitFor({timeout:60_000});const stage=replay.locator('[data-replay-stage]');const initial=await stage.evaluate(el=>Number(el.shadowRoot.querySelector('.scrubber').value));assert(initial>0,'show an early valid frame rather than zero');await stage.evaluate(el=>{const slider=el.shadowRoot.querySelector('.scrubber');slider.value='250';slider.dispatchEvent(new Event('input',{bubbles:true}));});await replay.getByRole('button',{name:'Open 3D replay',exact:true}).click();await replay.locator('[data-replay-ready]').waitFor({timeout:60_000});assert.equal(await stage.evaluate(el=>Number(el.shadowRoot.querySelector('.scrubber').value)),250,'reopening must preserve explicit seek');}
  // Multi-DEM archives wait for a deliberate choice from the normal global picker.
  await picker.setInputFiles({name:'multi.zip',mimeType:'application/zip',buffer:multi});const select=page.getByLabel('Recording in archive',{exact:true});await select.waitFor();assert.equal(await select.locator('option').count(),2);await select.selectOption('beta.dem');await page.getByRole('button',{name:'Open recording',exact:true}).click();await page.getByText('de_beta',{exact:true}).waitFor();
  // Demo Inspector picker accepts single compressed recordings, no manual extraction.
  await page.getByRole('tab',{name:'Inspect records',exact:true}).click();const inspector=page.locator('#studio-demo-panel-inspect input[type=file]');await acceptsArchives(inspector);await inspector.setInputFiles({name:'single.dem.gz',mimeType:'application/gzip',buffer:gzipSync(recording)});await page.getByText(map,{exact:true}).waitFor({timeout:60_000});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));assert.deepEqual(faults,[]);await page.close();
 }
 console.log('PASS single/multiple ZIP DEM selection, bundled BSP, direct compressed DEM, replay viewport, desktop/mobile.');
}finally{await browser.close()}
