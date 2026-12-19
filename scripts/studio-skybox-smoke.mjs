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
  await editor.getByRole('img',{name:'Front face preview'}).waitFor()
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
