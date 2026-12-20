import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createStudioDemo } from '../src/lib/model-viewer/studio-demo.mjs';

const url=process.env.MODEL_VIEWER_URL;
assert(url,'Set MODEL_VIEWER_URL to the running Asset Studio URL.');
const source=Buffer.from(createStudioDemo());
const main=Buffer.from(source);
for (const field of [180,192,196]) main.writeInt32LE(0,field);
const group=Buffer.concat([main,Buffer.alloc(208)]);
const sequence=source.readInt32LE(168);
group.writeInt32LE(group.length,72);
group.writeInt32LE(2,172);
group.writeInt32LE(main.length,176);
group.write('models/crate-motion.mdl',main.length+136,'ascii');
group.writeInt32LE(source.readInt32LE(sequence+124)+76,sequence+124);
group.writeInt32LE(1,sequence+156);
const animation=Buffer.concat([Buffer.alloc(76),source]);
animation.write('IDSQ');animation.writeInt32LE(10,4);animation.writeInt32LE(animation.length,72);
function texture(label) {
  const file=Buffer.from(source);
  for (const field of [140,148,156,164,172,204,212,236]) file.writeInt32LE(0,field);
  const at=file.readInt32LE(184);
  file.fill(0,at,at+64);file.write(label,at,'ascii');
  return file;
}
const fileTree={
  player:{nested:{'crate.mdl':group,'crateT.mdl':texture('player-local.bmp'),'crate-motion.mdl':animation}},
  players:{other:{'crate.mdl':main,'crateT.mdl':texture('players-local.bmp')}},
  unrelated:{'skip.txt':Buffer.from('not a model')},
};
const encode=dir=>Object.entries(dir).map(([name,value])=>Buffer.isBuffer(value)
  ? {name,data:value.toString('base64')} : {name,children:encode(value)});
const browser=await chromium.launch({executablePath:process.env.MODEL_VIEWER_CHROMIUM || undefined,
  args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try {
  for (const width of [1440,390]) {
    const page=await browser.newPage({viewport:{width,height:900},hasTouch:width<500});
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.goto(url);
    const models=page.getByRole('tabpanel',{name:/^Models/});
    const dropTarget=width===1440 ? models.locator('section.mv') : page.locator('.asset-command');
    await dropTarget.evaluate((target,children)=>{
      function asEntry(node) {
        if (node.children) return {name:node.name,isDirectory:true,createReader(){
          let next=0;
          return {readEntries(resolve){queueMicrotask(()=>resolve(node.children.slice(next,next+=1).map(asEntry)));}};
        }};
        return {name:node.name,isFile:true,file(resolve){
          queueMicrotask(()=>resolve(new File([Uint8Array.from(atob(node.data),c=>c.charCodeAt(0))],node.name)));
        }};
      }
      const root=asEntry({name:'models',children});
      const placeholder=new File([],root.name);
      const event=new Event('drop',{bubbles:true,cancelable:true});
      Object.defineProperty(event,'dataTransfer',{value:{files:[placeholder],items:[{kind:'file',webkitGetAsEntry:()=>root}]}});
      target.dispatchEvent(event);
    },encode(fileTree));
    await models.getByText(/5 MDL files/).waitFor();
    assert.equal(await models.getByRole('tablist',{name:'Open models'}).count(),0,'directory scanning is lazy');
    const browse=models.getByRole('list',{name:'Model folder files'});
    await browse.getByRole('button',{name:'Open folder player',exact:true}).click();
    await browse.getByRole('button',{name:'Open folder nested',exact:true}).click();
    await browse.getByRole('button',{name:'crate.mdl',exact:true}).click();
    const tabs=models.getByRole('tablist',{name:'Open models'});
    const first='models/player/nested/crate.mdl', second='models/players/other/crate.mdl';
    await tabs.getByRole('tab',{name:first,exact:true,selected:true}).waitFor();
    assert.equal(await models.locator('select option').filter({hasText:'player-local.bmp'}).count(),1);
    assert.equal(await models.getByLabel('Sequence').locator('option[value="0"]').textContent(),'0 · scan');
    await models.getByRole('navigation',{name:'Model folder path'}).getByRole('button',{name:'models',exact:true}).click();
    await browse.getByRole('button',{name:'Open folder players',exact:true}).click();
    await browse.getByRole('button',{name:'Open folder other',exact:true}).click();
    await browse.getByRole('button',{name:'crate.mdl',exact:true}).click();
    await tabs.getByRole('tab',{name:second,exact:true,selected:true}).waitFor();
    assert.equal(await models.locator('select option').filter({hasText:'players-local.bmp'}).count(),1);
    await tabs.getByRole('button',{name:'Close '+first,exact:true}).click();
    const drawerButton=page.getByRole('button',{name:'Content Drawer',exact:true});
    await drawerButton.click();
    const drawer=page.getByRole('region',{name:'Local Content Browser'});
    await drawer.getByRole('searchbox').fill(first);
    await drawer.getByRole('button',{name:new RegExp(first.replace('.mdl','[.]mdl'))}).click();
    await tabs.getByRole('tab',{name:first,exact:true,selected:true}).waitFor();
    assert.equal(await models.locator('select option').filter({hasText:'player-local.bmp'}).count(),1);
    assert.equal(await models.getByLabel('Sequence').locator('option[value="0"]').textContent(),'0 · scan');
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
    assert.deepEqual(errors,[]);
    await page.close();
  }
  console.log('Nested model folders: recursive drop, separate same-name tabs, sibling T.mdl and IDSQ, drawer reopening, mobile and desktop passed.');
} finally { await browser.close(); }
