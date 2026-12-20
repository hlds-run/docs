import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {chromium} from 'playwright'
import sharp from 'sharp'
const url=process.env.MODEL_VIEWER_URL
assert(url)
const browser=await chromium.launch({executablePath:process.env.MODEL_VIEWER_CHROMIUM || undefined,
  args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']})
try {
 for(const width of [1280,390]){
  const phone=width<500
  const page=await browser.newPage({viewport:{width,height:810},hasTouch:phone,isMobile:phone})
  const errors=[]
  page.on('pageerror',err=>errors.push(err.message))
  await page.route(/raw\.githubusercontent\.com/,route=>route.fulfill({status:404}))
  await page.goto(url)
  await page.getByRole('tab',{name:/^Maps/}).click()
  await page.getByRole('button',{name:'Try a layout sample'}).click()
  const map=page.getByRole('region',{name:'Map 3D viewport',exact:true})
  const surface=map.locator('[data-map-ready="true"]')
  await surface.waitFor()
  const canvas=map.getByLabel('Interactive GoldSrc map')
  if(phone)await map.getByRole('combobox',{name:'Map render mode',exact:true}).selectOption('solid')
  else await map.getByRole('button',{name:'Solid',exact:true}).click()
  const orbit=map.getByRole('button',{name:'Orthographic Orbit',exact:true})
  const png=map.getByRole('button',{name:'Save map PNG',exact:true})
  const gear=map.getByRole('button',{name:'Map viewport settings',exact:true})
  const save=async()=>{
   const waiting=page.waitForEvent('download')
   await png.click()
   const download=await waiting
   assert.equal(await download.failure(),null)
   return sharp(await readFile(await download.path())).raw().toBuffer({resolveWithObject:true})
  }
  await gear.click()
  const fov=map.getByRole('slider',{name:'Field of view',exact:true})
  assert.equal(await fov.inputValue(),'63')
  if(!phone){await fov.fill('45');await fov.blur()}
  await gear.click()
  const fly=await save()
  await orbit.click()
  await surface.and(map.locator('[data-map-navigation="orbit"]')).waitFor()
  const first=await save()
  assert.deepEqual(first.info,fly.info)
  assert.ok(!first.data.equals(fly.data),'Orbit changes projection and capture')
  assert.ok(first.data.some((value,j)=>j>1000&&value!==first.data[j-1000]),'Map PNG has scene data')
  await canvas.scrollIntoViewIfNeeded()
  const rect=await canvas.boundingBox()
  assert(rect)
  if(phone){
   const cdp=await page.context().newCDPSession(page)
   const {x,y,width:w,height:h}=rect
   const touch=[{id:1,x:x+w*.35,y:y+h*.53},{id:2,x:x+w*.58,y:y+h*.53}]
   await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:touch})
   await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{...touch[0],x:touch[0].x-22},{...touch[1],x:touch[1].x+22}]})
   await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
  }else{
   await page.mouse.move(rect.x+rect.width*.55,rect.y+rect.height*.5)
   await page.mouse.down()
   await page.mouse.move(rect.x+rect.width*.71,rect.y+rect.height*.62,{steps:6})
   await page.mouse.up()
  }
  const dragged=await save()
  assert.ok(!dragged.data.equals(first.data),'Drag or pinch changes the captured frame')
  await gear.click()
  assert.equal(await fov.count(),0,'Orthographic mode uses zoom, not FOV')
  await map.getByRole('button',{name:'Zoom out',exact:true}).click()
  await gear.click()
  assert.ok(!(await save()).data.equals(dragged.data))
  if(!phone){
   await map.getByRole('button',{name:'Fly',exact:true}).click()
   await gear.click()
   assert.equal(await fov.inputValue(),'45','Perspective FOV persists independently of orbit')
  }
  assert.deepEqual(errors,[])
  console.log(`PASS ${width}px: orthographic projection, ${phone?'touch pinch':'mouse orbit'}, zoom, clean PNG and separate perspective FOV.`)
  await page.close()
 }
}finally{await browser.close()}
