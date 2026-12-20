import {doorSoundPaths} from './studio-bsp-door-sounds.mjs'
// Initial local preview of GoldSrc brush doors and nearby activators.
// Behavior reference: ReGameDLL 781a68ae dlls/doors.cpp, triggers.cpp and
// subs.cpp; ReHLDS 3.15.0.896 pmovetst.cpp (no GameDLL or map code executed).
const SILENT_WATER=0x80000000
const START_OPEN=1, BACKWARDS=2, PASSABLE=8, ONE_WAY=16, TOGGLE=32, ROLL_AXIS=64, PITCH_AXIS=128, USE_ONLY=256
const deg=Math.PI/180
const zero=[0,0,0]
const identity=[1,0,0,0,1,0,0,0,1]
const add=(a,b)=>a.map((v,k)=>v+b[k])
const sub=(a,b)=>a.map((v,k)=>v-b[k])
const times=(k,v)=>v.map(x=>k*x)
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const number=(s,fallback=0)=>s!==undefined&&s.trim()!==''&&Number.isFinite(Number(s))?Number(s):fallback
const vec=(s,fallback=zero)=>{
  const a=s?.trim().split(/\s+/).map(Number)
  return a?.length===3&&a.every(v=>Number.isFinite(v)&&Math.abs(v)<1e8)?a:fallback
}
const bounded=(n,lo,hi)=>Math.max(lo,Math.min(hi,n))
const name=s=>s?.trim().toLowerCase()||''
const isDoor=c=>c==='func_door'||c==='func_door_rotating'

function matrix(angles){
  if(angles.every(x=>x===0)) return identity
  const [p,y,r]=angles.map(a=>a*deg)
  const cp=Math.cos(p),sp=Math.sin(p),cy=Math.cos(y),sy=Math.sin(y),cr=Math.cos(r),sr=Math.sin(r)
  return [cp*cy, sr*sp*cy-cr*sy, cr*sp*cy+sr*sy,
          cp*sy, sr*sp*sy+cr*cy, cr*sp*sy-sr*cy,
          -sp, sr*cp, cr*cp]
}
export const rotateStudioDoorVector=(m,[x,y,z])=>[m[0]*x+m[1]*y+m[2]*z,m[3]*x+m[4]*y+m[5]*z,m[6]*x+m[7]*y+m[8]*z]
export const inverseStudioDoorPoint=({matrix:m,position},p)=>{
  const [x,y,z]=sub(p,position)
  return [m[0]*x+m[3]*y+m[6]*z,m[1]*x+m[4]*y+m[7]*z,m[2]*x+m[5]*y+m[8]*z]
}

