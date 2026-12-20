import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {chromium} from 'playwright'
import {join} from 'node:path'
assert(process.env.STUDIO_STOCK_BSP_DIR,'Point STUDIO_STOCK_BSP_DIR at the approved stock BSP directory')
assert(process.env.STUDIO_STOCK_DOOR_WAV_DIR,'Point STUDIO_STOCK_DOOR_WAV_DIR at the approved stock door WAV directory')
assert(process.env.MODEL_VIEWER_URL,'Point MODEL_VIEWER_URL at Asset Studio')
const device={viewport:{width:390,height:844},hasTouch:true,isMobile:true}
const browser=await chromium.launch({executablePath:process.env.MODEL_VIEWER_CHROMIUM,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const stock=readFileSync(join(process.env.STUDIO_STOCK_BSP_DIR,'cs_assault.bsp'));
const ent=stock.subarray(stock.readInt32LE(4),stock.readInt32LE(4)+stock.readInt32LE(8)).toString().replace(/\0.*$/s,'');
const patched=Buffer.from(ent.replace(/\{[^{}]*"classname" "info_player_(?:start|deathmatch)"[^{}]*\}/g,'')+'\n{"classname" "info_player_start" "origin" "650 2208 56" "angle" "0"}\n\0');
const bytes=Buffer.concat([stock,patched]);bytes.writeInt32LE(stock.length,4);bytes.writeInt32LE(patched.length,8);
const paths=['doormove2','doormove9','doorstop4'];
const wavs = Object.fromEntries(paths.map(n=>['sound/doors/'+n+'.wav',readFileSync(join(process.env.STUDIO_STOCK_DOOR_WAV_DIR,n+'.wav'))]));
const files=Object.fromEntries(Object.entries(wavs).map(([k,b])=>[k,{bytes:b.length}]));
const expectedStartOrder=['doormove9','doorstop4','doormove9','doorstop4'].map(n=>wavs['sound/doors/'+n+'.wav'].length);
try {
  for(const mobile of [false,true]){
    const page=await browser.newPage(mobile?device:{viewport:{width:1000,height:840}});
    const errors=[], requested=[];
    page.on('pageerror',err=>errors.push(err.message));
    await page.route(/raw\.githubusercontent\.com/,route=>route.fulfill({status:404}));
    await page.route('**/stock-assets/v1/**',async route=>{
      const key=new URL(route.request().url()).pathname.split('/stock-assets/v1/')[1];
      if(key==='manifest.json')return route.fulfill({json:{version:1,maps:{},files}});
      if(key in wavs){requested.push(key);return route.fulfill({body:wavs[key]});}
      return route.fulfill({status:404});
    });
    await page.addInitScript(()=>{
      window.doorPlayed=[];
      const decode=AudioContext.prototype.decodeAudioData,start=AudioBufferSourceNode.prototype.start;
      const labels=new WeakMap();
      AudioContext.prototype.decodeAudioData=function(bytes,...rest){
        const size=bytes.byteLength;
        return decode.call(this,bytes,...rest).then(buffer=>{labels.set(buffer,size);return buffer;});
      };
      AudioBufferSourceNode.prototype.start=function(...args){
        window.doorPlayed.push({size:labels.get(this.buffer),loop:this.loop});
        return start.call(this,...args);
      };
    });
    await page.goto(process.env.MODEL_VIEWER_URL);
    await page.getByRole('tab',{name:/^Maps/}).click();
    await page.locator('#asset-panel-maps').getByLabel('Map files',{exact:true}).first().setInputFiles({name:'cs_assault.bsp',mimeType:'application/octet-stream',buffer:bytes});
    await page.locator('[data-map-ready="true"]').waitFor({timeout:15000});
    assert.deepEqual(requested,[],'No audio before the Walk gesture');
    const view=page.getByLabel('Interactive GoldSrc map');
    const walk=page.getByRole('button',{name:'Walk',exact:true});
    await (mobile?walk.tap():walk.click());
    await page.waitForFunction(()=>Number(document.querySelector('.bsp-coordinates')?.textContent?.match(/X (-?\d+)/)?.[1])===650);
    await page.waitForFunction(()=>document.querySelector('[data-map-navigation="walk"]')!==null);
    const shot=await view.screenshot();
    if(mobile) assert.equal(await page.getByRole('button',{name:'Use door or button'}).count(),0,'No Use control on vanilla Assault');
    else {await view.focus();await page.keyboard.press('KeyE');}
    await page.waitForTimeout(500);
    assert.deepEqual(await page.evaluate(()=>window.doorPlayed),[],'No door audio triggered while standing or pressing E');
    async function walkUntil(predicate) {
      if(!mobile){
        await view.focus();await page.keyboard.down('KeyW');
        try {await page.waitForFunction(predicate,null,{timeout:5000});}
        finally {await page.keyboard.up('KeyW');}
      } else {
        const stick=page.getByRole('group',{name:'Movement joystick',exact:true});
        await stick.scrollIntoViewIfNeeded();
        const b=await stick.boundingBox();
        assert(b);
        const touch=await page.context().newCDPSession(page);
        await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{id:1,x:b.x+b.width/2,y:b.y+b.height*.19}]});
        try {await page.waitForFunction(predicate,null,{timeout:5000});}
        finally {await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});}
      }
    }
    await walkUntil(()=>window.doorPlayed.length>=1);
    await page.waitForFunction(()=>window.doorPlayed.length>=2,null,{timeout:12000});
    assert(!(await view.screenshot()).equals(shot),'door pose must be visibly different');
    await page.waitForFunction(()=>window.doorPlayed.length>=4,null,{timeout:15000});
    const played=await page.evaluate(()=>window.doorPlayed);
    assert.deepEqual(played,expectedStartOrder.map(size=>({size,loop:false})));
    assert.deepEqual([...requested].sort(),Object.keys(wavs).sort(),'preloads only authored door samples, once');
    await page.getByRole('button',{name:'Map viewport settings',exact:true}).click();
    await page.getByRole('checkbox',{name:'Door sounds in Walk',exact:true}).uncheck();
    await page.getByRole('button',{name:'Map viewport settings',exact:true}).click();
    await page.getByRole('button',{name:'Restart walk'}).click();
    await walkUntil(()=>Number(document.querySelector('.bsp-coordinates')?.textContent?.match(/X (-?\d+)/)?.[1])>=679);
    await page.waitForTimeout(1400);
    assert.equal(await page.evaluate(()=>window.doorPlayed.length),4,'Mute prevents later playback');
    assert.deepEqual(errors,[]);
    console.log('PASS',mobile?'Android-size joystick':'desktop hull touch (not E)','Assault stock motion and stop cues on open/close; mute');
    await page.close();
  }
} finally { await browser.close(); }
