import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createDemoStudioWad } from '../src/lib/goldsrc-assets/studio-wad.mjs';

const url = process.env.MODEL_VIEWER_URL;
assert(url, 'Specify MODEL_VIEWER_URL for the built workbench.');
const executablePath = process.env.MODEL_VIEWER_CHROMIUM;
const browser = await chromium.launch({
  ...(executablePath ? { executablePath } : {}),
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
try {
  const page = await browser.newPage({ viewport: { width: 1370, height: 900 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(url);
  await page.getByRole('button', { name: 'Try the sample model' }).click();
  await page.locator('.mv-filename').getByText('studio-survey-robot.mdl').waitFor();
  assert.equal(await page.locator('.mv-error').count(), 0);
  assert(await page.locator('canvas').first().evaluate(canvas => canvas.width > 100 && canvas.height > 100));
  const viewport = page.getByRole('region', { name:'Model 3D viewport' });
  const canvas = viewport.locator('canvas');
  const inlineHeight = (await canvas.boundingBox()).height;
  const textured = await canvas.screenshot();
  await viewport.getByRole('button', {name:'Full screen',exact:true}).click();
  await page.waitForFunction(() => document.fullscreenElement?.dataset.viewportDisplay === 'native');
  assert(await viewport.getByRole('button', {name:'Exit full screen'}).isVisible());
  assert((await canvas.boundingBox()).height > inlineHeight + 20);
  assert(await viewport.getByLabel('Animation frame').isVisible());
  await viewport.getByRole('button', {name:'Wireframe',exact:true}).click();
  assert.equal(await viewport.getByRole('button', {name:'Wireframe',exact:true}).getAttribute('aria-pressed'),'true');
  await viewport.getByRole('button', {name:'Exit full screen'}).click();
  await page.waitForFunction(() => !document.fullscreenElement);
  assert.notDeepEqual(await canvas.screenshot(),textured,'Wireframe must alter the rendered canvas.');
  await viewport.getByRole('button', {name:'Solid',exact:true}).click();
  assert.notDeepEqual(await canvas.screenshot(),textured,'Solid must alter the rendered canvas.');
  await viewport.getByRole('button', {name:'Textured',exact:true}).click();
  const fallback = await browser.newPage({ viewport: { width:390, height:800 }, hasTouch:true });
  await fallback.addInitScript(() => { Element.prototype.requestFullscreen = () => Promise.reject(new Error('Unavailable for embedded view')); });
  await fallback.goto(url);
  await fallback.getByRole('button', { name:'Try the sample model' }).click();
  await fallback.locator('.mv-filename').waitFor();
  await fallback.getByRole('button', { name:'Full screen', exact:true }).click();
  const expanded = fallback.getByRole('dialog',{name:'Model 3D viewport'});
  await expanded.waitFor();
  const expandedBox = await expanded.boundingBox();
  assert.equal(expandedBox.width,390);
  assert.equal(expandedBox.height,800);
  assert((await expanded.locator('canvas').boundingBox()).height > 440);
  await fallback.keyboard.press('Escape');
  await expanded.waitFor({state:'hidden'});
  assert.equal(await fallback.evaluate(() => document.documentElement.style.overflow), '');
  assert.equal(await fallback.getByRole('button',{name:'Full screen',exact:true}).evaluate(el => el === document.activeElement),true);
  await fallback.close();
  const select = page.getByLabel('Sequence', { exact: true });
  assert(await select.locator('option').count() >= 2);
  await select.selectOption({ value: '1' });
  await page.getByRole('button', { name: 'Next frame' }).click();
  assert.match(await page.locator('.mv-animation output').innerText(), /Frame 1\.00/);
  await page.getByText('Edit model', { exact: true }).click();
  await page.getByLabel('Section', { exact: true }).selectOption('sequences');
  const field = page.getByLabel('Frames per second', { exact: true });
  const original = await field.inputValue();
  const next = original === '16' ? '17' : '16';
  await field.fill(next);
  await page.getByRole('button', { name: 'Apply changes' }).click();
  await page.getByText('Changes applied to a local copy.').waitFor();
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  assert.equal(await field.inputValue(), original);
  await page.getByRole('button', { name: 'Redo', exact: true }).click();
  assert.equal(await field.inputValue(), next);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download MDL', exact: true }).click();
  assert.equal((await download).suggestedFilename(), 'studio-survey-robot.mdl');
  if (await page.getByRole('tab', {name:/^Sprites/}).count()) {
    await page.getByRole('tab', {name:/^Sprites/}).click();
    await page.getByRole('button', {name:'Try the sample sprite'}).click();
    await page.getByRole('button', {name:'Export frame PNG'}).waitFor();
    let pending = page.waitForEvent('download');
    await page.getByRole('button', {name:'Export frame PNG'}).click();
    assert.match((await pending).suggestedFilename(), /\.png$/i);

    await page.getByRole('tab', {name:/^WAD textures/}).click();
    await page.getByRole('button', {name:'Try the sample WAD'}).click();
    await page.getByRole('button', {name:'signal_tiles'}).click();
    pending = page.waitForEvent('download');
    await page.getByRole('button', {name:'Export mip as PNG'}).click();
    assert.match((await pending).suggestedFilename(), /\.png$/i);

    await page.getByRole('tab', {name:/^Audio/}).click();
    await page.getByRole('button', {name:'Try a test tone'}).click();
    pending = page.waitForEvent('download');
    await page.getByRole('button', {name:'Download GoldSrc WAV'}).click();
    const wav = await readFile(await (await pending).path());
    assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
    assert.equal(wav.toString('ascii', 8, 12), 'WAVE');
    assert.equal(wav.readUInt16LE(22), 1);

    // The global input hands off an entry opened from a PAK to the audio panel.
    const pak = Buffer.alloc(12 + wav.length + 64);
    pak.write('PACK'); pak.writeUInt32LE(12 + wav.length,4); pak.writeUInt32LE(64,8);
    wav.copy(pak,12); pak.write('sound/goldsrc-preview.wav',12+wav.length);
    pak.writeUInt32LE(12,12+wav.length+56); pak.writeUInt32LE(wav.length,12+wav.length+60);
    await page.locator('.asset-drop input[type=file]').setInputFiles({name:'sample.pak',mimeType:'application/octet-stream',buffer:pak});
    await page.getByRole('button',{name:/sound\/goldsrc-preview.wav/}).click();
    await page.getByRole('button',{name:'Open selected in Studio'}).click();
    assert.equal(await page.getByRole('tab',{name:/^Audio/}).getAttribute('aria-selected'),'true');
    await page.getByRole('button', {name:'Download GoldSrc WAV'}).waitFor();

    if (await page.getByRole('tab',{name:/^Maps/}).count()) {
      await page.getByRole('tab',{name:/^Maps/}).click();
      await page.getByRole('button',{name:'Try a layout sample'}).click();
      await page.getByRole('button',{name:'Orthographic outline'}).click();
      await page.getByRole('img',{name:/Map wire outline/}).waitFor();
      await page.getByRole('button',{name:'Zoom in'}).click();
      await page.getByRole('button',{name:'Fit map'}).click();
      const wad=Buffer.from(createDemoStudioWad());
      const directory=wad.readInt32LE(8), mip=wad.readInt32LE(directory);
      for (const at of [mip,directory+16]) { wad.fill(0,at,at+16); wad.write('TILE_GRAY',at); }
      await page.locator('.asset-drop input[type=file]').setInputFiles({name:'fixture-cross-tool.wad',mimeType:'application/octet-stream',buffer:wad});
      await page.getByRole('tab',{name:/^WAD textures/}).click();
      await page.getByRole('button',{name:'TILE_GRAY'}).waitFor();
      await page.getByRole('tab',{name:/^Maps/}).click();
      await page.getByText(/^Texture dependencies/).click();
      await page.getByRole('button',{name:'Preview in fixture-cross-tool.wad'}).click();
      assert.equal(await page.getByRole('tab',{name:/^WAD textures/}).getAttribute('aria-selected'),'true');
    }
    if (await page.getByRole('tab',{name:/^Demos/}).count()) {
      const demo=Buffer.alloc(553);
      demo.write('HLDEMO'); demo.writeUInt32LE(5,8); demo.writeUInt32LE(48,12);
      demo.write('fixture_cross_tool',16); demo.write('cstrike',276); demo.writeUInt8(5,544);
      await page.locator('.asset-drop input[type=file]').setInputFiles({name:'studio-smoke.dem',mimeType:'application/octet-stream',buffer:demo});
      await page.getByText('fixture_cross_tool',{exact:true}).waitFor();
      assert.equal(await page.getByRole('tab',{name:/^Demos/}).getAttribute('aria-selected'),'true');
      if(await page.getByRole('button',{name:'3D replay (CS 1.6)'}).count()) {
        await page.getByRole('button',{name:'3D replay (CS 1.6)'}).click();
        await page.getByText('studio-smoke.dem',{exact:true}).filter({visible:true}).waitFor();
        assert(await page.getByRole('button',{name:'Open 3D replay'}).isDisabled());
        await page.getByRole('button',{name:'Inspect records'}).click();
      }
    }
    if (process.env.MODEL_VIEWER_TEST_VIDEO) {
      await page.locator('.asset-drop input[type=file]').setInputFiles(process.env.MODEL_VIEWER_TEST_VIDEO);
      await page.getByRole('button',{name:'Save frame as PNG'}).waitFor();
      await page.locator('video').filter({visible:true}).evaluate(video=>new Promise((resolve,reject)=>{
        if (video.readyState >= 2) { resolve(); return; }
        const timer=setTimeout(()=>reject(new Error('Video decoder did not produce a frame.')),10000);
        video.addEventListener('loadeddata',()=>{clearTimeout(timer);resolve();},{once:true});
      }));
      await page.getByLabel('Marker note').fill('Review frame');
      await page.getByRole('button',{name:'Add marker'}).click();
      pending=page.waitForEvent('download');
      await page.getByRole('button',{name:'Export markers JSON'}).click();
      const markers=JSON.parse(await readFile(await (await pending).path(),'utf8'));
      assert.equal(markers.markers[0].text,'Review frame');
      pending=page.waitForEvent('download');
      await page.getByRole('button',{name:'Save frame as PNG'}).click();
      assert.match((await pending).suggestedFilename(),/\.png$/i);
    }
    await page.getByRole('tab', {name:/^Models/}).click();
  }
  if (await page.getByText('Export model sources',{exact:true}).count()) {
    await page.getByText('Export model sources',{exact:true}).click();
    let pending = page.waitForEvent('download');
    await page.getByRole('button',{name:'Download reference and sequence ZIP'}).click();
    const zip = await readFile(await (await pending).path());
    assert.equal(zip.readUInt32LE(0),0x04034b50);
    assert(zip.includes(Buffer.from('.smd')) && zip.includes(Buffer.from('.bmp')) && zip.includes(Buffer.from('.qc')));
    await page.getByRole('tab',{name:/^WAD textures/}).click();
    await page.getByRole('button',{name:'Create WAD'}).click();
    await page.getByRole('button',{name:'Add sample texture'}).click();
    pending = page.waitForEvent('download');
    await page.getByRole('button',{name:'Export texture pack (.wad)'}).click();
    const wad = await readFile(await (await pending).path());
    assert.equal(wad.toString('ascii',0,4),'WAD3');
    await page.getByRole('tab',{name:/^Sprites/}).click();
    await page.getByRole('button',{name:'Create SPR'}).click();
    // Build valid PNG bytes from canvas to avoid checking a fixture into the repo.
    const realPng = await page.evaluate(() => {
      const canvas=document.createElement('canvas');canvas.width=16;canvas.height=16;
      const ctx=canvas.getContext('2d');ctx.fillStyle='#ff6432';ctx.fillRect(2,2,12,12);
      return canvas.toDataURL('image/png').split(',')[1];
    });
    await page.getByRole('tabpanel',{name:/^Sprites/}).locator('input[accept=".png,image/png"]').setInputFiles({name:'smoke-sprite.png',mimeType:'image/png',buffer:Buffer.from(realPng,'base64')});
    await page.getByRole('button',{name:'Build SPR'}).click();
    await page.getByRole('button',{name:'Open result in Viewer'}).click();
    await page.getByRole('button',{name:'Export frame PNG'}).waitFor();
    await page.getByRole('tab',{name:/^Maps/}).click();
    await page.getByText('Publication check and .res draft',{exact:true}).click();
    pending=page.waitForEvent('download');
    await page.getByRole('button',{name:'Download JSON audit'}).click();
    const audit=JSON.parse(await readFile(await (await pending).path(),'utf8'));
    assert.equal(typeof audit,'object');
    await page.getByRole('tab',{name:/^Models/}).click();
  }
  await page.setViewportSize({ width: 390, height: 800 });
  assert(await page.locator('.mv').evaluate(root => root.scrollWidth <= root.clientWidth + 2));
  assert.deepEqual(errors, []);
  console.log('Asset Studio opens and edits MDL, exports SPR/WAD PNG and PCM WAV, hands a PAK entry to audio, and fits a narrow viewport.');
} finally {
  await browser.close();
}
