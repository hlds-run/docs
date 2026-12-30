import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { basename } from 'node:path';
import sharp from 'sharp';
import { createDemoStudioWad } from '../src/lib/goldsrc-assets/studio-wad.mjs';
import { createStudioBspDemo } from '../src/lib/goldsrc-assets/studio-bsp.mjs';

const url = process.env.MODEL_VIEWER_URL;
assert(url, 'Specify MODEL_VIEWER_URL for the built GoldSrc Asset Studio.');
const executablePath = process.env.MODEL_VIEWER_CHROMIUM;
const browser = await chromium.launch({
  ...(executablePath ? { executablePath } : {}),
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});

function mapWad(name = 'TILE_GRAY', archive = 'tiles.wad') {
  const wad = Buffer.from(createDemoStudioWad());
  const directory = wad.readInt32LE(8), mip = wad.readInt32LE(directory);
  for (const at of [mip, directory + 16]) {
    wad.fill(0, at, at + 16);
    wad.write(name, at);
  }
  return { name:archive, mimeType:'application/octet-stream', buffer:wad };
}
const sample = { name:'bsp-viewport-local.bsp', mimeType:'application/octet-stream', buffer:Buffer.from(createStudioBspDemo({ embeddedTrim:true })) };
const renderWait = canvas => canvas.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
const coords = page => page.getByLabel('Camera position in GoldSrc units').innerText();

async function takeShot(canvas) {
  await renderWait(canvas);
  const png = await canvas.screenshot();
  const { data, info } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject:true });
  let checker = 0, gray = 0, green = 0, cyan = 0, geometry = 0;
  for (let i=0;i<data.length;i+=3) {
    const r=data[i],g=data[i+1],b=data[i+2];
    const pixel=i/3,x=pixel%info.width,y=Math.floor(pixel/info.width);
    if (r>72 && r>g*1.35 && b>g*1.35) checker++;
    if (r>70 && Math.abs(r-g)<45 && Math.abs(g-b)<32) gray++;
    if (g>65 && g>r*1.25 && g>b*1.12) green++;
    if (g>175 && b>198 && r<164 && b>r+44) cyan++;
    if(x>info.width*.15&&x<info.width*.85&&y>info.height*.15&&y<info.height*.8&&
      Math.abs(r-18)+Math.abs(g-28)+Math.abs(b-39)>35) geometry++;
  }
  return { png, checker, gray, green, cyan, geometry };
}

