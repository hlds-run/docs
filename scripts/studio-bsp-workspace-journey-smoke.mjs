import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { parseStudioBsp } from '../src/lib/goldsrc-assets/studio-bsp.mjs';
import { createStudioWorkshopMap } from '../src/lib/goldsrc-assets/studio-bsp-workshop.mjs';

const url=process.env.MODEL_VIEWER_URL;
assert(url,'Specify MODEL_VIEWER_URL for the built Asset Studio');
const bytes=Buffer.from(createStudioWorkshopMap());
const initial=parseStudioBsp(bytes);
const [spawn]=initial.spawnEntities;
const filename='workspace-journey.bsp';
const editedX=spawn.origin[0]+24;
const browser=await chromium.launch({executablePath:process.env.MODEL_VIEWER_CHROMIUM||undefined,
  args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try {
  for(const width of [1440,390]) {
    const phone=width<500;
    const page=await browser.newPage({viewport:{width,height:900},hasTouch:phone,acceptDownloads:true,serviceWorkers:'block'});
    page.setDefaultTimeout(11000);
    const faults=[], prompts=[], externalSent=[];
    let nextPrompt='dismiss';
    page.on('pageerror',error=>faults.push(error.message));
    page.on('dialog',dialog=>{prompts.push(dialog.message());void (nextPrompt==='accept'?dialog.accept():dialog.dismiss());});
    page.on('response',response=>{
      const target=new URL(response.url());
      if(target.protocol.startsWith('http')&&target.origin!==new URL(url).origin)externalSent.push(response.url());
    });
    await page.route('**/*',route=>{
      const req=route.request(), target=new URL(req.url());
      return target.origin===new URL(url).origin && ['GET','HEAD'].includes(req.method()) ? route.continue() : route.abort();
    });
    await page.addInitScript(()=>{
      const previous=Blob.prototype.arrayBuffer;
      window.workspaceFileReads={};
      Blob.prototype.arrayBuffer=function(...args){
        if(this instanceof File) window.workspaceFileReads[this.name]=(window.workspaceFileReads[this.name]??0)+1;
        return previous.apply(this,args);
      };
    });
    const activate=locator=>phone?locator.tap():locator.click();
    const reads=()=>page.evaluate(name=>window.workspaceFileReads[name]??0,filename);
    try {
      await page.goto(url);
      await activate(page.getByRole('tab',{name:/^Maps/}));
      const panel=page.getByRole('tabpanel',{name:/^Maps/});
      async function pick(name,buffer){
        const [chooser]=await Promise.all([page.waitForEvent('filechooser'),activate(panel.getByRole('button',{name:'Open map files',exact:true}))]);
        await chooser.setFiles({name,mimeType:'application/octet-stream',buffer});
      }
      await pick(filename,bytes);
      const bsp=panel.getByRole('region',{name:'GoldSrc BSP map inspector'});
      const heading=bsp.getByRole('heading',{name:filename,exact:true});
      await heading.waitFor();
      assert.equal(await reads(),1);

      await activate(bsp.getByRole('button',{name:'Edit player spawns',exact:true}));
      const outliner=panel.getByRole(phone?'tabpanel':'region',{name:'Outliner',exact:true});
      await outliner.getByRole('searchbox',{name:'Class filter'}).fill(spawn.classname);
      await activate(outliner.locator(`button[data-entity-index="${spawn.index}"]`));
      const position=bsp.getByLabel('Spawn X',{exact:true});
      await position.fill(String(editedX));
      await bsp.getByText([editedX,...spawn.origin.slice(1)].join(' '),{exact:true}).waitFor();
      await position.press('Enter');
      const badge=bsp.getByText('Edited locally',{exact:true});
      await badge.waitFor();
      await activate(page.getByRole('tab',{name:/^Audio/}));
      await activate(page.getByRole('button',{name:/^Content Drawer/}));
      const drawer=page.getByRole('region',{name:'Local Content Browser'});
      await activate(drawer.getByRole('button',{name:/workspace-journey\.bsp.*Open document/}));
      await heading.waitFor();
      assert.equal(await position.inputValue(),String(editedX),'returning to the document retains its live spawn edit');
      assert.equal(await reads(),1,'returning through Content Drawer does not reread the source file');
      assert.deepEqual(prompts,[]);
      await badge.waitFor();

      const invalid=Buffer.from('not a BSP');
      await pick('not-a-map.bsp',invalid);
      await bsp.getByText(/BSP.*(header|truncated|version)/i).waitFor();
      assert.deepEqual(prompts,[],'invalid files should not ask to discard the current draft');
      await heading.waitFor();

      const cancelPrompt=page.waitForEvent('dialog');
      await pick('replacement.bsp',bytes);
      await cancelPrompt;
      assert.deepEqual(prompts,['Replace this edited BSP? Download the edited BSP first to keep its changes.']);
      await heading.waitFor();
      await badge.waitFor();
      assert.equal(await position.inputValue(),String(editedX));
      await activate(bsp.getByRole('button',{name:'Undo map edit',exact:true}));
      await badge.waitFor({state:'hidden'});
      assert.equal(await position.inputValue(),String(spawn.origin[0]),'undo remains after declining replacement');
      await activate(bsp.getByRole('button',{name:'Redo map edit',exact:true}));
      await badge.waitFor();
      assert.equal(await position.inputValue(),String(editedX));

      const viewport=panel.getByRole('region',{name:'Map 3D viewport',exact:true});
      const surface=viewport.locator('[data-map-ready="true"]');
      const coords=viewport.getByLabel('Camera position in GoldSrc units');
      const x=async()=>Number((await coords.innerText()).match(/X (-?[\d.]+)/)?.[1]);
      await surface.waitFor();
      await activate(viewport.getByRole('button',{name:'Walk',exact:true}));
      assert.equal(await surface.getAttribute('data-map-navigation'),'walk');
      assert.equal(await x(),editedX,'Walk actually starts from the edited spawn');
      const moved=()=>page.waitForFunction(begin=>Number(document.querySelector('.bsp-coordinates')?.textContent?.match(/X (-?[\d.]+)/)?.[1])>=begin+18,editedX);
      if(phone){
        const stick=viewport.getByRole('group',{name:'Movement joystick',exact:true});
        await stick.scrollIntoViewIfNeeded();
        const box=await stick.boundingBox();
        assert(box);
        const point={id:1,x:box.x+box.width/2,y:box.y+box.height/2};
        const client=await page.context().newCDPSession(page);
        await client.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]});
        try {
          await client.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{...point,y:point.y-box.height*.3}]});
          await moved();
        } finally {
          await client.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
          await client.detach();
        }
      } else {
        await viewport.getByLabel('Interactive GoldSrc map').focus();
        await page.keyboard.down('KeyW');
        try { await moved(); } finally { await page.keyboard.up('KeyW'); }
      }
      assert.equal(await reads(),1,'walking does not reopen the uploaded file');

      const [download]=await Promise.all([page.waitForEvent('download'),activate(bsp.getByRole('button',{name:'Download edited BSP'}))]);
      const exported=await readFile(await download.path());
      assert.equal(download.suggestedFilename(),'workspace-journey_edited.bsp');
      const parsed=parseStudioBsp(exported);
      assert.deepEqual(parsed.entities[spawn.index].origin,[editedX,...spawn.origin.slice(1)]);
      assert.deepEqual(parsed.entities.filter((_,i)=>i!==spawn.index),initial.entities.filter((_,i)=>i!==spawn.index));
      const editedFields=parsed.entities[spawn.index].fields.filter(([key])=>key!=='origin');
      assert.deepEqual(editedFields,spawn.fields.filter(([key])=>key!=='origin'));
      for(let lump=1;lump<15;lump++) {
        const at=4+8*lump, offset=bytes.readInt32LE(at), size=bytes.readInt32LE(at+4);
        assert.equal(exported.readInt32LE(at),offset);
        assert.equal(exported.readInt32LE(at+4),size);
        assert.deepEqual(exported.subarray(offset,offset+size),bytes.subarray(offset,offset+size));
      }
      nextPrompt='accept';
      const replacePrompt=page.waitForEvent('dialog');
      await pick('replacement.bsp',bytes);
      await replacePrompt;
      await bsp.getByRole('heading',{name:'replacement.bsp',exact:true}).waitFor();
      await badge.waitFor({state:'hidden'});
      assert.equal(prompts.length,2,'only valid replacement attempts prompted');
      assert.equal(await reads(),1,'confirming the replacement never rereads the previous source');
      assert.deepEqual(externalSent,[]);
      assert.deepEqual(faults,[]);
      console.log(`${width}px: import → live spawn edit → Drawer return without reread → ${phone?'touch':'keyboard'} Walk from edit → entity-only BSP export; decline retains draft and undo, confirm replaces`);
    } finally { await page.close(); }
  }
} finally { await browser.close(); }
