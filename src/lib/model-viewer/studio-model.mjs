/**
 * Independent little-endian GoldSrc Studio v10 reader, in native Z-up model units.
 * Format reference: https://github.com/ValveSoftware/halflife/blob/b1b5cf5892918535619b2937bb927e46cb097ba1/engine/studio.h
 * This module performs no I/O, evaluates no model data, and accepts only supplied files.
 */
export const STUDIO_FLAGS = Object.freeze({ FLATSHADE:1, CHROME:2, FULLBRIGHT:4, NOMIPS:8, ALPHA:16, ADDITIVE:32, MASKED:64 });
export const STUDIO_LIMITS = Object.freeze({ fileBytes: 64*1024*1024, bundleBytes: 128*1024*1024, triangles: 360000, sourceVertices:600000, texels:16*1024*1024, tracks:1800000, runs:900000, objects:90000 });
const priv = new WeakMap();
const dec = new TextDecoder('windows-1252');
const fail = msg => { throw new Error('MDL: ' + msg); };
const ok = (condition,msg) => { if (!condition) fail(msg); };
const formatName = name => String(name || '').split(/[\\/]/).pop().toLowerCase();
function checkCount(n,limit,kind) {
  ok(Number.isSafeInteger(n) && n >= 0 && n <= limit,'invalid count: ' + kind);
  return n;
}
function asBytes(input) {
  if (input instanceof ArrayBuffer) return new Uint8Array(input);
  if (ArrayBuffer.isView(input)) return new Uint8Array(input.buffer,input.byteOffset,input.byteLength);
  fail('expected bytes from a local file');
}
class Reader {
  constructor(input,magic,min,limits) {
    const bytes=asBytes(input);
    ok(bytes.length >= min && bytes.length <= limits.fileBytes,'file is too small or exceeds the size limit');
    this.v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    ok(String.fromCharCode(...bytes.subarray(0,4)) === magic,'expected file signature '+magic);
    ok(this.i(4)===10,'only GoldSrc Studio version 10 is supported');
    const size=this.i(72);
    ok(size>=min && size<=bytes.length,'invalid declared file length');
    this.b=bytes.subarray(0,size);
    this.v=new DataView(this.b.buffer,this.b.byteOffset,size);
  }
  range(start,count,stride,kind) {
    ok(Number.isSafeInteger(start) && start>=0 && Number.isSafeInteger(count) && count>=0 && start<=this.b.length && count<=Math.floor((this.b.length-start)/stride),'out-of-range data: '+kind);
    return start;
  }
  list(countAt,startAt,stride,max,kind,fn) {
    const n=checkCount(this.i(countAt),max,kind);
    if (!n) return [];
    const start=this.range(this.i(startAt),n,stride,kind);
    return Array.from({length:n},(_,i)=>fn(start+i*stride,i));
  }
  i(o) { return this.v.getInt32(o,true); }
  s(o) { return this.v.getInt16(o,true); }
  u(o) { return this.v.getUint16(o,true); }
  f(o) {const f=this.v.getFloat32(o,true);ok(Number.isFinite(f),'non-finite coordinate');return f;}
  vec(o) {return [this.f(o),this.f(o+4),this.f(o+8)];}
  str(o,n) {const bytes=this.b.subarray(o,o+n),end=bytes.indexOf(0);return dec.decode(end<0?bytes:bytes.subarray(0,end));}
}
function account() {
  const sums={};
  return (key,n)=>{ sums[key]=(sums[key]||0)+n;checkCount(sums[key],STUDIO_LIMITS[key],key); };
}
function boneOrder(bones) {
  const flags=new Uint8Array(bones.length), order=[];
  function walk(i) {
    if (flags[i]===2) return;
    ok(!flags[i],'cyclic bone hierarchy');
    flags[i]=1;
    const p=bones[i].parent;
    if (p!==-1) {ok(p>=0 && p<bones.length,'invalid parent bone');walk(p);}
    flags[i]=2;order.push(i);
  }
  for (let i=0;i<bones.length;i++) walk(i);
  return order;
}
function readTextures(r,charge) {
  const textures=r.list(180,184,80,1024,'textures',(o)=>{
    const width=checkCount(r.i(o+68),8192,'texture width'),height=checkCount(r.i(o+72),8192,'texture height');
    ok(width && height,'empty texture');
    const n=width*height;charge('texels',n);
    const start=r.range(r.i(o+76),n+768,1,'texture pixels and palette');
    return {name:r.str(o,64),flags:r.i(o+64),width,height,pixels:r.b.subarray(start,start+n),palette:r.b.subarray(start+n,start+n+768)};
  });
  const refs=checkCount(r.i(192),4096,'skin slots'),families=checkCount(r.i(196),1024,'skin sets');
  charge('objects',families*refs);
  if (!families || !refs) return {textures,skinFamilies:[]};
  const start=r.range(r.i(200),families*refs,2,'skin families');
  const skinFamilies=Array.from({length:families},(_,f)=>Array.from({length:refs},(_,s)=>{
    const id=r.s(start+(f*refs+s)*2);
    ok(id>=0 && id<textures.length,'skin refers to an unknown texture');
    return id;
  }));
  return {textures,skinFamilies};
}
function sourceGeometry(r,o,bones,charge) {
  const read=(nAt,bAt,pAt,kind)=>{
    const n=checkCount(r.i(o+nAt),65536,kind);charge('sourceVertices',n);
    if (!n) return {n,b:0,p:0};
    const b=r.range(r.i(o+bAt),n,1,kind),p=r.range(r.i(o+pAt),n,12,kind);
    for(let i=0;i<n;i++) {
      ok(r.b[b+i]<bones,'geometry refers to an unknown bone');
      r.f(p+i*12);r.f(p+i*12+4);r.f(p+i*12+8);
    }
    return {n,b,p};
  };
  return [read(80,84,88,'vertices'),read(92,96,100,'normals')];
}
function readMesh(r,o,vert,norm,skinCount,charge) {
  const triangles=checkCount(r.i(o),STUDIO_LIMITS.triangles,'triangles');charge('triangles',triangles);
  const skinRef=r.i(o+8);ok(skinRef>=0 && (!skinCount || skinRef<skinCount),'invalid material slot');
  const n=triangles*3,positions=new Float32Array(n*3),normals=new Float32Array(n*3),uvs=new Float32Array(n*2),vertexBones=new Uint16Array(n),normalBones=new Uint16Array(n);
  let p=r.i(o+4),written=0;
  function emit(rec) {
    const v=r.s(rec),s=r.s(rec+2);
    ok(v>=0 && v<vert.n && s>=0 && s<norm.n,'vertex or normal index outside the submodel');
    const vi=vert.p+v*12,ni=norm.p+s*12,k=written++;
    for(let j=0;j<3;j++) {positions[k*3+j]=r.f(vi+j*4);normals[k*3+j]=r.f(ni+j*4);}
    uvs[k*2]=r.s(rec+4);uvs[k*2+1]=r.s(rec+6);vertexBones[k]=r.b[vert.b+v];normalBones[k]=r.b[norm.b+s];
  }
  while (true) {
    r.range(p,1,2,'mesh command');const cmd=r.s(p);p+=2;if(!cmd) break;
    const count=Math.abs(cmd);ok(count>=3 && written+(count-2)*3<=n,'invalid triangle command length');
    r.range(p,count,8,'triangle command');
    for(let j=2;j<count;j++) {
      const first=cmd<0?0:(j%2?j-1:j-2),second=cmd<0?j-1:(j%2?j-2:j-1);
      // Studio triangle fronts are clockwise. Export CCW for modern renderers.
      emit(p+first*8);emit(p+j*8);emit(p+second*8);
    }
    p+=count*8;
  }
  ok(written===n,'triangle count mismatch');
  return {triangles,skinRef,positions,normals,uvs,vertexBones,normalBones};
}
function readBodyParts(r,boneCount,skinCount,charge) {
  return r.list(204,208,76,256,'body parts',(o)=>{
    const models=r.list(o+64,o+72,112,1024,'submodels',(s)=>{
      charge('objects',1);
      const [v,n]=sourceGeometry(r,s,boneCount,charge);
      const meshes=r.list(s+72,s+76,20,4096,'meshes',(m)=>{charge('objects',1);return readMesh(r,m,v,n,skinCount,charge);});
      return {name:r.str(s,64),radius:r.f(s+68),meshes,vertexCount:v.n,normalCount:n.n};
    });
    return {name:r.str(o,64),base:r.i(o+68),models};
  });
}
function readTracks(r,base,seq,bones,charge,streams) {
  const count=seq.blends*bones;
  charge('tracks',count*6);r.range(base,count,12,'animation channels');
  const ids=new Array(count*6);
  for(let i=0;i<count;i++) {
    const record=base+i*12;
    for(let k=0;k<6;k++) {
      const delta=r.u(record+k*2);if(!delta) continue;
      const start=record+delta,key=start+':'+seq.frames;
      let runs=streams.get(key);
      if(!runs) {
        runs=[];let p=start,frames=0;
        while(frames<seq.frames) {
          r.range(p,1,2,'animation run header');
          const valid=r.b[p],total=r.b[p+1];
          ok(total>0 && valid>0 && valid<=total,'invalid animation run');
          r.range(p+2,valid,2,'animation samples');charge('runs',1);
          // Keep the run once; repeated frames stay compressed.
          runs.push(frames,p+2,valid,total);frames+=total;p+=2+valid*2;
        }
        streams.set(key,runs);
      }
      ids[i*6+k]=runs;
    }
  }
  return {r,ids};
}
function basenameCandidates(filename,internal) {
  return [...new Set([filename,internal].filter(Boolean).map(formatName).map(f=>f.replace(/\.mdl$/i,'')))];
}
export function parseStudioModel(input,{name='',companions=new Map()}={}) {
  const budget=account(),r=new Reader(input,'IDST',244,STUDIO_LIMITS),internalName=r.str(8,64);
  const files=new Map(),warnings=[];
  const entries=companions instanceof Map?companions.entries():Object.entries(companions||{});
  let bundleSize=asBytes(input).byteLength;
  for(const [file,data] of entries) {
    ok(files.size<128,'too many companion files');const f=formatName(file),b=asBytes(data);
    ok(b.length<=STUDIO_LIMITS.fileBytes,'companion file exceeds the size limit');bundleSize+=b.length;
    ok(bundleSize<=STUDIO_LIMITS.bundleBytes,'selected files exceed the combined size limit');
    ok(!files.has(f),'duplicate companion basename: '+f);files.set(f,b);
  }
  const names=basenameCandidates(name,internalName);
  const groupReaders=new Map(),groupFile=(keys)=>{for(const key of keys) if(files.has(key)) return [key,files.get(key)];return null;};
  const bones=r.list(140,144,112,256,'bones',o=>({
    name:r.str(o,32),parent:r.i(o+32),flags:r.i(o+36),controllers:Array.from({length:6},(_,j)=>r.i(o+40+j*4)),
    values:Array.from({length:6},(_,j)=>r.f(o+64+j*4)),scales:Array.from({length:6},(_,j)=>r.f(o+88+j*4))
  }));
  const order=boneOrder(bones),checkBone=i=>{ok(i>=0 && i<bones.length,'invalid bone index');return i;};
  const boneControllers=r.list(148,152,24,256,'bone controllers',o=>({
    bone:checkBone(r.i(o)),type:r.i(o+4),start:r.f(o+8),end:r.f(o+12),rest:r.i(o+16),index:r.i(o+20)
  }));
  for (const b of bones) for (const c of b.controllers) ok(c===-1 || c>=0 && c<boneControllers.length,'invalid controller index');
  const hitboxes=r.list(156,160,32,8192,'hitboxes',o=>({bone:checkBone(r.i(o)),group:r.i(o+4),min:r.vec(o+8),max:r.vec(o+20)}));
  const attachments=r.list(212,216,88,1024,'attachments',o=>({name:r.str(o,32),type:r.i(o+32),bone:checkBone(r.i(o+36)),origin:r.vec(o+40),vectors:[r.vec(o+52),r.vec(o+64),r.vec(o+76)]}));
  const sequenceGroups=r.list(172,176,104,128,'sequence groups',(o,i)=>({name:r.str(o,32),filename:r.str(o+32,64),data:r.i(o+100),index:i}));
  let tx=r;
  if(r.i(180)===0) {
    const source=groupFile(names.map(x=>x+'t.mdl'));
    if(source) tx=new Reader(source[1],'IDST',244,STUDIO_LIMITS);
    else if(r.i(204)>0) warnings.push('No embedded textures. If supplied with this model, select '+(names[0]||'model')+'T.mdl.');
  }
  const {textures,skinFamilies}=readTextures(tx,budget);
  const bodyParts=readBodyParts(r,bones.length,skinFamilies[0]?.length||0,budget);
  const trackSets=[],lookupByReader=new Map();
  const sequences=r.list(164,168,176,4096,'sequences',(o,idx)=>{
    const frames=checkCount(r.i(o+56),262144,'frames'),blends=checkCount(r.i(o+120),256,'subanimations'),group=r.i(o+156);
    ok(frames>=1 && blends>=1 && group>=0 && (group<sequenceGroups.length||group===0),'invalid sequence parameters');
    const events=r.list(o+48,o+52,76,8192,'events',e=>{budget('objects',1);return {frame:r.i(e),event:r.i(e+4),type:r.i(e+8),options:r.str(e+12,64)};});
    const pivots=r.list(o+60,o+64,20,8192,'pivots',e=>{budget('objects',1);return {origin:r.vec(e),start:r.i(e+12),end:r.i(e+16)};});
    const s={name:r.str(o,32),fps:r.f(o+32),flags:r.i(o+36),activity:r.i(o+40),activityWeight:r.i(o+44),frames,blends,group,
      motionType:r.i(o+68),motionBone:r.i(o+72),linearMovement:r.vec(o+76),min:r.vec(o+96),max:r.vec(o+108),
      blendTypes:[r.i(o+128),r.i(o+132)],blendStart:[r.f(o+136),r.f(o+140)],blendEnd:[r.f(o+144),r.f(o+148)],
      entryNode:r.i(o+160),exitNode:r.i(o+164),nodeFlags:r.i(o+168),nextSequence:r.i(o+172),events,pivots,available:true};
    let reader=r,base=r.i(o+124);
    if(group===0) base+=sequenceGroups[0]?.data||0;
    else {
      if (!groupReaders.has(group)) {
        const fname=formatName(sequenceGroups[group].filename);
        const source=groupFile([fname,...names.map(x=>x+String(group).padStart(2,'0')+'.mdl')].filter(Boolean));
        groupReaders.set(group,source?new Reader(source[1],'IDSQ',76,STUDIO_LIMITS):null);
        if(!source) warnings.push('Missing animation group: '+(fname||((names[0]||'model')+String(group).padStart(2,'0')+'.mdl'))+'.');
      }
      reader=groupReaders.get(group);
    }
    if(reader) {
      if(!lookupByReader.has(reader)) lookupByReader.set(reader,new Map());
      trackSets[idx]=readTracks(reader,base,s,bones.length,budget,lookupByReader.get(reader));
    } else s.available=false;
    return s;
  });
  const nodes=checkCount(r.i(236),255,'transition nodes');
  const t=nodes?r.range(r.i(240),nodes*nodes,1,'transition table'):0;
  const model={name:internalName,version:10,flags:r.i(136),eyePosition:r.vec(76),bounds:{min:r.vec(112),max:r.vec(124)},hull:{min:r.vec(88),max:r.vec(100)},
    bones,boneControllers,hitboxes,attachments,sequenceGroups,sequences,textures,skinFamilies,bodyParts,warnings,transitionNodes:nodes,transitions:r.b.subarray(t,t+nodes*nodes)};
  priv.set(model,{order,trackSets});
  return model;
}

