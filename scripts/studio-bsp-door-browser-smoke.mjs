import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {chromium} from 'playwright'
assert(process.env.STUDIO_STOCK_BSP_DIR,'Point STUDIO_STOCK_BSP_DIR at the approved stock BSP directory');
assert(process.env.MODEL_VIEWER_URL,'Point MODEL_VIEWER_URL at the built Asset Studio page');
const device={viewport:{width:390,height:844},hasTouch:true,isMobile:true}
const browser=await chromium.launch({executablePath:process.env.MODEL_VIEWER_CHROMIUM,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const stock=readFileSync(join(process.env.STUDIO_STOCK_BSP_DIR,'de_nuke.bsp'))
const ent=stock.subarray(stock.readInt32LE(4),stock.readInt32LE(4)+stock.readInt32LE(8)).toString().replace(/\0.*$/s,'');
const patched=Buffer.from(ent.replace(/\{[^{}]*"classname" "info_player_(?:start|deathmatch)"[^{}]*\}/g,'')+'\n{"classname" "info_player_start" "origin" "275 -1272 -362" "angle" "0"}\n\0');
const bytes=Buffer.concat([stock,patched]);bytes.writeInt32LE(stock.length,4);bytes.writeInt32LE(patched.length,8);
const source=process.env.MODEL_VIEWER_URL;
try {
  for(const mobile of [false,true]){
    const page=await browser.newPage(mobile?device:{viewport:{width:1000,height:840}});
    const errors=[];
    page.on('pageerror',err=>errors.push(err.message));
    await page.route(/raw\.githubusercontent\.com/,route=>route.fulfill({status:404}));
    await page.goto(source);
    await page.getByRole('tab',{name:/^Maps/}).click();
    await page.locator('#asset-panel-maps input[accept=".bsp"]').first().setInputFiles({name:'nuke-door-proof.bsp',mimeType:'application/octet-stream',buffer:bytes});
    const surface=page.locator('[data-map-ready="true"]');
    await surface.waitFor({timeout:60000});
    const view=page.getByLabel('Interactive GoldSrc map');
    await page.getByRole('button',{name:'Walk',exact:true}).click();
    await page.waitForFunction(()=>Number(document.querySelector('.bsp-coordinates')?.textContent?.match(/X (-?\d+)/)?.[1])===275);
    const shot=await view.screenshot();
    if(mobile){
      const use=page.getByRole('button',{name:'Use door or button'});await use.tap();
    }else{
      await view.focus();await page.keyboard.press('KeyE');
    }
    await page.waitForTimeout(1400);
    const moved=await view.screenshot();assert.ok(!moved.equals(shot),'door pose must be visibly different');
    const passedDoor=()=>page.waitForFunction(()=>Number(document.querySelector('.bsp-coordinates')?.textContent?.match(/X (-?\d+)/)?.[1])>325,null,{timeout:5000});
    if (mobile) {
      const joystick=page.getByRole('group',{name:'Movement joystick',exact:true});
      await joystick.scrollIntoViewIfNeeded();
      const bounds=await joystick.boundingBox();
      assert(bounds);
      const touch=await page.context().newCDPSession(page);
      const contact={id:1,x:bounds.x+bounds.width/2,y:bounds.y+bounds.height*.19};
      await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[contact]});
      try { await passedDoor(); }
      finally { await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]}); }
    } else {
      await view.focus();
      await page.keyboard.down('KeyW');
      try { await passedDoor(); }
      finally { await page.keyboard.up('KeyW'); }
    }
    assert.deepEqual(errors,[]);
    console.log('PASS',mobile?'Android-size Use and joystick':'desktop E and keyboard','walks through open stock rotary');
    await page.close();
  }
} finally { await browser.close(); }
