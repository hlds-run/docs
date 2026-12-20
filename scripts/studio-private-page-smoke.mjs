import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const url=process.env.MODEL_VIEWER_URL;
assert(url,'Specify MODEL_VIEWER_URL for the built Asset Studio');
const studio=new URL(url);
const tools=new URL('../',studio);
const dictionary=new URL('../pawn-dictionary/',studio);
const widget='https://heydeacon.com/widget/v1/loader.js';

const browser=await chromium.launch({
  executablePath:process.env.MODEL_VIEWER_CHROMIUM || undefined,
  args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']
});
try {
  const page=await browser.newPage({serviceWorkers:'block'});
  const attempted=[];
  await page.route('**/*',route=>{
    const location=new URL(route.request().url());
    if(location.origin===studio.origin)return route.continue();
    if(location.href===widget)attempted.push(location.href);
    // Test only local first-party documents. Never call the widget or any
    // other third-party service, and don't submit any local file fixtures.
    return route.abort();
  });
  async function visit(target){
    const response=await page.goto(target.href,{waitUntil:'load'});
    assert.equal(response?.status(),200);
    return response.text();
  }
  assert.ok(!(await visit(studio)).includes(widget),'widget absent from Studio HTML');
  await page.getByRole('tab',{name:/^Models/}).waitFor();
  assert.equal(attempted.length,0,'Studio entry did not request the widget');
  assert.ok(!(await visit(dictionary)).includes(widget),'existing Dictionary exclusion remains');
  assert.ok((await visit(tools)).includes(widget),'the widget remains on the Tools landing page');
  assert.equal(attempted.length,1,'ordinary page still tries its declared widget');
  const previous=await page.evaluate(()=>{
    window.__assetStudioOldDocument=true;
    return performance.timeOrigin;
  });
  attempted.length=0;
  const link=page.getByRole('link',{name:/GoldSrc Asset Studio/}).first();
  assert.equal(await link.getAttribute('data-astro-reload'),'');
  await Promise.all([page.waitForNavigation({url:studio.href,waitUntil:'load'}),link.click()]);
  await page.getByRole('tab',{name:/^Models/}).waitFor();
  assert.equal(await page.evaluate(()=>window.__assetStudioOldDocument),undefined,'old script realm cannot survive the navigation');
  assert.notEqual(await page.evaluate(()=>performance.timeOrigin),previous);
  assert.equal(attempted.length,0,'Tools → Studio requested no widget');
  assert.equal(await page.locator(`script[src="${widget}"]`).count(),0);
  console.log('Asset Studio: built widget exclusion and fresh document from Tools; third-party requests blocked.');
}finally{await browser.close();}
