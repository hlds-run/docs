import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { parseValve220Map } from '../src/lib/goldsrc-assets/studio-map-valve220.mjs';
import { intersectBrush } from '../src/lib/goldsrc-assets/map-workshop-geometry.mjs';

const url=process.env.MODEL_VIEWER_URL;
assert(url,'Specify MODEL_VIEWER_URL for the built Asset Studio');
const fixture=await readFile(new URL('./fixtures/map-workshop/workshop-yard.map',import.meta.url));
const original=parseValve220Map(fixture);
const index=original.entities[0].brushes.length;
const browser=await chromium.launch({executablePath:process.env.MODEL_VIEWER_CHROMIUM||undefined,
  args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
function uv(brush,bytes) {
  return brush.faces.map(face=>({u:face.uAxis,v:face.vAxis,r:face.rotation,s:face.scale,
    bytes:bytes.toString('latin1',face.materialSpan[1],face.span[1])}));
}
try {
  for(const width of [1440,390]) {
    const page=await browser.newPage({viewport:{width,height:900},hasTouch:width<500,acceptDownloads:true,serviceWorkers:'block'});
    const faults=[], unapproved=[];
    page.on('pageerror',error=>faults.push(error.message));
    await page.route('**/*',route=>{
      const request=route.request(), target=new URL(request.url());
      if((!['blob:','data:'].includes(target.protocol)&&target.origin!==new URL(url).origin)||
          !['GET','HEAD'].includes(request.method())||/workshop-demo\.wad|geometry-edited\.map/.test(target.pathname)){
        unapproved.push(request.url());return route.abort();
      }
      return route.continue();
    });
    await page.goto(url);
    await page.getByRole('tab',{name:/^Maps/}).click();
    await page.getByRole('tab',{name:'Map Workshop',exact:true}).click();
    const editor=page.getByRole('region',{name:'Map Workshop editor'});
    await editor.getByRole('button',{name:'Try the Workshop Yard source',exact:true}).click();
    const viewport=editor.getByRole('region',{name:'Workshop brush viewport'});
    const wire=viewport.getByRole('group',{name:'Orthographic brush wireframe'});
    const wireButton=(i)=>wire.getByRole('button',{name:'Select entity 0 brush '+(i+1),exact:true});
    await wireButton(0).waitFor();
    await viewport.getByLabel('Brush projection',{exact:true}).selectOption('xz');
    await wireButton(1).focus();await wireButton(1).press('Enter');
    assert.equal(await editor.getByLabel('MAP brush',{exact:true}).inputValue(),'1');
    await viewport.getByLabel('Brush minimum X',{exact:true}).fill('320');
    await viewport.getByLabel('Brush maximum X',{exact:true}).fill('384');
    await viewport.getByLabel('New brush texture',{exact:true}).fill('signal_plate');
    await viewport.getByRole('button',{name:'Create axial brush',exact:true}).click();
    await wireButton(index).waitFor();
    assert.equal(await wireButton(index).getAttribute('aria-pressed'),'true');
    const readExport=async()=>{
      const ready=page.waitForEvent('download');
      await editor.getByRole('button',{name:'Download MAP copy',exact:true}).click();
      const file=await ready;const bytes=await readFile(await file.path());
      return {bytes,doc:parseValve220Map(bytes)};
    };
    const made=await readExport(), initial=made.doc.entities[0].brushes[index];
    assert.deepEqual(intersectBrush(initial).bounds,{min:[320,0,0],max:[384,64,64]});
    const operation=viewport.getByLabel('Brush operation',{exact:true});
    await operation.selectOption('translate');
    await viewport.getByLabel('Brush delta X',{exact:true}).fill('32');
    await viewport.getByLabel('Brush delta Z',{exact:true}).fill('-8');
    await viewport.getByRole('button',{name:'Translate brush',exact:true}).click();
    await operation.selectOption('resize');
    assert.equal(await viewport.getByLabel('Brush maximum X',{exact:true}).inputValue(),'416');
    await viewport.getByLabel('Brush maximum Y',{exact:true}).fill('80');
    await viewport.getByRole('button',{name:'Resize axial brush',exact:true}).click();
    const after=await readExport(), brush=after.doc.entities[0].brushes[index];
    assert.deepEqual(intersectBrush(brush).bounds,{min:[352,0,-8],max:[416,80,56]});
    assert.deepEqual(uv(brush,after.bytes),uv(initial,made.bytes),'new brush UV bytes must not move or resize');
    for(let i=0;i<index;i++){
      const before=original.entities[0].brushes[i].span,span=after.doc.entities[0].brushes[i].span;
      assert.deepEqual(after.bytes.subarray(...span),fixture.subarray(...before),'each original brush stays byte-for-byte identical');
    }
    await editor.getByLabel('MAP texture name',{exact:true}).fill('signal_tiles');
    await editor.getByRole('button',{name:'Apply face texture',exact:true}).click();
    const materialEdit=await readExport();
    assert.equal(materialEdit.doc.entities[0].brushes[index].faces[0].material,'signal_tiles');
    await editor.getByRole('button',{name:'Undo MAP edit',exact:true}).click();
    assert.deepEqual((await readExport()).bytes,after.bytes);
    await editor.getByRole('button',{name:'Undo MAP edit',exact:true}).click();
    assert.deepEqual(intersectBrush((await readExport()).doc.entities[0].brushes[index]).bounds,{min:[352,0,-8],max:[416,64,56]});
    await editor.getByRole('button',{name:'Redo MAP edit',exact:true}).click();
    await editor.getByRole('button',{name:'Redo MAP edit',exact:true}).click();
    assert.deepEqual((await readExport()).bytes,materialEdit.bytes);
    page.once('dialog',dialog=>dialog.accept());
    await editor.getByLabel('MAP source file',{exact:true}).setInputFiles({name:'geometry-edited.map',mimeType:'application/octet-stream',buffer:materialEdit.bytes});
    await editor.getByRole('heading',{name:'geometry-edited.map',exact:true}).waitFor();
    await wireButton(index).focus();await wireButton(index).press('Enter');
    assert.equal(await editor.getByLabel('MAP texture name',{exact:true}).inputValue(),'signal_tiles');
    assert.deepEqual((await readExport()).bytes,materialEdit.bytes);
    assert(await editor.evaluate(el=>el.scrollWidth<=el.clientWidth+2),'Workshop geometry must fit a phone');
    assert.deepEqual(faults,[]);assert.deepEqual(unapproved,[]);
    await page.close();
  }
  console.log('Workshop brush UI: wire selection, create/translate/axial resize, UV byte fidelity, compose material edit, undo/redo and local reopen verified at 1440/390.');
} finally { await browser.close(); }
