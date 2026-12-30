import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { createStudioBspDemo } from '../src/lib/goldsrc-assets/studio-bsp.mjs';
import { createStudioDemo } from '../src/lib/model-viewer/studio-demo.mjs';

const url=process.env.MODEL_VIEWER_URL;
assert(url,'Specify MODEL_VIEWER_URL for the built Asset Studio');
const source=(await readFile(new URL('./fixtures/map-workshop/workshop-yard.map',import.meta.url))).toString();
const updated=source.replace('-172','-173');
assert.equal(updated.length,source.length);
assert.notEqual(updated,source);
const bsp=Buffer.from(createStudioBspDemo({embeddedTrim:true}));
const mdl=Buffer.from(createStudioDemo());
const browser=await chromium.launch({executablePath:process.env.MODEL_VIEWER_CHROMIUM||undefined,
  args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});

try {
  for (const width of [1440,390]) {
    const page=await browser.newPage({viewport:{width,height:900},hasTouch:width<500,serviceWorkers:'block'});
    page.setDefaultTimeout(9000);
    const faults=[], prompts=[];
    let nextPrompt='dismiss';
    page.on('pageerror',error=>faults.push(error.message));
    page.on('dialog',dialog=>{
      prompts.push(dialog.message());
      if(nextPrompt==='accept') void dialog.accept();
      else void dialog.dismiss();
    });
    await page.route('**/*',route=>new URL(route.request().url()).origin===new URL(url).origin ? route.continue() : route.abort());
    await page.addInitScript(()=>{
      const read=Blob.prototype.arrayBuffer;
      window.fileReads={};
      Blob.prototype.arrayBuffer=function(...args){
        if(this instanceof File) window.fileReads[this.name]=(window.fileReads[this.name]??0)+1;
        return read.apply(this,args);
      };
    });
    try {
      await page.goto(url);
      const studio=page.locator('.asset-shell').first();
      const open=page.getByRole('button',{name:'Open assets',exact:true});
      const picker=studio.locator('input[type=file]').first();
      const drawer=page.getByRole('region',{name:'Local Content Browser'});
      const drawerToggle=page.getByRole('button',{name:/^Content Drawer/});
      const library=page.getByRole('button',{name:width<900?'Files':'Library',exact:true});
      const audio=page.getByRole('tab',{name:/^Audio/});
      const readCount=name=>page.evaluate(file=>window.fileReads[file]??0,name);
      const mapName='collision.map';
      async function pickMap(text) {
        // Use the real picker event but control metadata so both files have the
        // same name, size and timestamp although their contents differ.
        await picker.evaluate((input,{name,text})=>{
          const transfer=new DataTransfer();
          transfer.items.add(new File([text],name,{lastModified:1700000000000}));
          input.files=transfer.files;
          input.dispatchEvent(new Event('change',{bubbles:true}));
        },{name:mapName,text});
      }
      async function upload(name,buffer) {
        const [dialog]=await Promise.all([page.waitForEvent('filechooser'),open.click()]);
        await dialog.setFiles({name,buffer,mimeType:'application/octet-stream'});
      }
      async function showDrawer() {
        await drawerToggle.click();
        await drawer.waitFor();
      }
      const mapEditor=page.getByRole('region',{name:'Map Workshop editor'});
      const edits=mapEditor.getByText('Local draft · 1 edit(s)',{exact:true});
      await pickMap(source);
      await mapEditor.getByRole('heading',{name:mapName,exact:true}).waitFor();
      const texture=mapEditor.getByLabel('MAP texture name',{exact:true});
      await texture.fill('kept_texture');
      await mapEditor.getByRole('button',{name:'Apply face texture',exact:true}).click();
      await edits.waitFor();
      assert.equal(await readCount(mapName),1);
      await audio.click();
      await showDrawer();
      await drawer.getByRole('button',{name:/collision\.map.*Open document.*Edited locally/}).click();
      await edits.waitFor();
      assert.equal(await texture.inputValue(),'kept_texture');
      assert.equal(await readCount(mapName),1);
      assert.equal(prompts.length,0);
      assert.equal(await mapEditor.getByRole('button',{name:'Undo MAP edit',exact:true}).isEnabled(),true);

      await pickMap(updated);
      assert.equal(prompts.length,1,'A different file with identical metadata still prompts.');
      assert.match(prompts[0],/Replace this edited draft/);
      await edits.waitFor();
      await showDrawer();
      const collisionRows=drawer.getByRole('button',{name:/collision\.map/});
      assert.equal(await collisionRows.count(),2,'Identical metadata cannot collapse distinct imports.');
      assert.equal(await collisionRows.filter({hasText:'Open document'}).count(),1);
      nextPrompt='accept';
      await collisionRows.filter({hasNotText:'Open document'}).click();
      await edits.waitFor({state:'hidden'});
      assert.equal(prompts.length,2);
      assert.equal(await readCount(mapName),2);
      await showDrawer();
      assert.equal(await collisionRows.filter({hasText:'Open document'}).count(),1);
      const replacementLabel=await collisionRows.filter({hasText:'Open document'}).innerText();
      assert.match(replacementLabel,/Import 2/);
      await drawerToggle.click();

      await upload('retained.bsp',bsp);
      const bspEditor=page.getByRole('region',{name:'GoldSrc BSP map inspector'});
      const outline=bspEditor.getByRole('tab',{name:'Orthographic outline',exact:true});
      await outline.click();
      await audio.click();
      await showDrawer();
      await drawer.getByRole('button',{name:/retained\.bsp.*Open document/}).click();
      await outline.waitFor();
      assert.equal(await outline.getAttribute('aria-selected'),'true');
      assert.equal(await readCount('retained.bsp'),1);
      await upload('replacement.bsp',bsp);
      await bspEditor.getByRole('heading',{name:'replacement.bsp',exact:true}).waitFor();
      await audio.click();
      await showDrawer();
      const oldBsp=drawer.getByRole('button',{name:/retained\.bsp/});
      assert(!/Open document/.test(await oldBsp.innerText()), 'The prior BSP is no longer an open document.');
      await oldBsp.click();
      await bspEditor.getByRole('heading',{name:'retained.bsp',exact:true}).waitFor();
      assert.equal(await readCount('retained.bsp'),2,'A replaced BSP imports again only when requested.');


      await upload('first.mdl',mdl);
      const modelTabs=page.getByRole('tablist',{name:'Open models'});
      const first=modelTabs.getByRole('tab',{name:'first.mdl',exact:true});
      await first.waitFor();
      await upload('second.mdl',mdl);
      await modelTabs.getByRole('tab',{name:'second.mdl',exact:true}).waitFor();
      await audio.click();
      await showDrawer();
      await drawer.getByRole('button',{name:/first\.mdl.*Open document/}).click();
      await first.waitFor();
      assert.equal(await first.getAttribute('aria-selected'),'true');
      assert.equal(await modelTabs.getByRole('tab').count(),2);
      assert.equal(await readCount('first.mdl'),1);
      // The top Library entry is reachable before traversing the viewer and
      // starts at available documents, not every file the user imported.
      await audio.click();
      await library.click();
      await drawer.waitFor();
      assert.equal(await drawer.getByLabel('Content source').inputValue(),'documents');
      assert.equal(await drawer.getByRole('button',{name:/collision\.map/}).count(),1);
      assert.equal(await drawer.getByRole('button',{name:/replacement\.bsp/}).count(),0);
      assert.equal(await drawer.getByRole('button',{name:/first\.mdl.*Open document/}).count(),1);
      await page.keyboard.press('Escape');
      await drawer.waitFor({state:'hidden'});
      assert.equal(await library.evaluate(node=>document.activeElement===node),true);
      await library.click();
      const firstInLibrary=drawer.getByRole('button',{name:/first\.mdl.*Open document/});
      if(width<500) await firstInLibrary.tap(); else await firstInLibrary.click();
      await first.waitFor();
      assert.equal(await first.getAttribute('aria-selected'),'true');
      assert.equal(await readCount('first.mdl'),1);
      // Applying a change marks the specific model, not the other open tab.
      await page.getByText('Edit model',{exact:true}).click();
      await page.getByLabel('Section',{exact:true}).selectOption('sequences');
      const field=page.getByLabel('Frames per second',{exact:true});
      const original=await field.inputValue();
      const changed=original==='16'?'17':'16';
      await field.fill(changed);
      await page.getByRole('button',{name:'Apply changes',exact:true}).click();
      await page.getByText('Changes applied to a local copy.').waitFor();
      await audio.click();
      await library.click();
      await drawer.getByRole('button',{name:/first\.mdl.*Edited locally/}).click();
      assert.equal(await field.inputValue(),changed);
      assert.equal(await readCount('first.mdl'),1);
      const promptCount=prompts.length;
      nextPrompt='dismiss';
      await first.press('Delete');
      assert.equal(prompts.length,promptCount+1);
      assert.match(prompts.at(-1),/Close this edited model tab/);
      assert.equal(await field.inputValue(),changed);
      await page.getByRole('button',{name:'Undo',exact:true}).click();
      assert.equal(await field.inputValue(),original);
      await audio.click();
      await library.click();
      const clean=drawer.getByRole('button',{name:/first\.mdl.*Open document/});
      assert.doesNotMatch(await clean.innerText(),/Edited locally/);
      await clean.click();
      await first.press('Delete');
      await first.waitFor({state:'detached'});
      assert.equal(prompts.length,promptCount+1,'Undo to the original removes the closing warning.');
      assert.deepEqual(faults,[]);
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'No horizontal overflow');
      console.log(width+'px: retained MAP edit/undo, same-metadata replacement prompt, unchanged BSP view, exact existing MDL tab, no repeat file reads.');
    } finally { await page.close(); }
  }
} finally { await browser.close(); }
