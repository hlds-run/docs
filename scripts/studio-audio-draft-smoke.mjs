import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { createStudioAudioDemo, encodeGoldSrcWav, renderGoldSrcAudio } from '../src/lib/goldsrc-assets/studio-audio.mjs';

const url=process.env.MODEL_VIEWER_URL;
assert(url,'Specify MODEL_VIEWER_URL for the built Asset Studio');
const source=createStudioAudioDemo();
const inputs={
  first:{name:'first-draft.wav',bytes:Array.from(encodeGoldSrcWav(renderGoldSrcAudio(source)))},
  second:{name:'second-draft.wav',bytes:Array.from(encodeGoldSrcWav(renderGoldSrcAudio(source,{trimEnd:1.75})))},
  corrupt:{name:'corrupt-draft.wav',bytes:[1,2,3,4]},
};
const browser=await chromium.launch({executablePath:process.env.MODEL_VIEWER_CHROMIUM||undefined,
  args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const value=async locator=>Number(await locator.getAttribute('aria-valuenow'));
try {
  for (const width of [1440,390]) {
    const page=await browser.newPage({viewport:{width,height:900},hasTouch:width<500,serviceWorkers:'block'});
    page.setDefaultTimeout(10000);
    const faults=[], forbidden=[], prompts=[];
    let nextPrompt='dismiss';
    page.on('pageerror',error=>faults.push(error.message));
    page.on('dialog',dialog=>{
      prompts.push(dialog.message());
      if(nextPrompt==='accept') void dialog.accept();
      else void dialog.dismiss();
    });
    await page.route('**/*',route=>{
      const req=route.request(), target=new URL(req.url());
      if (target.origin!==new URL(url).origin || !['GET','HEAD'].includes(req.method()) || req.postData()
        || /(?:first|second|corrupt)-draft\.wav/.test(target.pathname)) {
        forbidden.push(req.url()); return route.abort();
      }
      return route.continue();
    });
    await page.addInitScript(sources=>{
      window.audioDraftFixtures=Object.fromEntries(Object.entries(sources).map(([id,{name,bytes}])=>
        [id,new File([Uint8Array.from(bytes)],name,{type:'audio/wav'})]));
      const read=File.prototype.arrayBuffer;
      window.audioDraftReads={};
      File.prototype.arrayBuffer=function(...args){
        window.audioDraftReads[this.name]=(window.audioDraftReads[this.name]??0)+1;
        return read.apply(this,args);
      };
    },inputs);
    try {
      await page.goto(url);
      const shell=page.locator('.asset-shell').first();
      const studioPicker=shell.locator('input[type=file]').first();
      const audio=page.getByRole('region',{name:'GoldSrc audio editor'});
      const audioPicker=audio.locator('input[type=file]');
      const filename=audio.locator('.audio-file strong');
      const trim=audio.getByRole('slider',{name:'Trim start',exact:true});
      const fade=audio.getByRole('slider',{name:'Fade in duration',exact:true});
      const play=audio.getByRole('button',{name:'Play export preview',exact:true});
      const pause=audio.getByRole('button',{name:'Pause preview',exact:true});
      const sample=audio.getByRole('button',{name:'Try a test tone',exact:true});
      const audioTab=page.getByRole('tab',{name:/^Audio/});
      const models=page.getByRole('tab',{name:/^Models/});
      const count=name=>page.evaluate(file=>window.audioDraftReads[file]??0,name);
      const download=async()=>{
        const ready=page.waitForEvent('download');
        await audio.getByRole('button',{name:'Download GoldSrc WAV'}).click();
        return await readFile(await (await ready).path());
      };
      async function pick(locator,id,drop=false){
        await locator.evaluate((el,{id,drop})=>{
          const selection=new DataTransfer();
          selection.items.add(window.audioDraftFixtures[id]);
          if (drop) el.dispatchEvent(new DragEvent('drop',{bubbles:true,dataTransfer:selection}));
          else {
            el.files=selection.files;
            el.dispatchEvent(new Event('change',{bubbles:true}));
          }
        },{id,drop});
      }
      async function expectDraft(){
        await filename.getByText('first-draft.wav',{exact:true}).waitFor();
        assert.equal(await value(trim),.1);
        assert.equal(await value(fade),.1);
        await pause.waitFor();
      }
      async function waitForDialogCount(n) {
        // Dialog callbacks execute before the awaiting input resolves; this
        // synchronizes the assertion even when decoding is asynchronous.
        await page.waitForFunction(count=>Number(document.body.dataset.testAudioPrompts)>=count,n);
      }
      page.on('dialog',()=>{void page.evaluate(count=>document.body.dataset.testAudioPrompts=String(count),prompts.length);});

      await pick(studioPicker,'first');
      await filename.getByText('first-draft.wav',{exact:true}).waitFor();
      await trim.press('Shift+ArrowRight');
      await fade.press('Shift+ArrowRight');
      await audio.getByText('Audio & export settings',{exact:true}).click();
      await audio.getByRole('checkbox',{name:/Add a loop cue/}).check();
      const reference=await download();
      await play.click();
      await pause.waitFor();

      await models.click();
      await page.getByRole('button',{name:width<900?'Files':'Library',exact:true}).click();
      await page.getByRole('region',{name:'Local Content Browser'})
        .getByRole('button',{name:/first-draft\.wav.*Open document.*Edited locally/}).click();
      await expectDraft();
      assert.equal(await count('first-draft.wav'),1,'Library resumes the edited track without reading it again.');
      assert.equal(prompts.length,0);

      await pick(studioPicker,'first');
      await expectDraft();
      assert.equal(await count('first-draft.wav'),1);
      assert.equal(prompts.length,0);

      await pick(studioPicker,'corrupt');
      await audio.getByRole('alert').getByText(/could not decode/).waitFor();
      assert.equal(prompts.length,0);
      await expectDraft();

      await models.click();
      await pick(studioPicker,'second');
      await waitForDialogCount(1);
      assert.equal(await models.getAttribute('aria-selected'),'true','Cancel does not navigate away.');
      await audioTab.click();
      await expectDraft();

      await pick(audioPicker,'second');
      await waitForDialogCount(2);
      await expectDraft();
      await pick(audio,'second',true);
      await waitForDialogCount(3);
      await expectDraft();
      await sample.click();
      await waitForDialogCount(4);
      await expectDraft();
      assert(prompts.every(message=>/Replace this edited audio/.test(message)));

      // Force a new render rather than validating only the cached WAV.
      await fade.press('ArrowRight');
      await fade.press('ArrowLeft');
      assert.deepEqual(await download(),reference,'Declined/invalid staging leaves the worker on the current audio.');
      nextPrompt='accept';
      await pick(audioPicker,'second');
      await filename.getByText('second-draft.wav',{exact:true}).waitFor();
      assert.equal(prompts.length,5,'A successful replacement prompts exactly once.');
      assert.equal(await value(trim),0);
      assert.equal(await value(fade),0);
      assert.equal(await pause.count(),0);
      await sample.click();
      await filename.getByText('studio-audio-demo.wav',{exact:true}).waitFor();
      assert.equal(prompts.length,5,'Pristine tracks do not require consent.');
      await trim.press('Shift+ArrowRight');
      await sample.click();
      assert.equal(await value(trim),.1,'The same built-in sample is not reopened.');
      assert.equal(prompts.length,5);
      assert.deepEqual(faults,[]);
      assert.deepEqual(forbidden,[]);
      console.log(width+'px: cross-entry confirmations, draft + playback preservation, exact-source reuse, and byte-identical old WAV passed.');
    } finally { await page.close(); }
  }
} finally { await browser.close(); }
