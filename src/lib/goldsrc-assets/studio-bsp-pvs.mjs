/**
 * Optional GoldSrc BSP v30 world PVS, not used for collision.
 * Layout: ReHLDS public/rehlds/bspfile.h; world leaf decompression and
 * traversal: ReHLDS engine/model.cpp. Leaf 0 is solid and not part of PVS.
 */
const MAX_BYTES=128*1024*1024, MAX_TREE=32768, MAX_WORLD_FACES=160_000
const playableContents=c=>c===-1 || c<=-3&&c>=-5 || c<=-9&&c>=-15

export function createStudioWorldPvs(bytes) {
  if(!(bytes instanceof Uint8Array)||bytes.byteLength<124||bytes.byteLength>MAX_BYTES)return null
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
  const i=p=>view.getInt32(p,true), s=p=>view.getInt16(p,true), u=p=>view.getUint16(p,true), f=p=>view.getFloat32(p,true)
  if(i(0)!==30)return null
  function lump(id,stride,max) {
    const start=i(4+id*8),size=i(8+id*8),count=size/stride
    if(start<124 || size<1 || size>bytes.byteLength-start || !Number.isInteger(count) || count>max)return null
    return {start,end:start+size,count}
  }
  const pl=lump(1,20,MAX_TREE), vis=lump(4,1,16*1024*1024), nd=lump(5,24,MAX_TREE)
  const fl=lump(7,20,MAX_WORLD_FACES), lf=lump(10,28,MAX_TREE), ms=lump(11,2,2_000_000), mdl=lump(14,64,4096)
  if(!pl||!vis||!nd||!fl||!lf||!ms||!mdl)return null
  const ranges=[pl,vis,nd,fl,lf,ms,mdl].sort((a,b)=>a.start-b.start)
  if(ranges.some((a,n)=>n>0&&ranges[n-1].end>a.start))return null
  const root=i(mdl.start+36), count=i(mdl.start+52), startFace=i(mdl.start+56), faceCount=i(mdl.start+60)
  if(root<0 || root>=nd.count || count<1 || count>=lf.count || startFace<0 || faceCount<1 || startFace+faceCount>fl.count)return null
  const row=new Uint8Array(Math.ceil(count/8)), mask=new Uint8Array(startFace+faceCount)
  let lastLeaf=-1, lastView=null
  function findLeaf(point) {
    if(point?.length!==3 || !point.every(n=>Number.isFinite(n)&&Math.abs(n)<=1e8))return -1
    let node=root
    for(let depth=0;depth<512;depth++){
      const n=nd.start+node*24, ip=i(n)
      if(ip<0 || ip>=pl.count)return -1
      const p=pl.start+ip*20
      const d=point[0]*f(p)+point[1]*f(p+4)+point[2]*f(p+8)-f(p+12)
      if(!Number.isFinite(d))return -1
      const next=s(n+(d>=0?4:6))
      if(next<0)return ~next<lf.count ? ~next : -1
      if(next>=nd.count)return -1
      node=next
    }
    return -1
  }
  const leafVisible=leaf=>leaf>0 && leaf<=count && Boolean(row[(leaf-1)>>3]&(1<<((leaf-1)&7)))
  function from(point) {
    const leaf=findLeaf(point)
    if(leaf===lastLeaf)return lastView
    lastLeaf=leaf;lastView=null
    if(leaf<=0 || leaf>count)return null
    const l=lf.start+leaf*28, v=i(l+4)
    if(!playableContents(i(l))||v<0||v>=vis.count)return null
    let at=vis.start+v, written=0
    while(written<row.length) {
      if(at>=vis.end)return null
      const token=bytes[at++]
      if(token)row[written++]=token
      else {
        const run=at<vis.end?bytes[at++]:0
        // ZHLT can zero-pad rows to a 64-bit boundary before compression.
        // Consume only the real bitset, never write beyond its fixed length.
        if(!run||written+run>Math.ceil(row.length/8)*8)return null
        const end=Math.min(row.length,written+run)
        row.fill(0,written,end);written=end
      }
    }
    row[(leaf-1)>>3]|=1<<((leaf-1)&7)
    mask.fill(0)
    let visibleFaces=0, visits=0
    for(let n=1;n<=count;n++){
      if(!leafVisible(n))continue
      const p=lf.start+n*28, first=u(p+20), total=u(p+22)
      if(first+total>ms.count || (visits+=total)>2_000_000)return null
      // The world may share linked marksurfaces across leaves. Union by face
      // ID; do not assume leaf order equals face order or index into submodels.
      for(let j=first;j<first+total;j++){
        const face=u(ms.start+j*2)
        if(face>=fl.count)return null
        if(face>=startFace && face<startFace+faceCount && !mask[face]){
          mask[face]=1;visibleFaces++
        }
      }
    }
    if(!visibleFaces)return null
    lastView={leaf,mask,visibleFaces,worldFaces:faceCount,contains:point=>{const n=findLeaf(point); return n<=0||n>count||leafVisible(n)}}
    return lastView
  }
  return {from}
}
