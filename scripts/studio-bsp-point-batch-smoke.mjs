import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { createStudioBspDemo,parseStudioBsp } from '../src/lib/goldsrc-assets/studio-bsp.mjs';
import { readEditableBspEntities,writeEditedBspEntities } from '../src/lib/goldsrc-assets/studio-bsp-edit.mjs';
import { createStudioSourceZip } from '../src/lib/goldsrc-assets/studio-source-zip.mjs';
import { REGAMEDLL_FGD_URL } from '../src/lib/goldsrc-assets/studio-fgd.mjs';
const url=process.env.MODEL_VIEWER_URL;
assert(url,'Set MODEL_VIEWER_URL to the running Asset Studio URL.');
const base=createStudioBspDemo({embeddedTrim:true});
const raw=readEditableBspEntities(base)+`
{
"classname" "studio_batch_sample"
"gain" "1"
"model" "models/local.mdl"
"noise" "ambient/missing.wav"
"target" "unresolved"
}
{
"classname" "studio_batch_sample"
"gain" "2"
"model" "models/other.mdl"
}
{
"classname" "studio_batch_sample_neighbor"
"gain" "10"
}
`;
const bytes=Buffer.from(writeEditedBspEntities(base,raw)), parsed=parseStudioBsp(bytes);
const [first,second,neighbor]=parsed.entities.slice(-3);
const zip=createStudioSourceZip([{name:'batch.bsp',source:bytes},{name:'models_local.mdl',source:Uint8Array.of(1)}]);
// Same-length path placeholder: authoring ZIP helper intentionally accepts only flat names.
const archive=Buffer.from(zip);
for(let at=archive.indexOf('models_local.mdl');at>=0;at=archive.indexOf('models_local.mdl',at+1))archive[at+6]=47;
const browser=await chromium.launch({executablePath:process.env.MODEL_VIEWER_CHROMIUM||undefined,
  args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const fgd=`
@BaseClass = Named : "Targets" [ target(target_destination) : "Target" ]
@PointClass base(Named) = studio_batch_sample : "Sample" [
 gain(float) : "Gain"
 model(studio) : "Mesh"
 noise(sound) : "Sound"
]
@PointClass = studio_batch_sample_neighbor : "Neighbor" [ gain(float) : "Gain" ]
`;
try {
  for(const width of [1440,390]) {
    const page=await browser.newPage({viewport:{width,height:900},hasTouch:width<500,acceptDownloads:true});
    const faults=[],assets=[];
    page.on('pageerror',error=>faults.push(error.message));
    await page.route(REGAMEDLL_FGD_URL,route=>route.fulfill({contentType:'text/plain',headers:{'access-control-allow-origin':'*'},body:fgd}));
    await page.route('**/stock-assets/v1/**',route=>{
      const path=new URL(route.request().url()).pathname.split('/stock-assets/v1/')[1];
      if(path==='manifest.json')return route.fulfill({json:{version:1,maps:{},files:{}}});
      assets.push(path);return route.abort();
    });
    await page.goto(url);
    await page.getByRole('tab',{name:/^Maps/}).click();
    const panel=page.getByRole('tabpanel',{name:/^Maps/});
    const outliner=panel.getByRole(width<500?'tabpanel':'region',{name:'Outliner',exact:true});
    async function select() {
      if(width<500)await panel.getByRole('tab',{name:'Outliner',exact:true}).click();
      await outliner.getByRole('searchbox',{name:'Class filter'}).fill('studio_batch_sample');
      await outliner.locator('button[data-entity-index="'+first.index+'"]').click();
    }
    await panel.getByLabel('Map files',{exact:true}).setInputFiles({name:'batch.bsp',mimeType:'application/octet-stream',buffer:bytes});
    await select();
    await panel.getByText('Literal file references · 2',{exact:true}).click();
    await panel.getByText('Not checked: no eligible source index',{exact:false}).first().waitFor();
    await panel.getByText('Unresolved in this BSP.',{exact:false}).waitFor();
    await panel.getByText('Edit exact class · 2 studio_batch_sample',{exact:true}).click();
    await panel.getByRole('button',{name:'Enable exact-class edit',exact:true}).click();
    const apply=panel.getByRole('button',{name:'Apply to all 2 studio_batch_sample',exact:true});
    assert.equal(await apply.isDisabled(),true);
    assert.deepEqual(await panel.getByLabel('Shared FGD property',{exact:true}).locator('option').evaluateAll(options=>options.map(option=>option.value)),['gain']);
    await panel.getByLabel('New exact-class value',{exact:true}).fill('3.5');
    await apply.click();
    async function snapshot(){
      const ready=page.waitForEvent('download');
      await panel.getByRole('button',{name:'Download edited BSP',exact:true}).click();
      return parseStudioBsp(await readFile(await (await ready).path())).entities;
    }
    const gain=(rows,id)=>new Map(rows[id].fields).get('gain');
    const before=await snapshot();
    assert.deepEqual([gain(before,first.index),gain(before,second.index),gain(before,neighbor.index)],['3.5','3.5','10']);
    await panel.getByRole('button',{name:'Undo map edit',exact:true}).click();
    assert.equal(await panel.getByRole('button',{name:'Undo map edit',exact:true}).isDisabled(),true);
    assert.equal(await panel.getByLabel('New exact-class value',{exact:true}).inputValue(),'');
    await panel.getByRole('button',{name:'Redo map edit',exact:true}).click();
    assert.deepEqual((await snapshot()).slice(-3),before.slice(-3));
    const confirmReplacement=page.waitForEvent('dialog').then(async dialog=>{
      const message=dialog.message();
      await dialog.accept();
      return message;
    });
    await panel.getByLabel('Map files',{exact:true}).setInputFiles({name:'batch.zip',mimeType:'application/zip',buffer:archive});
    assert.equal(await confirmReplacement,'Replace this edited BSP? Download the edited BSP first to keep its changes.');
    await panel.locator('[aria-label="Map archive contents"]').waitFor({state:'attached'});
    await select();
    await panel.getByText('Literal file references · 2',{exact:true}).click();
    await panel.getByText('In opened map package',{exact:false}).waitFor();
    await panel.getByText('Not found in scanned sources',{exact:false}).waitFor();
    assert.deepEqual(assets,[],'checking resources must not fetch files');
    assert.deepEqual(faults,[]);
    await page.close();
  }
  console.log('BSP exact-class batch: common fields, one undo/redo/export, local index vs loose map, no fetch; desktop and touch layouts.');
} finally { await browser.close(); }
