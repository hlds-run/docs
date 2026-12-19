// Static GoldSrc BSP v30 world collision. Format/size references:
// Valve HLSDK utils/common/bspfile.h + pm_shared/pm_shared.c; ReHLDS 3.15.0.896
// public/rehlds/bspfile.h + engine/model.cpp (human and duck hull assignments).
// Movement intentionally approximates a playtest, not the GoldSrc client.
const SOLID = -2
const MAX_CLIPNODES = 32768
const MAX_PLANES = 32768
const MAX_DEPTH = 256
const TRACE_BUDGET = 8192
const SKIN = 0.03125
const STEP = 18
const STAND_EYE = 28
const DUCK_EYE = 12
const CENTER_SHIFT = 18

const dot = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const add = (a,b,k=1) => [a[0]+b[0]*k,a[1]+b[1]*k,a[2]+b[2]*k]
const sub = (a,b) => [a[0]-b[0],a[1]-b[1],a[2]-b[2]]
const deltaZ = (p,dz) => [p[0],p[1],p[2]+dz]
const validPoint = p => p?.length === 3 && p.every(v => Number.isFinite(v) && Math.abs(v) <= 1e8)
const bad = reason => new Error('BSP walk: '+reason)

export function parseBspWalkCollision(bytes) {
  const view = new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
  const i32 = p => view.getInt32(p,true)
  const i16 = p => view.getInt16(p,true)
  const f32 = p => view.getFloat32(p,true)
  if (view.byteLength < 124 || i32(0) !== 30) throw bad('expected BSP v30')
  function lump(id,stride,max) {
    const start=i32(4+id*8), size=i32(8+id*8), count=size/stride
    if (start < 124 || size < 0 || start+size > view.byteLength || !Number.isInteger(count) || count > max)
      throw bad('invalid collision lump '+id)
    return {start,count,end:start+size}
  }
  const pl=lump(1,20,MAX_PLANES), cl=lump(9,8,MAX_CLIPNODES), ml=lump(14,64,4096)
  if (!pl.count || !cl.count || !ml.count) throw bad('no world collision hulls')
  for (const [a,b] of [[pl,cl],[pl,ml],[cl,ml]])
    if (a.start < b.end && b.start < a.end) throw bad('overlapping collision lumps')
  const planes = Array.from({length:pl.count},(_,i) => {
    const p=pl.start+i*20, raw=[f32(p),f32(p+4),f32(p+8)], len=Math.hypot(...raw), distance=f32(p+12)
    if (!Number.isFinite(len) || len < 0.99 || len > 1.01 || !Number.isFinite(distance) || Math.abs(distance)>1e8)
      throw bad('invalid plane')
    return {n:raw.map(v=>v/len),d:distance/len}
  })
  const nodes=Array.from({length:cl.count},(_,i) => {
    const p=cl.start+i*8, plane=i32(p), front=i16(p+4), back=i16(p+6)
    if (plane<0 || plane>=planes.length || [front,back].some(n=>n < -15 || n>=cl.count))
      throw bad('invalid clipnode reference')
    return {plane:planes[plane],front,back}
  })
  const stand=i32(ml.start+40), duck=i32(ml.start+48)
  const depths=new Uint16Array(nodes.length), visiting=new Uint8Array(nodes.length)
  function depth(idx,level) {
    if (idx<0) return 0
    if (level>MAX_DEPTH || visiting[idx]) throw bad('cyclic or overly deep clipnode graph')
    if (depths[idx]) return depths[idx]
    visiting[idx]=1
    const node=nodes[idx]
    const result=1+Math.max(depth(node.front,level+1),depth(node.back,level+1))
    visiting[idx]=0
    if (result>MAX_DEPTH) throw bad('overly deep clipnode graph')
    return depths[idx]=result
  }
  for (const root of [stand,duck]) {
    if (root<0 || root>=nodes.length) throw bad('invalid player hull root')
    depth(root,1)
  }

  function contents(p,crouched) {
    let index=crouched?duck:stand
    while(index>=0) {
      const {plane,front,back}=nodes[index]
      index=dot(plane.n,p)>=plane.d?front:back
    }
    return index
  }

  function trace(start,end,crouched=false) {
    if (!validPoint(start) || !validPoint(end) || contents(start,crouched)===SOLID)
      return {point:start.slice(),fraction:0,normal:null,stuck:true}
    const dir=sub(end,start)
    const stack=[{idx:crouched?duck:stand,lo:0,hi:1,normal:null}]
    let first=null,budget=TRACE_BUDGET
    while(stack.length && --budget) {
      const {idx,lo,hi,normal}=stack.pop()
      if (idx<0) {
        if(idx===SOLID) { first={lo,normal}; break }
        continue
      }
      const {plane,front,back}=nodes[idx], base=dot(plane.n,start)-plane.d, span=dot(plane.n,dir)
      const near=base+span*lo, far=base+span*hi
      // Account for rounding at a split. Never push a zero-width far half.
      if ((near>=0 && far>=0) || (near<0 && far<0) || span===0) {
        stack.push({idx:near>=0?front:back,lo,hi,normal})
        continue
      }
      const split=Math.min(hi,Math.max(lo,-base/span))
      const startFront=span<0
      if (hi>split || (hi===split && far===0 && !startFront)) stack.push({idx:startFront?back:front,lo:split,hi,normal:startFront?plane.n:plane.n.map(v=>-v)})
      if (split>lo) stack.push({idx:startFront?front:back,lo,hi:split,normal})
    }
    if (!budget || (first && !first.normal))
      return {point:start.slice(),fraction:0,normal:null,stuck:true}
    if (!first) return contents(end,crouched)===SOLID
      ? {point:start.slice(),fraction:0,normal:null,stuck:true}
      : {point:end.slice(),fraction:1,normal:null,stuck:false}
    const denom=Math.abs(dot(first.normal,dir))
    const fraction=Math.max(0,first.lo-(denom>0?SKIN/denom:0))
    const point=add(start,dir,fraction)
    // An earlier shallow plane may be crossed by backing off along the ray.
    if (contents(point,crouched)===SOLID) return {point:start.slice(),fraction:0,normal:first.normal,stuck:false}
    return {point,fraction,normal:first.normal,stuck:false}
  }

  // Entity origins can be a little below the expanded floor (compiler or spawn placement).
  // Only accept a nearby standable floor with a typical walkable slope.
  function spawnPoint(origin) {
    if(!validPoint(origin)) return null
    for(const rise of [0,1,2,4,8,12,18,24,36,48]) {
      const p=deltaZ(origin,rise+0.0625)
      if(contents(p,false)===SOLID) continue
      const floor=trace(p,deltaZ(p,-96))
      if (floor.normal?.[2]>=0.7) return floor.point
    }
    return null
  }
  return {trace,spawnPoint,isSolid:(p,crouched=false)=>!validPoint(p)||contents(p,crouched)===SOLID}
}

