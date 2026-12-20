// GoldSrc BSP v30 dmodel_t at lump 14. For brush rendering, face vertices
// have the same entity origin translation as the existing 3D map renderer.
const MAX_COORD = 1e8
const MAX_WALK_EDGES = 60_000
const MAX_OUTLINE_EDGES = 8192
const NUMBER = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i
const BRUSH = /^\*([1-9]\d{0,3})$/
const limit = xyz => xyz?.length === 3 && xyz.every(v => Number.isFinite(v) && Math.abs(v) <= MAX_COORD)
function field(fields, name) {
  for (let i=(fields?.length??0)-1;i>=0;i--)
    if (fields[i][0].toLowerCase()===name) return fields[i][1]
  return undefined
}
const add = (a,b) => [a[0]+b[0],a[1]+b[1],a[2]+b[2]]
const mid = (a,b) => [a[0]+(b[0]-a[0])/2,a[1]+(b[1]-a[1])/2,a[2]+(b[2]-a[2])/2]

function readOrigin(raw) {
  if(typeof raw!=='string') return null
  const parts=raw.trim().split(/\s+/)
  if(parts.length!==3 || !parts.every(part=>NUMBER.test(part))) return null
  const origin=parts.map(Number)
  return limit(origin)?origin:null
}

function rawModelBounds(bytes, index, offset) {
  if (!bytes || bytes.byteLength < 124) return null
  const v = new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
  if(v.getInt32(0,true)!==30) return null
  const start=v.getInt32(116,true), size=v.getInt32(120,true), at=start+index*64
  if(start<124 || size<0 || size%64!==0 || start+size>v.byteLength || at+64>start+size) return null
  const read=p=>[v.getFloat32(p,true),v.getFloat32(p+4,true),v.getFloat32(p+8,true)]
  const min=add(read(at),offset), max=add(read(at+12),offset)
  return limit(min)&&limit(max)&&min.every((x,k)=>x<=max[k])&&max.some((x,k)=>x>min[k])?{min,max}:null
}

/** Resolve data from an inspector row, not a second parser's position in the list. */
export function locateBspEntity(bsp, bytes, entity) {
  if(!entity || entity.classname.toLowerCase()==='worldspawn') return null
  const modelName=field(entity.fields,'model')?.trim()??''
  const raw=field(entity.fields,'origin')
  const origin=raw===undefined?(limit(entity.origin)?[...entity.origin]:null):readOrigin(raw)
  if(!modelName.startsWith('*'))
    return origin?{kind:'point',center:origin}:null
  const match=BRUSH.exec(modelName)
  const modelIndex=match?Number(match[1]):-1
  const model=bsp.models[modelIndex]
  if(!model || (raw!==undefined && !origin)) return null
  const offset=origin??[0,0,0]
  const fallback=()=> {
    const bounds=rawModelBounds(bytes,modelIndex,offset)
    return bounds?{kind:'brush',...bounds,center:mid(bounds.min,bounds.max),outline:null}:null
  }
  const last=model.firstFace+model.faceCount
  if(!Number.isSafeInteger(last)||model.firstFace<0||model.faceCount<1||last>bsp.faces.length||model.faceCount>MAX_WALK_EDGES)
    return fallback()

  const outline=[], seen=new Set()
  const min=[Infinity,Infinity,Infinity], max=[-Infinity,-Infinity,-Infinity]
  let used=0
  for(let f=model.firstFace;f<last;f++) {
    const {firstEdge,edgeCount}=bsp.faces[f]
    if(!Number.isSafeInteger(firstEdge)||!Number.isSafeInteger(edgeCount)||firstEdge<0||edgeCount<3||firstEdge+edgeCount>bsp.surfEdges.length
      || (used+=edgeCount)>MAX_WALK_EDGES) return fallback()
    for(let i=firstEdge;i<firstEdge+edgeCount;i++) {
      const edge=Math.abs(bsp.surfEdges[i])
      if(seen.has(edge)) continue
      seen.add(edge)
      if(seen.size>MAX_OUTLINE_EDGES) return fallback()
      if(!Number.isSafeInteger(edge)||edge*2+1>=bsp.edges.length) return fallback()
      const a=bsp.edges[edge*2]*3, b=bsp.edges[edge*2+1]*3
      if(a+2>=bsp.vertices.length||b+2>=bsp.vertices.length) return fallback()
      for(const v of [a,b]) {
        const point=[bsp.vertices[v]+offset[0],bsp.vertices[v+1]+offset[1],bsp.vertices[v+2]+offset[2]]
        if(!limit(point)) return fallback()
        for(let k=0;k<3;k++) {
          min[k]=Math.min(min[k],point[k]); max[k]=Math.max(max[k],point[k])
          outline.push(point[k])
        }
      }
    }
  }
  if(!outline.length) return fallback()
  return {kind:'brush',min,max,center:mid(min,max),outline:Float32Array.from(outline)}
}

