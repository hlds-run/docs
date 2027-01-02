import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const url = process.env.MODEL_VIEWER_URL;
assert.ok(url,'Set MODEL_VIEWER_URL to the built Asset Studio.');
const executablePath=process.env.MODEL_VIEWER_CHROMIUM;
const browser = await chromium.launch({
  ...(executablePath ? { executablePath } : {}),
  args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']
});
const page = await browser.newPage({ viewport:{width:1280,height:800} });
try {
  await page.goto(url);
  const tab = (id) => page.locator('#asset-tab-' + id);
  const waitMenu = (id) => page.getByRole('menu', { name: id, exact: true }).waitFor();
  const models=page.getByRole('tabpanel',{name:/^Models/});
  await models.getByRole('button',{name:'Try the sample model'}).click();
  const sequence=models.getByRole('combobox',{name:'Sequence',exact:true});
  await sequence.waitFor();
  await sequence.selectOption({label:'0 · scan'});
  await models.getByRole('button',{name:'Play',exact:true}).click();
  await sequence.selectOption({label:'1 · calibrate'});
  const pause=models.getByRole('button',{name:'Pause',exact:true});
  await pause.waitFor();
  await sequence.selectOption({label:'2 · rest'});
  assert(await models.getByRole('button',{name:'Play',exact:true}).isDisabled());
  await sequence.selectOption({label:'1 · calibrate'});
  await pause.waitFor();
  const playhead=models.getByRole('slider',{name:'Animation frame',exact:true});
  await page.waitForFunction(()=>Number(document.querySelector('[aria-label="Animation frame"]')?.value)>1);
  const old=Number(await playhead.inputValue());
  await models.getByRole('button',{name:'Viewer options',exact:true}).click();
  const settings=models.getByRole('region',{name:'Viewer options',exact:true});
  assert.equal(await settings.getByRole('checkbox',{name:'Loop',exact:true}).isChecked(),true);
  await settings.getByRole('combobox',{name:'Speed',exact:true}).selectOption('0.5');
  await page.waitForFunction(now=>Number(document.querySelector('[aria-label="Animation frame"]')?.value)!==now,old);
  await models.getByRole('button',{name:'Viewer options',exact:true}).click();
  await pause.click();
  await sequence.selectOption({label:'0 · scan'});
  await models.getByRole('button',{name:'Play',exact:true}).waitFor();
  assert.equal(Number(await playhead.inputValue()),0);

  await tab('sprites').click();
  await page.getByRole('button', { name:'Try the sample sprite' }).click();
  await page.getByLabel('Origin-aligned sprite preview').click({button:'right'});
  await waitMenu('Sprite view settings');
  await page.getByRole('menuitemradio',{name:'Dark',exact:true}).click();
  await page.getByLabel('Origin-aligned sprite preview').focus();
  await page.keyboard.press('Shift+F10');
  await waitMenu('Sprite view settings');
  assert.equal(await page.getByRole('menuitemradio',{name:'Dark',exact:true}).getAttribute('aria-checked'),'true');
  await page.keyboard.press('Escape');
  await tab('textures').click();
  await page.getByRole('button', { name:'Try the sample WAD' }).click();
  const texture = page.getByLabel('Scrollable texture preview');
  await texture.focus();
  await page.keyboard.press('Shift+F10');
  await waitMenu('Texture view settings');
  await page.getByRole('menuitemradio',{name:'8×',exact:true}).click();
  assert.equal(await page.getByLabel('Zoom',{exact:true}).inputValue(),'8');
  await tab('video').click();
  const bytes = await page.evaluate(async () => {
    const c=document.createElement('canvas'); c.width=48; c.height=48;
    const ctx=c.getContext('2d'); const stream=c.captureStream(12), chunks=[];
    const rec=new MediaRecorder(stream,{mimeType:'video/webm'});
    const done=new Promise(resolve=>{rec.onstop=resolve;});
    rec.ondataavailable=event=>chunks.push(event.data); rec.start();
    for(let i=0;i<5;i++){ctx.fillStyle=i%2?'magenta':'green'; ctx.fillRect(0,0,48,48); await new Promise(r=>setTimeout(r,90));}
    rec.stop(); await done; stream.getTracks().forEach(t=>t.stop());
    return [...new Uint8Array(await new Blob(chunks).arrayBuffer())];
  });
  await page.locator('#asset-panel-video input[type=file]').setInputFiles({name:'local.webm',mimeType:'video/webm',buffer:Buffer.from(bytes)});
  const video=page.getByLabel('Video preview',{exact:true});
  await video.focus();
  await page.keyboard.press('Shift+F10');
  await waitMenu('Video view settings');
  await page.getByRole('menuitemradio',{name:'1.5×',exact:true}).click();
  assert.equal(await video.evaluate(v=>v.playbackRate),1.5);

  await tab('audio').click();
  await page.getByRole('button',{name:'Try a test tone'}).click();
  const audio=page.getByRole('tabpanel',{name:/^Audio/});
  await audio.getByRole('slider',{name:'Playback position',exact:true}).press('Shift+F10');
  await waitMenu('Audio waveform settings');
  await page.getByRole('menuitemcheckbox',{name:'Export loop cue'}).click();
  await audio.getByRole('slider',{name:'Playback position',exact:true}).press('Shift+F10');
  assert.equal(await page.getByRole('menuitemcheckbox',{name:'Export loop cue'}).getAttribute('aria-checked'),'true');
  await page.keyboard.press('Escape');
  assert.equal(await page.getByRole('menu',{name:'Audio waveform settings'}).count(),0);

  await tab('archives').click();
  const entryBytes=Buffer.from('local archive fixture');
  const pak=Buffer.alloc(12+entryBytes.length+64);
  pak.write('PACK'); pak.writeUInt32LE(12+entryBytes.length,4); pak.writeUInt32LE(64,8);
  entryBytes.copy(pak,12); pak.write('fixture.txt',12+entryBytes.length);
  pak.writeUInt32LE(12,12+entryBytes.length+56); pak.writeUInt32LE(entryBytes.length,12+entryBytes.length+60);
  await page.locator('#asset-panel-archives input[accept=".pak"]').setInputFiles({name:'context.pak',mimeType:'application/octet-stream',buffer:pak});
  const archiveEntry=page.getByRole('button',{name:/^fixture[.]txt/});
  await archiveEntry.click({button:'right'});
  await waitMenu('Archive entry actions');
  assert(await page.getByRole('menuitem',{name:'Open in Studio'}).isDisabled());
  const file=page.waitForEvent('download');
  await page.getByRole('menuitem',{name:'Download file',exact:true}).click();
  assert.equal((await file).suggestedFilename(),'fixture.txt');

  await tab('maps').click();
  await page.getByRole('button',{name:'Try a layout sample'}).click();
  const map=page.getByRole('region',{name:'Map 3D viewport',exact:true});
  await map.locator('[data-map-ready="true"]').waitFor();
  await map.getByLabel('Interactive GoldSrc map').click({button:'right'});
  await waitMenu('Map 3D viewport settings');
  await page.getByRole('menuitemradio',{name:'Wireframe',exact:true}).click();
  assert.equal(await map.locator('[data-map-mode]').getAttribute('data-map-mode'),'wireframe');

  if (process.env.STUDIO_CONTEXT_DEMO && process.env.STUDIO_CONTEXT_DEMO_MAP) {
    await tab('demos').click();
    await page.getByRole('tab',{name:'3D replay (CS 1.6)',exact:true}).click();
    const replay=page.getByRole('region',{name:'GoldSrc 3D demo replay'});
    await replay.locator('input[accept^=".dem,"]').setInputFiles(process.env.STUDIO_CONTEXT_DEMO);
    await replay.locator('input[accept^=".bsp,.wad"]').setInputFiles(process.env.STUDIO_CONTEXT_DEMO_MAP);
    await replay.getByRole('button',{name:'Open 3D replay',exact:true}).click();
    await replay.getByText(/Local replay ready/).waitFor({timeout:60_000});
    const replayCanvas=replay.getByLabel(/Interactive 3D demo/);
    await replayCanvas.click({button:'right'});
    await waitMenu('3D demo replay settings');
    await page.getByRole('menuitemradio',{name:'2×',exact:true}).click();
    await replayCanvas.press('Shift+F10');
    assert.equal(await page.getByRole('menuitemradio',{name:'2×',exact:true}).getAttribute('aria-checked'),'true');
    await page.keyboard.press('Escape');
    console.log('Real replay context menu and speed persisted.');
  }
  console.log('Model continuous playback and Map / Sprite / WAD / Video / Audio context menus passed.');


} finally { await browser.close(); }