export function createBspWalker(collision, spawn) {
  let position=spawn.slice(), vertical=0,crouched=false,grounded=true
  let jumpHeld=false
  function move(delta) {
    let remaining=delta, landed=false
    const planes=[]
    for(let i=0;i<4;i++) {
      if(Math.hypot(...remaining)<1e-5) break
      const hit=collision.trace(position,add(position,remaining),crouched)
      position=hit.point
      if(hit.stuck || !hit.normal) break
      const n=hit.normal
      if(n[2]>=0.7 && vertical<=0) { landed=true; vertical=0 }
      if(n[2]<=-0.7 && vertical>0) vertical=0
      planes.push(n)
      remaining=remaining.map(v=>v*(1-hit.fraction))
      for(const plane of planes) {
        const into=dot(remaining,plane)
        if(into<0) remaining=add(remaining,plane,-into)
      }
      // In an inside corner don't oscillate between previously blocked planes.
      if(planes.some(plane=>dot(remaining,plane)<-1e-5)) break
    }
    return landed
  }

  function advance(input,dt,jump) {
    const {forward=0,strafe=0,yaw=0,run=false,crouch=false}=input
    if(crouch!==crouched) {
      const next=deltaZ(position,crouch?-CENTER_SHIFT:CENTER_SHIFT)
      if(!collision.isSolid(next,crouch)) { position=next; crouched=crouch }
    }
    if(jump && grounded && !crouched) { vertical=270; grounded=false }
    const before=position
    const speed=crouched?93:run?250:155, step=speed*dt/Math.max(1,Math.hypot(forward,strafe))
    const delta=[step*(Math.cos(yaw)*forward+Math.sin(yaw)*strafe),step*(Math.sin(yaw)*forward-Math.cos(yaw)*strafe),0]
    if(delta[0] || delta[1]) {
      move(delta)
      const flat=position, flatDist=dot(sub(flat,before),delta), want=dot(delta,delta)
      if(grounded && flatDist < want-0.0001) {
        const rise=collision.trace(before,deltaZ(before,STEP),crouched)
        if(!rise.stuck && rise.fraction>0.01) {
          position=rise.point
          move(delta)
          const floor=collision.trace(position,deltaZ(position,-STEP-2),crouched)
          if(floor.normal?.[2]>=0.7 && floor.point[2]>=before[2]-2 && dot(sub(floor.point,before),delta)>flatDist)
            position=floor.point
          else position=flat
        }
      }
    }
    // A small snap follows descending stair treads; use hull sweep, not render triangles.
    if(grounded) {
      const floor=collision.trace(position,deltaZ(position,-STEP),crouched)
      if(floor.normal?.[2]>=0.7) { position=floor.point; return }
    }
    vertical=Math.max(-950,vertical-800*dt)
    grounded=move([0,0,vertical*dt])
  }

  return {
    tick(input,seconds) {
      if(!Number.isFinite(seconds)||seconds<=0)return
      const duration=Math.min(0.06,seconds), substeps=Math.ceil(duration*120)
      const jump=!!input.jump && !jumpHeld
      jumpHeld=!!input.jump
      for(let i=0;i<substeps;i++) advance(input,duration/substeps,jump && i===0)
    },
    get grounded() { return grounded },
    get crouched() { return crouched },
    get origin() { return position.slice() },
    get eye() { return deltaZ(position,crouched?DUCK_EYE:STAND_EYE) }
  }
}
