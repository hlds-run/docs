/**
 * Original read-only GoldSrc BSP v30 inspector. File layout:
 * https://github.com/rehlds/ReHLDS/blob/8305936010ccd038af7665a17527df5c53965f58/rehlds/public/rehlds/bspfile.h
 * No map instructions are run; WAD references are labels, never filesystem requests.
 */
export const BSP_MAX_BYTES=128*1024*1024;
const names=['entities','planes','textures','vertices','visibility','nodes','textureInfo','faces','lighting','clipNodes','leaves','markSurfaces','edges','surfaceEdges','models'];
const limits={entities:8192*4,pairs:240000,entityBytes:8*1024*1024,vertices:65536,edges:800000,surfaceEdges:1800000,faces:160000,models:4096,materials:8192,faceWalk:1800000};
const decode=new TextDecoder('windows-1252');
const check=(yes,msg)=>{if(!yes)throw new Error('BSP: '+msg);};
function range(offset,length,total,what) {
  check(Number.isSafeInteger(offset)&&Number.isSafeInteger(length)&&offset>=0&&length>=0&&offset<=total-length,'invalid '+what+' bounds');
  return offset;
}
function asBytes(data) {
  if(data instanceof ArrayBuffer)return new Uint8Array(data);
  if(ArrayBuffer.isView(data))return new Uint8Array(data.buffer,data.byteOffset,data.byteLength);
  throw new Error('BSP: expected a local binary file');
}
const spawnPattern=/^(info_player_(?:start\d*|coop|deathmatch|teamspawn|axis|allies|terrorist|counterterrorist)|info_(?:tf|dod)_teamspawn)$/i;
export function isBspPlayerSpawn(classname) {return spawnPattern.test(classname);}
function parseOrigin(value) {
  if(typeof value!=='string')return null;
  const xyz=value.trim().split(/\s+/);
  if(xyz.length!==3||!xyz.every(v=>/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(v)))return null;
  const out=xyz.map(Number);return out.every(n=>Number.isFinite(n)&&Math.abs(n)<=1e8)?out:null;
}
export function wadBasenames(value) {
  const values=String(value||'').split(';').map(s=>s.trim().split(/[\\/]/).at(-1)).filter(n=>n&&/\.wad$/i.test(n));
  const seen=new Set();return values.filter(name=>{const key=name.toLowerCase();if(seen.has(key))return false;seen.add(key);return true;});
}
export function parseStudioBspEntityLump(bytes) {
  check(bytes.length<=limits.entityBytes,'entity text exceeds the size limit');
  let end=bytes.indexOf(0);if(end<0)end=bytes.length;
  const s=decode.decode(bytes.subarray(0,end)),entities=[],counts=new Map(),wads=new Map();
  let i=0,totalPairs=0;
  function token() {
    while(i<s.length) {
      if(s.charCodeAt(i)<=32) {i++;continue;}
      if(s[i]==='/'&&s[i+1]==='/'){const e=s.indexOf('\n',i+2);i=e<0?s.length:e+1;continue;}
      break;
    }
    if(i===s.length)return null;
    const c=s[i++];
    if(c==='{'||c==='}')return {br:c};
    if(c==='"') {
      const e=s.indexOf('"',i);check(e>=i&&e-i<=65536,'unterminated or oversized entity value');
      const value=s.slice(i,e);i=e+1;return {value};
    }
    const start=i-1;
    while(i<s.length&&s.charCodeAt(i)>32&&s[i]!=='{'&&s[i]!=='}')i++;
    check(i-start<=65536,'oversized entity token');return {value:s.slice(start,i)};
  }
  let tok;
  while((tok=token())) {
    check(tok.br==='{','expected an entity opening brace');
    check(entities.length<limits.entities,'too many entities');
    let classname='',origin=null;const fields=[];
    for(;;) {
      const key=token();check(key!=null,'unterminated entity');if(key.br==='}')break;
      check(key.value!=null,'expected an entity key');const val=token();check(val?.value!=null,'expected an entity value');
      check(++totalPairs<=limits.pairs&&fields.length<8192,'too many entity fields');
      const name=key.value,value=val.value;
      if(name==='classname')classname=value;if(name==='origin')origin=parseOrigin(value);
      fields.push([name,value]);
    }
    if(classname.toLowerCase()==='worldspawn')for(const kv of fields)if(kv[0].toLowerCase()==='wad'){
      const base=wadBasenames(kv[1]);for(const n of base)if(!wads.has(n.toLowerCase()))wads.set(n.toLowerCase(),n);
      // Do not display users' workstation paths in a worldspawn property table.
      kv[1]=base.join('; ');
    }
    const name=classname||'(unnamed)';
    counts.set(name,(counts.get(name)||0)+1);
    entities.push({index:entities.length,classname:name,origin,spawn:!!origin&&isBspPlayerSpawn(name),fields});
  }
  return {entities,classCounts:[...counts].map(([classname,count])=>({classname,count})).sort((a,b)=>b.count-a.count||a.classname.localeCompare(b.classname,'en')),wadFiles:[...wads.values()]};
}
function loadMaterials(v,b,lump) {
  if(lump.length===0)return [];
  check(lump.length>=4,'truncated mip texture directory');const start=lump.offset,num=v.getInt32(start,true);
  check(num>=0&&num<=limits.materials,'invalid mip texture count');range(4,num*4,lump.length,'mip texture directory');
  const offsets=Array.from({length:num},(_,i)=>v.getInt32(start+4+4*i,true));
  const pending=[...new Set(offsets.filter(x=>x!==-1))].sort((a,b)=>a-b),unique=new Map();
  pending.forEach((offset,j)=>{
    check(offset>=4+num*4,'invalid mip texture header offset');
    const end=pending[j+1]??lump.length;range(offset,40,end,'mip texture header');const p=start+offset;
    const ends=b.subarray(p,p+16),nil=ends.indexOf(0),name=decode.decode(nil<0?ends:ends.subarray(0,nil));
    const width=v.getUint32(p+16,true),height=v.getUint32(p+20,true),mips=Array.from({length:4},(_,k)=>v.getUint32(p+24+k*4,true));
    check(width>0&&height>0&&width<=8192&&height<=8192,'invalid mip texture dimensions');
    const external=mips.every(x=>x===0);
    if(!external) {
      check(mips.every(x=>x>=40),'inconsistent embedded mip offsets');
      for(let k=0;k<4;k++)range(offset+mips[k],Math.max(1,width>>k)*Math.max(1,height>>k),end,'embedded mip level');
    }
    unique.set(offset,{name,width,height,kind:external?'external':'embedded'});
  });
  return offsets.map((o,index)=>o===-1?{index,name:'',width:0,height:0,kind:'missing'}:{index,...unique.get(o)});
}
function boundsOf(vertices,indices,extra) {
  const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
  const visit=(values,p)=>{for(let k=0;k<3;k++){const n=values[p+k];if(n<min[k])min[k]=n;if(n>max[k])max[k]=n;}};
  for(let i=0;i<indices.length;i++)visit(vertices,indices[i]*3);
  if(!indices.length)for(const e of extra)if(e.origin)visit(e.origin,0);
  return Number.isFinite(min[0])?{min,max}:{min:[-64,-64,-64],max:[64,64,64]};
}
export function parseStudioBsp(data) {
  const b=asBytes(data);
  check(b.length>=124&&b.length<=BSP_MAX_BYTES,'unsupported file length (limit: 128 MiB)');
  const v=new DataView(b.buffer,b.byteOffset,b.byteLength),i=o=>v.getInt32(o,true),u=o=>v.getUint16(o,true),s=o=>v.getInt16(o,true);
  check(i(0)===30,'expected standard GoldSrc BSP version 30, not a Source, Quake or BSP2 map');
  const lumps=names.map((name,j)=>{
    const offset=i(4+j*8),length=i(8+j*8);range(offset,length,b.length,name);if(length)check(offset>=124,'lump overlaps the header: '+name);
    return {name,offset,length};
  });
  const active=lumps.filter(l=>l.length).sort((a,c)=>a.offset-c.offset);
  for(let k=1;k<active.length;k++)check(active[k-1].offset+active[k-1].length<=active[k].offset,'overlapping lumps');
  function row(index,size,max) {
    const l=lumps[index],n=l.length/size;check(Number.isInteger(n)&&n<=max,'invalid '+l.name+' count');return n;
  }
  const parsed=parseStudioBspEntityLump(b.subarray(lumps[0].offset,lumps[0].offset+lumps[0].length));
  const materials=loadMaterials(v,b,lumps[2]),nv=row(3,12,limits.vertices),nedge=row(12,4,limits.edges);
  const nsurf=row(13,4,limits.surfaceEdges),nf=row(7,20,limits.faces),nm=row(14,64,limits.models);
  const nplane=row(1,20,1e6),ntex=row(6,40,1e6);
  const vertices=new Float32Array(nv*3);
  for(let k=0;k<vertices.length;k++) {
    const xyz=v.getFloat32(lumps[3].offset+k*4,true);
    check(Number.isFinite(xyz)&&Math.abs(xyz)<=1e8,'non-finite or out-of-range map vertex');vertices[k]=xyz;
  }
  const eb=lumps[12].offset,fb=lumps[7].offset,sb=lumps[13].offset;
  for(let k=0;k<nedge;k++)check(u(eb+4*k)<nv&&u(eb+4*k+2)<nv,'edge references a missing vertex');
  for(let k=0;k<nsurf;k++)check(Math.abs(i(sb+k*4))<nedge,'face references a missing edge');
  const worldFaces=nm?[i(lumps[14].offset+56),i(lumps[14].offset+60)]:[0,nf];
  let walk=0;const used=new Uint8Array(nedge);
  for(let k=0;k<nm;k++) {
    const p=lumps[14].offset+k*64;range(i(p+56),i(p+60),nf,'brush model face range');
  }
  for(let k=0;k<nf;k++) {
    const p=fb+k*20,num=s(p+8),first=i(p+4);
    check(num>=3,'face has fewer than three edges');range(first,num,nsurf,'face surface edges');
    check(u(p)<nplane&&s(p+10)>=0&&s(p+10)<ntex,'face references a missing plane or texture mapping');
    walk+=num;check(walk<=limits.faceWalk,'too many referenced edges');
    if(k<worldFaces[0]||k>=worldFaces[0]+worldFaces[1])continue;
    for(let j=first;j<first+num;j++)used[Math.abs(i(sb+j*4))]=1;
  }
  let usedCount=0;for(const f of used)usedCount+=f;
  const worldEdges=new Uint32Array(usedCount*2);let n=0;
  for(let k=0;k<nedge;k++)if(used[k]){worldEdges[n++]=u(eb+k*4);worldEdges[n++]=u(eb+k*4+2);}
  return {version:30,lumps,...parsed,materials,vertices,worldEdges,bounds:boundsOf(vertices,worldEdges,parsed.entities),
    spawnEntities:parsed.entities.filter(x=>x.spawn),vertexCount:nv,edgeCount:nedge,faceCount:nf,worldFaceCount:worldFaces[1],brushModelCount:nm};
}
export function bspPlaneAxes(plane) {return plane==='XZ'?[0,2]:plane==='YZ'?[1,2]:[0,1];}
export function makeBspProjection(bounds,plane,width,height,zoom=1,pan=[0,0]) {
  const [a,b]=bspPlaneAxes(plane),sizeX=Math.max(16,bounds.max[a]-bounds.min[a]),sizeY=Math.max(16,bounds.max[b]-bounds.min[b]);
  const scale=Math.max(.0000001,Math.min(Math.max(1,width-42)/sizeX,Math.max(1,height-42)/sizeY))*zoom;
  const x=width/2+pan[0]-(bounds.min[a]+bounds.max[a])*0.5*scale,y=height/2+pan[1]+(bounds.min[b]+bounds.max[b])*0.5*scale;
  return {axes:[a,b],scale,x,y,point(p){return [x+p[a]*scale,y-p[b]*scale];}};
}


