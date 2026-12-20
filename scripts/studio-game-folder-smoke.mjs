import assert from 'node:assert/strict';
import { mkdir, mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { chromium } from 'playwright';
import { createStudioDemo } from '../src/lib/model-viewer/studio-demo.mjs';
import { createStudioSpriteDemo } from '../src/lib/goldsrc-assets/studio-sprite.mjs';
import { createStudioAudioDemo, encodeGoldSrcWav, renderGoldSrcAudio } from '../src/lib/goldsrc-assets/studio-audio.mjs';

const url=process.env.MODEL_VIEWER_URL;
assert(url,'Specify MODEL_VIEWER_URL for the built Asset Studio');
const folder=await mkdtemp(join(tmpdir(),'studio-local-game-'));
const rootName=basename(folder);
const primary='cstrike/models/crate.mdl', texture='cstrike/models/crateT.mdl', sequence='cstrike/models/crate01.mdl';
const otherModel='valve/models/crate.mdl', sound='cstrike/sound/chime.wav', otherSound='valve/sound/chime.wav', sprite='valve/sprites/note.spr';
const mdl=Buffer.from(createStudioDemo());
const extMdl=Buffer.concat([mdl,Buffer.alloc(2*104)]);
for (const field of [180,192,196]) extMdl.writeInt32LE(0,field);
const sequenceOffset=mdl.readInt32LE(168);
extMdl.writeInt32LE(extMdl.length,72);
extMdl.writeInt32LE(2,172);
extMdl.writeInt32LE(mdl.length,176);
extMdl.write('models/crate01.mdl',mdl.length+104+32,'ascii');
extMdl.writeInt32LE(mdl.readInt32LE(sequenceOffset+124)+76,sequenceOffset+124);
extMdl.writeInt32LE(1,sequenceOffset+156);
const extTexture=Buffer.from(mdl);
for (const field of [140,148,156,164,172,204,212,236]) extTexture.writeInt32LE(0,field);
const textureOffset=extTexture.readInt32LE(184);
extTexture.fill(0,textureOffset,textureOffset+64);
extTexture.write('right-folder.bmp',textureOffset,'ascii');
const extSequence=Buffer.concat([Buffer.alloc(76),mdl]);
extSequence.write('IDSQ');
extSequence.writeInt32LE(10,4);
extSequence.writeInt32LE(extSequence.length,72);
const wav=Buffer.from(encodeGoldSrcWav(renderGoldSrcAudio(createStudioAudioDemo())));
const inputFiles=[
  [primary,extMdl],[texture,extTexture],[sequence,extSequence],[otherModel,mdl],
  ['valve/models/crateT.mdl',mdl],[sound,wav],[otherSound,wav],[sprite,createStudioSpriteDemo()],
  ['cstrike/maps/not-opened.bsp',Buffer.alloc(16)],
];
const browser=await chromium.launch({executablePath:process.env.MODEL_VIEWER_CHROMIUM||undefined,
  args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try {
  for (const [path,bytes] of inputFiles) {
    await mkdir(dirname(join(folder,path)),{recursive:true});
    await writeFile(join(folder,path),bytes);
  }
  for (const width of [1440,390]) {
    const page=await browser.newPage({viewport:{width,height:900},hasTouch:width<500,serviceWorkers:'block'});
    page.setDefaultTimeout(10000);
    const faults=[], forbidden=[], prompts=[];
    page.on('pageerror',error=>faults.push(error.message));
    page.on('dialog',dialog=>{ prompts.push(dialog.message()); void dialog.dismiss(); });
    await page.route('**/*',route=>{
      const req=route.request(),target=new URL(req.url());
      if (target.origin!==new URL(url).origin || !['GET','HEAD'].includes(req.method()) ||
          req.postData() || target.href.includes(rootName) || target.pathname.endsWith('.bsp')) {
        forbidden.push(req.url()); return route.abort();
      }
      return route.continue();
    });
    await page.addInitScript(()=>{
      window.folderFilesRead=[];
      for (const method of ['arrayBuffer','slice']) {
        const original=File.prototype[method];
        File.prototype[method]=function(...args){
          window.folderFilesRead.push([method,this.webkitRelativePath||this.name]);
          return original.apply(this,args);
        };
      }
    });
    try {
      await page.goto(url);
      const shell=page.locator('.asset-shell').first();
      const drawer=page.getByRole('region',{name:'Local Content Browser'});
      const toggle=page.getByRole('button',{name:/^Content Drawer/});
      const add=drawer.getByRole('button',{name:'Add game folder',exact:true});
      const full=path=>rootName+'/'+path;
      const row=path=>drawer.locator('button').filter({has:page.getByText(full(path),{exact:true})});
      const reads=()=>page.evaluate(()=>window.folderFilesRead);
      const fullReads=async()=> (await reads()).filter(([method])=>method==='arrayBuffer').map(([,path])=>path);
      async function showDrawer() {
        if (!await drawer.isVisible()) await toggle.click();
        await drawer.waitFor();
      }
      if (width===1440) {
        await toggle.focus();
        await page.keyboard.press('Control+Space');
      } else await toggle.tap();
      await drawer.waitFor();
      const folderInput=drawer.locator('input[webkitdirectory]');
      if (width===1440) {
        const [selectFolder]=await Promise.all([page.waitForEvent('filechooser'),add.press('Enter')]);
        await selectFolder.setFiles(folder);
      } else {
        // The touch test covers the app from the directory input's change
        // event onward, not the OS chooser. Headless CI can stall waiting for
        // the native directory FileList in an emulated touch context.
        assert(await add.isEnabled());
        await folderInput.evaluate((input, files)=>{
          const selection=new DataTransfer();
          for (const {path,bytes} of files) {
            const file=new File([Uint8Array.from(bytes)],path.split('/').at(-1));
            Object.defineProperty(file,'webkitRelativePath',{value:path});
            selection.items.add(file);
          }
          input.files=selection.files;
          input.dispatchEvent(new Event('input',{bubbles:true}));
          input.dispatchEvent(new Event('change',{bubbles:true}));
        },inputFiles.map(([path,bytes])=>({path:full(path),bytes:Array.from(bytes)})));
      }
      await drawer.getByText(/5 resources/).waitFor();
      assert.deepEqual(await reads(),[],'Folder selection must never read or decode assets.');
      assert.equal(await drawer.getByLabel('Content source',{exact:true}).inputValue(),'folder');
      await folderInput.dispatchEvent('cancel');
      await drawer.getByText(/5 resources/).waitFor();
      assert.deepEqual(await reads(),[],'Canceling the picker leaves the catalog unchanged.');

      const filter=drawer.getByLabel('Resource type',{exact:true});
      const search=drawer.getByRole('searchbox');
      await filter.selectOption('models');
      await search.fill('crate');
      assert.equal(await row(primary).count(),1);
      assert.equal(await row(otherModel).count(),1);
      assert.equal(await row(texture).count(),0);
      assert.equal(await row(sequence).count(),0);
      assert.equal(await row(primary).getAttribute('title'),full(primary));
      await row(primary).click();
      const modelTabs=page.getByRole('tablist',{name:'Open models'});
      const model=modelTabs.getByRole('tab',{name:full(primary),exact:true,selected:true});
      await model.waitFor();
      assert.equal(await shell.locator('select option').filter({hasText:'right-folder.bmp'}).count(),1);
      assert.deepEqual(await fullReads(),[full(primary),full(texture),full(sequence)]);
      assert((await reads()).every(([,path])=>[full(primary),full(texture),full(sequence)].includes(path)));
      await showDrawer();
      await row(primary).click();
      await model.waitFor();
      assert.equal(await modelTabs.getByRole('tab').count(),1);
      assert.deepEqual(await fullReads(),[full(primary),full(texture),full(sequence)],'Existing model tab resumes without rereading.');

      await showDrawer();
      await filter.selectOption('audio');
      await search.fill('chime');
      assert.equal(await row(sound).count(),1);
      assert.equal(await row(otherSound).count(),1);
      await row(sound).click();
      const audio=page.getByRole('region',{name:'GoldSrc audio editor'});
      await audio.getByText('chime.wav',{exact:true}).waitFor();
      await audio.getByRole('slider',{name:'Trim start',exact:true}).press('Shift+ArrowRight');
      await showDrawer();
      await Promise.all([page.waitForEvent('dialog'),row(otherSound).click()]);
      assert.equal(prompts.length,1);
      assert.match(prompts[0],/Replace this edited audio/);
      assert.equal(await drawer.isVisible(),true,'Cancel leaves the exact folder and search open.');
      assert.deepEqual(await fullReads(),[full(primary),full(texture),full(sequence),full(sound),full(otherSound)],'Validate the candidate without replacing the open draft.');
      await row(sound).click();
      assert.equal(Number(await audio.getByRole('slider',{name:'Trim start',exact:true}).getAttribute('aria-valuenow')),.1);
      assert.equal(prompts.length,1);

      await showDrawer();
      await filter.selectOption('sprites');
      await search.fill('note');
      await row(sprite).click();
      await page.getByRole('region',{name:'GoldSrc SPR sprite workspace'}).getByRole('status').filter({hasText:'note.spr'}).waitFor();
      assert.deepEqual(await fullReads(),[full(primary),full(texture),full(sequence),full(sound),full(otherSound),full(sprite)]);
      assert.deepEqual(faults,[]);
      assert.deepEqual(forbidden,[]);
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'No horizontal overflow');
      console.log(width+'px: one model with companions, one sound, one sprite; no BSP, unrelated reads, or upload; edited audio protected.');
    } finally { await page.close(); }
  }
} finally {
  await browser.close();
  await rm(folder,{recursive:true,force:true});
}
