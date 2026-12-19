import {test} from 'node:test'
import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'
import {createStudioWaterDemoMap} from '../src/lib/goldsrc-assets/studio-bsp-water-demo.mjs'
const modules=process.env.GOLDSRC_STUDIO_LIB
  ?pathToFileURL(process.env.GOLDSRC_STUDIO_LIB.replace(/\/$/,'')+'/')
  :new URL('../src/lib/goldsrc-assets/',import.meta.url)
const {parseStudioBsp}=await import(new URL('studio-bsp.mjs',modules))
const {createBspMovementEnvironment}=await import(new URL('studio-bsp-movement-env.mjs',modules))
const {parseBspWalkCollision,createBspWalker}=await import(new URL('studio-bsp-walk.mjs',modules))
const file=createStudioWaterDemoMap(), bsp=parseStudioBsp(file)
const hulls=parseBspWalkCollision(file), env=createBspMovementEnvironment(file,bsp)
const physics={...hulls,...env}
const level=(walker)=>env.sampleWater(walker.origin,walker.crouched,walker.eye[2]-walker.origin[2])?.level??0

test('Water Lab is an original, deterministic textured BSP v30 without external WADs',()=>{
  assert.equal(bsp.version,30)
  assert.ok(bsp.worldFaceCount>=80 && file.byteLength<160*1024)
  assert.deepEqual(file,createStudioWaterDemoMap())
  assert.deepEqual(bsp.wadFiles,[])
  assert.ok(!bsp.materials.some(t=>t.kind==='external'))
  assert.ok(bsp.materials.some(t=>t.name==='!WL_WATER'&&t.kind==='embedded'))
  assert.equal(bsp.spawnEntities.length,3)
  assert.equal(env.ladderCount,0)
})
test('point hull has dry and all three water levels without solid player collision',()=>{
  for(const [p,wanted] of [[[-280,0,37],0],[[128,0,12],1],[[128,0,-36],2],[[128,0,-104],3]]) {
    assert.equal(env.sampleWater(p)?.level??0,wanted)
    assert.equal(hulls.isSolid(p),false)
  }
  assert.equal(env.pointContents([128,0,-104]),-3)
  assert.equal(env.pointContents([128,0,-160]),-2)
  assert.equal(hulls.isSolid([128,0,-140]),true)
})
test('one continuous walk from dry spawn enters water and dives below the surface',()=>{
  const walker=createBspWalker(physics,hulls.spawnPoint([-280,0,37]))
  const levels=new Set()
  for(let i=0;i<190;i++) {
    walker.step({forward:1,run:true,pitch:i>122?Math.PI/4:0},10)
    assert.ok(!hulls.isSolid(walker.origin,walker.crouched))
    levels.add(level(walker))
  }
  assert.deepEqual([...levels],[0,1,2,3])
  assert.equal(walker.medium,'water')
  assert.ok(walker.origin[2]<-50)
  const depth=walker.origin[2]
  for(let i=0;i<200;i++)walker.step({jump:true},10)
  assert.ok(walker.origin[2]>depth+12)
})
test('dry platform stairway rises by three 12-unit steps',()=>{
  const walker=createBspWalker(physics,hulls.spawnPoint([295,5,37])), reached=[]
  for(let i=0;i<80;i++) {
    const z=walker.origin[2]
    walker.step({forward:1,run:true,yaw:Math.PI/2},10)
    const rise=walker.origin[2]-z
    if(rise>10) reached.push(Math.round(rise))
  }
  assert.deepEqual(reached,[12,12,12])
})
