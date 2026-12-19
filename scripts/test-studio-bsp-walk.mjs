import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {BSP_WALK_DEFAULTS,createBspWalker,parseBspWalkCollision} from '../src/lib/goldsrc-assets/studio-bsp-walk.mjs'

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
  duration(walker,{forward:1,run:true},0.35)
  assert.ok(walker.origin[0]<=16)
  duration(walker,{forward:1,crouch:true,run:true},1.20)
  assert.ok(walker.origin[0]>60 && walker.crouched)
  walker.tick({},1/120)
  assert.ok(walker.crouched)
  duration(walker,{forward:1,run:true},1.4)
  assert.ok(walker.origin[0]>144 && !walker.crouched)
})
test('walk steps up a short obstacle without jumping',()=>{
  const col=parseBspWalkCollision(bsp([floor,stairs]))
  const walker=createBspWalker(col,col.spawnPoint([0,0,36]))
  duration(walker,{forward:1,run:true},0.35)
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
  duration(walker,{forward:1,crouch:true,run:true},2.1)
  assert.ok(walker.crouched && walker.origin[0]>180)
  walker.tick({},1/120)
  assert.equal(walker.crouched,false)
})

const approx=(actual,expected,tolerance=1e-6)=>assert.ok(Math.abs(actual-expected)<tolerance,`${actual} != ${expected}`)
test('PM_Accelerate and ground friction traces at cmd.msec=10',()=>{
  const col=parseBspWalkCollision(bsp([floor]))
  const w=createBspWalker(col,col.spawnPoint([0,0,36]))
  w.step({forward:1,run:true},10)
  approx(w.velocity[0],25)
  approx(w.origin[0],0.25)
  w.step({forward:1,run:true},10)
  approx(w.velocity[0],46)
  approx(w.origin[0],0.71)
  w.step({},10)
  approx(w.velocity[0],42)
  approx(w.origin[0],1.13)
  assert.ok(w.active)
  for(let i=0;i<20;i++) w.step({},10)
  assert.equal(w.active,false)
})
test('PM_AirAccelerate projection cap, strafe and half-gravity jump integration',()=>{
  const col=parseBspWalkCollision(bsp([floor]))
  const w=createBspWalker(col,col.spawnPoint([0,0,36]))
  const origin=w.origin[2]
  const impulse=Math.sqrt(2*800*45)
  w.step({jump:true,forward:1,run:true},10)
  approx(w.velocity[0],25)
  approx(w.velocity[2],impulse-8)
  approx(w.origin[2],origin+(impulse-4)*0.01)
  w.step({jump:true,forward:1,run:true},10)
  approx(w.velocity[0],30)
  w.step({jump:true,strafe:1,run:true},10)
  approx(w.velocity[1],-25)
  w.step({jump:true,strafe:1,run:true},10)
  approx(w.velocity[1],-30)
  let apex=w.origin[2]
  for(let i=0;i<140;i++) {w.step({jump:true},10);apex=Math.max(apex,w.origin[2])}
  approx(apex-origin,45,0.03)
  assert.ok(w.grounded && w.velocity[2]===0)
})
test('stock crouch interpolates for 400 ms on ground, but changes hull promptly in air',()=>{
  const col=parseBspWalkCollision(bsp([floor]))
  const w=createBspWalker(col,col.spawnPoint([0,0,36]))
  const origin=w.origin[2]
  for(let i=0;i<=20;i++) w.step({crouch:true},10)
  assert.equal(w.crouched,false)
  approx(w.eye[2]-origin,11)
  for(let i=21;i<=40;i++) w.step({crouch:true},10)
  assert.equal(w.crouched,true)
  approx(w.origin[2]-origin,-18)
  w.step({},10)
  approx(w.origin[2],origin)
  w.step({jump:true},10)
  const preDuck=w.origin[2]
  w.step({crouch:true},10)
  assert.ok(w.crouched && w.origin[2]>preDuck)
})
test('surf remains airborne on a steep face and inherits the plane-tangent velocity',()=>{
  const normal=[0.8,0,0.6], depth=p=>p[0]*normal[0]+p[2]*normal[2]
  const isSolid=p=>depth(p)<0
  const collision={isSolid,trace(start,end){
    if(isSolid(start)) return {point:start.slice(),fraction:0,normal:null,stuck:true}
    if(!isSolid(end)) return {point:end.slice(),fraction:1,normal:null,stuck:false}
    const fraction=Math.max(0,(depth(start)-0.03125)/(depth(start)-depth(end)))
    return {point:start.map((v,k)=>v+(end[k]-v)*fraction),fraction,normal,stuck:false}
  }}
  const w=createBspWalker(collision,[0,0,80])
  for(let i=0;i<65;i++) w.step({},10)
  assert.equal(w.grounded,false)
  assert.ok(w.velocity[0]>100 && w.origin[0]>20)
  assert.ok(depth(w.origin)>=0)
})
test('RAF adapter uses the same fixed command steps regardless of frame intervals',()=>{
  const col=parseBspWalkCollision(bsp([floor]))
  const start=col.spawnPoint([0,0,36])
  const a=createBspWalker(col,start), b=createBspWalker(col,start)
  const input={forward:1,run:true}
  for(let i=0;i<30;i++)a.tick(input,1/60)
  for(let i=0;i<60;i++)b.tick(input,1/120)
  approx(a.origin[0],b.origin[0])
  assert.equal(BSP_WALK_DEFAULTS.tickMs,8)
})
test('static water uses stock sink, pitch-oriented swim and type-specific swim impulse',()=>{
  const col={isSolid:()=>false, trace:(_start,point)=>({point,fraction:1,normal:null,stuck:false}),
    sampleWater:()=>({level:3,type:'water'})}
  const sink=createBspWalker(col,[0,0,50])
  sink.step({},10)
  approx(sink.velocity[2],-4.8)
  const swim=createBspWalker(col,[0,0,50])
  swim.step({forward:1,run:true,pitch:-Math.PI/2},10)
  approx(swim.velocity[2],20)
  approx(swim.origin[2],50.2)
  assert.equal(swim.medium,'water')
  for(const [type,impulse] of [['water',100],['slime',80],['lava',50]]) {
    const swimmer=createBspWalker({...col,sampleWater:()=>({level:2,type})},[0,0,50])
    swimmer.step({jump:true},10)
    // Stock branch sets z before applying water friction and idle wish.
    approx(swimmer.velocity[2],impulse*0.96)
  }
})
test('ladder turns toward-face velocity upward, strafes sideways, and jumps outward',()=>{
  const col={isSolid:()=>false, trace:(_start,point)=>({point,fraction:1,normal:null,stuck:false}),
    ladderAt:p=>p[0]>=-1?{normal:[-1,0,0]}:null}
  const w=createBspWalker(col,[0,0,80])
  w.step({forward:1},10)
  assert.equal(w.medium,'ladder')
  approx(w.velocity[2],200)
  approx(w.origin[2],82)
  w.step({strafe:1},10)
  approx(w.velocity[1],-200)
  w.step({jump:true},10)
  approx(w.velocity[0],-270)
  assert.ok(w.origin[0]<-1 && w.medium==='dry')
})
test('real ReGameDLL static ladder rises at 200 u/s with the geometry adapter',{
  skip:!process.env.GOLDSRC_REAL_BSP||!process.env.GOLDSRC_MOVEMENT_ENV_MODULE
},async()=>{
  const {createBspMovementEnvironment}=await import(process.env.GOLDSRC_MOVEMENT_ENV_MODULE)
  const bytes=readFileSync(process.env.GOLDSRC_REAL_BSP)
  const environment=createBspMovementEnvironment(bytes)
  assert.ok(environment.ladderCount>=2)
  const collision={...parseBspWalkCollision(bytes),...environment}
  const start=[-272,235.5,96], contact=environment.ladderAt(start)
  assert.equal(contact?.modelIndex,27)
  const w=createBspWalker(collision,start)
  const yaw=Math.atan2(-contact.normal[1],-contact.normal[0])
  for(let i=0;i<20;i++)w.step({forward:1,yaw,run:true},10)
  assert.equal(w.medium,'ladder')
  approx(w.origin[2],136)
})
