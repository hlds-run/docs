// Original, self-contained Water Lab. Authored from the Workshop fixture
// serializer; textures are generated, not Valve assets. The pool occupies a
// CONTENTS_WATER world leaf, never an opaque func_water or a physical water box.
const EMPTY = -1, SOLID = -2, WATER = -3
const MIP_EDGE = 64
const OUTER = [[-384,-240,-176],[384,240,176]]
const POOL = [[-144,-128,-152],[232,128,-20]]
const COLORS = [
  ['WL_DECK', [148,156,163], 'floor'],
  ['WL_WALL', [103,126,150], 'brick'],
  ['WL_BASIN', [71,116,132], 'tile'],
  ['WL_RAMP', [144,163,161], 'tread'],
  ['WL_CAUTION', [224,176,77], 'stripe'],
  ['WL_SPAWN', [112,164,132], 'spawn'],
  ['!WL_WATER', [46,126,173], 'water'],
]

const round4 = n => (n + 3) & ~3
const writer = bytes => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
const dot = (a, b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const clampByte = n => Math.max(0, Math.min(255, n))
const axis = n => n.findIndex(x => Math.abs(x) === 1)

function indexAt(kind, x, y) {
  const grit = ((Math.imul(x + 13, 16777619) ^ Math.imul(y + 59, 2246822519)) >>> 23) % 4
  switch (kind) {
    case 'floor': return x === 0 || y === 0 ? 1 : x === 1 || y === 1 ? 2 : 4 + grit
    case 'brick': return y % 16 < 2 || (x + (y < 16 || (y >= 32 && y < 48) ? 16 : 0)) % 32 < 2 ? 2 : 4 + ((y >> 4) + grit) % 5
    case 'steel': return x < 2 || y < 2 || x > 61 || y > 61 ? 2 :
      ([4, 59].includes(x) && [4, 59].includes(y) ? 10 : 4 + grit)
    case 'stripe': return ((x+y) & 31) < 14 ? 3 : 7 + grit
    case 'tread': return y % 8 < 2 ? 2 : 5 + grit
    case 'spawn': return (x < 3 || y < 3 || x > 60 || y > 60 || (x >= 30 && x <= 33 && y >= 27 && y <= 36) ||
      (y >= 30 && y <= 33 && x >= 27 && x <= 36)) ? 10 : 4 + grit
    case 'water': {
      // Seamless low-amplitude standing waves with glints across the surface.
      const ripple=Math.sin(x*Math.PI/8+Math.sin(y*Math.PI/16)*1.8)+Math.cos((x-2*y)*Math.PI/16)
      return ripple>1.3 ? 10 : ripple>0.5 ? 7+grit : 3+grit
    }
    default: return x%16<2 || y%16<2 ? 2 : 4+grit
  }
}

function materials(encode) {
  const levels = [64, 32, 16, 8]
  const mipSize = 40 + levels.reduce((n, size) => n + size*size, 0) + 2 + 768
  const stride = round4(mipSize)
  const out = new Uint8Array(4+4*COLORS.length+stride*COLORS.length)
  const v = writer(out)
  v.setInt32(0, COLORS.length, true)
  COLORS.forEach(([name, rgb, kind], id) => {
    const start = 4+4*COLORS.length+id*stride
    v.setInt32(4+4*id, start, true)
    out.set(encode.encode(name), start)
    let pos = start+40
    v.setInt32(start+16, MIP_EDGE, true)
    v.setInt32(start+20, MIP_EDGE, true)
    levels.forEach((size, level) => {
      v.setInt32(start+24+4*level, pos-start, true)
      for (let y=0;y<size;y++) for (let x=0;x<size;x++) out[pos++] = indexAt(kind, x<<level, y<<level)
    })
    v.setUint16(pos, 256, true)
    pos += 2
    const shifts = [-43, -36, -28, -22, -9, -4, 0, 3, 7, 13, 31]
    for (let i=0;i<256;i++) for (const c of rgb) out[pos++] = clampByte(c+(shifts[i] ?? 0))
  })
  return out
}

export function createStudioWaterDemoMap() {
  const data = Array.from({length:15}, () => new Uint8Array(0))
  const encode = new TextEncoder()
  function lump(id, list, size, put) {
    const bytes = new Uint8Array(list.length*size)
    const v = writer(bytes)
    list.forEach((value,i) => put(v,i*size,value))
    data[id]=bytes
  }
  const floats = (v, p, a) => a.forEach((value,i)=>v.setFloat32(p+4*i,value,true))
  const shorts = (v, p, a) => a.forEach((value,i)=>v.setInt16(p+2*i,value,true))
  data[0] = encode.encode([
    {classname:'worldspawn',message:'Water Lab',wad:''},
    {classname:'info_player_start',origin:'-280 0 37',angle:'0'},
    {classname:'info_player_deathmatch',origin:'-280 -78 37',angle:'20'},
    {classname:'info_player_deathmatch',origin:'295 5 37',angle:'180'},
    {classname:'info_target',targetname:'pool-deep',origin:'130 0 -105'},
    {classname:'info_target',targetname:'stairs',origin:'308 188 42'},
  ].map(e=>'{\n'+Object.entries(e).map(([k,v])=>'"'+k+'" "'+v+'"').join('\n')+'\n}').join('\n')+'\0')
  data[2] = materials(encode)

  const points=[], edges=[[0,0]], surfedges=[], planes=[], maps=[], baked=[], faces=[], brushes=[]
  const planesByKey=new Map(), mapsByKey=new Map()
  function plane(n,d) {
    const flip=n.find(x=>Math.abs(x)>1e-8)<0
    const m=flip?n.map(x=>-x):n
    const dist=flip?-d:d
    const key=[...m,dist].join(',')
    if (!planesByKey.has(key)) {
      const component=axis(m)
      const type=component>=0?component:3+m.findIndex(x=>Math.abs(x)===Math.max(...m.map(Math.abs)))
      planesByKey.set(key,planes.push({m,dist,type})-1)
    }
    return {id:planesByKey.get(key), flip}
  }
  function materialMap(material, n) {
    const s = Math.abs(n[0]) > 0.9 ? [0,1,0] : [1,0,0]
    const t = Math.abs(n[2]) > 0.5 ? [0,1,0] : [0,0,-1]
    const key=[material,...s,...t].join(',')
    if (!mapsByKey.has(key)) mapsByKey.set(key,maps.push({material,s,t})-1)
    return mapsByKey.get(key)
  }
  function face(corners,n,material) {
    if(corners.length<3) return
    const {id,flip}=plane(n,dot(n,corners[0])), map=materialMap(material,n)
    const indices=corners.map(v=>points.push(v)-1).reverse(), first=surfedges.length
    indices.forEach((v,i)=>surfedges.push(edges.push([v,indices[(i+1)%indices.length]])-1))
    const {s,t}=maps[map]
    const lit=n[2]>0.5?215:n[2]<-0.5?162:n[1]>0?181:n[0]>0?197:199
    const extent=a=>{
      const values=corners.map(v=>dot(v,a))
      return Math.ceil(Math.max(...values)/16)-Math.floor(Math.min(...values)/16)+1
    }
    const lightOffset=baked.length
    for(let i=0;i<extent(s)*extent(t);i++) baked.push(lit,lit,lit)
    faces.push({id,flip,map,first,num:indices.length,lightOffset})
  }
  function boxPlanes(lo,hi) {
    return [
      {n:[-1,0,0],d:-lo[0]}, {n:[1,0,0],d:hi[0]},
      {n:[0,-1,0],d:-lo[1]}, {n:[0,1,0],d:hi[1]},
      {n:[0,0,-1],d:-lo[2]}, {n:[0,0,1],d:hi[2]}
    ]
  }
  function brush(lo,hi,material,{top=material,right=material,left=material,hidden=false,ramp=false}={}) {
    const corners=Array.from({length:8},(_,i)=>lo.map((x,j)=>i&(1<<j)?hi[j]:x))
    const normals=boxPlanes(lo,hi)
    if(ramp) {
      // Descending ramp from z=0 towards the basin.
      const drop=(hi[2]-lo[2]-20)/(hi[0]-lo[0])
      corners[5][2]=corners[7][2]=lo[2]+20
      const length=Math.hypot(drop,1), topNormal=[drop/length,0,1/length]
      normals[5]={n:topNormal,d:dot(topNormal,corners[4])}
      // Minkowski expansion against an axis-aligned player hull needs the cap
      // bevel where the sloped surface reaches its highest horizontal edge.
      normals.push({n:[0,0,1],d:hi[2]})
    }
    brushes.push(normals)
    if(hidden)return
    const quads=[[0,4,6,2],[1,3,7,5],[0,1,5,4],[2,6,7,3],[0,2,3,1],[4,5,7,6]]
    quads.forEach((v,k)=>face(v.map(index=>corners[index]),normals[k].n,[left,right,material,material,material,top][k]))
  }

  brush([-384,-240,-176],[384,240,-152],2)
  brush([-384,-240,-152],[-360,240,176],1)
  brush([360,-240,-152],[384,240,176],1)
  brush([-360,-240,-152],[360,-216,176],1)
  brush([-360,216,-152],[360,240,176],1)
  // Invisible ceiling seals the standing hull while keeping the overview open.
  brush([-360,-216,156],[360,216,176],1,{hidden:true})
  // Four dry perimeter walkways terminate at the pool rim.
  brush([-360,-216,-152],[-144,216,0],0,{right:2})
  brush([232,-216,-152],[360,216,0],0,{left:2})
  brush([-144,-216,-152],[232,-128,0],2,{top:0})
  brush([-144,128,-152],[232,216,0],2,{top:0})
  brush([-144,-45,-152],[48,45,0],3,{ramp:true})
  brush([-313,-33,-3],[-247,33,1],5)
  // Contrasting stair treads and an upper observation deck are reachable dry.
  brush([246,100,0],[343,123,12],4)
  brush([246,123,0],[343,146,24],4)
  brush([246,146,0],[343,202,36],3)
  // Blue surface starts at the intersection with the ramp, preserving the
  // exposed upper ramp instead of drawing opaque water over its dry portion.
  const shore=-144+20*192/132
  const surface=(x0,y0,x1,y1)=>face([[x0,y0,-20],[x1,y0,-20],[x1,y1,-20],[x0,y1,-20]],[0,0,1],6)
  surface(-144,-128,shore,-45)
  surface(-144,45,shore,128)
  surface(shore,-128,232,128)

  const nodes=[], clipNodes=[]
  function makeChain(rows, shape, half, outside, insideResult) {
    let inside=insideResult
    for(let j=shape.length-1;j>=0;j--) {
      const {n,d}=shape[j]
      const expanded=d+n.reduce((r,x,k)=>r+Math.abs(x)*half[k],0)
      const {id,flip}=plane(n,expanded)
      inside=rows.push({id, children:flip?[inside,outside]:[outside,inside]})-1
    }
    return inside
  }
  function hull(rows, half, empty, solid, liquid=false) {
    // Brush collisions have priority; only unoccluded point-hull cells are wet.
    let next=liquid?makeChain(rows,boxPlanes(...POOL),half,empty,-3):empty
    for(let i=brushes.length-1;i>=0;i--) {
      next=makeChain(rows,brushes[i],half,next,solid)
    }
    return next
  }
  const headnodes=[hull(nodes,[0,0,0],-2,-1,true),hull(clipNodes,[16,16,36],EMPTY,SOLID),
    hull(clipNodes,[32,32,32],EMPTY,SOLID),hull(clipNodes,[16,16,18],EMPTY,SOLID)]
  lump(1,planes,20,(v,p,{m,dist,type})=>{floats(v,p,[...m,dist]);v.setInt32(p+16,type,true)})
  lump(3,points,12,floats)
  lump(5,nodes,24,(v,p,{id,children})=>{
    v.setInt32(p,id,true)
    shorts(v,p+4,[...children,...OUTER[0],...OUTER[1],0,0])
  })
  lump(6,maps,40,(v,p,{material,s,t})=>{floats(v,p,[...s,0,...t,0]);v.setInt32(p+32,material,true)})
  lump(7,faces,20,(v,p,f)=>{
    shorts(v,p,[f.id,Number(f.flip)]);v.setInt32(p+4,f.first,true)
    shorts(v,p+8,[f.num,f.map]);v.setUint32(p+12,0xffffff00,true);v.setInt32(p+16,f.lightOffset,true)
  })
  data[8]=new Uint8Array(baked)
  lump(9,clipNodes,8,(v,p,{id,children})=>{v.setInt32(p,id,true);shorts(v,p+4,children)})
  lump(10,[SOLID,EMPTY,WATER],28,(v,p,value)=>{
    v.setInt32(p,value,true);v.setInt32(p+4,-1,true)
    const bounds=value===WATER?POOL:OUTER
    shorts(v,p+8,[...bounds[0],...bounds[1],0,value===SOLID?0:faces.length])
  })
  lump(11,faces,2,(v,p,_face)=>v.setUint16(p,p/2,true))
  lump(12,edges,4,shorts)
  lump(13,surfedges,4,(v,p,edge)=>v.setInt32(p,edge,true))
  lump(14,[headnodes],64,(v,p,heads)=>{
    floats(v,p,[...OUTER[0],...OUTER[1],0,0,0])
    heads.forEach((id,i)=>v.setInt32(p+36+4*i,id,true))
    v.setInt32(p+52,2,true);v.setInt32(p+60,faces.length,true)
  })
  let offset=124
  const starts=data.map(bytes=>{const start=round4(offset);offset=start+bytes.length;return start})
  const bytes=new Uint8Array(offset), v=writer(bytes)
  v.setInt32(0,30,true)
  data.forEach((lump,id)=>{
    v.setInt32(4+8*id,starts[id],true);v.setInt32(8+8*id,lump.length,true);bytes.set(lump,starts[id])
  })
  return bytes
}
