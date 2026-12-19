import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { createStudioDemo } from '../src/lib/model-viewer/studio-demo.mjs';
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
  const formats=page.getByRole('tablist',{name:'Asset formats'});
  assert.equal(await formats.getAttribute('aria-orientation'),'vertical');
  assert.equal(await formats.getByRole('tab').count(),8);
  assert(await page.getByText('Open a GoldSrc model',{exact:true}).isVisible());
  assert.equal(await page.getByRole('region',{name:'Model 3D viewport'}).count(),0);
  await formats.getByRole('tab',{name:/^Models/}).press('ArrowDown');
  assert.equal(await formats.getByRole('tab',{name:/^Maps/}).getAttribute('aria-selected'),'true');
  await formats.getByRole('tab',{name:/^Maps/}).press('ArrowUp');
  assert.equal(await formats.getByRole('tab',{name:/^Models/}).getAttribute('aria-selected'),'true');
  await page.getByRole('button', { name: 'Try the sample model' }).click();
  await page.locator('.mv-filename').getByText('studio-survey-robot.mdl').waitFor();
  assert.equal(await page.locator('.mv-error').count(), 0);
  // Opening the first model reveals a previously hidden canvas. Wait for
  // ResizeObserver to allocate its drawing surface before asserting pixels.
  await page.waitForFunction(() => {
    const canvas = document.querySelector('#asset-panel-models .mv-stage canvas');
    return canvas && canvas.width>100 && canvas.height>100 && canvas.clientWidth>100 && canvas.clientHeight>100;
  });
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
  const phoneFormats=fallback.getByRole('tablist',{name:'Asset formats'});
  assert.equal(await phoneFormats.getAttribute('aria-orientation'),'horizontal');
  const compactMode=fallback.getByLabel('Model render mode',{exact:true});
  await compactMode.selectOption('wireframe');
  assert.equal(await fallback.locator('.mv-stage').getAttribute('data-surface-mode'),'wireframe');
  await phoneFormats.getByRole('tab',{name:/^Models/}).press('End');
  const endTab=phoneFormats.getByRole('tab',{name:/^Video/});
  assert.equal(await endTab.getAttribute('aria-selected'),'true');
  assert(await endTab.evaluate(element => {
    const rail=element.parentElement.getBoundingClientRect(), selected=element.getBoundingClientRect();
    return selected.left >= rail.left - 1 && selected.right <= rail.right + 1;
  }));
  await endTab.press('Home');
  await fallback.locator('.mv-filename').waitFor();
  assert(await fallback.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 2));
  await fallback.close();
  const select = page.getByLabel('Sequence', { exact: true });
  assert(await select.locator('option').count() >= 2);
  await select.selectOption({ value: '1' });
  await page.getByRole('button', { name: 'Next frame' }).click();
  assert.match(await page.locator('.mv-animation output').textContent(), /Frame 1\.00/);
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
      await page.getByRole('tab',{name:'Orthographic outline'}).click();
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
      if(await page.getByRole('tab',{name:'3D replay (CS 1.6)'}).count()) {
        await page.getByRole('tab',{name:'3D replay (CS 1.6)'}).click();
        await page.getByText('studio-smoke.dem',{exact:true}).filter({visible:true}).waitFor();
        assert(await page.getByRole('button',{name:'Open 3D replay'}).isDisabled());
        await page.getByRole('tab',{name:'Inspect records'}).click();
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
    await page.getByRole('tablist',{name:'WAD workspace'}).getByRole('tab',{name:'Browse WAD'}).press('ArrowRight');
    assert.equal(await page.getByRole('tab',{name:'Create WAD'}).getAttribute('aria-selected'),'true');
    await page.getByRole('button',{name:'Add sample texture'}).click();
    pending = page.waitForEvent('download');
    await page.getByRole('button',{name:'Export texture pack (.wad)'}).click();
    const wad = await readFile(await (await pending).path());
    assert.equal(wad.toString('ascii',0,4),'WAD3');
    await page.getByRole('tab',{name:/^Sprites/}).click();
    await page.getByRole('tab',{name:'Create SPR'}).click();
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
  // Exercise an actual directory selection: identical basenames in sibling
  // folders, a main whose name ends in digits, and no cross-folder material lookup.
  const folder = await mkdtemp(join(tmpdir(), 'goldsrc-model-folder-'));
  const rootName = basename(folder);
  try {
    const source = Buffer.from(createStudioDemo());
    const main = Buffer.from(source);
    for (const field of [180, 192, 196]) main.writeInt32LE(0, field);
    const texture = label => {
      const file = Buffer.from(source);
      for (const field of [140, 148, 156, 164, 172, 204, 212, 236]) file.writeInt32LE(0, field);
      const at = file.readInt32LE(184);
      file.fill(0, at, at + 64);
      file.write(label, at, 'ascii');
      return file;
    };
    const animation = Buffer.alloc(76);
    animation.write('IDSQ');
    animation.writeInt32LE(10, 4);
    animation.writeInt32LE(animation.length, 72);
    for (const dir of ['first', 'second', 'no-textures']) await mkdir(join(folder, dir));
    await Promise.all([
      writeFile(join(folder, 'first', 'crate.mdl'), main),
      writeFile(join(folder, 'first', 'crateT.mdl'), texture('first-folder.bmp')),
      writeFile(join(folder, 'first', 'crate01.mdl'), source),
      writeFile(join(folder, 'first', 'crate02.mdl'), animation),
      writeFile(join(folder, 'second', 'crate.mdl'), main),
      writeFile(join(folder, 'second', 'crateT.mdl'), texture('second-folder.bmp')),
      writeFile(join(folder, 'no-textures', 'crate.mdl'), main),
    ]);
    const models = page.getByRole('tabpanel', {name:/^Models/});
    const tabs = models.getByRole('tablist', {name:'Open models'});
    await models.locator('input[webkitdirectory]').setInputFiles(folder);
    const open = async path => {
      await tabs.getByRole('tab', {name:rootName + '/' + path,exact:true}).click();
      assert.equal(await models.locator('.mv-filename').innerText(),rootName + '/' + path);
    };
    const hasTexture = label => models.locator('select option').filter({ hasText:label }).count();
    await open('first/crate.mdl');
    assert.equal(await hasTexture('first-folder.bmp'),1);
    await open('second/crate.mdl');
    assert.equal(await hasTexture('second-folder.bmp'),1);
    await open('no-textures/crate.mdl');
    assert(await models.getByText('Companion files needed').isVisible());
    assert(await models.getByRole('button',{name:'Textured',exact:true}).isDisabled());
    await open('first/crate01.mdl');
    assert(await models.getByRole('button',{name:'Textured',exact:true}).isEnabled());
    assert.equal(await tabs.getByRole('tab',{name:/crateT|crate02/}).count(),0);
  } finally { await rm(folder,{recursive:true,force:true}); }
  await page.setViewportSize({ width: 390, height: 800 });
  assert(await page.locator('.mv').evaluate(root => root.scrollWidth <= root.clientWidth + 2));
  assert.deepEqual(errors, []);
  console.log('Asset Studio opens and edits MDL, exports SPR/WAD PNG and PCM WAV, hands a PAK entry to audio, and fits a narrow viewport.');
} finally {
  await browser.close();
}
