// Initial CHostage::Spawn hull in ReGameDLL 5.30.0.814
// dlls/hostage/{hostage.cpp,hostage.h}. GoldSrc pmovetst.cpp expands a
// SOLID_SLIDEBOX by the player hull, not by an animated MDL bounding box.
const HOSTAGE_MIN=[-10,-10,0], HOSTAGE_MAX=[10,10,62]
const PLAYER_STAND=[16,16,36], PLAYER_DUCK=[16,16,18]
const MAX_HOSTAGES=128, SKIN=.03125
const valid=point=>Array.isArray(point)&&point.length===3&&point.every(n=>Number.isFinite(n)&&Math.abs(n)<1e8)
export const hostageOriginKey=origin=>origin.join(',')
export function collectWalkHostages(entities,cs=false){
  const result=[]
  for(const entity of entities){
    if(result.length>=MAX_HOSTAGES)break
    const classname=typeof entity?.classname==='string'?entity.classname.trim().toLowerCase():''
    // Counter-Strike registers monster_scientist as its hostage alias; other
    // GoldSrc mods don't necessarily give that classname this hull.
    if(classname!=='hostage_entity'&&!(cs&&classname==='monster_scientist'))continue
    const raw=entity.origin
    const origin=typeof raw==='string'?raw.trim().split(/\s+/).map(Number):raw
    if(valid(origin))result.push(origin)
  }
  return result
}
export function buildWalkHostage(feet){
  function box(player){
    return {min:feet.map((v,k)=>v+HOSTAGE_MIN[k]-player[k]),max:feet.map((v,k)=>v+HOSTAGE_MAX[k]+player[k])}
  }
  return {stand:box(PLAYER_STAND),duck:box(PLAYER_DUCK)}
}
export function walkHostageContains(box,point){
  return point.every((x,k)=>x>=box.min[k]&&x<box.max[k])
}
export function traceWalkHostage(box,start,end){
  if(walkHostageContains(box,start))return {point:start.slice(),fraction:0,normal:null,stuck:true}
  const move=end.map((x,k)=>x-start[k])
  let near=-Infinity,far=Infinity,axis=-1
  for(let k=0;k<3;k++){
    const d=move[k],a=start[k],lo=box.min[k],hi=box.max[k]
    if(d===0){
      if(a<lo||a>=hi)return null
      continue
    }
    const t0=((d>0?lo:hi)-a)/d,t1=((d>0?hi:lo)-a)/d
    if(t0>near){near=t0;axis=k}
    far=Math.min(far,t1)
    if(near>=far||far<=0||near>1)return null
  }
  if(axis<0||near<0||near>1)return null
  const fraction=Math.max(0,near-SKIN/Math.abs(move[axis]))
  const normal=[0,0,0]
  normal[axis]=-Math.sign(move[axis])
  return {point:start.map((v,k)=>v+fraction*move[k]),fraction,normal,stuck:false}
}
