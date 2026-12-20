/**
 * Read-only environment for the BSP viewport's local movement preview.
 * Primary references (behavior and public binary structures, not copied code):
 * ReHLDS 196300131858d1e087267fb2fb60cb935f8f8873: engine/model.cpp, pmove.cpp,
 * engine/pmovetst.cpp (hull remap, point contents and ladder trace), public/rehlds/bspfile.h.
 * ReGameDLL 781a68ae1c6fb652cf4fbc894970b4fb4dde19f9: pm_shared/pm_shared.cpp
 * (PM_CheckWater, PM_Ladder, PM_LadderMove), dlls/triggers.cpp (CLadder).
 * Valve HLSDK b1b5cf5892918535619b2937bb927e46cb097ba1: pm_shared/pm_shared.c.
 * Does not execute entities, move brush models, or reproduce game DLL callbacks.
 */
import { BSP_MAX_BYTES, parseStudioBsp } from './studio-bsp.mjs'

const EMPTY=-1, SOLID=-2, WATER=-3, SLIME=-4, LAVA=-5
const CURRENT_0=-9, CURRENT_DOWN=-14
const CURRENT_DIRECTIONS=[[1,0,0],[0,1,0],[-1,0,0],[0,-1,0],[0,0,1],[0,0,-1]]
const MAX_NODES=32768, MAX_DEPTH=256, TRACE_BUDGET=8192, MAX_LADDERS=512, MAX_LIQUID_BRUSHES=512, MAX_COORD=1e8
const validPoint=p=>p?.length===3 && typeof p.every==='function' && p.every(v=>Number.isFinite(v)&&Math.abs(v)<=MAX_COORD)
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]]
const fail=msg=>{throw new Error('BSP movement environment: '+msg)}
const isCurrent=id=>id<=CURRENT_0 && id>=CURRENT_DOWN
const medium=id=>id===WATER||isCurrent(id)?'water':id===SLIME?'slime':id===LAVA?'lava':null
function field(entity,key) {
  const values=entity.fields ?? []
  for(let i=values.length-1;i>=0;i--)
    if(values[i][0]?.toLowerCase()===key) return values[i][1]
}
function parseOffset(value) {
  if(value===undefined) return [0,0,0]
  const parts=typeof value==='string'?value.trim().split(/\s+/):[]
  const decimal=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i
  if(parts.length!==3||!parts.every(part=>decimal.test(part))) return null
  const p=parts.map(Number)
  return validPoint(p)?p:null
}

