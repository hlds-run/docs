import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createBspWalker,parseBspWalkCollision} from '../src/lib/goldsrc-assets/studio-bsp-walk.mjs'

const floor=[[-256,-256,-16],[256,256,0]], wall=[[64,-32,0],[80,32,104]]
const lowCeiling=[[32,-64,48],[128,64,96]], stairs=[[32,-128,0],[80,128,12]]
function bsp(boxes) {
  const planes=[], nodes=[]
  function hull(halfHeight) {
    let next=-1
    for(const [lo,hi] of boxes) {
      let inside=-2
      for(let axis=0;axis<3;axis++) {
        const extent=axis===2?halfHeight:16
        const n=[0,0,0]; n[axis]=1
        const p=planes.push([...n,lo[axis]-extent,axis])-1
        inside=nodes.push([p,inside,next])-1
        const q=planes.push([...n,hi[axis]+extent,axis])-1
        inside=nodes.push([q,next,inside])-1
      }
      next=inside
    }
    return next
  }
  const stand=hull(36),duck=hull(18)
  const p=124,c=p+20*planes.length,m=c+8*nodes.length
  const buffer=new Uint8Array(m+64), view=new DataView(buffer.buffer)
  view.setInt32(0,30,true)
  for(const [l,start,size] of [[1,p,c-p],[9,c,m-c],[14,m,64]]) {
    view.setInt32(4+8*l,start,true); view.setInt32(8+8*l,size,true)
  }
  planes.forEach((plane,i) => {
    plane.slice(0,4).forEach((value,k)=>view.setFloat32(p+i*20+k*4,value,true))
    view.setInt32(p+i*20+16,plane[4],true)
  })
  nodes.forEach(([plane,front,back],i)=>{
    view.setInt32(c+i*8,plane,true); view.setInt16(c+i*8+4,front,true); view.setInt16(c+i*8+6,back,true)
  })
  view.setInt32(m+40,stand,true); view.setInt32(m+48,duck,true)
  return buffer
}
const duration=(walker,input,s)=>{for(let i=0;i<Math.round(s*120);i++)walker.tick(input,1/120)}
test('sweep finds thin wall and lands on the actual compiled floor',()=>{
  const col=parseBspWalkCollision(bsp([floor,wall]))
  const start=col.spawnPoint([0,0,32])
  assert.ok(start && Math.abs(start[2]-36.03125)<1e-8)
  const hit=col.trace(start,[180,0,start[2]])
  assert.deepEqual(hit.normal,[-1,-0,-0])
  assert.ok(Math.abs(hit.point[0]-47.96875)<1e-8)
  assert.ok(!col.isSolid(hit.point))
  const walker=createBspWalker(col,start)
  duration(walker,{forward:1,run:true},0.6)
  assert.ok(walker.grounded && walker.origin[0]<=48 && walker.origin[0]>47)
})
test('character can jump, slide diagonally and land',()=>{
  const col=parseBspWalkCollision(bsp([floor,wall]))
  const walker=createBspWalker(col,col.spawnPoint([0,0,36]))
  duration(walker,{forward:1,strafe:0.3},0.5)
  assert.ok(walker.origin[0]<=48 && walker.origin[1]<-15)
  duration(walker,{jump:true},0.15)
  assert.ok(walker.origin[2]>57 && !walker.grounded)
  duration(walker,{jump:true},0.8)
  assert.ok(walker.grounded && Math.abs(walker.origin[2]-36.03125)<0.05)
})
test('duck hull enters opening; standing is blocked until clear',()=>{
  const col=parseBspWalkCollision(bsp([floor,lowCeiling]))
  const walker=createBspWalker(col,col.spawnPoint([0,0,36]))
  duration(walker,{forward:1},0.35)
  assert.ok(walker.origin[0]<=16)
  duration(walker,{forward:1,crouch:true},0.6)
  assert.ok(walker.origin[0]>60 && walker.crouched)
  walker.tick({},1/120)
  assert.ok(walker.crouched)
  duration(walker,{forward:1},0.95)
  assert.ok(walker.origin[0]>144 && !walker.crouched)
})
test('walk steps up a short obstacle without jumping',()=>{
  const col=parseBspWalkCollision(bsp([floor,stairs]))
  const walker=createBspWalker(col,col.spawnPoint([0,0,36]))
  duration(walker,{forward:1},0.35)
  assert.ok(walker.origin[0]>50 && walker.origin[2]>47 && walker.grounded)
})
test('rejects invalid hull references, cycles and nonfinite planes',()=>{
  const buf=bsp([floor])
  const v=new DataView(buf.buffer)
  const c=v.getInt32(4+9*8,true), m=v.getInt32(4+14*8,true), root=v.getInt32(m+40,true)
  v.setInt16(c+root*8+4,root,true)
  assert.throws(()=>parseBspWalkCollision(buf),/cyclic/)
  v.setInt16(c+root*8+4,-1,true)
  v.setInt16(c+root*8+6,16001,true)
  assert.throws(()=>parseBspWalkCollision(buf),/invalid clipnode/)
  v.setFloat32(124,Infinity,true)
  assert.throws(()=>parseBspWalkCollision(buf),/invalid plane/)
})
test('unavailable on BSP demo without hulls',()=>{
  const buf=bsp([floor])
  new DataView(buf.buffer).setInt32(8+9*8,0,true)
  assert.throws(()=>parseBspWalkCollision(buf),/no world/)
})
test('real ReGameDLL test map has standable starts and moving respects hulls',{skip:!process.env.GOLDSRC_REAL_BSP},()=>{
  const bytes=readFileSync(process.env.GOLDSRC_REAL_BSP)
  const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
  const start=v.getInt32(4,true),size=v.getInt32(8,true)
  const entities=bytes.subarray(start,start+size).toString('utf8')
  const col=parseBspWalkCollision(bytes)
  const spawns=Array.from(entities.matchAll(/\{([^{}]*)\}/g),m=>m[1]).filter(x=>/"classname" "info_player_(?:start|deathmatch)"/.test(x))
  const origins=spawns.map(s=>s.match(/"origin" "([^"]+)"/)?.[1].split(' ').map(Number)).filter(Boolean)
  assert.ok(origins.length>=2)
  let tested=0, moved=0
  for(const origin of origins) {
    const point=col.spawnPoint(origin)
    if(!point) continue
    const walker=createBspWalker(col,point)
    for(let i=0;i<240;i++) {
      walker.tick({forward:1,strafe:i>120?1:0,crouch:i>80&&i<170,jump:i===30,yaw:i*Math.PI/240},1/120)
      assert.ok(!col.isSolid(walker.origin,walker.crouched), 'playtest crossed into a solid hull')
      if(Math.hypot(walker.origin[0]-point[0],walker.origin[1]-point[1])>5) moved++
    }
    tested++
  }
  assert.ok(tested>=2 && moved>100,`tested=${tested} moved=${moved}`)
})
test('a sweep ending on a closed solid boundary backs off',()=>{
  const col=parseBspWalkCollision(bsp([floor,wall]))
  const start=col.spawnPoint([0,0,36])
  const hit=col.trace(start,[48,0,start[2]])
  assert.ok(hit.normal && hit.fraction<1)
  assert.ok(!col.isSolid(hit.point))
})
test('workshop: standing stops at the low doorway, crouching passes',{skip:!process.env.GOLDSRC_WORKSHOP_MODULE},async()=>{
  const {createStudioWorkshopMap}=await import(process.env.GOLDSRC_WORKSHOP_MODULE)
  const col=parseBspWalkCollision(createStudioWorkshopMap())
  const walker=createBspWalker(col,col.spawnPoint([-288,0,37]))
  duration(walker,{forward:1,run:true},1.6)
  assert.ok(walker.origin[0]>54 && walker.origin[0]<56)
  duration(walker,{forward:1,crouch:true},1.35)
  assert.ok(walker.crouched && walker.origin[0]>180)
  walker.tick({},1/120)
  assert.equal(walker.crouched,false)
})
