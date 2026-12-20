import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {chromium} from 'playwright'
import sharp from 'sharp'
import {createStudioBspDemo} from '../src/lib/goldsrc-assets/studio-bsp.mjs'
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
  page.on('console',message=>{
   if(message.type()==='error' && /shader|framebuffer|WebGL/i.test(message.text())) errors.push(message.text())
  })
  let releaseAmbient
  const ambientGate = new Promise(resolve => { releaseAmbient = resolve })
  await page.route(/map-ambient-occlusion[^/]*[.]js(?:[?].*)?$/, async route=>{
   await ambientGate
   await route.continue()
  })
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
  const dof=map.getByRole('checkbox',{name:'Depth of field',exact:true})
  const perspectiveFocus=map.getByRole('spinbutton',{name:'Focus distance (units)',exact:true})
  for(const name of ['Fly','Walk']){
   if(name==='Walk'){
    await map.getByRole('button',{name,exact:true}).click()
    await surface.and(map.locator('[data-map-navigation="walk"]')).waitFor()
    await canvas.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
   }
   const clearPerspective=name==='Fly' ? fly : await save()
   await gear.click()
   assert.equal(await dof.isChecked(),false,'Blur is opt-in in '+name)
   await dof.check()
   await perspectiveFocus.fill('10000')
   await perspectiveFocus.blur()
   await gear.click()
   const blurredPerspective=await save()
   assert.deepEqual(blurredPerspective.info,clearPerspective.info)
   assert.ok(!blurredPerspective.data.equals(clearPerspective.data),name+' PNG includes perspective depth of field')
   await gear.click()
   await dof.uncheck()
   await gear.click()
   assert.ok((await save()).data.equals(clearPerspective.data),name+' restores the same PNG when disabled')
  }
  await orbit.click()
  await surface.and(map.locator('[data-map-navigation="orbit"]')).waitFor()
  const first=await save()
  await gear.click()
  assert.equal(await dof.isChecked(),false,'Blur is opt-in')
  await dof.check()
  const focus=map.getByRole('spinbutton',{name:'Focus offset (units)',exact:true})
  await focus.fill('10000')
  await focus.blur()
  await gear.click()
  const blurred=await save()
  assert.deepEqual(blurred.info,first.info)
  assert.ok(!blurred.data.equals(first.data),'Clean PNG uses the depth effect')
  await gear.click()
  await map.getByRole('button',{name:'Pick focus on map',exact:true}).click()
  const focusStatus=map.getByText('Focus set.',{exact:true})
  const focusRect=await canvas.boundingBox()
  assert(focusRect)
  for(const [x,y] of [[.5,.5],[.4,.55],[.6,.55],[.5,.65],[.5,.35]]){
   const px=focusRect.x+focusRect.width*x,py=focusRect.y+focusRect.height*y
   if(phone)await page.touchscreen.tap(px,py)
   else await page.mouse.click(px,py)
   if(await focusStatus.isVisible())break
  }
  await focusStatus.waitFor({timeout:4000})
  await gear.click()
  assert.notEqual(await focus.inputValue(),'10000','Picking a real surface updates the numeric focus control')
  await focus.fill('10000')
  await focus.blur()
  const ao=map.getByRole('checkbox',{name:'Ambient occlusion',exact:true})
  await ao.click()
  await surface.and(map.locator('[data-map-ambient-state="loading"]')).waitFor()
  assert.equal(await png.isEnabled(),false,'A pending AO module cannot produce a PNG without AO')
  releaseAmbient()
  await surface.and(map.locator('[data-map-ambient-state="enabled"]')).waitFor()
  assert.equal(await ao.isChecked(),true)
  await gear.click()
  const combined=await save()
  assert.ok(!combined.data.equals(blurred.data),'The PNG retains ambient occlusion with depth of field enabled')
  await gear.click()
  await dof.uncheck()
  await gear.click()
  const ambientOnly=await save()
  assert.ok(!combined.data.equals(ambientOnly.data),'The PNG retains depth of field with ambient occlusion enabled')
  await gear.click()
  await ao.uncheck()
  await gear.click()
  const clear=await save()
  assert.ok(clear.data.equals(first.data),'Disabling the effects restores the same Orbit PNG')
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
   await gear.click()
  }
  // Workshop Yard has only spawn entities; use the authored light fixture for picking.
  await page.getByLabel('Map files',{exact:true}).setInputFiles({
   name:'marker-pick.bsp',mimeType:'application/octet-stream',buffer:Buffer.from(createStudioBspDemo())
  })
  await page.getByRole('heading',{name:'marker-pick.bsp',exact:true}).waitFor()
  await surface.waitFor()
  if(await surface.getAttribute('data-map-navigation')!=='orbit')await orbit.click()
  const inspector=page.getByRole('complementary',{name:'Map inspector'})
  const selectRow=async index=>{
   const outliner=inspector.getByRole('tab',{name:'Outliner',exact:true})
   if(await outliner.isVisible())await outliner.click()
   await inspector.locator(`[data-entity-index="${index}"]`).click()
  }
  await selectRow(4)
  await inspector.getByRole('button',{name:'Show in 3D',exact:true}).click()
  await selectRow(1)
  await inspector.getByRole('heading',{name:'#1 info_player_start',exact:true}).waitFor()
  await canvas.scrollIntoViewIfNeeded()
  const pickBox=await canvas.boundingBox()
  assert(pickBox)
  const center={x:pickBox.width/2,y:pickBox.height/2}
  const cameraLabel=map.getByLabel('Camera position in GoldSrc units')
  const beforePick=await cameraLabel.textContent()
  if(phone)await canvas.tap({position:center})
  else await canvas.click({position:center})
  await inspector.getByRole('heading',{name:'#4 light',exact:true}).waitFor()
  assert.equal(await cameraLabel.textContent(),beforePick,'Inspecting an icon does not move the camera')
  assert.deepEqual(errors,[])
  console.log(`PASS ${width}px: orthographic projection, ${phone?'touch pinch':'mouse orbit'}, zoom, clean PNG, depth of field across all camera modes, and separate perspective FOV.`)
  await page.close()
 }
}finally{await browser.close()}