try {
  const page = await browser.newPage({ viewport:{ width:1280, height:900 } });
  const errors = [], fileRequests = [];
  page.on('pageerror', reason => errors.push(reason.message));
  page.on('request', request => {
    if (/\.(bsp|wad)(?:[?#]|$)/i.test(new URL(request.url()).pathname)) fileRequests.push(request.url());
  });
  await page.goto(url);
  await page.getByRole('tab', { name:/^Maps/ }).click();
  const mapPanel = page.getByRole('tabpanel', { name:/^Maps/ });
  const surface = mapPanel.locator('[data-map-ready=true]');
  const canvas = mapPanel.getByLabel('Interactive GoldSrc map');
  await mapPanel.getByRole('button', { name:'Try a layout sample' }).click();
  await surface.waitFor();
  await mapPanel.getByRole('heading', { name:'Workshop Yard · example map' }).waitFor();
  await mapPanel.locator('.bsp-textures').filter({ hasText:/224 triangles.*7 embedded/ }).waitFor();
  await mapPanel.getByRole('button', { name:'Walk',exact:true }).click();
  assert.equal(await surface.getAttribute('data-map-navigation'),'walk');
  await page.waitForFunction(()=>/X -288/.test(document.querySelector('.bsp-coordinates')?.textContent ?? ''));
  assert.equal(await mapPanel.getByRole('group',{name:'Map movement'}).isVisible(),false);
  await canvas.focus();
  await page.keyboard.down('KeyW');
  try {
    await page.waitForFunction(()=>Number(document.querySelector('.bsp-coordinates')?.textContent?.match(/X (-?\d+)/)?.[1])>=55);
    await page.waitForTimeout(125);
    assert(Number((await coords(page)).match(/X (-?\d+)/)?.[1])<60,'Standing hull must stop at the Workshop lintel');
    await page.keyboard.down('KeyC');
    await page.waitForFunction(()=>Number(document.querySelector('.bsp-coordinates')?.textContent?.match(/X (-?\d+)/)?.[1])>145);
  } finally { await page.keyboard.up('KeyC'); await page.keyboard.up('KeyW'); }
  await mapPanel.getByRole('button',{name:'Fly',exact:true}).click();
  await mapPanel.getByRole('button',{name:'Fit 3D map',exact:true}).click();
  const mapSettings=mapPanel.getByRole('button',{name:'Map viewport settings',exact:true});
  await mapSettings.click();
  const appearance=mapPanel.getByRole('region',{name:'Map viewport settings',exact:true});
  assert.equal(await appearance.getByRole('slider',{name:'Gamma',exact:true}).inputValue(),'2');
  assert.equal(await appearance.getByRole('slider',{name:'Brightness',exact:true}).inputValue(),'1');
  const speed=appearance.getByRole('slider',{name:'Fly speed',exact:true});
  assert.equal(await speed.inputValue(),'250');
  await speed.press('Home');
  assert.equal(await speed.inputValue(),'40');
  await appearance.getByRole('button',{name:'Reset fly speed'}).click();
  assert.equal(await speed.inputValue(),'250');
  const normal=(await takeShot(canvas)).png;
  const profile=appearance.getByRole('combobox',{name:'Profile',exact:true});
  assert.equal(await profile.inputValue(),'reference');
  await profile.selectOption('studio');
  assert(!(await takeShot(canvas)).png.equals(normal),'Lighting profiles change displayed texture and light bytes.');
  await profile.selectOption('reference');
  await appearance.getByRole('slider',{name:'Gamma',exact:true}).press('Home');
  assert(!(await takeShot(canvas)).png.equals(normal),'Display gamma must change the actual textured map pixels.');
  await appearance.getByRole('button',{name:'Reset appearance'}).click();
  const lighting=appearance.getByRole('combobox',{name:'Lighting',exact:true});
  await lighting.selectOption('lightmap');
  const lightOnly=(await takeShot(canvas)).png;
  assert(!lightOnly.equals(normal),'Lightmap view must remove the diffuse textures.');
  await lighting.selectOption('unlit');
  assert(!(await takeShot(canvas)).png.equals(lightOnly),'Unlit texture and lightmap views must render differently.');
  await appearance.getByRole('button',{name:'Reset appearance'}).click();
  assert.equal(await lighting.inputValue(),'baked');
  assert.equal(await appearance.getByRole('slider',{name:'Gamma',exact:true}).inputValue(),'2');
  await appearance.getByRole('checkbox',{name:'Show spawn directions'}).uncheck();
  assert(!(await takeShot(canvas)).png.equals(normal),'Spawn directions must change the visible map overlay.');
  await mapSettings.click();
  await mapPanel.getByText(/^Entities \(/).click();
  const firstSpawn=mapPanel.getByRole('button',{name:/#1 info_player_start/});
  await firstSpawn.click();
  await mapPanel.getByText('info_player_start · Point',{exact:true}).waitFor();
  await mapPanel.getByRole('button',{name:'Show in 3D'}).click();
  await canvas.focus();
  assert(await mapPanel.getByRole('button',{name:'Frame entity'}).isEnabled());
  await mapPanel.getByLabel('Map files',{exact:true}).setInputFiles(sample);
  await mapPanel.getByRole('heading',{name:sample.name,exact:true}).waitFor();
  await mapPanel.locator('.bsp-textures').filter({ hasText:/204 triangles.*1 embedded.*0 from WAD.*1 missing/s }).waitFor();
  await mapPanel.getByText(/Checkerboard marks unavailable textures: TILE_GRAY/).waitFor();
  // Entity icons intentionally keep their colors in Solid and Wireframe.
  // Hide only that independently tested overlay before classifying material pixels.
  await mapSettings.click();
  await appearance.getByRole('checkbox',{name:'Show entity icons',exact:true}).uncheck();
  // The legacy color classifier below is calibrated to neutral gamma.
  // The actual default and Reset behavior (2.0) were asserted above.
  await appearance.getByRole('slider',{name:'Gamma',exact:true}).fill('1');
  await mapSettings.click();
  const wadWarning=mapPanel.getByRole('region',{name:'Missing map dependencies'});
  await wadWarning.getByText('tiles.wad',{exact:true}).waitFor();
  await wadWarning.getByRole('button',{name:'Add missing WADs'}).waitFor();
  const missing = await takeShot(canvas);
  assert(missing.checker > 100 && missing.green > 100, 'The viewport must actually draw fallback and embedded pixels.');
  // The pixel classifier is approximate: edge AA and the surrounding browser
  // chrome can yield a few false positives. A rendered WAD checkerboard covers
  // a material-sized region, so compare against the measured positive control.
  const noCheckerboard = shot => shot.checker <= Math.max(32, Math.ceil(missing.checker * .002))
    && shot.checker < missing.checker * .1;

  await page.getByRole('button', { name:'Solid', exact:true }).click();
  assert.equal(await surface.getAttribute('data-map-mode'), 'solid');
  const solid = await takeShot(canvas);
  assert(solid.gray > 100 && noCheckerboard(solid), `Solid must replace texture color visibly (gray=${solid.gray}, checker=${solid.checker}).`);
  await page.getByRole('button', { name:'Wireframe', exact:true }).click();
  assert.equal(await surface.getAttribute('data-map-mode'), 'wireframe');
  const wire = await takeShot(canvas);
  assert(wire.cyan > 100 && noCheckerboard(wire) && !wire.png.equals(solid.png), 'Wireframe must visibly draw separate edges.');
  await page.getByRole('button', { name:'Textured', exact:true }).click();

  const home = await coords(page);
  await canvas.scrollIntoViewIfNeeded();
  await canvas.focus();
  assert(await canvas.evaluate(element => element === document.activeElement), 'Keyboard flight must start with the canvas focused.');
  await page.keyboard.down('KeyW');
  try {
    await page.waitForFunction(before => document.querySelector('.bsp-coordinates')?.innerText.trim() !== before.trim(), home);
  } finally {
    await page.keyboard.up('KeyW');
  }
  await page.getByRole('button', { name:'Fit 3D map' }).click();
  assert.equal(await coords(page), home);
  const rect = await canvas.boundingBox();
  assert(rect && rect.width > 100 && rect.height > 100);
  await page.mouse.move(rect.x + rect.width * 0.4, rect.y + rect.height * 0.4);
  await page.mouse.down();
  await page.mouse.move(rect.x + rect.width * 0.61, rect.y + rect.height * 0.39, { steps:4 });
  await page.mouse.up();
  assert(!((await takeShot(canvas)).png.equals(missing.png)), 'Pointer dragging must change the rendered viewpoint.');
  await page.getByRole('region',{name:'Map 3D viewport',exact:true}).getByRole('button',{name:'Player spawn',exact:true}).click();
  assert.match(await coords(page), /X -176 · Y 0 · Z 52.+Spawn 1\/3/s);
  const spawn = await coords(page);
  await canvas.focus();
  await page.keyboard.down('KeyE');
  try {
    await page.waitForFunction(before => document.querySelector('.bsp-coordinates')?.innerText.trim() !== before.trim(), spawn);
  } finally { await page.keyboard.up('KeyE'); }

  await page.getByRole('button', { name:'Fit 3D map' }).click();
  await mapPanel.locator('input[accept=".wad"]').setInputFiles(mapWad());
  await mapPanel.locator('.bsp-textures').filter({ hasText:/204 triangles.*1 embedded.*1 from WAD/s }).waitFor();
  await wadWarning.waitFor({state:'hidden'});
  const resolved = await takeShot(canvas);
  assert(noCheckerboard(resolved) && resolved.green > 100 && !resolved.png.equals(missing.png));
  await mapPanel.getByRole('button', { name:'Clear map WADs' }).click();
  await mapPanel.getByText(/Checkerboard marks unavailable textures: TILE_GRAY/).waitFor();
  const retainedPosition=await coords(page);
  await canvas.evaluate(el=>el.dataset.retainedCanvas='true');
  await mapPanel.getByRole('tab', { name:'Orthographic outline' }).click();
  await mapPanel.getByRole('img', { name:/Map wire outline/ }).waitFor();
  await canvas.waitFor({state:'hidden'});
  assert.equal(await canvas.evaluate(el=>el.clientWidth),0,'Hidden canvas must not render.');
  await mapPanel.getByRole('tab', { name:'3D viewport' }).click();
  await surface.waitFor();
  assert.equal(await canvas.getAttribute('data-retained-canvas'),'true','Switching views retains the existing canvas.');
  assert.equal(await coords(page),retainedPosition,'Switching views retains the camera position.');

  const pane = mapPanel.getByRole('region',{name:'Map 3D viewport'});
  const normalCanvas = await canvas.boundingBox();
  await pane.getByRole('button',{name:'Full screen',exact:true}).click();
  await page.waitForFunction(() => document.fullscreenElement?.dataset.viewportDisplay === 'native');
  assert((await canvas.boundingBox()).height > normalCanvas.height + 35, 'Full screen must make the map canvas taller.');
  assert(await pane.getByRole('button',{name:'Player spawn',exact:true}).isVisible());
  await pane.getByRole('button',{name:'Exit full screen'}).click();
  await page.waitForFunction(() => document.fullscreenElement === null
    && document.querySelector('#asset-panel-maps .studio-viewport')?.dataset.viewportDisplay === 'inline');

  // Root input route: selecting a map and WAD together must enable the same
  // texture resolution without using a URL or separately loading the WAD.
  if (process.env.BSP_TEST_SHARED_PICKER === '1') {
    await page.locator('.asset-drop input[type=file]').setInputFiles([sample, mapWad()]);
    await mapPanel.getByRole('heading', { name:sample.name }).waitFor();
    await mapPanel.locator('.bsp-textures').filter({ hasText:/204 triangles.*1 embedded.*1 from WAD/s }).waitFor();
  }

  if (process.env.HLDS_STUDIO_BSP_FIXTURE) {
    const clear = mapPanel.getByRole('button', { name:'Clear map WADs' });
    if (await clear.isVisible()) await clear.click();
    await mapPanel.getByLabel('Map files',{exact:true}).setInputFiles(process.env.HLDS_STUDIO_BSP_FIXTURE);
    await mapPanel.getByRole('heading',{name:basename(process.env.HLDS_STUDIO_BSP_FIXTURE),exact:true}).waitFor();
    // Clearing the previous map's WADs may redraw its placeholder before
    // the real file finishes reading. Wait for the newly selected map.
    await page.waitForFunction(() => {
      const row=document.querySelector('#asset-panel-maps .bsp-textures');
      const count=row?.textContent?.match(/^[\s\d,.]+(?= triangles)/)?.[0];
      return Number(count?.replace(/\D/g,''))>1000;
    });
    const missingStatus = mapPanel.getByText(/Checkerboard marks unavailable textures/);
    await missingStatus.waitFor();
    const goToSpawn=pane.getByRole('button',{name:'Player spawn',exact:true});
    if(await goToSpawn.isEnabled()) await goToSpawn.click();
    const real = await takeShot(canvas);
    assert(real.geometry > 100, 'Compiled map should draw visible geometry without its original WADs.');
    // The pinned map refers to original game WADs that are not redistributed.
    // Use our own tile under one of the actually missing texture names.
    const missingName=(await missingStatus.innerText()).match(/textures: ([^,.]+)[,.]/)?.[1]?.trim();
    if (missingName && !missingName.includes(' ') && Buffer.byteLength(missingName) <= 15) {
      await mapPanel.locator('input[accept=".wad"]').setInputFiles(mapWad(missingName,'bsp-test-supplied.wad'));
      await mapPanel.getByText(/ · [1-9]\d* from WAD/).waitFor();
    }
  }
  if (process.env.STOCK_DUST2_BSP && process.env.STOCK_DUST2_WADS) {
    await mapPanel.getByRole('button',{name:'Clear map WADs'}).click();
    await mapPanel.getByLabel('Map files',{exact:true}).setInputFiles(process.env.STOCK_DUST2_BSP);
    await mapPanel.getByRole('heading',{name:'de_dust2.bsp',exact:true}).waitFor();
    await wadWarning.getByText('halflife.wad',{exact:true}).waitFor();
    await mapPanel.locator('input[accept=".wad"]').setInputFiles(process.env.STOCK_DUST2_WADS.split(':'));
    await mapPanel.getByText(/ · [1-9]\d* from WAD$/).waitFor();
    await wadWarning.waitFor({state:'hidden'});
    await pane.getByRole('button',{name:'Player spawn',exact:true}).click();
    const crew=(await takeShot(canvas)).png;
    await mapSettings.click();
    await appearance.getByRole('checkbox',{name:'Smooth textures'}).uncheck();
    assert(!(await takeShot(canvas)).png.equals(crew),'Nearest texture filtering changes stock Dust2 pixels.');
    await mapSettings.click();
  }
  assert.deepEqual(errors, [], 'No uncaught errors in the map flow.');
  assert.deepEqual(fileRequests, [], 'Local BSP and WAD files are never sent or fetched as HTTP URLs.');

  const phone = await browser.newPage({ viewport:{ width:390, height:844 }, hasTouch:true, isMobile:true });
  await phone.goto(url);
  await phone.getByRole('tab', { name:/^Maps/ }).tap();
  await phone.getByRole('button', { name:'Try a layout sample' }).tap();
  await phone.locator('[data-map-ready=true]').waitFor();
  await phone.getByRole('combobox',{name:'Map render mode',exact:true}).selectOption('wireframe');
  assert.equal(await phone.locator('[data-map-ready=true]').getAttribute('data-map-mode'),'wireframe');
  assert(await phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 2));
  const previous = await coords(phone);
  const joystick = phone.getByRole('group', { name:'Movement joystick', exact:true });
  await joystick.scrollIntoViewIfNeeded();
  const pad = await joystick.boundingBox();
  assert(pad,'Wireframe Fly still exposes the movement joystick.');
  const touch = await phone.context().newCDPSession(phone);
  const point = { id:1,x:pad.x+pad.width/2,y:pad.y+pad.height*.18 };
  await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]});
  try {
    await phone.waitForFunction(before => {
      const current = document.querySelector('.bsp-coordinates')?.innerText.trim();
      return current && current !== before;
    },previous.trim());
  } finally {
    await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    await touch.detach();
  }
  assert.notEqual(await coords(phone), previous);
  const mobileCanvas = await phone.getByLabel('Interactive GoldSrc map').boundingBox();
  assert(mobileCanvas && mobileCanvas.width <= 390 && mobileCanvas.height >= 256);
  console.log('BSP 3D smoke passed: textures, solid, wireframe, keyboard, mouse, touch, WAD, spawn and 2D outline.');
} finally {
  await browser.close();
}
