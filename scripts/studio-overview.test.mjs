import test from 'node:test'
import assert from 'node:assert/strict'
import {decodeIndexedBmp} from '../src/lib/model-viewer/studio-edit.mjs'
import {createOverviewBundle,createOverviewProjection,fitOverviewFrame,parseOverviewDescriptor,writeOverviewDescriptor} from '../src/lib/goldsrc-assets/studio-overview.mjs'

const basic={x:200,y:-120,z:64,height:12,zoom:2,rotated:true}
test('Valve rotated and unrotated map extents and inverse map-space axes',()=>{
  const north=createOverviewProjection(basic)
  assert.deepEqual(north.toWorld(0,0),[-1848,1416])
  assert.deepEqual(north.toWorld(1,1),[2248,-1656])
  const quarter=createOverviewProjection({...basic,rotated:false})
  assert.deepEqual(quarter.toWorld(0,0),[1736,1928])
  assert.deepEqual(quarter.toWorld(1,1),[-1336,-2168])
  for(const projection of [north,quarter]) {
    const [u,v]=projection.toUv(...projection.toWorld(.3125,.9375))
    assert.equal(u,.3125);assert.equal(v,.9375)
    assert.equal(projection.unitsPerPixel,4)
  }
})
test('fit retains map coverage and square units per pixel on either orientation',()=>{
  const box={min:[0,-220,-600],max:[1700,800,400]}
  for(const rotated of [true,false]) {
    const frame=fitOverviewFrame(box,{rotated})
    const projection=createOverviewProjection(frame)
    assert.equal(frame.height,-600)
    assert.equal(frame.rotated,rotated)
    for(const corner of [box.min,box.max])
      assert(projection.toUv(...corner).every(c=>c>=.0799999&&c<=.9200001))
  }
})
test('descriptor emits safe local path and retains numeric stock extensions',()=>{
  const supported={...basic,inset:[4,4,240,180],decals:[[1,2,-3,0]]}
  const text=writeOverviewDescriptor('de_authored.bsp',supported)
  assert.deepEqual(parseOverviewDescriptor('// local\n'+text.replaceAll('\n','\r\n')),{frame:supported,image:'overviews/de_authored.bmp'})
  assert.throws(()=>writeOverviewDescriptor('../my_map',basic),/Map name/)
  assert.throws(()=>parseOverviewDescriptor(text.replace('overviews/de_authored.bmp','https://outside.invalid/image.bmp')),/local/)
  assert.throws(()=>parseOverviewDescriptor(text+'layer {}'),/one layer/)
})
test('bundle encodes top-left row order, pure-green key, alpha and companion',()=>{
  const rgba=new Uint8ClampedArray(1024*768*4);
  rgba.set([210,40,90,255,0,255,0,255,0,0,255,255,1,2,3,100]);
  rgba.set([30,80,40,255],4*1024*767);
  const {bmp,txt,zip}=createOverviewBundle('de_authored',basic,rgba)
  const {width,height,pixels,palette}=decodeIndexedBmp(bmp)
  assert.equal(width,1024);assert.equal(height,768)
  function rgb(i) {return Array.from(palette.subarray(pixels[i]*3,pixels[i]*3+3))}
  assert.deepEqual(rgb(0),[210,40,90])
  assert.deepEqual(rgb(1),[0,255,0])
  assert.deepEqual(rgb(2),[0,0,255])
  assert.deepEqual(rgb(3),[0,255,0])
  assert.deepEqual(rgb(1024*767),[30,80,40])
  assert.equal(pixels[1],255)
  const bytes=new DataView(zip.buffer)
  let pos=0
  for(const [name,expected] of [['de_authored.txt',new TextEncoder().encode(txt)],['de_authored.bmp',bmp]]) {
    assert.equal(bytes.getUint32(pos,true),0x04034b50)
    const n=bytes.getUint16(pos+26,true)
    assert.equal(new TextDecoder().decode(zip.subarray(pos+30,pos+30+n)),name)
    assert.deepEqual(zip.subarray(pos+30+n,pos+30+n+expected.length),expected)
    pos+=30+n+expected.length
  }
  assert.equal(bytes.getUint32(pos,true),0x02014b50)
})
