import assert from 'node:assert/strict'
import {chromium} from 'playwright'
import {createServer} from 'vite'
const server=await createServer({configFile:false,server:{host:'127.0.0.1',port:0}})
await server.listen()
let browser
try {
  browser=await chromium.launch({executablePath:process.env.MODEL_VIEWER_CHROMIUM || undefined,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']})
  const page=await browser.newPage()
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',e=>{if(e.type()==='error' && /shader|framebuffer|WebGL/i.test(e.text()))errors.push(e.text())})
  await page.goto('http://127.0.0.1:'+server.httpServer.address().port+'/scripts/studio-map-antialias.fixture.html')
  await page.waitForFunction(()=>window.result?.large)
  const frames=await page.evaluate(()=>window.result)
  for(const [name,result] of Object.entries(frames)){
    assert.deepEqual(result.targetSize,name==='small'?[640,384]:[2048,1365])
    assert.equal(result.blendedBefore,0,'single-sample silhouette starts with hard pixels')
    assert.ok(result.blendedAfter>50 && result.changed>50,'FXAA adds edge coverage')
    assert.deepEqual(result.interior[0],result.interior[1],'flat foreground color is unchanged')
    assert.deepEqual(result.exterior[0],result.exterior[1],'flat background color is unchanged')
  }
  assert.deepEqual(errors,[])
  console.log('PASS full-resolution DoF and final edge AA, retaining surface and background color',frames)
}finally{await browser?.close();await server.close()}