// Physical controller data is expressed in linear units or degrees. Pose math uses radians.
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const finite=(v,f=0)=>Number.isFinite(v)?v:f;
function adjustControllers(model,controllers,mouth) {
  return model.boneControllers.map(c=>{
    const f=clamp(finite(c.index===4?mouth:controllers?.[c.index],c.index===4?0:c.rest/255),0,1);
    const v=(c.type&32768)?c.start+Math.round(f*255)*360/256:c.start+(c.end-c.start)*f;
    return c.type&56?v*Math.PI/180:v;
  });
}
function quaternion(a) {
  const x=a[0]/2,y=a[1]/2,z=a[2]/2,cx=Math.cos(x),cy=Math.cos(y),cz=Math.cos(z),sx=Math.sin(x),sy=Math.sin(y),sz=Math.sin(z);
  return [sx*cy*cz-cx*sy*sz,cx*sy*cz+sx*cy*sz,cx*cy*sz-sx*sy*cz,cx*cy*cz+sx*sy*sz];
}
function slerp(a,b,t) {
  if(t===0) return a;if(t===1)return b;
  let dot=0;for(let i=0;i<4;i++) dot+=a[i]*b[i];
  const sign=dot<0?-1:1;dot=clamp(Math.abs(dot),0,1);
  let u=1-t,v=t;
  if(dot<0.9999) {
    const angle=Math.acos(dot),sin=Math.sin(angle);u=Math.sin(angle*(1-t))/sin;v=Math.sin(angle*t)/sin;
  }
  const q=a.map((n,i)=>n*u+b[i]*v*sign),l=Math.hypot(...q);
  return q.map(n=>n/l);
}
// Find the run containing an actual integer frame by binary search. Never traverse
// from the first frame on every tick, even when a track has thousands of segments.
function pair(reader,runs,k,translation,last) {
  let lo=0,hi=runs.length/4-1;
  while(lo<hi) {const mid=(lo+hi+1)>>1;if(runs[mid*4]<=k)lo=mid;else hi=mid-1;}
  const j=lo*4,d=k-runs[j],p=runs[j+1],valid=runs[j+2],total=runs[j+3];
  const a=reader.s(p+2*Math.min(d,valid-1));
  if(k===last)return [a,a];
  if(d+1<valid) return [a,reader.s(p+2*(d+1))];
  // The SDK holds the last explicit translation, even when a full span directly
  // precedes a new span. Rotations do blend across that boundary.
  if(d+1<total || (translation && d<valid) || j+4>=runs.length) return [a,a];
  return [a,reader.s(runs[j+5])];
}
function boneSample(bone,bi,set,blend,nb,frame,frames,adjust,seq) {
  const p=[0,0,0],a=[0,0,0],b=[0,0,0],integer=Math.floor(frame),t=frame-integer;
  for(let k=0;k<6;k++) {
    const track=set?.ids[((blend*nb+bi)*6)+k],base=bone.values[k]+(adjust[bone.controllers[k]]||0);
    let va=base,vb=base;
    if(track) {const v=pair(set.r,track,integer,k<3,frames-1);va+=v[0]*bone.scales[k];vb+=v[1]*bone.scales[k];}
    if(k<3) p[k]=(seq?.motionBone===bi && (seq.motionType & (1<<k)))?0:va+(vb-va)*t;
    else {a[k-3]=va;b[k-3]=vb;}
  }
  const qa=quaternion(a);
  return {p,q:t?slerp(qa,quaternion(b),t):qa};
}
function mixBone(a,b,t) {
  if(t===0)return a;if(t===1)return b;
  return {p:a.p.map((v,i)=>v+(b.p[i]-v)*t),q:slerp(a.q,b.q,t)};
}
function putMatrix(out,off,parent,p,q) {
  const [x,y,z,w]=q;
  const local=[1-2*(y*y+z*z),2*(x*y+z*w),2*(x*z-y*w),
    2*(x*y-z*w),1-2*(x*x+z*z),2*(y*z+x*w),
    2*(x*z+y*w),2*(y*z-x*w),1-2*(x*x+y*y),...p];
  for(let col=0;col<4;col++) {
    const k=3*col,at=off+col*4,pc=parent*16;
    for(let row=0;row<3;row++) out[at+row]=parent<0?local[k+row]:
      out[pc+row]*local[k]+out[pc+4+row]*local[k+1]+out[pc+8+row]*local[k+2]+(col===3?out[pc+12+row]:0);
    out[at+3]=col===3?1:0;
  }
}
/** Sample at an absolute, possibly fractional frame. Clamp the endpoints so the
 * last frame remains inspectable; the animation transport handles looping. */
