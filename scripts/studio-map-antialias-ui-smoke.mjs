import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {chromium} from 'playwright'
import sharp from 'sharp'
const url=process.env.MODEL_VIEWER_URL
assert(url)
const browser=await chromium.launch({executablePath:process.env.MODEL_VIEWER_CHROMIUM || undefined,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']})
try {
 for(const width of [1280,390]){
  const page=await browser.newPage({viewport:{width,height:810},hasTouch:width<500,isMobile:width<500})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',e=>{if(e.type()==='error' && /shader|framebuffer|WebGL/i.test(e.text()))errors.push(e.text())})
  await page.route(/raw\.githubusercontent\.com/,route=>route.fulfill({status:404}))
  await page.goto(url)
  await page.getByRole('tab',{name:/^Maps/}).click()
  await page.getByRole('button',{name:'Try a layout sample'}).click()
  const map=page.getByRole('region',{name:'Map 3D viewport',exact:true})
  await map.locator('[data-map-ready="true"]').waitFor()
  await map.getByRole('button',{name:'Orthographic Orbit'}).click()
  const gear=map.getByRole('button',{name:'Map viewport settings',exact:true})
  const capture=map.getByRole('button',{name:'Save map PNG',exact:true})
  const save=async()=>{
    const pending=page.waitForEvent('download');await capture.click()
    const download=await pending;assert.equal(await download.failure(),null)
    return sharp(await readFile(await download.path())).raw().toBuffer({resolveWithObject:true})
  }
  const original=await save()
  await gear.click()
  const aa=map.getByRole('combobox',{name:'Edge smoothing'})
  assert.equal(await aa.inputValue(),'auto')
  await aa.selectOption('fxaa')
  await gear.click()
  const forced=await save()
  assert.deepEqual(forced.info,original.info)
  assert.ok(!forced.data.equals(original.data),'forced FXAA changes shaded edges')
  await gear.click()
  await aa.selectOption('native')
  await map.getByRole('checkbox',{name:'Depth of field'}).check()
  await map.getByRole('spinbutton',{name:'Focus offset (units)'}).fill('0')
  await map.getByRole('slider',{name:'Sharp range'}).fill('512')
  await gear.click()
  const native=await save()
  await gear.click()
  await aa.selectOption('auto')
  await gear.click()
  const smooth=await save()
  assert.deepEqual(smooth.info,native.info)
  assert.ok(!smooth.data.equals(native.data),'auto restores edge smoothing on the DoF frame')
  await gear.click()
  await map.getByRole('button',{name:'Reset appearance'}).click()
  assert.equal(await aa.inputValue(),'auto')
  await gear.click()
  assert.deepEqual(await save(),original,'reset returns the original non-DoF frame')
  assert.deepEqual(errors,[])
  console.log('PASS automatic and explicit edge smoothing, PNG and reset at '+width+'px.')
  await page.close()
 }
}finally{await browser.close()}
