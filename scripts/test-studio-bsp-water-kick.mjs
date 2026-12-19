import {test} from 'node:test'
import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'
import {createBspMovementEnvironment} from '../src/lib/goldsrc-assets/studio-bsp-movement-env.mjs'
import {createBspWalker,parseBspWalkCollision} from '../src/lib/goldsrc-assets/studio-bsp-walk.mjs'
const waterModule=process.env.GOLDSRC_WATER_DEMO_MODULE
  ?pathToFileURL(process.env.GOLDSRC_WATER_DEMO_MODULE)
  :new URL('../src/lib/goldsrc-assets/studio-bsp-water-demo.mjs',import.meta.url)
const {createStudioWaterDemoMap}=await import(waterModule)
const basin=createStudioWaterDemoMap()
const getCollision=(bytes=basin)=>({...parseBspWalkCollision(bytes),...createBspMovementEnvironment(bytes)})
const close=(actual,expected,e=1e-8)=>assert.ok(Math.abs(actual-expected)<e,`${actual} != ${expected}`)

test('world point sweep crosses liquid and detects the exact exit wall and clear hull top',()=>{
  const col=getCollision()
  const point=col.tracePoint([215,0,-16],[239,0,-16])
  close(point.fraction,17/24)
  assert.deepEqual(point.normal.map(x=>x+0),[-1,0,0])
  assert.equal(col.tracePoint([215,0,12],[239,0,12]).fraction,1)
  assert.equal(col.tracePoint([240,0,-16],[244,0,-16]).stuck,true)
})
test('real compiled exit ledge kicks at waist depth, clears lip and becomes dry',()=>{
  const col=getCollision()
  const w=createBspWalker(col,[215,0,-24])
  assert.equal(col.sampleWater(w.origin).level,2)
  w.step({forward:1,run:true},10)
  assert.ok(w.waterJumping)
  close(w.velocity[2],216) // 225 kick, minus 4% friction on initiating swim command.
  const height=w.origin[2]
  w.step({forward:1,run:true},10)
  close(w.velocity[0],50)
  close(w.velocity[2],216)
  close(w.origin[2]-height,2.16)
  for(let i=0;i<80;i++) {
    w.step({forward:1,run:true},10)
    assert.equal(col.isSolid(w.origin,w.crouched),false)
  }
  assert.ok(w.origin[0]>248 && w.origin[2]>=36 && !w.waterJumping && w.medium==='dry')
})
test('water exit does not kick deep swimmers or through a head-height obstruction',()=>{
  const col=getCollision()
  const deep=createBspWalker(col,[215,0,-60])
  assert.equal(col.sampleWater(deep.origin).level,3)
  deep.step({forward:1,run:true},10)
  assert.equal(deep.waterJumping,false)
  const blocked=createBspWalker({...col,tracePoint:(a,b)=>a[2]>0
    ?{fraction:0.5,normal:[-1,0,0],stuck:false}:col.tracePoint(a,b)},[215,0,-24])
  blocked.step({forward:1,run:true},10)
  assert.equal(blocked.waterJumping,false)
})
test('current uses BSP CONTENTS_CURRENT_0 and scales with immersion',()=>{
  const bytes=basin.slice(), v=new DataView(bytes.buffer)
  const leaf=v.getInt32(4+10*8,true), leafsize=v.getInt32(8+10*8,true)
  for(let i=leaf;i<leaf+leafsize;i+=28)if(v.getInt32(i,true)===-3)v.setInt32(i,-9,true)
  const col=getCollision(bytes)
  for(const [z,speed] of [[12,50],[-36,100],[-104,150]])
    assert.deepEqual(col.sampleWater([128,0,z]).current,[speed,0,0])
  const w=createBspWalker(col,[128,0,-104])
  w.step({},10)
  close(w.origin[0],129.44) // base velocity 150 * (1-4*.01) * .01
  close(w.velocity[0],-6) // pull the 150 base contribution back out
  assert.ok(w.origin[2]<=-104)
})
