// Static GoldSrc BSP v30 world and brush collision. Format/behavior references:
// Valve HLSDK utils/common/bspfile.h + pm_shared/pm_shared.c; ReHLDS 3.15.0.896
// public/rehlds/bspfile.h + engine/model.cpp and pmovetst.cpp (hulls and local offsets).
// The dry-world movement below follows the stock ReGameDLL ground/air path; see provenance and limits below.
import { inverseStudioDoorPoint, rotateStudioDoorVector } from './studio-bsp-doors.mjs'
import { buildWalkHostage, collectWalkHostages, hostageOriginKey, traceWalkHostage, walkHostageContains } from './studio-bsp-hostages.mjs'
const SOLID = -2
const MAX_CLIPNODES = 32768
const MAX_PLANES = 32768
const MAX_DEPTH = 256
const MAX_STATIC_BRUSHES = 1024
const TRACE_BUDGET = 8192
const SKIN = 0.03125
const STAND_EYE = 28
const DUCK_EYE = 12
const CENTER_SHIFT = 18

const dot = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const add = (a,b,k=1) => [a[0]+b[0]*k,a[1]+b[1]*k,a[2]+b[2]*k]
const sub = (a,b) => [a[0]-b[0],a[1]-b[1],a[2]-b[2]]
const deltaZ = (p,dz) => [p[0],p[1],p[2]+dz]
const validPoint = p => p?.length === 3 && p.every(v => Number.isFinite(v) && Math.abs(v) <= 1e8)
const bad = reason => new Error('BSP walk: '+reason)

// Initial solidity, from ReGameDLL bmodels.cpp and func_break.cpp. A
// trigger-only breakable is still solid; triggers themselves aren't solids.
function isStaticSolidBrush(classname, flags) {
  switch (classname) {
    case 'func_wall':
    case 'func_breakable':
      return true
    case 'func_wall_toggle':
      return !(flags & (1 | 8)) // start off / ReGameDLL not solid
    case 'func_conveyor':
      return !(flags & 2) // not solid; conveyor motion is not simulated
    default:
      return false
  }
}

