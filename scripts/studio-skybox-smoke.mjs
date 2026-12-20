import { createRequire } from 'node:module'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import assert from 'node:assert/strict'
import { createStudioSourceZip } from '../src/lib/goldsrc-assets/studio-source-zip.mjs'
import { decodeSkyTga, encodeSkyTga, SKY_FACES } from '../src/lib/goldsrc-assets/studio-skybox.mjs'
const repo=path.resolve(process.env.DOCS_REPO??'.')
const require=createRequire(path.join(repo,'package.json'))
const {chromium}=require('playwright')
const browser=await chromium.launch({executablePath:process.env.MODEL_VIEWER_CHROMIUM || process.env.CHROMIUM || undefined,args:['--no-sandbox']})
try {
  const page=await browser.newPage({viewport:{width:390,height:844},acceptDownloads:true})
  const url=process.env.MODEL_VIEWER_URL || process.env.STUDIO_URL
  assert.ok(url,'Set MODEL_VIEWER_URL to the running Asset Studio URL.')
  await page.goto(url)
  const editor=page.getByRole('region',{name:'GoldSrc skybox editor'})
  if (!(await editor.isVisible())) {
    await page.getByRole('tab',{name:/^Maps/}).click()
    await page.getByRole('tab',{name:/Skybox/}).click()
  }
  await editor.waitFor()
  const file=encodeSkyTga(new Uint8ClampedArray(128*128*4).fill(255),128)
  const bundle=SKY_FACES.map(([side])=>({name:'moon'+side+'.tga',mimeType:'image/x-tga',buffer:Buffer.from(file)}))
  await editor.locator('input[multiple]').setInputFiles(bundle)
  await editor.locator('canvas[aria-label="Front face preview"]').waitFor()
  const net=editor.getByRole('group',{name:'Skybox cube net'})
  const positions=await net.evaluate(el=>Object.fromEntries([...el.querySelectorAll('[data-side]')].map(tile=>{
    const b=tile.getBoundingClientRect();return [tile.dataset.side,[b.x,b.y,b.width,b.height]]
  })))
  assert.deepEqual(['rt','ft','lf','bk'].map(side=>positions[side][1]),Array(4).fill(positions.ft[1]))
  assert.ok(positions.up[1]<positions.ft[1] && positions.dn[1]>positions.ft[1])
  assert.equal(positions.up[0],positions.ft[0]);assert.equal(positions.dn[0],positions.ft[0])
  assert.ok(positions.rt[0]<positions.ft[0] && positions.ft[0]<positions.lf[0] && positions.lf[0]<positions.bk[0])
  await net.getByRole('button',{name:'Select Up face'}).click()
  assert.equal(await net.getByRole('button',{name:'Select Up face'}).getAttribute('aria-pressed'),'true')
  await editor.getByRole('button',{name:'Replace Up face'}).waitFor()
  await net.getByRole('button',{name:'Select Front face'}).press('Enter')
  const stockDir=process.env.STUDIO_STOCK_DES_DIR
  const size=256
  const legacy=Buffer.alloc(18+size*size*4)
  legacy[2]=2; legacy.writeUInt16LE(size,12); legacy.writeUInt16LE(size,14); legacy[16]=32; legacy[17]=8
  for(let i=18;i<legacy.length;i+=4) { legacy[i]=192; legacy[i+1]=160; legacy[i+2]=92 }
  const des=await Promise.all(SKY_FACES.map(async ([side])=>({name:'des'+side+'.tga',mimeType:'image/x-tga',
    buffer:stockDir ? await readFile(path.join(stockDir,'des'+side+'.tga')) : legacy})))
  await editor.getByRole('button',{name:'Clear images'}).click()
  await editor.locator('input[multiple]').setInputFiles(des)
  await editor.getByText('Loaded 6 named faces.').waitFor()
  await page.waitForFunction(()=>[...document.querySelectorAll('canvas[aria-label$="face preview"]')].length===6 &&
    [...document.querySelectorAll('canvas[aria-label$="face preview"]')].every(canvas=>{
      const rgba=canvas.getContext('2d').getImageData(0,0,1,1).data
      return rgba[3]===255 && (rgba[0]+rgba[1]+rgba[2])>0
    }),{},{timeout:10000})
  const skyDownload=page.waitForEvent('download')
  await editor.getByRole('button',{name:'Download skybox ZIP'}).click()
  const desZip=new Uint8Array(await readFile(await (await skyDownload).path()))
  const expected=des.map(face=>({name:face.name.replace('des','custom_sky'),source:encodeSkyTga(decodeSkyTga(face.buffer).pixels,size)}))
  assert.deepEqual(desZip,createStudioSourceZip(expected),'Stock-style zero-alpha TGA must stay in color in the ZIP.')
  await editor.getByRole('button',{name:'Clear images'}).click()
  await editor.locator('input[multiple]').setInputFiles(bundle)
  await editor.getByText('Loaded 6 named faces.').waitFor()
  await editor.getByLabel('Sky name').fill('moon')
  await editor.getByLabel('Face size').selectOption('128')
  await editor.getByRole('button',{name:'Rotate Front 90° clockwise'}).click()
  await editor.getByRole('button',{name:'Mirror Front horizontally'}).click()
  assert.equal(await editor.getByRole('button',{name:'Mirror Front horizontally'}).getAttribute('aria-pressed'),'true')
  const download=page.waitForEvent('download')
  await editor.getByRole('button',{name:'Download skybox ZIP'}).click()
  const zip=new Uint8Array(await readFile(await (await download).path()))
  assert.deepEqual(zip, createStudioSourceZip(bundle.map(f=>({name:f.name,source:f.buffer}))))
  const panorama = await page.evaluate(async () => {
    const canvas=document.createElement('canvas');canvas.width=192;canvas.height=96
    const ctx=canvas.getContext('2d');ctx.fillStyle='blue';ctx.fillRect(0,0,96,96);ctx.fillStyle='green';ctx.fillRect(96,0,96,96)
    return [...new Uint8Array(await (await new Promise(r=>canvas.toBlob(r))).arrayBuffer())]
  })
  await editor.locator('input[type=file]').last().setInputFiles({name:'fixture.png',mimeType:'image/png',buffer:Buffer.from(panorama)})
  await editor.getByText('Converted the panorama into six faces.').waitFor()
  assert.equal(await editor.locator('canvas').count(),6)
  assert.ok(await editor.evaluate(el=>el.scrollWidth <= el.clientWidth + 2))
  assert.equal(decodeSkyTga(file).width,128)
  console.log('Six imported faces, transform controls, exact ZIP, panorama and mobile layout passed.')
} finally { await browser.close() }
