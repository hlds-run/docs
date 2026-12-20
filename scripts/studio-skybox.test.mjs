import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import path from 'node:path'
import { SKY_FACES, skyFaceDirection, decodeSkyTga, encodeSkyTga, orientSkyFace, projectSkyPanorama, createSkyboxZip, skyFaceFromName } from '../src/lib/goldsrc-assets/studio-skybox.mjs'
const repo = path.resolve(process.env.DOCS_REPO ?? '../mdl-viewport-integration')
const require = createRequire(path.join(repo,'package.json'))
const { BoxGeometry } = await import('three').catch(() => require('three'))
const size=128
const image=()=>{
  const a=new Uint8ClampedArray(size*size*4)
  for(let i=3;i<a.length;i+=4)a[i]=255
  for(const [x,y,r] of [[0,0,10],[127,0,20],[0,127,30],[127,127,40]]) a[4*(y*size+x)]=r
  return a
}
test('rotates clockwise and mirrors horizontal; TGA is bottom-up 24-bit BGR',()=>{
  const a=image()
  assert.equal(orientSkyFace(a,size,1)[0],30)
  assert.equal(orientSkyFace(a,size,0,true)[0],20)
  assert.equal(orientSkyFace(a,size,0,true).at(-4),30)
  const bytes=encodeSkyTga(a,size)
  assert.deepEqual([...bytes.slice(16,21)],[24,0,0,0,30])
  assert.deepEqual(decodeSkyTga(bytes).pixels,a)
  assert.throws(()=>decodeSkyTga(bytes.slice(0,-1)),/Truncated/)
})
test('accepts verified top-right RLE TGA and rejects overrun',()=>{
  const bytes=new Uint8Array(25)
  bytes.set([0,0,10]); bytes[12]=2;bytes[14]=1;bytes[16]=24;bytes[17]=48
  bytes.set([1,1,2,3,7,8,9],18)
  assert.deepEqual([...decodeSkyTga(bytes).pixels],[9,8,7,255,3,2,1,255])
  bytes[18]=130
  assert.throws(()=>decodeSkyTga(bytes),/oversized/)
})
test('panorama rays reproduce every UV corner of existing replay BoxGeometry',()=>{
  const geometry=new BoxGeometry(2,2,2)
  const { position, uv } = geometry.attributes
  for(const [i,name] of ['ft','bk','up','dn','rt','lf'].entries()) for(let j=0;j<4;j++) {
    const n=i*4+j
    assert.deepEqual(skyFaceDirection(name,2*uv.getX(n)-1,1-2*uv.getY(n)),[position.getX(n),position.getY(n),position.getZ(n)])
  }
  geometry.dispose()
  const w=256,h=128,pixels=new Uint8ClampedArray(w*h*4)
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){ const at=4*(y*w+x);pixels[at]=x; pixels[at+1]=y; pixels[at+3]=255 }
  const finals=projectSkyPanorama({width:w,height:h,pixels},size)
  const center=4*(64*size+64)
  assert.ok(finals.ft[center]>=125&&finals.ft[center]<=129)
  assert.ok(finals.rt[center]>180)
  assert.ok(finals.lf[center]<80)
  assert.ok(finals.up[center+1]<2)
  assert.ok(finals.dn[center+1]>125)
})
test('ZIP contains exactly the six safe TGA names with correct data',()=>{
  const faces=Object.fromEntries(SKY_FACES.map(([id])=>[id,image()]))
  const zip=createSkyboxZip('moon',faces,size), view=new DataView(zip.buffer)
  const names=[]
  let at=0
  while(view.getUint32(at,true)===0x04034b50) {
    const n=view.getUint16(at+26,true), bytes=view.getUint32(at+18,true)
    names.push(new TextDecoder().decode(zip.slice(at+30,at+30+n)))
    assert.equal(decodeSkyTga(zip.slice(at+30+n,at+30+n+bytes)).width,size)
    at+=30+n+bytes
  }
  assert.deepEqual(names,['moonft.tga','moonrt.tga','moonbk.tga','moonlf.tga','moonup.tga','moondn.tga'])
  assert.throws(()=>createSkyboxZip('../bad',faces,size),/lowercase/)
  assert.equal(skyFaceFromName('MoonUp.TGA'),'up')
})
test('recovers visible RGB from stock-style 32-bit zero-alpha TGA without erasing real alpha',()=>{
  const bytes=new Uint8Array(26)
  bytes[2]=2;bytes[12]=2;bytes[14]=1;bytes[16]=32;bytes[17]=8
  bytes.set([42,60,78,0,17,34,51,0],18)
  assert.deepEqual([...decodeSkyTga(bytes).pixels],[78,60,42,255,51,34,17,255])
  bytes[25]=128
  assert.deepEqual([...decodeSkyTga(bytes).pixels],[78,60,42,0,51,34,17,128])
})
