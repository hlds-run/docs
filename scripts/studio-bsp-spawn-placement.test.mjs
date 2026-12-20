import test from 'node:test'
import assert from 'node:assert/strict'
import {findNearbyBspSpawn} from '../src/lib/goldsrc-assets/studio-bsp-spawn-placement.mjs'
import {createStudioWorkshopMap} from '../src/lib/goldsrc-assets/studio-bsp-workshop.mjs'
import {parseStudioBsp} from '../src/lib/goldsrc-assets/studio-bsp.mjs'
import {parseBspWalkCollision} from '../src/lib/goldsrc-assets/studio-bsp-walk.mjs'
import {createBspMovementEnvironment} from '../src/lib/goldsrc-assets/studio-bsp-movement-env.mjs'
import {changeBspSpawn,readEditableBspEntities,writeEditedBspEntities} from '../src/lib/goldsrc-assets/studio-bsp-edit.mjs'

const floor=36
function room({radius=120,wall=false,headroom=true,voidEdge=false}={}){
  const outside=([x,y])=>Math.abs(x)>radius||Math.abs(y)>radius
  const isSolid=p=>outside(p)||p[2]<floor||(!headroom&&p[1]>20)
  return {isSolid,pointContents:p=>outside(p)?-2:voidEdge&&p[1]>20?-6:-1,trace(start,end,crouched){
    assert.equal(crouched,false)
    if(isSolid(start))return{stuck:true}
    if(wall&&end[1]>26&&start[1]<26)return{fraction:.5,point:[0,26,start[2]],normal:[0,-1,0]}
    if(end[2]<floor)return{fraction:.5,point:[end[0],end[1],floor],normal:[0,0,1]}
    return{fraction:1,point:end}
  }}
}
test('nearby ring avoids overlapping edited spawns, walls, void and low standing clearance',()=>{
  const start=[0,0,36]
  for(const options of [{wall:true},{headroom:false},{voidEdge:true}]){
    assert.deepEqual(findNearbyBspSpawn(room(options),start,[start]),[0,-40,36])
  }
  assert.deepEqual(findNearbyBspSpawn(room(),start,[start,[0,40,36],[0,-40,36]]),[40,0,36])
  assert.equal(findNearbyBspSpawn(room({radius:30}),start,[start]),null)
})
test('keeps airborne authored starts at their original height',()=>{
  const start=[0,0,128]
  assert.deepEqual(findNearbyBspSpawn(room(),start,[start]),[0,40,128])
})
test('place a clone on a real authored BSP hull and rewrite only its entity lump',()=>{
  const bytes=createStudioWorkshopMap()
  const map=parseStudioBsp(bytes)
  const env={...parseBspWalkCollision(bytes,map.entities),...createBspMovementEnvironment(bytes,map)}
  const [seed]=map.spawnEntities
  const origin=findNearbyBspSpawn(env,seed.origin,map.spawnEntities.map(s=>s.origin))
  assert(origin&&Math.abs(origin[1]-seed.origin[1])>=36&&!env.isSolid(origin,false))
  const raw=readEditableBspEntities(bytes)
  const clone=changeBspSpawn(raw,{type:'clone',index:seed.index,origin})
  const updated=writeEditedBspEntities(bytes,clone.raw)
  const parsed=parseStudioBsp(updated)
  assert.deepEqual(parsed.spawnEntities.at(-1).origin,origin)
  assert.equal(parsed.spawnEntities.at(-1).classname,seed.classname)
  assert.equal(parsed.spawnEntities.at(-1).fields.find(([k])=>k==='angle')?.[1],seed.fields.find(([k])=>k==='angle')?.[1])
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
  for(let n=1;n<15;n++){
    const start=view.getInt32(4+n*8,true),length=view.getInt32(8+n*8,true)
    assert.deepEqual(updated.slice(start,start+length),bytes.slice(start,start+length))
  }
})
