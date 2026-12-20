import assert from 'node:assert/strict';
import {join} from 'node:path';
import {chromium} from 'playwright';
import sharp from 'sharp';
import {createStudioBspDemo} from '../src/lib/goldsrc-assets/studio-bsp.mjs';

const url=process.env.MODEL_VIEWER_URL;
assert(url,'Set MODEL_VIEWER_URL to the running Asset Studio URL.');
const executablePath=process.env.MODEL_VIEWER_CHROMIUM;
const browser=await chromium.launch({
  ...(executablePath ? {executablePath} : {}),
  args:['--use-angle=swiftshader','--enable-unsafe-swiftshader'],
});
function fixture() {
  const bsp=Buffer.from(createStudioBspDemo({embeddedTrim:true}));
  // Add a distinct brush submodel referencing six existing cuboid polygons.
  // Place its preview above the world so the test cannot pass from face colors.
  const table=Buffer.alloc(128);
  bsp.copy(table,0,bsp.readInt32LE(116),bsp.readInt32LE(116)+64);
  table.writeInt32LE(0,120);table.writeInt32LE(6,124);
  const oldEntities=bsp.toString('utf8',bsp.readInt32LE(4),bsp.readInt32LE(4)+bsp.readInt32LE(8)-1);
  const entities=Buffer.from(oldEntities+'\n{"classname" "func_bomb_target" "model" "*1" "origin" "20 25 40"}\n'+
    '{"classname" "info_bomb_target" "origin" "50 30 180"}\n'+
    '{"classname" "light" "origin" "0 0 240" "targetname" "test hover lamp"}\0');
  const at=(bsp.length+3)&~3;
  const output=Buffer.concat([bsp,Buffer.alloc(at-bsp.length),table,entities]);
  output.writeInt32LE(at,116);output.writeInt32LE(table.length,120);
  output.writeInt32LE(at+table.length,4);output.writeInt32LE(entities.length,8);
  return output;
}
try {
  const page=await browser.newPage({viewport:{width:1280,height:950}});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(url);
  await page.getByRole('tab',{name:/^Maps/}).click();
  const panel=page.getByRole('tabpanel',{name:/^Maps/});
  await panel.locator('input[accept=".bsp"]').setInputFiles({
    name:'bomb-zone-fixture.bsp',mimeType:'application/octet-stream',buffer:fixture(),
  });
  const canvas=panel.getByLabel('Interactive GoldSrc map');
  const status=panel.getByLabel('Bomb-site zones',{exact:true});
  await status.waitFor({state:'attached'});
  assert.equal(await status.getAttribute('data-bomb-zone-count'),'1','A point entity is not a brush zone.');
  assert.equal(await status.getAttribute('data-legacy-zone-count'),'1','The legacy spherical range is counted separately.');
  const settings=panel.getByRole('button',{name:'Map viewport settings',exact:true});
  async function pixels() {
    await canvas.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    return sharp(await canvas.screenshot()).removeAlpha().raw().toBuffer({resolveWithObject:true});
  }
  const enabled=await pixels();
  await settings.click();
  const zone=panel.getByRole('checkbox',{name:/Show bomb-site zones/});
  await zone.uncheck();
  await settings.click();
  assert.equal(await status.getAttribute('data-bomb-zones-visible'),'false');
  const disabled=await pixels();
  assert(!enabled.data.equals(disabled.data),'Turning the bomb-zone layer off changes drawn pixels.');
  const bounds=await canvas.boundingBox();
  assert(bounds);
  const {data,info}=disabled;
  const tooltip=panel.getByRole('tooltip');
  let found=false;
  for(let y=2;y<info.height-2&&!found;y+=3) for(let x=2;x<info.width-2&&!found;x+=3) {
    const i=3*(y*info.width+x);
    // Fallback light glyph has a bright warm-yellow core and rim.
    if (!(data[i]>=248 && Math.abs(data[i+1]-215)<6 && Math.abs(data[i+2]-106)<6)) continue;
    await page.mouse.move(bounds.x+x*bounds.width/info.width,bounds.y+y*bounds.height/info.height);
    found=(await tooltip.textContent({timeout:300}).catch(()=>''))?.includes('test hover lamp');
  }
  assert(found,'Hovering a rendered light glyph identifies its class and targetname.');
  await page.mouse.move(bounds.x+1,bounds.y+1);
  await tooltip.waitFor({state:'hidden'});
  assert.deepEqual(errors,[]);
  console.log('Brush bomb-site overlay and marker hover passed.');
  // Optional licensed stock BSPs. Loading in the browser exercises the
  // renderer's parseBsp format, not the independent parseStudioBsp inspector.
  const stockDir=process.env.GOLDSRC_STOCK_BSP_DIR;
  if (stockDir) for (const map of ['de_train','de_dust2']) {
    await panel.locator('input[accept=".bsp"]').setInputFiles(join(stockDir,map+'.bsp'));
    await panel.getByRole('heading',{name:map+'.bsp',exact:true}).waitFor();
    await status.waitFor({state:'attached'});
    assert.equal(await status.getAttribute('data-bomb-zone-count'),'2');
    const before=await pixels();
    await settings.click();
    await zone.setChecked(!(await zone.isChecked()));
    await settings.click();
    assert(!(await pixels()).data.equals(before.data),map+' toggle must change WebGL pixels.');
    console.log('Stock '+map+': two exact brush outlines rendered.');
  }
  assert.deepEqual(errors,[]);
} finally { await browser.close(); }
