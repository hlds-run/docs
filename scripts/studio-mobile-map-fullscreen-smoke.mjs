import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const url=process.env.MODEL_VIEWER_URL;
assert(url,'Set MODEL_VIEWER_URL to the running Asset Studio URL.');
const browser=await chromium.launch({
  executablePath:process.env.MODEL_VIEWER_CHROMIUM || undefined,
  args:['--use-angle=swiftshader','--enable-unsafe-swiftshader'],
});
try {
  for(const [width,height,denyNative] of [[390,844,false],[390,844,true],[844,390,true]]) {
    const page=await browser.newPage({viewport:{width,height},hasTouch:true,isMobile:true});
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    if(denyNative) await page.addInitScript(()=>{
      HTMLElement.prototype.requestFullscreen=()=>Promise.reject(new Error('Native fullscreen unavailable'));
    });
    await page.goto(url);
    await page.getByRole('tab',{name:/^Maps/}).click();
    await page.getByRole('button',{name:'Try a layout sample'}).click();
    const map=page.locator('#asset-panel-maps .studio-viewport');
    await map.locator('[data-map-ready="true"]').waitFor();
    await map.getByRole('button',{name:'Full screen',exact:true}).tap();
    const exit=map.getByRole('button',{name:'Exit full screen',exact:true});
    await exit.waitFor();
    if(denyNative) assert.equal(await map.getAttribute('data-viewport-display'),'expanded');
    const canvas=map.getByLabel('Interactive GoldSrc map',{exact:true});
    const coverage=await canvas.evaluate(e=>{
      const r=e.getBoundingClientRect();
      return {x:r.x,y:r.y,w:r.width,h:r.height,vw:innerWidth,vh:innerHeight};
    });
    assert.ok(Math.abs(coverage.x)<=1&&Math.abs(coverage.y)<=1&&Math.abs(coverage.w-coverage.vw)<=1&&Math.abs(coverage.h-coverage.vh)<=1,
      'Map canvas must fill the mobile viewport under the controls: '+JSON.stringify(coverage));
    assert.equal(await map.getByRole('button',{name:'Save map PNG',exact:true}).isVisible(),false);
    await map.getByRole('button',{name:'Walk',exact:true}).tap();
    await map.locator('[data-map-navigation="walk"]').waitFor();
    await map.getByRole('button',{name:'Fly',exact:true}).tap();
    await map.locator('[data-map-navigation="fly"]').waitFor();
    const gear=map.getByRole('button',{name:'Map viewport settings',exact:true});
    await gear.tap();
    await map.getByRole('region',{name:'Map viewport settings',exact:true}).waitFor();
    await gear.tap();
    await exit.tap();
    await map.getByRole('button',{name:'Full screen',exact:true}).waitFor();
    await map.getByRole('button',{name:'Save map PNG',exact:true}).waitFor();
    if(width===390 && denyNative) {
      await page.getByRole('tab',{name:'Orthographic outline',exact:true}).tap();
      const outline=page.getByRole('img',{name:/Map wire outline/});
      await outline.scrollIntoViewIfNeeded();
      const box=await outline.boundingBox();
      const y=box.y+Math.min(90,box.height/2),x=box.x+box.width/2;
      const before=await outline.evaluate(el=>el.toDataURL());
      const cdp=await page.context().newCDPSession(page);
      const points=(d)=>[{x:x-d,y,id:1},{x:x+d,y,id:2}];
      await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:points(25)});
      await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:points(65)});
      await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      await page.waitForFunction(old=>document.querySelector('canvas[role="img"]')?.toDataURL()!==old,before);
    }
    assert.deepEqual(errors,[]);
    await page.close();
    console.log(`PASS mobile map ${width}×${height}: entire screen under touch-ready controls`);
  }
} finally { await browser.close(); }