export function createStudioBspDoors(bytes,entities){
  const models=new Map(), targets=new Map(), triggers=[], buttons=[]
  let time=0
  const soundEvents=[]
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
  if(view.byteLength<124||view.getInt32(0,true)!==30) return null
  const start=view.getInt32(116,true), size=view.getInt32(120,true), count=size/64
  if(start<124||size<64||size>view.byteLength-start||!Number.isInteger(count)||count>4096) return null
  const readModel=e=>{
    const ref=/^\*([1-9]\d{0,3})$/.exec(e.model??'')
    const index=ref?Number(ref[1]):-1
    if(index<1||index>=count) return null
    const base=start+64*index
    const f=i=>view.getFloat32(base+i*4,true)
    const min=[f(0),f(1),f(2)], max=[f(3),f(4),f(5)]
    if(min.some((x,i)=>!Number.isFinite(x)||!Number.isFinite(max[i])||Math.abs(x)>1e8||Math.abs(max[i])>1e8||x>=max[i])) return null
    return {index,min,max,origin:vec(e.origin)}
  }
  for(const e of entities){
    const type=name(e.classname)
    if(!isDoor(type)||models.size>=512) continue
    const d=readModel(e)
    if(!d||models.has(d.index)) continue
    const flags=number(e.spawnflags)
    const rotates=type==='func_door_rotating'
    const angle=vec(e.angles,[0,number(e.angle),0])
    let from=d.origin,to=d.origin,fromAngle=rotates?angle:zero,toAngle=fromAngle
    if(rotates){
      const axis=flags&ROLL_AXIS?[0,0,1]:flags&PITCH_AXIS?[1,0,0]:[0,1,0]
      toAngle=add(angle,times(bounded(number(e.distance,90),-360,360)*(flags&BACKWARDS?-1:1),axis))
    }else{
      const p=angle[0]*deg,y=angle[1]*deg
      const dir=angle[1]===-1?[0,0,1]:angle[1]===-2?[0,0,-1]:[Math.cos(p)*Math.cos(y),Math.cos(p)*Math.sin(y),-Math.sin(p)]
      const distance=dir.reduce((s,n,i)=>s+Math.abs(n*(d.max[i]-d.min[i]-2)),0)-number(e.lip)
      to=add(from,times(distance,dir))
    }
    const distance=Math.hypot(...sub(rotates?toAngle:to,rotates?fromAngle:from))
    if(!Number.isFinite(distance)||distance>32768) continue
    if(flags&START_OPEN){
      ;[from,to]=[to,from]
      ;[fromAngle,toAngle]=[toAngle,fromAngle]
    }
    Object.assign(d,{rotates,from,to,fromAngle,toAngle,distance,
      speed:bounded(Math.abs(number(e.speed,100))||100,1,10000),
      wait:bounded(number(e.wait,3),-1,300), flags,
      target:name(e.targetname),master:name(e.master),
      solid:!(flags&PASSABLE)&&!(type==='func_door'&&number(e.skin)!==0),
      state:'closed',progress:0,openedAt:Infinity,sign:1, sounds:flags&SILENT_WATER ? {move:null,stop:null}:doorSoundPaths(e),
      pose:{matrix:matrix(fromAngle),position:from}
    })
    models.set(d.index,d)
    if(d.target){
      if(!targets.has(d.target)) targets.set(d.target,[])
      targets.get(d.target).push(d)
    }
  }
  for(const e of entities){
    const type=name(e.classname),target=name(e.target)
    if(!targets.has(target)||name(e.master)) continue
    if(type!=='trigger_multiple'&&type!=='trigger_once'&&type!=='func_button'&&type!=='func_rot_button') continue
    const d=readModel(e)
    if(!d||triggers.length+buttons.length>=1024) continue
    const flags=number(e.spawnflags)
    const record={...d,target,wait:bounded(number(e.wait,.2),.01,300),delay:bounded(number(e.delay),0,30),ready:0,once:type==='trigger_once'}
    if(type.startsWith('trigger_')) {
      if(!(flags&(2|4))) triggers.push(record) // ignores clients / pushables only
    }
    else buttons.push(record)
  }
  if(!models.size)return null
  const pending=[]
  // CBaseDoor::ObjectCaps grants impulse use only on authored Use Only doors.
  const canUseDoor=d=>Boolean((d.flags&USE_ONLY)&&!d.master)
  const hasUseTargets=buttons.length>0||[...models.values()].some(canUseDoor)
  let touchedLast=new Set()
  function openSign(d,player){
    if(!d.rotates||d.flags&(ONE_WAY|ROLL_AXIS|PITCH_AXIS|START_OPEN)||d.fromAngle.some(v=>v!==0))return 1
    const [x,y]=sub(player,d.origin)
    const [lx,ly]=d.min,[hx,hy]=d.max
    if(x<lx) {
      if(y<ly) return Math.abs(y)>Math.abs(x)?(y<0?1:-1):(x>0?1:-1)
      if(y>hy) return Math.abs(y)>Math.abs(x)?(y<0?1:-1):(x<0?1:-1)
      return y<0?1:-1
    }
    if(x<=hx){
      if(y<ly)return x>0?1:-1
      if(y>hy)return x<0?1:-1
      return 1
    }
    if(y<ly)return Math.abs(y)>Math.abs(x)?(y>0?1:-1):(x>0?1:-1)
    if(y>hy)return Math.abs(y)>Math.abs(x)?(y>0?1:-1):(x<0?1:-1)
    return y>0?1:-1
  }
  function setState(d,state){
    const moving=s=>s==='opening'||s==='closing'
    const wasMoving=moving(d.state), isMoving=moving(state)
    d.state=state
    if (wasMoving===isMoving || !d.sounds.move&&!d.sounds.stop || soundEvents.length>=1024) return
    soundEvents.push({index:d.index, phase:isMoving?'move':'stop', path:d.sounds[isMoving?'move':'stop']})
  }
  function activate(d,player){
    if(d.master)return
    if(d.state==='closed'){
      d.sign=openSign(d,player)
      setState(d,'opening')
    }else if(d.state==='open'&&(d.flags&TOGGLE)) setState(d,'closing')
  }
  function route(target,player){
    for(const d of targets.get(target)??[]) activate(d,player)
  }
  function fire(record,player){
    if(time<record.ready)return
    record.ready=record.once?Infinity:time+record.wait
    if(record.delay&&pending.length<1024) pending.push({at:time+record.delay,target:record.target,player:[...player]})
    else if(!record.delay) route(record.target,player)
  }
  const center=b=>add(b.origin,b.min.map((x,k)=>(x+b.max[k])/2))
  function use(player,eye,forward,visible=()=>true) {
    const candidates=[...models.values()].filter(canUseDoor).map(d=>({d,p:d.pose.position.map((x,k)=>x+rotateStudioDoorVector(d.pose.matrix,d.min.map((v,j)=>(v+d.max[j])/2))[k])}))
    candidates.push(...buttons.map(b=>({d:b,p:center(b)})))
    let hit=null,best=Infinity
    for(const {d,p} of candidates){
      const local=d.pose?inverseStudioDoorPoint(d.pose,eye):sub(eye,d.origin)
      const reach=Math.hypot(...local.map((x,k)=>x-bounded(x,d.min[k],d.max[k])))
      const displacement=sub(p,eye), angle=dot(displacement,forward)/Math.max(Math.hypot(...displacement),.001)
      if(reach>64||angle<.55||reach>=best||!visible(eye,p))continue
      hit=d;best=reach
    }
    if(!hit)return false
    if(hit.pose) activate(hit,player)
    else fire(hit,player)
    return true
  }
  function advance(dt,player,crouched,contacts,blocked=()=>false,triggerContact){
    dt=bounded(dt,0,.1)
    time+=dt
    for(let i=pending.length-1;i>=0;i--){
      const event=pending[i]
      if(event.at<=time){pending.splice(i,1);route(event.target,event.player)}
    }
    // Broad-phase link bounds, then the compiled player-size trigger hull.
    const half=[17,17,crouched?19:37]
    for(const trigger of triggers){
      if(half.every((h,k)=>player[k]+h>=trigger.origin[k]+trigger.min[k]-1&&player[k]-h<=trigger.origin[k]+trigger.max[k]+1)
         &&(!triggerContact||triggerContact(trigger.index,player,crouched)))
        fire(trigger,player)
    }
    for(const index of contacts??[]){
      const d=models.get(index)
      if(d?.solid&&!d.target&&!(d.flags&USE_ONLY)&&!touchedLast.has(index))activate(d,player)
    }
    touchedLast=new Set(contacts??[])
    let changed=false
    for(const d of models.values()){
      if(d.state==='open'&&time>=d.openedAt)setState(d,'closing')
      if(d.state!=='opening'&&d.state!=='closing')continue
      const was=d.progress, oldPose=d.pose, opening=d.state==='opening'
      d.progress=bounded(was+(opening?1:-1)*(d.distance>1e-8?dt*d.speed/d.distance:1),0,1)
      d.pose={
        position:add(d.from,times(d.progress,sub(d.to,d.from))),
        matrix:matrix(add(d.fromAngle,times(d.progress*d.sign,sub(d.toAngle,d.fromAngle))))
      }
      if(d.solid&&blocked(d.index,player,crouched)){
        d.progress=was; d.pose=oldPose
        // Stop an opening door instead of crushing the camera. Closing doors
        // reverse upon contact; real pushers also move/inflict damage on actors.
        if(!opening){
          setState(d,'opening')
          for(const other of targets.get(d.target)??[])
            if(other.state==='closing') setState(other,'opening')
        }
        continue
      }
      changed ||= d.progress!==was
      if(d.progress===1){
        setState(d,'open')
        d.openedAt=d.wait<0||d.flags&TOGGLE?Infinity:time+d.wait
      }else if(d.progress===0) setState(d,'closed')
    }
    return changed
  }
  function active(){return pending.length>0||[...models.values()].some(d=>d.state==='opening'||d.state==='closing'||d.state==='open'&&d.openedAt<Infinity)}
  return {models,triggers,hasUseTargets,use,advance,active,takeSoundEvents:()=>soundEvents.splice(0),pose:index=>models.get(index)?.pose}
}
