// Original, self-contained inspection fixture. Geometry, indexed materials,
// light samples, and player hulls are all generated here, not taken from a game.
const EMPTY = -1, SOLID = -2
const MIP_EDGE = 64
const OUTER = [[-424, -272, -20], [424, 272, 152]]
const COLORS = [
  ['WS_CONCRETE', [143, 146, 145], 'floor'],
  ['WS_BRICK', [171, 146, 128], 'brick'],
  ['WS_STEEL', [120, 151, 164], 'steel'],
  ['WS_CAUTION', [195, 163, 101], 'stripe'],
  ['WS_RAMP', [136, 158, 158], 'tread'],
  ['WS_SPAWN', [117, 156, 140], 'spawn'],
  ['WS_CRATE', [167, 146, 111], 'crate'],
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
    default: return x < 3 || y < 3 || x > 60 || y > 60 || Math.abs(x-y) < 2 || Math.abs(x+y-63) < 2 ? 2 : 5 + grit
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

export function createStudioWorkshopMap() {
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
    {classname:'worldspawn',message:'Workshop Yard',wad:''},
    {classname:'info_player_start',origin:'-288 0 37',angle:'0'},
    {classname:'info_player_deathmatch',origin:'-288 -156 37',angle:'25'},
    {classname:'info_player_deathmatch',origin:'288 0 37',angle:'180'},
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
  function brush(lo, hi, material, {top=material, sides=material, slope=false, bottom=material}={}) {
    const vertices=Array.from({length:8},(_,i)=>lo.map((x,j)=>i&(1<<j)?hi[j]:x))
    const normalized = (hi[2]-lo[2])/(hi[0]-lo[0])
    // Ramp: left corner rests on the nominal bottom plane, right corner rises.
    if (slope) for (const i of [4, 6]) vertices[i][2]=lo[2]
    const rise=Math.hypot(normalized,1)
    const walls=[
      [[0,4,6,2],[-1,0,0],sides],[[1,3,7,5],[1,0,0],sides],
      [[0,1,5,4],[0,-1,0],sides],[[2,6,7,3],[0,1,0],sides],
      [[0,2,3,1],[0,0,-1],bottom],[[4,5,7,6],slope?[-normalized/rise,0,1/rise]:[0,0,1],top]
    ]
    const shape=[]
    for (const [ids,n,mat] of walls) {
      const corners=ids.map(i=>vertices[i]).filter((p,i,list)=>list.findIndex(x=>x.every((v,k)=>v===p[k]))===i)
      const d=dot(n,corners[0])
      shape.push({n,d})
      if(corners.length<3) continue
      const {id,flip}=plane(n,d), map=materialMap(mat,n)
      // Emit clockwise convex faces. Polygon boundaries are exact, including
      // the ramp plane; decorative materials never create invisible collisions.
      const indices=corners.map(v=>points.push(v)-1).reverse(), first=surfedges.length
      indices.forEach((a,i)=>surfedges.push(edges.push([a,indices[(i+1)%indices.length]])-1))
      const uv=maps[map]
      const extent=a=>{
        const values=corners.map(p=>dot(p,a))
        return Math.ceil(Math.max(...values)/16)-Math.floor(Math.min(...values)/16)+1
      }
      const lightOffset=baked.length
      const light=n[2]>0.5?212:n[2]<-0.5?163:n[1]>0?184:n[0]>0?202:193
      for(let i=0;i<extent(uv.s)*extent(uv.t);i++) baked.push(light,light,light)
      faces.push({id,flip,map,first,num:indices.length,lightOffset})
    }
    // A slope's vertical left plane has only an edge, but is a useful bevel
    // for the axis-aligned player's Minkowski-expanded hull.
    if(slope) shape.push({n:[0,0,1],d:hi[2]})
    brushes.push(shape)
  }

  brush([-424,-272,-20],[424,272,0],0)
  brush([-424,-272,0],[-400,272,152],1)
  brush([400,-272,0],[424,272,152],1)
  brush([-400,-272,0],[400,-248,152],1)
  brush([-400,248,0],[400,272,152],1)
  // Two districts separated by a bulkhead. Amber lintel marks the low pass;
  // the south route offers standing clearance and an obvious way back.
  brush([72,-248,0],[108,-188,144],2)
  brush([72,-92,0],[108,-48,144],2)
  brush([72,48,0],[108,248,144],2)
  brush([72,-48,48],[108,48,144],3)
  brush([72,-188,104],[108,-92,144],2)
  // North loading ramp rises 48 units over 144 horizontally (1:3).
  brush([-304,100,0],[-160,210,48],4,{slope:true})
  brush([-160,100,0],[24,210,48],2,{top:4})
  brush([-160,210,48],[24,222,70],2)
  // Rectangular spawn sectors and cargo useful for judging scale and hulls.
  brush([-320,-32,-4],[-256,32,1],5)
  brush([256,-32,-4],[320,32,1],5)
  brush([210,145,0],[266,201,56],6)
  brush([273,145,0],[329,201,44],6)
  brush([-45,-210,0],[-5,-170,40],6)
  brush([365,-214,0],[390,-54,16],3)

  const nodes=[], clipNodes=[]
  function hull(rows, half, empty, solid) {
    let next=empty
    for(let i=brushes.length-1;i>=0;i--) {
      let inside=solid
      const shape=brushes[i]
      for(let j=shape.length-1;j>=0;j--) {
        const {n,d}=shape[j]
        const expanded=d+n.reduce((r,x,k)=>r+Math.abs(x)*half[k],0)
        const {id,flip}=plane(n,expanded)
        inside=rows.push({id, children:flip?[inside,next]:[next,inside]})-1
      }
      next=inside
    }
    return next
  }
  const headnodes=[hull(nodes,[0,0,0],-2,-1),hull(clipNodes,[16,16,36],EMPTY,SOLID),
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
  lump(10,[SOLID,EMPTY],28,(v,p,value)=>{
    v.setInt32(p,value,true);v.setInt32(p+4,-1,true)
    shorts(v,p+8,[...OUTER[0],...OUTER[1],0,value===EMPTY?faces.length:0])
  })
  lump(11,faces,2,(v,p,_face)=>v.setUint16(p,p/2,true))
  lump(12,edges,4,shorts)
  lump(13,surfedges,4,(v,p,edge)=>v.setInt32(p,edge,true))
  lump(14,[headnodes],64,(v,p,heads)=>{
    floats(v,p,[...OUTER[0],...OUTER[1],0,0,0])
    heads.forEach((id,i)=>v.setInt32(p+36+4*i,id,true))
    v.setInt32(p+52,1,true);v.setInt32(p+60,faces.length,true)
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