// Original inspection example, not a game-ready compiled map.
// A low central gallery connects two stepped galleries with a raised platform.
export function createStudioBspDemo({embeddedTrim=false}={}) {
  const buffers=Array.from({length:15},()=>new Uint8Array(0));
  const encode=new TextEncoder(),dv=b=>new DataView(b.buffer,b.byteOffset,b.byteLength);
  const props=[
    [['classname','worldspawn'],['message','Survey courtyard'],['wad','design/tiles.wad;design/trim.wad']],
    [['classname','info_player_start'],['origin','-176 0 24'],['angle','0']],
    [['classname','info_player_deathmatch'],['origin','176 68 48'],['angle','180']],
    [['classname','info_player_deathmatch'],['origin','176 -68 48'],['angle','180']],
    [['classname','light'],['origin','0 0 100'],['_light','194 222 234 260']],
    [['classname','info_target'],['targetname','gallery'],['origin','128 64 48']]
  ];
  buffers[0]=encode.encode(props.map(entity=>'{\n'+entity.map(([k,v])=>'"'+k+'" "'+v+'"').join('\n')+'\n}').join('\n')+'\0');
  const points=[],edges=[[0,0]],surfaces=[],faces=[],normals=[],elookup=new Map();
  function solid(lo,hi) {
    const start=points.length;
    for(let i=0;i<8;i++)points.push(lo.map((v,k)=>(i&(1<<k))?hi[k]:v));
    const rects=[[[0,4,6,2],[-1,0,0]],[[1,3,7,5],[1,0,0]],[[0,1,5,4],[0,-1,0]],
      [[2,6,7,3],[0,1,0]],[[0,2,3,1],[0,0,-1]],[[4,5,7,6],[0,0,1]]];
    for(const [corners,normal] of rects) {
      const first=surfaces.length,p=normals.length,indexes=corners.map(v=>start+v);
      for(let j=0;j<4;j++) {
        const a=indexes[j],b=indexes[(j+1)%4],key=Math.min(a,b)+':'+Math.max(a,b);
        let id=elookup.get(key);
        if(id==null){id=edges.push([a,b])-1;elookup.set(key,id);}
        surfaces.push(edges[id][0]===a?id:-id);
      }
      const dist=normal.reduce((sum,n,k)=>sum+n*points[indexes[0]][k],0);
      normals.push([...normal,dist]);faces.push({p,first,material:p%2});
    }
  }
  solid([-224,-96,-8],[-80,96,0]);solid([-80,-40,-8],[64,40,0]);solid([64,-112,-8],[224,112,0]);
  solid([92,-92,0],[205,-42,24]);solid([92,42,0],[205,92,24]);
  for(let i=0;i<3;i++){solid([68+i*8,-82,0],[76+i*8,-52,(i+1)*6]);solid([68+i*8,52,0],[76+i*8,82,(i+1)*6]);}
  for(const [x,y] of [[-208,-80],[-208,62],[-114,-80],[-114,62],[204,94],[204,-106]])solid([x,y,0],[x+14,y+14,60]);
  function table(l,count,stride,fn){const b=new Uint8Array(count*stride),v=dv(b);for(let k=0;k<count;k++)fn(v,k*stride,k);buffers[l]=b;}
  table(1,normals.length,20,(v,p,k)=>{normals[k].forEach((x,j)=>v.setFloat32(p+4*j,x,true));v.setInt32(p+16,k%6>>1,true);});
  const mipLengths=[64**2,32**2,16**2,8**2],paletteBytes=768;
  const tex=new Uint8Array(92+(embeddedTrim?mipLengths.reduce((sum,n)=>sum+n,0)+2+paletteBytes:0));const td=dv(tex);td.setInt32(0,2,true);
  ['TILE_GRAY','TRIM_GREEN'].forEach((n,j)=>{const a=12+j*40;td.setInt32(4+4*j,a,true);tex.set(encode.encode(n),a);td.setUint32(a+16,64,true);td.setUint32(a+20,64,true);});buffers[2]=tex;
  if(embeddedTrim){
    const start=52;
    let cursor=92;
    for(let mip=0;mip<4;mip++){
      td.setUint32(start+24+4*mip,cursor-start,true);
      const size=64>>mip;
      for(let y=0;y<size;y++)for(let x=0;x<size;x++){
        const u=x<<mip,v=y<<mip;
        tex[cursor++]=u%16<2||v%16<2?0:((u>>4)^(v>>4))&1?1:2;
      }
    }
    td.setUint16(cursor,256,true);
    tex.set([25,61,55,61,132,107,104,181,144],cursor+2);
  }
  table(3,points.length,12,(v,p,k)=>points[k].forEach((x,j)=>v.setFloat32(p+4*j,x,true)));
  table(6,2,40,(v,p,k)=>{v.setFloat32(p,1,true);v.setFloat32(p+20,1,true);v.setInt32(p+32,k,true);});
  table(7,faces.length,20,(v,p,k)=>{const f=faces[k];v.setUint16(p,f.p,true);v.setInt32(p+4,f.first,true);v.setInt16(p+8,4,true);v.setInt16(p+10,f.material,true);v.setInt32(p+12,-1,true);v.setInt32(p+16,-1,true);});
  table(12,edges.length,4,(v,p,k)=>edges[k].forEach((x,j)=>v.setUint16(p+2*j,x,true)));
  table(13,surfaces.length,4,(v,p,k)=>v.setInt32(p,surfaces[k],true));
  table(14,1,64,(v,p)=>{[-225,-113,-9,225,113,61].forEach((x,j)=>v.setFloat32(p+4*j,x,true));v.setInt32(p+60,faces.length,true);});
  let cursor=124;
  const starts=buffers.map(buf=>{cursor=Math.ceil(cursor/4)*4;const start=cursor;cursor+=buf.length;return start;});
  const out=new Uint8Array(cursor),outv=dv(out);outv.setInt32(0,30,true);
  buffers.forEach((b,j)=>{outv.setInt32(4+8*j,starts[j],true);outv.setInt32(8+8*j,b.length,true);out.set(b,starts[j]);});
  return out;
}

