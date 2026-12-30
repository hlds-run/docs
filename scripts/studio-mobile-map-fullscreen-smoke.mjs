import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const url=process.env.MODEL_VIEWER_URL;
assert(url,'Set MODEL_VIEWER_URL to the running Asset Studio URL.');
const browser=await chromium.launch({
  executablePath:process.env.MODEL_VIEWER_CHROMIUM || undefined,
  args:['--use-angle=swiftshader','--enable-unsafe-swiftshader'],
});
try {
  for(const [width,height,denyNative,touch] of [[390,844,false,true],[390,844,true,true],[568,320,true,true],[844,390,true,true],[1280,800,true,false]]) {
    const page=await browser.newPage({viewport:{width,height},hasTouch:touch,isMobile:touch});
    const press=locator=>touch?locator.tap():locator.click();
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
    const canvas=map.getByLabel('Interactive GoldSrc map',{exact:true});
    const gear=map.getByRole('button',{name:'Map viewport settings',exact:true});
    const settings=page.getByRole('region',{name:'Map viewport settings',exact:true});
    const contains=(a,b)=>a.x<=b.x+1&&a.y<=b.y+1&&a.x+a.width>=b.x+b.width-1&&a.y+a.height>=b.y+b.height-1;
    const disjoint=(a,b)=>a.x+a.width<=b.x || b.x+b.width<=a.x || a.y+a.height<=b.y || b.y+b.height<=a.y;
    async function checkGear() {
      const area=await canvas.boundingBox(),control=await gear.boundingBox();
      assert(contains(area,control),'The gear must be inside the actual canvas in every display mode.');
      assert(control.width>=44&&control.height>=44,'The gear must be an accessible touch target.');
      if(touch){
        const stick=map.getByRole('group',{name:'Movement joystick'});
        const action=map.getByRole('button',{name:'Fly down',exact:true});
        assert(disjoint(control,await stick.boundingBox())&&disjoint(control,await action.boundingBox()),'Gear must not overlap thumb controls.');
      }
      await press(gear);
      await settings.waitFor();
      const bounds=await settings.boundingBox();
      const docked=await settings.evaluate(e=>e.classList.contains('studio-dock-pop-body--docked'));
      if(docked)assert(disjoint(await canvas.boundingBox(),bounds),'Docked desktop settings must not cover the canvas.');
      else assert(contains(await canvas.boundingBox(),bounds),'Settings panel must stay inside the canvas. '+JSON.stringify({area:await canvas.boundingBox(),bounds}));
      const view=page.viewportSize();
      const visibleBounds=docked?await settings.locator('..').boundingBox():bounds;
      assert(visibleBounds.x>=0&&visibleBounds.y>=0&&visibleBounds.x+visibleBounds.width<=view.width+1&&visibleBounds.y+visibleBounds.height<=view.height+1,
        'Settings panel must stay in the visible browser viewport.');
      const after=await canvas.boundingBox();
      // Clicking an inline control may scroll the page on short screens;
      // compare scene dimensions, not a document scroll offset.
      assert.deepEqual([after.width,after.height],[area.width,area.height],'Opening settings must not resize the canvas.');
      const speed=settings.getByRole('slider',{name:'Fly speed',exact:true});
      await speed.scrollIntoViewIfNeeded();
      assert(await settings.evaluate(e=>e.scrollTop>0||e.parentElement.scrollTop>0),'Settings scroll internally to Navigation on a small surface.');
      await press(settings.getByRole('button',{name:'Reset fly speed',exact:true}));
      await press(gear);
      await settings.waitFor({state:'hidden'});
    }
    await canvas.scrollIntoViewIfNeeded();
    await checkGear();
    await press(map.getByRole('button',{name:'Full screen',exact:true}));
    const exit=map.getByRole('button',{name:'Exit full screen',exact:true});
    await exit.waitFor();
    if(denyNative) assert.equal(await map.getAttribute('data-viewport-display'),'expanded');
    const coverage=await canvas.evaluate(e=>{
      const r=e.getBoundingClientRect();
      return {x:r.x,y:r.y,w:r.width,h:r.height,vw:innerWidth,vh:innerHeight};
    });
    if(touch) assert.ok(Math.abs(coverage.x)<=1&&Math.abs(coverage.y)<=1&&Math.abs(coverage.w-coverage.vw)<=1&&Math.abs(coverage.h-coverage.vh)<=1,
      'Map canvas must fill the mobile viewport under the controls: '+JSON.stringify(coverage));
    assert.equal(await map.getByRole('button',{name:'Save map PNG',exact:true}).isVisible(),!touch);
    assert.equal(await map.locator('.studio-viewport__footer').count(),0,'Fullscreen must not allocate a footer.');
    await press(map.getByRole('button',{name:'Walk',exact:true}));
    await map.locator('[data-map-navigation="walk"]').waitFor();
    await press(map.getByRole('button',{name:'Fly',exact:true}));
    await map.locator('[data-map-navigation="fly"]').waitFor();
    await checkGear();
    if(!touch){
      await canvas.click({button:'right',position:{x:200,y:120}});
      const menu=map.getByRole('menu',{name:'Map 3D viewport settings',exact:true});
      await menu.waitFor();
      await page.keyboard.press('Escape');
      await menu.waitFor({state:'hidden'});
    }
    await press(exit);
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
    console.log(`PASS map ${width}×${height}: in-view settings and accessible controls`);
  }
} finally { await browser.close(); }