export function parseBspWalkCollision(bytes, entities=[], doors=null, travel=null, counterStrike=false) {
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
    if (depths[idx]) {
      if (level+depths[idx]-1>MAX_DEPTH) throw bad('overly deep clipnode graph')
      return depths[idx]
    }
    visiting[idx]=1
    const node=nodes[idx]
    const result=1+Math.max(depth(node.front,level+1),depth(node.back,level+1))
    visiting[idx]=0
    if (level+result-1>MAX_DEPTH) throw bad('overly deep clipnode graph')
    return depths[idx]=result
  }
  for (const root of [stand,duck]) {
    if (root<0 || root>=nodes.length) throw bad('invalid player hull root')
    depth(root,1)
  }

  const brushes=[]
  const triggerModels=new Set(doors?.triggers.map(trigger=>trigger.index))
  for(const model of travel?.volumeModels??[])triggerModels.add(model)
  const triggerBrushes=new Map()
  const pressureBrushes=new Map()
  for (const entity of entities) {
    if (brushes.length>=MAX_STATIC_BRUSHES) break
    // The renderer passes flat key/value records; the inspector preserves
    // an ordered array (including duplicate keys) in `fields`.
    if (!entity||typeof entity!=='object') continue
    const fields=new Map()
    for (const pair of Array.isArray(entity.fields)?entity.fields:Object.entries(entity)) {
      if (Array.isArray(pair)&&typeof pair[0]==='string'&&typeof pair[1]==='string')
        fields.set(pair[0].toLowerCase(),pair[1])
    }
    const classname=(fields.get('classname')??(typeof entity.classname==='string'?entity.classname:'')).toLowerCase()
    const match=/^\*([1-9]\d{0,3})$/.exec(fields.get('model')?.trim()??'')
    const model=match?Number(match[1]):-1
    if (model<1||model>=ml.count) continue
    const door=doors?.models.get(model)
    const trigger=triggerModels.has(model)&&classname.startsWith('trigger_')
    if (!trigger&&!door?.solid&&!isStaticSolidBrush(classname,Number(fields.get('spawnflags'))||0)) continue
    const origin=fields.has('origin')?fields.get('origin').trim().split(/\s+/).map(Number):[0,0,0]
    if (!validPoint(origin)) continue
    // Walls and conveyors reset angles on spawn. Breakables retain pitch and
    // roll; skip these unusual rotating hulls rather than guessing a transform.
    const angles=fields.get('angles')?.trim().split(/\s+/).map(Number)??[0,0,0]
    if (classname==='func_breakable'&&(!validPoint(angles)||angles[0]||angles[2])) continue
    const at=ml.start+64*model
    const min=[f32(at),f32(at+4),f32(at+8)],max=[f32(at+12),f32(at+16),f32(at+20)]
    const brushStand=i32(at+40),brushDuck=i32(at+48)
    if (!validPoint(min)||!validPoint(max)||min.some((n,k)=>n>=max[k])||
        [brushStand,brushDuck].some(root=>root<0||root>=nodes.length)) continue
    // Keep an invalid optional submodel from disabling the world hull. Reset
    // visitation marks after a rejected graph; depths only cache valid paths.
    try { depth(brushStand,1);depth(brushDuck,1) }
    catch { visiting.fill(0);continue }
    const radius=Math.hypot(...min.map((x,k)=>Math.max(Math.abs(x),Math.abs(max[k]))))
    const pressure=travel?.pressure.get(model)
    const brush={min,max,origin,door,model,radius,stand:brushStand,duck:brushDuck,pressure}
    if (trigger)triggerBrushes.set(model,brush)
    else brushes.push(brush)
    if (pressure&&classname==='func_breakable')pressureBrushes.set(model,brush)
  }

  function contents(p,index) {
    while(index>=0) {
      const {plane,front,back}=nodes[index]
      index=dot(plane.n,p)>=plane.d?front:back
    }
    return index
  }

  function traceHull(start,end,root) {
    if (contents(start,root)===SOLID)
      return {point:start.slice(),fraction:0,normal:null,stuck:true}
    const dir=sub(end,start)
    const stack=[{idx:root,lo:0,hi:1,normal:null}]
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
    if (!first) return contents(end,root)===SOLID
      ? {point:start.slice(),fraction:0,normal:null,stuck:true}
      : {point:end.slice(),fraction:1,normal:null,stuck:false}
    const denom=Math.abs(dot(first.normal,dir))
    const fraction=Math.max(0,first.lo-(denom>0?SKIN/denom:0))
    const point=add(start,dir,fraction)
    // An earlier shallow plane may be crossed by backing off along the ray.
    if (contents(point,root)===SOLID) return {point:start.slice(),fraction:0,normal:first.normal,stuck:false}
    return {point,fraction,normal:first.normal,stuck:false}
  }

  function nearBrush(brush,a,b,crouched) {
    // BSP model bounds plus compiled player hull extents and link allowance.
    const margin=[17,17,crouched?19:37]
    const moved=brush.door?.pose.position??brush.origin
    return margin.every((m,k)=>{
      const lo=brush.door?.rotates?-brush.radius:brush.min[k],hi=brush.door?.rotates?brush.radius:brush.max[k]
      return Math.max(a[k],b[k])>=moved[k]+lo-m&&Math.min(a[k],b[k])<=moved[k]+hi+m
    })
  }
  const local=(brush,p)=>brush.door?inverseStudioDoorPoint(brush.door.pose,p):sub(p,brush.origin)
  const solidBrush=(brush,p,crouched)=>!brush.pressure?.broken&&nearBrush(brush,p,p,crouched)&&contents(local(brush,p),crouched?brush.duck:brush.stand)===SOLID
  function isSolid(p,crouched=false) {
    if (!validPoint(p)||contents(p,crouched?duck:stand)===SOLID) return true
    return brushes.some(brush=>solidBrush(brush,p,crouched))||
      hostages.some(actor=>walkHostageContains(crouched?actor.duck:actor.stand,p))
  }
  const doorsByIndex=new Map(brushes.filter(brush=>brush.door).map(brush=>[brush.model,brush]))
  function doorBlocked(index,p,crouched) {
    const brush=doorsByIndex.get(index)
    return Boolean(brush&&solidBrush(brush,p,crouched))
  }
  function triggerTouch(index,p,crouched) {
    const brush=triggerBrushes.get(index)
    return Boolean(brush&&solidBrush(brush,p,crouched))
  }
  function pressureContact(index,p,crouched) {
    const brush=pressureBrushes.get(index)
    if(!brush||brush.pressure.broken||p[2]-(crouched?18:36)<brush.origin[2]+brush.max[2]-2)return false
    const end=deltaZ(p,-2)
    if(!nearBrush(brush,p,end,crouched))return false
    const hit=traceHull(local(brush,p),local(brush,end),crouched?brush.duck:brush.stand)
    return hit.fraction<1&&(hit.normal?.[2]??0)>=.7
  }
  function touchDoors(p,crouched) {
    const nearby=[]
    for (const [index,brush] of doorsByIndex) {
      if (!nearBrush(brush,p,p,crouched))continue
      const root=crouched?brush.duck:brush.stand
      const a=local(brush,p)
      const touching=[[2,0,0],[-2,0,0],[0,2,0],[0,-2,0],[0,0,2],[0,0,-2]]
        .some(v=>traceHull(a,add(a,v),root).fraction<1)
      if (touching)nearby.push(index)
    }
    return nearby
  }
  function traceMap(start,end,crouched=false) {
    if (!validPoint(start)||!validPoint(end)) return {point:start.slice(),fraction:0,normal:null,stuck:true}
    let best=traceHull(start,end,crouched?duck:stand)
    if (best.stuck) return best
    for (const brush of brushes) {
      if (brush.pressure?.broken) continue
      if (!nearBrush(brush,start,best.point,crouched)) continue
      const hit=traceHull(local(brush,start),local(brush,end),crouched?brush.duck:brush.stand)
      if (hit.stuck||hit.fraction<best.fraction) {
        const pose=brush.door?.pose
        best={...hit,point:add(start,sub(end,start),hit.fraction),
          normal:hit.normal&&pose?rotateStudioDoorVector(pose.matrix,hit.normal):hit.normal}
      }
      if (best.stuck) break
    }
    return best
  }
  // Read-only resting support for point-size armoury previews. Use world
  // and solid BSP brush hull 0, not player-expanded hulls or NPC boxes.
  function tracePickupPoint(start,end,worldPoint,modelPoint) {
    let best=worldPoint(start,end)
    if(best.stuck||!validPoint(start)||!validPoint(end))return best
    for(const brush of brushes){
      if(brush.pressure?.broken||!nearBrush(brush,start,add(start,sub(end,start),best.fraction),false))continue
      const hit=modelPoint(brush.model,local(brush,start),local(brush,end))
      if(!hit)continue
      if(hit.stuck)return hit
      if(hit.fraction<best.fraction)best=brush.door&&hit.normal
        ? {...hit,normal:rotateStudioDoorVector(brush.door.pose.matrix,hit.normal)}
        : hit
    }
    return best
  }

  const hostageHeights=new Map(),hostages=[]
  for(const origin of collectWalkHostages(entities,counterStrike)){
    // DROP_TO_FLOOR sweeps 256 units with the standing BSP hull for a
    // 20×20×62 actor. The stock engine offsets hull 1 by the difference
    // between its [-16,-16,-36] mins and hostage [-10,-10,0] mins.
    const probe=add(origin,[6,6,36])
    const hit=traceMap(probe,deltaZ(probe,-256))
    const feet=!hit.stuck&&hit.fraction<1?[origin[0],origin[1],hit.point[2]-36]:origin
    hostageHeights.set(hostageOriginKey(origin),feet[2])
    hostages.push(buildWalkHostage(feet))
  }
  function trace(start,end,crouched=false) {
    let best=traceMap(start,end,crouched)
    if(best.stuck)return best
    for(const actor of hostages){
      const hit=traceWalkHostage(crouched?actor.duck:actor.stand,start,end)
      if(hit?.stuck)return hit
      if(hit&&hit.fraction<best.fraction)best=hit
    }
    return best
  }
  const hostageRestHeight=origin=>hostageHeights.get(hostageOriginKey(origin))??null

  // Entity origins can be a little below the expanded floor (compiler or spawn placement).
  // Only accept a nearby standable floor with a typical walkable slope.
  function spawnPoint(origin) {
    if(!validPoint(origin)) return null
    for(const rise of [0,1,2,4,8,12,18,24,36,48]) {
      const p=deltaZ(origin,rise+0.0625)
      if(isSolid(p)) continue
      const floor=trace(p,deltaZ(p,-96))
      if (floor.normal?.[2]>=0.7) return floor.point
    }
    // Drop-spawn maps put the spawn high up in a narrow service shaft. Keep
    // the authored position (do not skip the triggers below it) when its
    // standing hull is clear and the shaft has a reachable floor.
    if(!isSolid(origin)){
      const floor=trace(origin,deltaZ(origin,-1024))
      if(!floor.stuck&&floor.normal?.[2]>=.7)return origin.slice()
    }
    return null
  }
  return {trace,spawnPoint,isSolid,touchDoors,doorBlocked,triggerTouch,pressureContact,travel,hostageRestHeight,tracePickupPoint}
}

