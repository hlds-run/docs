import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const browser=await chromium.launch({executablePath:process.env.MODEL_VIEWER_CHROMIUM,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const url=process.env.MODEL_VIEWER_URL;
assert(url,"Set MODEL_VIEWER_URL to the running Asset Studio URL.");
try {
  for (const reducedMotion of ['no-preference','reduce']) {
    const page=await browser.newPage({viewport:{width:1200,height:840},reducedMotion});
    await page.addInitScript(()=>{
      const raf=window.requestAnimationFrame.bind(window);
      window.fallFrames=[];
      const gl=WebGL2RenderingContext.prototype, names=new WeakMap();
      const find=gl.getUniformLocation, write=gl.uniformMatrix4fv;
      gl.getUniformLocation=function(program,name){
        const location=find.call(this,program,name);
        if(location)names.set(location,name);
        return location;
      };
      gl.uniformMatrix4fv=function(location,transpose,value,...rest){
        if(window.fallRecord&&names.get(location)==='modelViewMatrix'){
          const map=document.querySelector('[data-map-navigation="walk"]');
          const z=Number(map?.querySelector('.bsp-coordinates')?.textContent?.match(/Z (-?\d+)/)?.[1]);
          if(Number.isFinite(z)&&z===window.fallBaselineZ&&this.canvas===map?.querySelector('canvas')&&window.fallFrames.length<4096&&[0,4,8].every(i=>Math.abs(Math.hypot(value[i],value[i+1],value[i+2])-1)<.001))
            window.fallFrames.push(Math.abs(value[4]));
        }
        return write.call(this,location,transpose,value,...rest);
      };
    });
    try {
      await page.goto(url);
      await page.getByRole('tab',{name:/^Maps/}).click();
      await page.getByText('Map examples',{exact:true}).click();
      await page.getByRole('button',{name:/^Workshop Yard/}).click();
      const map=page.getByRole('region',{name:'Map 3D viewport',exact:true});
      await map.locator('[data-map-ready="true"]').waitFor();
      await map.getByRole('button',{name:'Walk',exact:true}).click();
      await map.locator('[data-map-navigation="walk"]').waitFor();
      const canvas=map.getByLabel('Interactive GoldSrc map');
      await canvas.focus();
      const position=map.getByLabel('Camera position in GoldSrc units');
      const base=Number((await position.innerText()).match(/Z (-?\d+)/)?.[1]);
      assert(Number.isFinite(base));
      // Solid mode and an unchanged camera position isolate the landing roll.
      await page.evaluate(z=>{window.fallBaselineZ=z;window.fallRecord=true;},base);
      await map.getByRole('button',{name:'Solid',exact:true}).click();
      await page.waitForFunction(()=>window.fallFrames.length>=1);
      await canvas.focus();
      await page.keyboard.down('Space');
      await page.waitForFunction(z=>Number(document.querySelector('.bsp-coordinates')?.textContent?.match(/Z (-?\d+)/)?.[1])>=z+10,base);
      await page.keyboard.up("Space");
      await page.waitForFunction(z=>Number(document.querySelector('.bsp-coordinates')?.textContent?.match(/Z (-?\d+)/)?.[1])===z,base);
      await page.waitForTimeout(500);
      if(reducedMotion==='reduce') {
        await page.evaluate(()=>window.fallRecord=false);
        await map.getByRole('button',{name:'Textured',exact:true}).click();
        await page.waitForTimeout(100);
        await page.evaluate(()=>window.fallRecord=true);
        await map.getByRole('button',{name:'Solid',exact:true}).click();
        await page.waitForTimeout(100);
      }
      const samples=await page.evaluate(()=>window.fallFrames);
      assert(samples.length>=2,'Expected landing and baseline captures.');
      const max=Math.max(...samples);
      assert(samples.every(Number.isFinite));
      if(reducedMotion==='no-preference') assert(max>.02&&max<.14,'Landing roll should rotate camera, got '+max);
      else assert(max<.005,'Reduced motion should not tilt camera, got '+max);
      console.log('PASS landing view',reducedMotion,samples.length,'matrix updates',max);
    } finally { await page.close(); }
  }
} finally { await browser.close(); }