export function sampleStudioPose(model,{sequence=0,frame=0,blend=[0,0],blendIndex,controllers=[],mouth}={}) {
  const state=priv.get(model);ok(state,'unknown model object');
  const i=Math.trunc(finite(sequence,-1)),s=model.sequences[i],set=state.trackSets[i];
  const n=model.bones.length,matrices=new Float32Array(n*16),adjust=adjustControllers(model,controllers,mouth);
  const frames=s?.frames||1,f=clamp(finite(frame),0,frames-1);
  const x=clamp(finite(blend[0]),0,1),y=clamp(finite(blend[1]),0,1),count=s?.blends||1;
  // 2 = continuous one-axis blend, 4 = 2x2 square, 9 = 3x3 square.
  // Nonstandard custom game DLL blending exposes discrete subanimations instead.
  const side=count===9?3:2,gx=x*(side-1),gy=y*(side-1),cx=Math.min(Math.floor(gx),side-2),cy=Math.min(Math.floor(gy),side-2);
  for(const bi of state.order) {
    const get=j=>boneSample(model.bones[bi],bi,set,j,n,f,frames,adjust,set?s:null);
    let pose;
    if(!set||count===1)pose=get(0);
    else if(Number.isFinite(blendIndex))pose=get(clamp(Math.trunc(blendIndex),0,count-1));
    else if(count===2)pose=mixBone(get(0),get(1),x);
    else if(count===4 || count===9) {
      const first=cy*side+cx,bottom=mixBone(get(first),get(first+1),gx-cx);
      pose=mixBone(bottom,mixBone(get(first+side),get(first+side+1),gx-cx),gy-cy);
    } else pose=get(Math.round(x*(count-1)));
    putMatrix(matrices,bi*16,model.bones[bi].parent,pose.p,pose.q);
  }
  return matrices;
}
export function studioTextureTeamRanges(name) {
  const base=formatName(name).replace(/\.bmp$/i,'');
  if(base.startsWith('dm_base')) return [160,191,223];
  const match=/^remap.\D(\d{3})\D(\d{3})(?:\D(\d{3}))?$/.exec(base);
  if(!match)return null;
  const lo=Number(match[1]),mid=Number(match[2]),hi=match[3]?Number(match[3]):mid;
  return lo<=mid && mid<=hi && hi<=255?[lo,mid,hi]:null;
}
/** Top-to-bottom RGBA8 from original indices. No vertical flip or filtering. */
export function studioTextureRgba(texture,{topColor,bottomColor}={}) {
  const {pixels,palette,width,height}=texture,rgb=palette.slice(),map=studioTextureTeamRanges(texture.name);
  if(map) for(let i=map[0];i<=map[2];i++) {
    const hue=i<=map[1]?topColor:bottomColor;
    if(!Number.isFinite(hue)) continue;
    const at=i*3,lo=Math.min(...palette.subarray(at,at+3)),hi=Math.max(...palette.subarray(at,at+3)),c=hi-lo;
    // GoldSrc does not use a linear HSV ramp between adjacent primary hues.
    // Normalize the two neighboring primary weights by the larger of the two.
    const sector=(clamp(hue,0,255)*3/255)%3,first=Math.floor(sector),t=sector-first;
    const denom=Math.max(1-t,t),weights=[0,0,0];weights[first]=(1-t)/denom;weights[(first+1)%3]=t/denom;
    for(let j=0;j<3;j++)rgb[at+j]=Math.trunc(lo+c*weights[j]);
  }
  const rgba=new Uint8Array(width*height*4),masked=!!(texture.flags&STUDIO_FLAGS.MASKED);
  for(let i=0;i<pixels.length;i++) {
    const pi=pixels[i],src=3*pi,dst=i*4;
    rgba[dst]=rgb[src];rgba[dst+1]=rgb[src+1];rgba[dst+2]=rgb[src+2];rgba[dst+3]=masked && pi===255?0:255;
  }
  return rgba;
}