// Behavior reference (not a copy): ReGameDLL_CS, MIT, 781a68ae1c6fb652cf4fbc894970b4fb4dde19f9,
// regamedll/pm_shared/pm_shared.cpp and pm_shared.h, dlls/game.cpp. Engine movevars
// from ReHLDS 3.15.0.896 sv_user.cpp/sv_phys.cpp/sv_main.cpp. Valve HLSDK
// cross-check only; Counter-Strike stamina and usual max speeds differ.
// Scope: static BSP, player friction 1, dry ground/air plus stock swim and
// ladder velocity with optional probes. World-hull currents use a single
// basevelocity contribution per command; native engine basevelocity carry and
// repetition, dynamic entities, scripts, and engine/client cmd stream omitted.
export const BSP_WALK_DEFAULTS = Object.freeze({
  gravity:800, friction:4, edgeFriction:2, stopSpeed:100, accelerate:10,
  airAccelerate:10, airWishLimit:30, stepSize:18, maxVelocity:2000,
  maxSpeed:250, walkFraction:0.52, jumpHeight:45, duckFraction:0.333,
  duckMs:400, bunnyMax:1.2, bunnyCrop:0.8, jumpStaminaMs:1315.789429,
  tickMs:8, fixedUnduck:false, climbSpeed:200, ladderJumpSpeed:270
})
const scale = (v,k) => v.map(x=>x*k)
const xyDistanceSq = (a,b) => (a[0]-b[0])**2+(a[1]-b[1])**2
const cross = (a,b) => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
const landed = trace => (trace.normal?.[2]??0)>=0.7 && !trace.stuck

