import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import sharp from 'sharp';
const url=process.env.MODEL_VIEWER_URL;
assert(url,'Set MODEL_VIEWER_URL for the built Asset Studio.');
const browser=await chromium.launch({executablePath:process.env.MODEL_VIEWER_CHROMIUM || undefined,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const page=await browser.newPage({viewport:{width:1370,height:840}});
const errors=[];
page.on('pageerror',error=>errors.push(error.message));
async function capture(canvas) {
  return sharp(await canvas.screenshot({animations:'disabled'})).removeAlpha().raw().toBuffer();
}
function changed(a,b) {
  assert.equal(a.length,b.length);
  let count=0;
  for(let i=0;i<a.length;i+=3)if(Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2])>9)count++;
  return count;
}
try {
  await page.goto(url);
  await page.getByRole('tab',{name:/^Maps/}).click();
  await page.getByText('Map examples',{exact:true}).click();
  await page.getByRole('button',{name:/^Water Lab/}).click();
  const map=page.getByRole('region',{name:'Map 3D viewport'});
  const canvas=map.locator('canvas').first();
  await canvas.waitFor();
  await page.getByText(/triangles/).first().waitFor();
  const first=await capture(canvas);
  await page.waitForTimeout(650);
  const second=await capture(canvas);
  assert.ok(changed(first,second)>30,'visible water pixels must animate while the camera is stationary');
  await map.getByRole('button',{name:'Wireframe',exact:true}).click();
  await page.waitForTimeout(150);
  const wireFirst=await capture(canvas);
  await page.waitForTimeout(650);
  assert.equal(changed(wireFirst,await capture(canvas)),0,'water animation must not change wireframe');
  assert.deepEqual(errors,[]);
  console.log('PASS stationary water animation in Water Lab and unchanged wireframe.');
} finally { await browser.close(); }
