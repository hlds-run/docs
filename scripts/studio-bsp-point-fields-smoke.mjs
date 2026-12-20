import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { createStudioBspDemo,parseStudioBsp } from '../src/lib/goldsrc-assets/studio-bsp.mjs';
import { readEditableBspEntities,writeEditedBspEntities } from '../src/lib/goldsrc-assets/studio-bsp-edit.mjs';
import { REGAMEDLL_FGD_URL } from '../src/lib/goldsrc-assets/studio-fgd.mjs';
const url=process.env.MODEL_VIEWER_URL;
assert(url,'Set MODEL_VIEWER_URL to the running Asset Studio URL.');
const base=createStudioBspDemo({embeddedTrim:true});
const raw=readEditableBspEntities(base)+`
{
"classname" "light"
"origin" "20 40 56"
"targetname" "shared"
"target" "shared"
"_light" "255 255 255 200"
"mystery_key" "literal"
}
{
"classname" "info_target"
"targetname" "shared"
}
`;
const bytes=Buffer.from(writeEditedBspEntities(base,raw)), parsed=parseStudioBsp(bytes);
const lamp=parsed.entities.at(-2), destination=parsed.entities.at(-1);
const fgd=`@BaseClass = Named : "Name and target" [
 targetname(target_source) : "Name"
 target(target_destination) : "Target"
]
@PointClass base(Named) = light : "Light" [ _light(color255) : "Light color" ]
@PointClass base(Named) = info_target : "Info target" []
`;
const browser=await chromium.launch({executablePath:process.env.MODEL_VIEWER_CHROMIUM||undefined,
  args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try {
  for(const width of [1440,390]) {
    const page=await browser.newPage({viewport:{width,height:900},hasTouch:width<500,acceptDownloads:true});
    const faults=[];
    page.on('pageerror',error=>faults.push(error.message));
    await page.route(REGAMEDLL_FGD_URL,route=>route.fulfill({contentType:'text/plain',headers:{'access-control-allow-origin':'*'},body:fgd}));
    await page.goto(url);
    await page.getByRole('tab',{name:/^Maps/}).click();
    const panel=page.getByRole('tabpanel',{name:/^Maps/});
    await panel.getByLabel('Map files',{exact:true}).setInputFiles({name:'point-fields.bsp',mimeType:'application/octet-stream',buffer:bytes});
    const outliner=panel.getByRole(width<500?'tabpanel':'region',{name:'Outliner',exact:true});
    const filter=outliner.getByRole('searchbox',{name:'Class filter'});
    await filter.fill('light');
    await outliner.locator('button[data-entity-index="'+lamp.index+'"]').click();
    await panel.getByRole('button',{name:'Edit point properties',exact:true}).click();
    await panel.getByRole('heading',{name:'#'+lamp.index+' light',exact:true}).waitFor();
    await panel.getByText('Outgoing target: shared · 2 matches',{exact:true}).waitFor();
    assert.equal(await panel.getByRole('button',{name:'#'+lamp.index+' light (self)',exact:true}).count(),2);
    await panel.getByRole('button',{name:'#'+destination.index+' info_target',exact:true}).click();
    await panel.getByRole('heading',{name:'#'+destination.index+' info_target',exact:true}).waitFor();
    if(width<500)await panel.getByRole('tab',{name:'Outliner',exact:true}).click();
    await filter.fill('light');
    await outliner.locator('button[data-entity-index="'+lamp.index+'"]').click();
    const fields=panel.getByLabel('FGD property',{exact:true}), value=panel.getByLabel('Property value',{exact:true});
    assert.equal(await fields.locator('option[value="mystery_key"]').count(),0);
    await fields.selectOption('_light');
    await value.fill('12 45 67 400');
    await panel.getByRole('button',{name:'Apply property',exact:true}).click();
    await fields.selectOption('target');
    await value.fill('absent');
    await panel.getByRole('button',{name:'Apply property',exact:true}).click();
    await panel.getByText('Unresolved in this BSP.',{exact:false}).waitFor();
    await panel.getByRole('button',{name:'Undo map edit',exact:true}).click();
    await panel.getByText('Outgoing target: shared · 2 matches',{exact:true}).waitFor();
    await panel.getByRole('button',{name:'Redo map edit',exact:true}).click();
    await panel.getByText('Unresolved in this BSP.',{exact:false}).waitFor();
    const ready=page.waitForEvent('download');
    await panel.getByRole('button',{name:'Download edited BSP',exact:true}).click();
    const result=parseStudioBsp(await readFile(await (await ready).path()));
    const properties=new Map(result.entities[lamp.index].fields);
    assert.equal(properties.get('_light'),'12 45 67 400');
    assert.equal(properties.get('target'),'absent');
    assert.equal(properties.get('mystery_key'),'literal');
    assert.deepEqual(result.entities[destination.index],destination);
    assert.deepEqual(faults,[]);
    await page.close();
  }
  console.log('FGD point properties: typed light edit, duplicate and self-link inspection, missing-target notice, undo/redo and BSP export passed.');
} finally { await browser.close(); }
