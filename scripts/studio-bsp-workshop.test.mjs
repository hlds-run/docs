import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseStudioBsp } from '../src/lib/goldsrc-assets/studio-bsp.mjs'
import { createStudioWorkshopMap } from '../src/lib/goldsrc-assets/studio-bsp-workshop.mjs'

const bytes = createStudioWorkshopMap()
const bsp = parseStudioBsp(bytes)
const v = new DataView(bytes.buffer)
const offset = id => v.getInt32(4+id*8,true)
const count = (id,stride) => v.getInt32(8+id*8,true)/stride
const head = hull => v.getInt32(offset(14)+36+4*hull,true)
const at = (p,point) => {
  const plane = offset(1)+20*p
  return point.reduce((a,x,k)=>a+x*v.getFloat32(plane+k*4,true),-v.getFloat32(plane+12,true))
}
function contents(hull,point) {
  const lump=hull===0?5:9, stride=hull===0?24:8
  let node=head(hull), traversed=0
  while(node>=0) {
    assert(node<count(lump,stride) && traversed++<count(lump,stride))
    const row=offset(lump)+node*stride
    const plane=v.getInt32(row,true)
    assert(plane>=0 && plane<count(1,20))
    node=v.getInt16(row+4+(at(plane,point)<0?2:0),true)
  }
  return hull===0?v.getInt32(offset(10)+(~node)*28,true):node
}
const solid=-2, empty=-1

test('workshop is reproducible, self-contained, and has a worthwhile map area', () => {
  assert.deepEqual(bytes,createStudioWorkshopMap())
  assert.equal(bsp.version,30)
  assert.equal(bsp.brushModelCount,1)
  assert(bsp.worldFaceCount>100)
  assert.deepEqual(bsp.bounds,{min:[-424,-272,-20],max:[424,272,152]})
  assert.equal(bsp.materials.length,7)
  assert(bsp.materials.every(m=>m.kind==='embedded' && m.width===64 && m.height===64))
  assert.deepEqual(bsp.wadFiles,[])
  assert.deepEqual(bsp.spawnEntities.map(e=>e.origin),[[-288,0,37],[-288,-156,37],[288,0,37]])
})

test('all four headnodes are usable; spawn centers are empty and supported', () => {
  for (let hull=0;hull<4;hull++) {
    assert(head(hull)>=0)
    assert.equal(contents(hull,[-415,0,40]),solid, 'wall')
    assert.equal(contents(hull,[-205,0,-1]),solid, 'floor')
    assert.equal(contents(hull,[-205,0,100]),empty, 'air')
  }
  for(const entity of bsp.spawnEntities) {
    assert.equal(contents(1,[entity.origin[0],entity.origin[1],entity.origin[2]+0.1]),empty)
    assert.equal(contents(1,[entity.origin[0],entity.origin[1],35.9]),solid)
  }
})

test('two routes differ exactly as standing and crouch demonstrations need', () => {
  for(let x=30;x<=154;x+=0.5) {
    assert.equal(contents(3,[x,0,18.1]),empty, 'crouch path')
    assert.equal(contents(1,[x,-140,36.1]),empty, 'standing alternative')
  }
  assert.equal(contents(1,[96,0,36.1]),solid, 'stand blocked below low lintel')
  assert.equal(contents(0,[96,0,47.9]),empty, 'opening remains unobstructed for a point')
  assert.equal(contents(0,[96,0,48.1]),solid, 'lintel geometry agrees with point hull')
  assert.equal(contents(1,[96,180,66]),solid, 'bulkhead beside opening is not passable')
})

test('visible sloped floor is continuous in the hulls', () => {
  for(let x=-270;x<=-177;x+=0.5) {
    const z=(x+304)/3
    assert.equal(contents(0,[x,150,z-0.1]),solid)
    assert.equal(contents(0,[x,150,z+0.1]),empty)
    const expandedFloor=z+16/3+36
    assert.equal(contents(1,[x,150,expandedFloor-0.1]),solid)
    assert.equal(contents(1,[x,150,expandedFloor+0.1]),empty)
  }
  assert.equal(contents(1,[-115,150,84.1]),empty)
  assert.equal(contents(1,[-115,150,83.9]),solid)
})

test('every visible face has a valid texture mapping and baked lighting', () => {
  for(let i=0;i<bsp.worldFaceCount;i++) {
    const face=offset(7)+i*20
    const map=offset(6)+v.getInt16(face+10,true)*40
    const tex=v.getInt32(map+32,true)
    const light=v.getInt32(face+16,true)
    assert(tex>=0 && tex<bsp.materials.length)
    assert(light>=0 && light+3<=count(8,1))
    assert(v.getUint8(face+12)===0 && v.getInt16(face+8,true)>=3)
  }
})