function clipped(v,n) {
  return add(v,n,-dot(v,n)).map(x=>Math.abs(x)<0.1?0:x)
}

/** Convert an editor camera eye into a standing hull center without
 * searching or snapping to a floor. A clear air/water position is valid. */
export function bspWalkOriginAtEye(collision, eye) {
  if(!collision || !validPoint(eye)) return null
  const origin=deltaZ(eye,-STAND_EYE)
  return validPoint(origin)&&!collision.isSolid(origin,false) ? origin : null
}

export function createBspWalker(collision, spawn, options={}) {
  const settings={...BSP_WALK_DEFAULTS,...options}
  let origin=spawn.slice(), velocity=[0,0,0], grounded=true, crouched=false, eyeOffset=STAND_EYE
  let jumpHeld=false, duckHeld=false, duckStarted=false, duckElapsed=0, stamina=0
  let remainingMs=0, pendingJump=false, medium='dry', landingRoll=0
  let waterJumpMs=0, waterJumpPush=[0,0,0]
  let pushCarry=[0,0,0], triggerActive=false, newView=null
  const sampleWater=()=>collision.sampleWater?.(origin,crouched,eyeOffset)??{level:0,type:'water'}

  function categorize() {
    if(velocity[2]>180) { grounded=false; return }
    const below=collision.trace(origin,deltaZ(origin,-2),crouched)
    grounded=landed(below)
    if(grounded) {
      waterJumpMs=0
      if(sampleWater().level<2) origin=below.point
    }
  }

  function duck(held,msecs) {
    const changed=held&&!duckHeld
    duckHeld=held
    if(duckStarted) duckElapsed+=msecs
    if(!held) {
      if(!duckStarted&&!crouched) return 1
      // mp_unduck_method=0 keeps the historical partial ground-duck release
      // behavior (small lift). The fixed mode just clears partial duck state.
      const fixedPartial=settings.fixedUnduck&&!crouched
      const next=grounded&&!fixedPartial?deltaZ(origin,CENTER_SHIFT):origin
      if(fixedPartial||(!collision.isSolid(next,crouched)&&!collision.isSolid(next,false))) {
        origin=next
        eyeOffset=STAND_EYE
        crouched=false
        duckStarted=false
        categorize()
      }
      return settings.duckFraction
    }
    if(changed&&!crouched) { duckStarted=true; duckElapsed=0 }
    if(!duckStarted) return settings.duckFraction
    if(!grounded||duckElapsed>=settings.duckMs) {
      crouched=true
      duckStarted=false
      eyeOffset=DUCK_EYE
      if(grounded) {
        origin=deltaZ(origin,-CENTER_SHIFT)
        // Model the short upward search PM_FixPlayerCrouchStuck does after a
        // change to the small hull, restricted to static geometry.
        if(collision.isSolid(origin,true)) {
          const start=origin
          for(let offset=1;offset<=36;offset++) {
            const candidate=deltaZ(start,offset)
            if(!collision.isSolid(candidate,true)) { origin=candidate; break }
          }
        }
        categorize()
      }
    } else {
      const t=duckElapsed/settings.duckMs
      const blend=t*t*(3-2*t)
      eyeOffset=STAND_EYE+(DUCK_EYE-CENTER_SHIFT-STAND_EYE)*blend
    }
    return settings.duckFraction
  }

  function friction(dt) {
    const speed=Math.hypot(...velocity)
    if(speed<0.1) return
    const frontFoot=deltaZ(add(origin,velocity,16/speed),crouched?-18:-36)
    const edge=!collision.isSolid(frontFoot,crouched)
      && collision.trace(frontFoot,deltaZ(frontFoot,-34),crouched).fraction===1
    const drop=Math.max(speed,settings.stopSpeed)*settings.friction*(edge?settings.edgeFriction:1)*dt
    velocity=scale(velocity,Math.max(0,1-drop/speed))
  }

  function accelerate(input,duckFactor,isAir,dt) {
    const f=Number.isFinite(input.forward)?input.forward:0
    const s=Number.isFinite(input.strafe)?input.strafe:0
    const yaw=Number.isFinite(input.yaw)?input.yaw:0
    const magnitude=Math.hypot(f,s)
    if(!magnitude) return
    const c=Math.cos(yaw), n=Math.sin(yaw)
    const wishDirection=[(c*f+n*s)/magnitude,(n*f-c*s)/magnitude,0]
    // The viewer substitutes a configurable UI speed profile for usercmd axes.
    // 250 is one neutral CS loadout preset, not every weapon's maxspeed.
    const wish=Math.min(1,magnitude)*settings.maxSpeed*(input.run?1:settings.walkFraction)*duckFactor
    const limit=isAir?Math.min(settings.airWishLimit,wish):wish
    const gain=Math.min(limit-dot(velocity,wishDirection),
      (isAir?settings.airAccelerate:settings.accelerate)*wish*dt)
    if(gain>0) velocity=add(velocity,wishDirection,gain)
  }

  function slide(dt) {
    const before=velocity
    let base=velocity, time=dt, planes=[], travel=0
    for(let i=0;i<4;i++) {
      if(!velocity.some(Boolean)) break
      const hit=collision.trace(origin,add(origin,velocity,time),crouched)
      if(hit.stuck) { velocity=[0,0,0]; return }
      travel+=hit.fraction
      if(hit.fraction>0) {
        origin=hit.point
        base=velocity
        planes=[]
      }
      if(!hit.normal||hit.fraction===1) break
      time*=1-hit.fraction
      planes.push(hit.normal)
      if(planes.length===1&&!grounded) {
        // With player friction 1, overbounce is 1 on wall and floor.
        base=velocity=clipped(base,planes[0])
        continue
      }
      let candidate=null, last=base
      for(const plane of planes) {
        last=clipped(base,plane)
        if(planes.every(other=>other===plane||dot(last,other)>=0)) { candidate=last; break }
      }
      if(!candidate&&planes.length===2) {
        const crease=cross(planes[0],planes[1])
        candidate=scale(crease,dot(crease,last))
      }
      if(!candidate||dot(candidate,before)<=0) { velocity=[0,0,0]; break }
      velocity=candidate
    }
    if(travel===0) velocity=[0,0,0]
  }

  function walk(dt) {
    if(Math.hypot(velocity[0],velocity[1])<1) { velocity=[0,0,0]; return }
    const straight=collision.trace(origin,add(origin,velocity,dt),crouched)
    if(straight.fraction===1) { origin=straight.point; return }
    const start=origin, startVelocity=velocity
    slide(dt)
    const flat=origin, flatVelocity=velocity
    const up=collision.trace(start,deltaZ(start,settings.stepSize),crouched)
    origin=up.stuck?start:up.point
    velocity=startVelocity
    slide(dt)
    const down=collision.trace(origin,deltaZ(origin,-settings.stepSize),crouched)
    if(landed(down)&&xyDistanceSq(down.point,start)>=xyDistanceSq(flat,start)) {
      origin=down.point
      velocity[2]=flatVelocity[2]
    } else {
      origin=flat
      velocity=flatVelocity
    }
  }

  function viewAxes(input) {
    const yaw=Number.isFinite(input.yaw)?input.yaw:0
    const pitch=Number.isFinite(input.pitch)?input.pitch:0
    return {
      forward:[Math.cos(yaw)*Math.cos(pitch),Math.sin(yaw)*Math.cos(pitch),-Math.sin(pitch)],
      right:[Math.sin(yaw),-Math.cos(yaw),0],
    }
  }

  function swim(input,duckFactor,dt,water,base) {
    if(input.jump&&!waterJumpMs) {
      grounded=false
      velocity[2]=water.type==='slime'?80:water.type==='lava'?50:100
    }
    const {forward,right}=viewAxes(input)
    const f=input.forward||0, s=input.strafe||0, up=input.up||0
    const commandSpeed=settings.maxSpeed*(input.run?1:settings.walkFraction)*duckFactor
    let wish=add(scale(forward,f*commandSpeed),right,s*commandSpeed)
    wish[2]+=(!f&&!s&&!up)?-60:up*commandSpeed
    const length=Math.hypot(...wish)
    const target=Math.min(settings.maxSpeed,length)*0.8
    // PM_WaterMove applies fluid friction to world velocity, then the
    // caller pulls the base drift out to retain player-relative velocity.
    velocity=scale(add(velocity,base),Math.max(0,1-settings.friction*dt))
    const speed=Math.hypot(...velocity)
    const gain=Math.min(target-speed,settings.accelerate*dt*target)
    if(length&&gain>0) velocity=add(velocity,wish,gain/length)
    const destination=add(origin,velocity,dt)
    const traced=collision.trace(deltaZ(destination,settings.stepSize+1),destination,crouched)
    if(traced.stuck) slide(dt)
    else origin=traced.point
    velocity=sub(velocity,base)
    categorize()
  }

  function ladderMove(input,ladder,dt,base) {
    const n=ladder.normal
    if(!validPoint(n)||Math.abs(Math.hypot(...n)-1)>0.02) return false
    if(input.jump) {
      velocity=scale(n,settings.ladderJumpSpeed)
      return false
    }
    const {forward,right}=viewAxes(input)
    const speed=Math.min(settings.maxSpeed,settings.climbSpeed)*(crouched?settings.duckFraction:1)
    const wanted=add(scale(forward,Math.sign(input.forward||0)*speed),right,Math.sign(input.strafe||0)*speed)
    const normalSpeed=dot(wanted,n)
    const lateral=add(wanted,n,-normalSpeed)
    const perpendicular=cross([0,0,1],n)
    const norm=Math.hypot(...perpendicular)
    const up=norm>0?cross(n,scale(perpendicular,1/norm)):[0,0,0]
    velocity=add(lateral,up,-normalSpeed)
    const onFloor=collision.pointContents?.(deltaZ(origin,crouched?-19:-37))===SOLID
    if(onFloor&&normalSpeed>0) velocity=add(velocity,n,settings.climbSpeed)
    velocity=add(velocity,base)
    slide(dt)
    velocity=sub(velocity,base)
    return true
  }

  function tryWaterExit(input) {
    if(!collision.tracePoint||waterJumpMs||velocity[2]<-180) return
    const yaw=Number.isFinite(input.yaw)?input.yaw:0
    const front=[Math.cos(yaw),Math.sin(yaw),0]
    if(dot(velocity,front)<0) return
    const chest=deltaZ(origin,8)
    const wall=collision.tracePoint(chest,add(chest,front,24))
    if(wall.stuck||wall.fraction>=1||!wall.normal||Math.abs(wall.normal[2])>=0.1) return
    const head=deltaZ(origin,crouched?18:36)
    const exit=collision.tracePoint(head,add(head,front,24))
    if(exit.stuck||exit.normal||exit.fraction!==1) return
    waterJumpMs=2000
    waterJumpPush=scale(wall.normal,-50)
    velocity[2]=225
    jumpHeld=true
  }

  function simulate(input,msecs) {
    const dt=msecs/1000
    const travel=collision.travel?.sample(msecs,origin,crouched,collision)
    const warp=travel?.teleport
    if(warp){
      origin=warp.origin.slice()
      grounded=false
      waterJumpMs=0
      waterJumpPush=[0,0,0]
      landingRoll=0
      if(!warp.keep){
        velocity=[0,0,0]
        pushCarry=[0,0,0]
      }
      if(warp.redirect!==null){
        const speed=Math.hypot(velocity[0],velocity[1])
        velocity[0]=Math.cos(warp.redirect)*speed
        velocity[1]=Math.sin(warp.redirect)*speed
      }
      if(warp.angles)newView=warp.angles.slice()
      return
    }
    const thrust=travel?.base??[0,0,0]
    triggerActive=thrust.some(n=>n!==0)
    // Server RunCmd transfers the last linked base velocity once when the
    // push stops; dry gravity already consumed its Z component last command.
    if(!triggerActive&&pushCarry.some(n=>n!==0))
      velocity=add(velocity,pushCarry,1+dt*.5)
    if(travel?.kick.some(n=>n!==0))velocity=add(velocity,travel.kick)
    stamina=Math.max(0,stamina-msecs)
    // ReGameDLL 5.30.0.814 PM_DropPunchAngle. This is view state only.
    landingRoll=Math.max(0,landingRoll-(10+landingRoll*0.5)*dt)
    const wasGrounded=grounded
    const fallSpeed=-velocity[2]
    categorize()
    const ladder=collision.ladderAt?.(origin,crouched)
    const duckFactor=duck(!!input.crouch,msecs)
    if(ladder&&ladderMove(input,ladder,dt,thrust)) {
      pushCarry=thrust
      medium='ladder'
      if(!input.jump) jumpHeld=false
      return
    }
    const water=sampleWater()
    pushCarry=water.level>=2?thrust:[thrust[0],thrust[1],0]
    if(waterJumpMs>0) {
      medium=water.level?'water':'dry'
      waterJumpMs=Math.max(0,waterJumpMs-msecs)
      if(!water.level) waterJumpMs=0
      velocity[0]=waterJumpPush[0]
      velocity[1]=waterJumpPush[1]
      // PM_WaterJump runs a player-hull slide and returns before ordinary
      // gravity, friction or acceleration. Collision still limits the lift.
      slide(dt)
      return
    }
    const base=validPoint(water.current)?add(water.current,thrust):thrust
    if(water.level>=2) {
      medium='water'
      if(water.level===2) tryWaterExit(input)
      swim(input,duckFactor,dt,water,base)
      if(!input.jump) jumpHeld=false
      return
    }
    medium='dry'
    const decay=settings.gravity*dt/2
    velocity[2]-=decay-base[2]*dt
    const staminaRatio=1-stamina*0.00019
    if(input.jump&&!jumpHeld&&grounded&&!ladder) {
      grounded=false
      const speed=Math.hypot(...velocity)
      const cap=settings.maxSpeed*settings.bunnyMax
      if(cap>0&&speed>cap) velocity=scale(velocity,cap*settings.bunnyCrop/speed)
      // PM_Jump itself subtracts a half-gravity step before PM_AirMove.
      velocity[2]=Math.sqrt(2*800*settings.jumpHeight)*staminaRatio-decay
      stamina=settings.jumpStaminaMs
    }
    jumpHeld=!!input.jump
    if(grounded) {
      velocity[2]=0
      friction(dt)
      velocity=scale(velocity,staminaRatio)
    }
    velocity=velocity.map(v=>Math.max(-settings.maxVelocity,Math.min(settings.maxVelocity,v)))
    accelerate(input,duckFactor,!grounded,dt)
    const horizontalBase=[base[0],base[1],0]
    velocity=add(velocity,horizontalBase)
    if(grounded) walk(dt)
    else slide(dt)
    categorize()
    velocity=sub(velocity,horizontalBase)
    // ReGameDLL PM_CheckFalling: one roll impulse on contact at >=250 u/s.
    // Cap unusually large drops for comfort in the browser preview.
    if(!wasGrounded&&grounded&&fallSpeed>=250) landingRoll=Math.min(8,fallSpeed*0.013)
    velocity[2]=grounded?0:Math.max(-settings.maxVelocity,Math.min(settings.maxVelocity,velocity[2]-decay))
  }

  return {
    /** Renderer adapter: fixed nominal 125 Hz, independent of RAF refresh. */
    tick(input,seconds) {
      if(!Number.isFinite(seconds)||seconds<=0) return
      const commandMs=Number.isFinite(settings.tickMs)&&settings.tickMs>=1?settings.tickMs:8
      if(input.jump&&!jumpHeld) pendingJump=true
      remainingMs+=Math.min(0.06,seconds)*1000
      while(remainingMs+1e-8>=commandMs) {
        const view=newView?{yaw:newView[1]*Math.PI/180,pitch:newView[0]*Math.PI/180}:{}
        simulate({...input,...view,jump:!!input.jump||pendingJump},commandMs)
        pendingJump=false
        remainingMs-=commandMs
      }
    },
    /** Deterministic cmd.msec-sized trace entry for verification. */
    step(input,msec) {
      if(Number.isInteger(msec)&&msec>=1&&msec<=60) simulate(input,msec)
    },
    get medium() { return medium },
    get waterJumping() { return waterJumpMs>0 },
    get grounded() { return grounded },
    get landingRoll() { return landingRoll },
    get crouched() { return crouched },
    get active() { return triggerActive||collision.travel?.active||landingRoll>0||waterJumpMs>0||medium==='water'||(medium==='dry'&&!grounded)||duckStarted||Math.hypot(...velocity)>=0.1 },
    takeTeleportView() {const view=newView;newView=null;return view},
    get origin() { return origin.slice() },
    get velocity() { return velocity.slice() },
    get eye() { return deltaZ(origin,eyeOffset) }
  }
}
