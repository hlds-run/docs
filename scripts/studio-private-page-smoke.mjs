import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const url=process.env.MODEL_VIEWER_URL;
assert(url,'Specify MODEL_VIEWER_URL for the built Asset Studio');
const studio=new URL(url);
const tools=new URL('../',studio);
const dictionary=new URL('../pawn-dictionary/',studio);
const widget='https://heydeacon.com/widget/v1/loader.js';
const vendorHosts=new Set(['heydeacon.com','mc.yandex.ru','www.googletagmanager.com','giscus.app']);

const browser=await chromium.launch({
  executablePath:process.env.MODEL_VIEWER_CHROMIUM || undefined,
  args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']
});
try {
  const page=await browser.newPage({serviceWorkers:'block'});
  const attempted=[];
  const stock=[];
  const vendorRequests=()=>attempted.map(item=>item.href);
  function assertStudio(html) {
    assert.ok(!html.includes(widget),'widget absent from Studio HTML');
    assert.ok(!html.includes('giscus.app'),'Giscus bootstrap absent from Studio HTML');
    assert.ok(!html.includes('/docs-analytics.mjs'),'analytics loader absent from Studio HTML');
    assert.ok(!html.includes('googletagmanager.com') && !html.includes('mc.yandex.ru'),'vendor tags absent from Studio HTML');
  }
  await page.route('**/*',route=>{
    const location=new URL(route.request().url());
    if(location.origin===studio.origin)return route.continue();
    const request=route.request();
    const method=request.method();
    const type=request.resourceType();
    if(vendorHosts.has(location.hostname))attempted.push({href:location.href,method,type});
    if(location.hostname==='raw.githubusercontent.com' && location.pathname.startsWith('/hlds-run/goldsrc-builds/web-assets-v1/stock-assets/')){
      assert.equal(method,'GET');
      stock.push({path:location.pathname,type});
    }
    // Test only local first-party documents. Never call the widget or any
    // other third-party service, and don't submit any local file fixtures.
    return route.abort();
  });
  async function visit(target){
    const response=await page.goto(target.href,{waitUntil:'load'});
    assert.equal(response?.status(),200);
    return response.text();
  }
  assertStudio(await visit(studio));
  await page.getByRole('tab',{name:/^Models/}).waitFor();
  await page.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));
  assert.equal(await page.locator('#discussion').count(),0);
  assert.deepEqual(vendorRequests(),[],'Studio entry did not request vendor scripts');
  const forceComment=new URL(studio);
  forceComment.searchParams.set('giscus','1');
  assertStudio(await visit(forceComment));
  assert.equal(await page.locator('#discussion').count(),0);
  assert.deepEqual(vendorRequests(),[],'Studio query did not enable the vendor');
  assert.ok(!(await visit(dictionary)).includes(widget),'existing Dictionary exclusion remains');
  const toolsHtml=await visit(tools);
  assert.ok(toolsHtml.includes(widget),'the widget remains on the Tools landing page');
  assert.ok(toolsHtml.includes('/docs-analytics.mjs'),'analytics loader remains on the Tools landing page');
  assert.ok(attempted.some(item=>item.href===widget && item.method==='GET' && item.type==='script'),'ordinary page still tries its declared widget');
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
  assert.deepEqual(vendorRequests(),[],'Tools → Studio requested no vendor scripts');
  assert.equal(await page.locator(`script[src="${widget}"]`).count(),0);
  console.log('Asset Studio: built vendor exclusion and fresh document from Tools; all third-party requests blocked. Approved stock GETs observed:',stock);
}finally{await browser.close();}
