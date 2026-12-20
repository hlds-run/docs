// Local-player subset of ReGameDLL 5.30.0.814 triggers.cpp / func_break.cpp:
// inline teleport and push hulls plus pressure-only structural breakables.
// No outputs to arbitrary game entities, item/damage rules, sounds or scripts.
const MAX_INLINE=1024, MAX_POINT=1e8
const zero=[0,0,0]
const normalize=s=>typeof s==='string'?s.trim().toLowerCase():''
const valid=p=>Array.isArray(p)&&p.length===3&&p.every(n=>Number.isFinite(n)&&Math.abs(n)<MAX_POINT)
const scalar=(s,fallback=0)=>typeof s==='string'&&s.trim()&&Number.isFinite(Number(s))?Number(s):fallback
const vector=s=>{
  const parts=typeof s==='string'?s.trim().split(/\s+/).map(Number):null
  return valid(parts)?parts:null
}
const rad=Math.PI/180
const kinds=new Set(['trigger_teleport','trigger_push','func_breakable'])
const landmarks=new Set(['info_target','info_teleport_destination','info_landmark','info_player_start','info_player_deathmatch'])
const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n))

function angles(e){
  const supplied=vector(e.angles)
  if(supplied)return supplied.map(v=>v%360)
  const yaw=scalar(e.angle)
  return yaw===-1?[-90,0,0]:yaw===-2?[90,0,0]:[0,yaw%360,0]
}
function pushDirection(a){
  const [p,y]=a.map(v=>v*rad)
  return [Math.cos(y)*Math.cos(p),Math.sin(y)*Math.cos(p),-Math.sin(p)].map(v=>Math.abs(v)<1e-12?0:v)
}

export function createStudioBspTravel(entities) {
  const destinations=new Map(), pressure=new Map(), teleports=[], pushes=[]
  for(const e of entities){
    if(!landmarks.has(normalize(e.classname))||destinations.size>=4096)continue
    const name=normalize(e.targetname),origin=vector(e.origin)
    if(name&&origin&&!destinations.has(name)) destinations.set(name,{origin,angles:angles(e)})
  }
  for(const e of entities){
    const type=normalize(e.classname)
    if(!kinds.has(type)||teleports.length+pushes.length+pressure.size>=MAX_INLINE)continue
    const match=/^\*([1-9]\d{0,3})$/.exec(e.model??'')
    if(!match)continue
    const model=Number(match[1]), flags=scalar(e.spawnflags)
    if(type==='trigger_teleport'){
      if((flags&2)||normalize(e.master))continue
      const target=destinations.get(normalize(e.target))
      if(target)teleports.push({model,flags,target,landmark:destinations.get(normalize(e.landmark))})
    }else if(type==='trigger_push'){
      if(flags&2)continue // starts disabled; external target toggling is not simulated
      const speed=clamp(scalar(e.speed)||100,-8192,8192)
      const velocity=pushDirection(angles(e)).map(v=>v*speed)
      pushes.push({model,velocity,instant:!!(flags&1),used:false})
    }else if((flags&4)&&!(flags&1)&&scalar(e.material)!==7){
      pressure.set(model,{model,delay:clamp(scalar(e.delay)||.1,.008,60),readyAt:null,broken:false})
    }
  }
  if(!(teleports.length||pushes.length||pressure.size))return null
  let time=0, contacts=new Set()
  const volumeModels=new Set([...teleports,...pushes].map(o=>o.model))
  const hidden=[]
  function sample(ms,p,crouched,collision){
    time+=ms/1000
    for(const o of pressure.values()){
      if(o.broken)continue
      if(o.readyAt===null&&collision.pressureContact?.(o.model,p,crouched))o.readyAt=time+o.delay
      if(o.readyAt!==null&&time+1e-9>=o.readyAt){
        o.broken=true
        hidden.push(o.model)
      }
    }
    const now=new Set()
    let teleport=null
    for(const o of teleports){
      if(!collision.triggerTouch?.(o.model,p,crouched))continue
      now.add(o.model)
      if(teleport||contacts.has(o.model))continue
      // Most GoldSrc maps store the destination at foot level. ReGameDLL's
      // optional landmark preserves the transform relative to a named point.
      const q=o.landmark?o.target.origin.map((v,k)=>v+p[k]-o.landmark.origin[k]):[
        o.target.origin[0],o.target.origin[1],o.target.origin[2]+(crouched?18:36)+1
      ]
      if(!valid(q)||collision.isSolid(q,crouched))continue
      teleport={origin:q,angles:o.flags&256?null:o.target.angles,keep:!!(o.flags&512),
        redirect:o.flags&512&&o.flags&1024?o.target.angles[1]*rad:null}
    }
    if(teleport){
      // A malformed overlapping/cyclic pair cannot bounce the same player
      // between volumes at 125 Hz. Re-arm only after leaving its destination.
      for(const o of teleports)if(collision.triggerTouch?.(o.model,teleport.origin,crouched))now.add(o.model)
      contacts=now
      return {teleport,base:zero,kick:zero}
    }
    contacts=now
    const base=[0,0,0],kick=[0,0,0]
    for(const o of pushes){
      if(o.used||!collision.triggerTouch?.(o.model,p,crouched))continue
      const value=o.instant?kick:base
      for(let axis=0;axis<3;axis++) value[axis]=clamp(value[axis]+o.velocity[axis],-8192,8192)
      if(o.instant)o.used=true
    }
    return {teleport,base,kick}
  }
  return {volumeModels,pressure,sample,
    resituate(){contacts.clear()},
    get active(){return [...pressure.values()].some(o=>!o.broken&&o.readyAt!==null)},
    takeHidden(){return hidden.splice(0)}
  }
}
