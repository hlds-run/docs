import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { parseValve220Map,writeValve220Map } from '../src/lib/goldsrc-assets/studio-map-valve220.mjs';

const url=process.env.MODEL_VIEWER_URL;
assert(url,'Specify MODEL_VIEWER_URL for the built Asset Studio');
const fixture=await readFile(new URL('./fixtures/map-workshop/workshop-yard.map',import.meta.url));
const cst=parseValve220Map(fixture);
const start=cst.entities.findIndex(entity=>entity.properties.some(row=>row.key==='classname'&&row.value==='info_player_start'));
const origin=cst.entities[start].properties.findIndex(row=>row.key==='origin');
const expected=Buffer.from(writeValve220Map(cst,[
  {kind:'property',entity:start,property:origin,value:'32 -100 36'},
  {kind:'material',entity:0,brush:0,face:0,material:'signal_plate'},
]));
const browser=await chromium.launch({executablePath:process.env.MODEL_VIEWER_CHROMIUM||undefined,
  args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try {
  for(const width of [1440,390]) {
    const page=await browser.newPage({viewport:{width,height:900},hasTouch:width<500,acceptDownloads:true,serviceWorkers:'block'});
    const faults=[], unapproved=[];
    page.on('pageerror',error=>faults.push(error.message));
    await page.route('**/*',route=>{
      const request=route.request(), target=new URL(request.url());
      if((!['blob:','data:'].includes(target.protocol)&&target.origin!==new URL(url).origin)||
          !['GET','HEAD'].includes(request.method())||/workshop-demo\.wad|uploaded-fixture\.map/.test(target.pathname)){
        unapproved.push(request.url());return route.abort();
      }
      return route.continue();
    });
    await page.goto(url);
    await page.getByRole('tab',{name:/^Maps/}).click();
    await page.getByRole('tab',{name:'Map Workshop',exact:true}).click();
    const editor=page.getByRole('region',{name:'Map Workshop editor'});
    await editor.getByRole('button',{name:'Try the Workshop Yard source',exact:true}).click();
    await editor.getByRole('heading',{name:'workshop-yard.map',exact:true}).waitFor();
    assert.equal(await editor.getByLabel('MAP brush',{exact:true}).locator('option').count(),cst.entities[0].brushes.length);
    await editor.getByText('Face geometry (read-only)',{exact:true}).click();
    await editor.getByText('Plane points',{exact:true}).waitFor();
    const download=async(button)=>{
      const ready=page.waitForEvent('download');
      await editor.getByRole('button',{name:button,exact:true}).click();
      const file=await ready;return {name:file.suggestedFilename(),bytes:await readFile(await file.path())};
    };
    assert.deepEqual((await download('Download MAP copy')).bytes,fixture,'pristine export must retain every original byte');
    assert.equal((await download('Download sample WAD')).bytes.subarray(0,4).toString('ascii'),'WAD3');
    await editor.getByLabel('MAP texture name',{exact:true}).fill('signal_plate');
    await editor.getByRole('button',{name:'Apply face texture',exact:true}).click();
    const outliner=editor.getByRole('region',{name:'Workshop Outliner'});
    await outliner.getByRole('searchbox').fill('info_player_start');
    await outliner.getByRole('button',{name:/info_player_start/}).click();
    const x=editor.getByLabel('MAP X',{exact:true});
    assert.equal(await x.inputValue(),'-172');
    await x.fill('32');
    await editor.getByRole('button',{name:'Apply property edit',exact:true}).click();
    await editor.getByRole('button',{name:'Undo MAP edit',exact:true}).click();
    assert.equal(await x.inputValue(),'-172');
    await editor.getByRole('button',{name:'Redo MAP edit',exact:true}).click();
    assert.equal(await x.inputValue(),'32');
    const changed=await download('Download MAP copy');
    assert.equal(changed.name,'workshop-yard_edited.map');
    assert.deepEqual(changed.bytes,expected,'only the selected property and face material may change');
    await editor.getByRole('button',{name:'Reset to original',exact:true}).click();
    assert.deepEqual((await download('Download MAP copy')).bytes,fixture);
    assert.deepEqual(unapproved,[],'Workshop should never follow a path or send local source data');

    await page.getByRole('tab',{name:'Inspect BSP',exact:true}).click();
    await page.getByRole('button',{name:'Try a layout sample',exact:true}).waitFor();
    const chooser=page.waitForEvent('filechooser');
    await page.getByRole('button',{name:'Open assets',exact:true}).click();
    await (await chooser).setFiles({name:'uploaded-fixture.map',mimeType:'application/octet-stream',buffer:changed.bytes});
    await editor.getByRole('heading',{name:'uploaded-fixture.map',exact:true}).waitFor();
    assert.equal(await page.getByRole('tab',{name:'Map Workshop',exact:true}).getAttribute('aria-selected'),'true');
    assert.deepEqual((await download('Download MAP copy')).bytes,changed.bytes);
    await editor.getByLabel('MAP source file',{exact:true}).setInputFiles({name:'broken.map',mimeType:'text/plain',buffer:Buffer.from('not Valve 220')});
    await editor.getByRole('alert').waitFor();
    await editor.getByRole('heading',{name:'uploaded-fixture.map',exact:true}).waitFor();
    assert(await editor.evaluate(el=>el.scrollWidth<=el.clientWidth+2),'Workshop must fit a phone');
    assert.deepEqual(faults,[]);
    assert.deepEqual(unapproved,[]);
    await page.close();
  }
  console.log('Map Workshop: desktop/mobile, pristine and edited byte-exact export, position/material editing, undo/redo/reset, shared picker, bad input recovery and no network passed.');
} finally { await browser.close(); }