export function createBspMovementEnvironment(buffer, bsp) {
  const bytes=buffer instanceof ArrayBuffer ? new Uint8Array(buffer) : buffer
  if(!ArrayBuffer.isView(bytes)||bytes.byteLength<124||bytes.byteLength>BSP_MAX_BYTES) fail('invalid file length')
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
  const i=p=>view.getInt32(p,true), s=p=>view.getInt16(p,true), f=p=>view.getFloat32(p,true)
  if(i(0)!==30) fail('expected BSP v30')
  function lump(id,stride,max) {
    const start=i(4+id*8), size=i(8+id*8), count=size/stride
    if(start<0 || (size>0&&start<124) || size<0 || size>bytes.byteLength-start ||
       !Number.isInteger(count) || count>max) fail('invalid lump '+id)
    return {start,end:start+size,count}
  }
  const pl=lump(1,20,MAX_NODES), nd=lump(5,24,MAX_NODES), lf=lump(10,28,MAX_NODES)
  const cn=lump(9,8,MAX_NODES), mo=lump(14,64,4096)
  const used=[pl,nd,lf,cn,mo].filter(l=>l.count).sort((a,b)=>a.start-b.start)
  if(used.some((l,j)=>j>0&&used[j-1].end>l.start)) fail('overlapping movement lumps')
  if(!pl.count||!nd.count||!lf.count||!mo.count) fail('world point hull unavailable')

  const planes=Array.from({length:pl.count},(_,j)=>{
    const at=pl.start+j*20, raw=[f(at),f(at+4),f(at+8)], size=Math.hypot(...raw)
    const d=f(at+12), type=i(at+16)
    if(!(size>=.99&&size<=1.01)||!Number.isFinite(d)||Math.abs(d)>MAX_COORD||type<0||type>5) fail('invalid plane')
    if(type<3 && raw.some((n,k)=>Math.abs(Math.abs(n)-(type===k?1:0))>.01)) fail('invalid axial plane')
    // Plane pairs may contain a negative axial normal even though BSP hull
    // nodes use the positive plane; the SDK's axial distance is p[type]-dist.
    const negativeAxis=type<3&&raw[type]<0
    const n=type<3 ? [0,1,2].map(k=>type===k?1:0) : raw
    return {n,d,type,negativeAxis,normal:n.map(c=>type<3?c:c/size)}
  })
  const rawDistance=({n,d,type},p)=>type<3?p[type]-d:n[0]*p[0]+n[1]*p[1]+n[2]*p[2]-d
  const isContent=x=>x<=EMPTY&&x>=-16
  const leaves=Array.from({length:lf.count},(_,j)=>{
    const result=i(lf.start+j*28)
    if(!isContent(result)) fail('invalid leaf contents')
    return result
  })
  function renderChild(value) {
    if(value>=nd.count || (value<0&&~value>=lf.count)) fail('invalid point node reference')
    return value<0?leaves[~value]:value
  }
  function clipChild(value) {
    if(value>=cn.count || (value<0&&!isContent(value))) fail('invalid clipnode reference')
    return value
  }
  function nodesFrom(lump,stride,resolve) {
    return Array.from({length:lump.count},(_,j)=>{
      const at=lump.start+j*stride, plane=planes[i(at)]
      if(!plane) fail('invalid plane reference')
      if(plane.negativeAxis) fail('negative axial hull plane')
      return {plane,front:resolve(s(at+4)),back:resolve(s(at+6))}
    })
  }
  const renderNodes=nodesFrom(nd,24,renderChild), clipNodes=nodesFrom(cn,8,clipChild)
  function checkRoot(nodes,root,depths,visiting,level=1) {
    if(root<0) return 0
    if(!nodes[root]||level>MAX_DEPTH||visiting[root]) fail('invalid, cyclic or overly deep movement hull')
    if(depths[root]) {
      if(level+depths[root]-1>MAX_DEPTH) fail('overly deep movement hull')
      return depths[root]
    }
    visiting[root]=1
    const node=nodes[root]
    const depth=1+Math.max(checkRoot(nodes,node.front,depths,visiting,level+1),checkRoot(nodes,node.back,depths,visiting,level+1))
    visiting[root]=0
    depths[root]=depth
    return depth
  }
  function guard(nodes) {
    const depths=new Uint16Array(nodes.length), visiting=new Uint8Array(nodes.length)
    return root=>{
      try{return checkRoot(nodes,root,depths,visiting)}
      catch(error){visiting.fill(0);throw error}
    }
  }
  const checkRender=guard(renderNodes), checkClip=guard(clipNodes)
  const world=i(mo.start+36)
  if(world<0) fail('invalid world point hull head')
  checkRender(world)

  function inHull(nodes,node,p) {
    while(node>=0) {
      const row=nodes[node]
      node=rawDistance(row.plane,p)>=0?row.front:row.back
    }
    return node
  }
  function pointContents(point) {
    if(!validPoint(point)) return null
    const contents=inHull(renderNodes,world,point)
    if(contents===SOLID) return contents
    // ReHLDS PM_LinkContents tests the entity's translated hull 0 and
    // returns its contents key (stored in skin), not the brush's texture.
    for(const entry of liquids) {
      const local=sub(point,entry.offset)
      if(local.some((n,k)=>n<entry.min[k]||n>entry.max[k])) continue
      if(inHull(renderNodes,entry.point,local)!==EMPTY) return entry.contents
    }
    return contents
  }
  function sampleWater(origin,crouched=false,eyeOffset=crouched?12:28) {
    if(!validPoint(origin)||!Number.isFinite(eyeOffset)||Math.abs(eyeOffset)>128) return null
    const at=dz=>pointContents([origin[0],origin[1],origin[2]+dz])
    const raw=at(crouched?-17:-35), type=medium(raw)
    if(!type) return null
    let level=1
    if(medium(at(0))) level=medium(at(eyeOffset))?3:2
    const foot=[origin[0],origin[1],origin[2]+(crouched?-17:-35)]
    // PM_CheckWater gets drift from true world contents, even when an
    // overlapping non-solid entity supplies the effective liquid type.
    const worldFoot=inHull(renderNodes,world,foot)
    const current=isCurrent(worldFoot)?CURRENT_DIRECTIONS[CURRENT_0-worldFoot].map(c=>c*50*level):null
    return {level,type,contents:isCurrent(raw)?WATER:raw,rawContents:raw,current}
  }

  // Sweeps a point through hull 0, finding the first solid cell in travel
  // order. Liquids are nonblocking; this is also used to query a ladder face.
  function traceHullPoint(root,start,end) {
    const blocked=()=>({fraction:0,normal:null,stuck:true})
    if(!validPoint(start)||!validPoint(end)||inHull(renderNodes,root,start)===SOLID) return blocked()
    const delta=sub(end,start)
    const stack=[[root,0,1,null]]
    let budget=TRACE_BUDGET
    while(stack.length&&budget-- >0) {
      const [id,lo,hi,normal]=stack.pop()
      if(id<0) {
        if(id===SOLID) return normal?{fraction:lo,normal,stuck:false}:blocked()
        continue
      }
      const {plane,front,back}=renderNodes[id]
      const base=rawDistance(plane,start)
      const span=plane.n[0]*delta[0]+plane.n[1]*delta[1]+plane.n[2]*delta[2]
      const loFront=base+span*lo>=0, hiFront=base+span*hi>=0
      if(loFront===hiFront||span===0) {
        stack.push([loFront?front:back,lo,hi,normal])
        continue
      }
      const mid=Math.min(hi,Math.max(lo,-base/span))
      const face=loFront?plane.normal:plane.normal.map(n=>-n)
      stack.push([loFront?back:front,mid,hi,face])
      if(mid>lo) stack.push([loFront?front:back,lo,mid,normal])
    }
    return stack.length?blocked():{fraction:1,normal:null,stuck:false}
  }
  function tracePoint(start,end) {
    return traceHullPoint(world,start,end)
  }
  const pointModelHeads=new Map()
  function traceModelPoint(index,start,end) {
    if(!Number.isInteger(index)||index<1||index>=mo.count)return null
    let root=pointModelHeads.get(index)
    if(root===undefined){
      root=i(mo.start+index*64+36)
      try{
        if(root<0||root>=nd.count)root=null
        else checkRender(root)
      }catch{root=null}
      pointModelHeads.set(index,root)
    }
    return root===null?null:traceHullPoint(root,start,end)
  }
  function traceLadderPlane(root,start,end) {
    if(inHull(renderNodes,root,start)!==EMPTY) return null
    return traceHullPoint(root,start,end).normal
  }

  const ladders=[], liquids=[]
  const entities=(bsp ?? parseStudioBsp(bytes)).entities
  let skippedLadders=0
  for(const entity of entities) {
    const classname=entity.classname?.toLowerCase()
    const ladder=classname==='func_ladder'
    const skin=field(entity,'skin')?.trim()??''
    const liquid=classname==='func_water'||classname==='func_illusionary'
    const contents=/^-\d{1,2}$/.test(skin)?Number(skin):0
    if(!ladder&&(!liquid||!medium(contents)||liquids.length>=MAX_LIQUID_BRUSHES)) continue
    const model=/^\*([1-9]\d{0,3})$/.exec(field(entity,'model')?.trim()??'')
    const offset=parseOffset(field(entity,'origin'))
    const modelIndex=model?Number(model[1]):-1
    if(!offset||modelIndex<1||modelIndex>=mo.count||(ladder&&ladders.length>=MAX_LADDERS)) {if(ladder) skippedLadders++;continue}
    const at=mo.start+64*modelIndex
    const min=[f(at),f(at+4),f(at+8)], max=[f(at+12),f(at+16),f(at+20)]
    const point=i(at+36), stand=i(at+40), duck=i(at+48)
    if(!validPoint(min)||!validPoint(max)||min.some((n,k)=>n>=max[k])||
       point<0||point>=renderNodes.length||
       (ladder&&(stand<0||stand>=clipNodes.length||duck<0||duck>=clipNodes.length))) {
      if(ladder) skippedLadders++
      continue
    }
    checkRender(point)
    if(!ladder) {liquids.push({min,max,point,offset,contents});continue}
    checkClip(stand);checkClip(duck)
    const center=min.map((n,k)=>(n+max[k])/2)
    ladders.push({min,max,center,point,stand,duck,offset,entityIndex:entity.index,modelIndex})
  }

  function ladderAt(origin,crouched=false) {
    if(!validPoint(origin)) return null
    const half=[17,17,crouched?19:37] // player half-extents plus conservative 1-unit BSP model allowance
    for(const entry of ladders) {
      const local=sub(origin,entry.offset)
      if(local.some((n,k)=>n<entry.min[k]-half[k]||n>entry.max[k]+half[k])) continue
      const root=crouched?entry.duck:entry.stand
      if(inHull(clipNodes,root,local)===EMPTY) continue
      const normal=traceLadderPlane(entry.point,local,entry.center)
      // No synthetic face for degenerate, fully internal, or disconnected models.
      if(!normal) return null
      return {normal:[...normal],entityIndex:entry.entityIndex,modelIndex:entry.modelIndex}
    }
    return null
  }
  return {pointContents,tracePoint,traceModelPoint,sampleWater,ladderAt,ladderCount:ladders.length,skippedLadders}
}
