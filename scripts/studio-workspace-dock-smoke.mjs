import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { createStudioDemo } from '../src/lib/model-viewer/studio-demo.mjs';
import { REGAMEDLL_FGD_URL } from '../src/lib/goldsrc-assets/studio-fgd.mjs';
const url = process.env.MODEL_VIEWER_URL;
assert(url,'Specify MODEL_VIEWER_URL for the built Asset Studio.');
const executablePath=process.env.MODEL_VIEWER_CHROMIUM;
const fixture = process.env.REGAMEDLL_FGD_LOCAL;
const fgd = fixture ? await readFile(fixture,'utf8') : '@PointClass iconsprite("sprites/CS/info_player_start.spr") = info_player_start : "Player start" [spawnflags(flags) = [1 : "Example" : 0]]';
const browser=await chromium.launch({
  ...(executablePath ? { executablePath } : {}),
  args:['--use-angle=swiftshader','--enable-unsafe-swiftshader'],
});
try {
  const page=await browser.newPage({viewport:{width:1440,height:940}});
  const errors=[];
  page.on('pageerror',reason=>errors.push(reason.message));
  let fetchCount=0;
  await page.route(REGAMEDLL_FGD_URL,async route=>{
    fetchCount++;
    assert.equal(route.request().method(),'GET');
    assert.equal(route.request().postData(),null);
    assert(!route.request().headers().referer && !route.request().headers().cookie);
    await route.fulfill({contentType:'text/plain',headers:{'access-control-allow-origin':'*'},body:fgd});
  });
  await page.goto(url);
  const formats=page.getByRole('tablist',{name:'Asset formats'});
  assert.equal(await formats.getAttribute('aria-orientation'),'horizontal');
  const drawerButton=page.getByRole('button',{name:'Content Drawer',exact:true});
  await drawerButton.click();
  const drawer=page.getByRole('region',{name:'Local Content Browser'});
  await drawer.getByText(/Nothing is uploaded/).waitFor();
  await page.keyboard.press('Escape');
  assert.equal(await drawerButton.getAttribute('aria-expanded'),'false');
  await page.locator('.asset-drop input[type=file]').setInputFiles({
    name:'drawer-robot.mdl',mimeType:'application/octet-stream',buffer:Buffer.from(createStudioDemo())
  });
  const model=page.getByRole('tabpanel',{name:/^Models/});
  await model.getByRole('tab',{name:/drawer-robot[.]mdl/}).waitFor();
  await drawerButton.click();
  await drawer.getByRole('searchbox').fill('other');
  await drawer.getByText('No local assets match this search.').waitFor();
  await drawer.getByRole('searchbox').fill('drawer-robot');
  await drawer.getByRole('button',{name:/drawer-robot[.]mdl/}).click();
  assert.equal(await drawerButton.getAttribute('aria-expanded'),'false');
  await formats.getByRole('tab',{name:/^Maps/}).click();
  await page.getByRole('button',{name:'Try a layout sample'}).click();
  const map=page.getByRole('tabpanel',{name:/^Maps/});
  const viewport=map.getByRole('region',{name:'Map 3D viewport',exact:true});
  await viewport.locator('[data-map-ready="true"]').waitFor();
  const dock=map.getByRole('complementary',{name:'Map inspector'});
  const viewBox=await viewport.boundingBox(),dockBox=await dock.boundingBox();
  assert(viewBox&&dockBox&&viewBox.x<dockBox.x&&viewBox.width>dockBox.width,'Wide map workspace has a large scene and a right dock.');
  await map.getByRole('separator',{name:'Resize map inspector',exact:true}).waitFor();
  await map.getByText('Entity definitions (FGD)',{exact:true}).click();
  await map.getByRole('link',{name:'ReGameDLL definitions',exact:true}).waitFor();
  assert.equal(fetchCount,1);
  await map.locator('input[accept=".fgd"]').setInputFiles({
    name:'test-override.fgd',mimeType:'text/plain',
    buffer:Buffer.from('@PointClass = info_player_start : "Custom spawn label" []')
  });
  await map.getByRole('searchbox',{name:'Class filter'}).fill('Custom spawn label');
  await map.getByRole('button',{name:/info_player_start/}).click();
  await map.getByRole('button',{name:'Show in 3D'}).waitFor();
  await viewport.getByLabel('Interactive GoldSrc map').click({button:'right'});
  await page.getByRole('menuitemcheckbox',{name:'Show entity icons',exact:true}).press('Enter');
  await viewport.getByLabel('Interactive GoldSrc map').press('Shift+F10');
  assert.equal(await page.getByRole('menuitemcheckbox',{name:'Show entity icons',exact:true}).getAttribute('aria-checked'),'false');
  await page.keyboard.press('Escape');
  await page.setViewportSize({width:390,height:850});
  await map.getByRole('tablist',{name:'Map inspector panes'}).waitFor();
  await map.getByRole('tab',{name:'Details',exact:true}).click();
  await map.getByRole('button',{name:'Show in 3D'}).waitFor();
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'Mobile drawers and inspectors must not cause horizontal overflow.');
  assert.deepEqual(errors,[]);
  console.log('Content Drawer, real tabs, desktop/mobile map docks, FGD auto loading, override and icon toggle passed.');
} finally { await browser.close(); }