/**
 * Map-authored bomb trigger edges. Legacy info_bomb_target has no BSP
 * submodel; its range is visualized separately.
 */
export function bspBombZoneOutlines(bsp, bytes) {
  const segments=[]
  let count=0
  for (const entity of bsp.entities.slice(0,8192)) {
    if (entity.classname?.toLowerCase()!=='func_bomb_target') continue
    const location=locateBspEntity(bsp,bytes,{classname:entity.classname,fields:Object.entries(entity)})
    // The fallback model bounds are suitable for framing, not exact overlays.
    if (!location?.outline) continue
    if (count>=32 || segments.length+location.outline.length>8192*6) break
    for (const component of location.outline) segments.push(component)
    count++
  }
  return {count,segments}
}

/**
 * A legacy info_bomb_target is a spherical proximity test, not a brush.
 * ReGameDLL_CS regamedll/dlls/player.cpp, OLD_CheckBombTarget: origin distance <= 256.
 * Three great circles depict the radius without implying a BSP surface.
 */
export function bspLegacyBombSiteCircles(bsp) {
  const segments=[]
  let count=0
  for (const entity of bsp.entities.slice(0,8192)) {
    if (entity.classname?.toLowerCase()!=='info_bomb_target') continue
    const origin=readOrigin(field(Object.entries(entity),'origin'))
    if (!origin) continue
    if (count>=32) break
    for (let axis=0;axis<3;axis++) {
      const point=i=>{
        const angle=i*Math.PI/16, p=[...origin]
        p[axis]+=256*Math.cos(angle)
        p[(axis+1)%3]+=256*Math.sin(angle)
        return p
      }
      for (let i=0;i<32;i++) segments.push(...point(i),...point(i+1))
    }
    count++
  }
  return {count,segments}
}

/** Standard GoldSrc angles (pitch positive down, yaw counter-clockwise around +Z). */
export function readBspSpawnAngles(angles, angle) {
  const values=angles?.trim?.().split(/\s+/)??[]
  if(values.length===3&&values.every(v=>NUMBER.test(v)&&Number.isFinite(Number(v)))) {
    const [pitch,yaw]=values.map(Number)
    return {pitch:((pitch%360+540)%360)-180,yaw:yaw%360}
  }
  const raw=angle?.trim?.()??''
  if(!NUMBER.test(raw)||!Number.isFinite(Number(raw))) return {pitch:0,yaw:0}
  const yaw=Number(raw)
  if(yaw===-1) return {pitch:-90,yaw:0}
  if(yaw===-2) return {pitch:90,yaw:0}
  return {pitch:0,yaw:yaw%360}
}

/** Four-finned arrow in GoldSrc coordinates. Overlay only, never interactive geometry. */
export function bspSpawnArrowLines(origin, orientation, length=42) {
  if(!limit(origin)||!Number.isFinite(orientation?.pitch)||!Number.isFinite(orientation?.yaw)||!(length>0&&length<=512)) return []
  const p=orientation.pitch*Math.PI/180, y=orientation.yaw*Math.PI/180
  const forward=[Math.cos(y)*Math.cos(p),Math.sin(y)*Math.cos(p),-Math.sin(p)]
  const right=[Math.sin(y),-Math.cos(y),0]
  const up=[Math.cos(y)*Math.sin(p),Math.sin(y)*Math.sin(p),Math.cos(p)]
  const advance=(a,d,scale)=>a.map((v,k)=>v+scale*d[k])
  const tip=advance(origin,forward,length), base=advance(origin,forward,length*0.68)
  const out=[...origin,...tip]
  for(const axis of [right,up]) for(const sign of [-1,1])
    out.push(...tip,...advance(base,axis,length*0.14*sign))
  return out
}
