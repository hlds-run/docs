import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseStudioModel, sampleStudioPose, studioTextureRgba } from '../src/lib/model-viewer/studio-model.mjs';
import { createStudioDemo } from '../src/lib/model-viewer/studio-demo.mjs';

const near=(a,b,tol=1e-5)=>assert.ok(Math.abs(a-b)<tol,'expected '+a+' ≈ '+b);
const view=b=>new DataView(b.buffer,b.byteOffset,b.byteLength);
const get=(b,at)=>view(b).getInt32(at,true), put=(b,at,v)=>view(b).setInt32(at,v,true);
const writeText=(buf,at,str)=>buf.set(new TextEncoder().encode(str),at);
const sig=(buf,t)=>writeText(buf,0,t);
function poison(at,value,rx) {
  const b=createStudioDemo();put(b,typeof at==='function'?at(b):at,value);assert.throws(()=>parseStudioModel(b),rx);
}

// A small hand-laid-out reference independent of the procedural demo generator.
function fixture({blends=1,frames=5,rotations=false,linearMotion=false}={}) {
  const bytes=new Uint8Array(4096),v=view(bytes),bone=244,seq=468,grp=644,anim=748;
  sig(bytes,'IDST');put(bytes,4,10);writeText(bytes,8,'fixture.mdl');
  put(bytes,140,2);put(bytes,144,bone);
  for(const [i,name] of ['root','tip'].entries()) {
    const p=bone+i*112;writeText(bytes,p,name);put(bytes,p+32,i?0:-1);
    for(let j=0;j<6;j++){put(bytes,p+40+j*4,-1);v.setFloat32(p+88+j*4,j<3?1:Math.PI/180,true);}
  }
  v.setFloat32(bone+112+64,2,true);v.setFloat32(bone+112+72,3,true); // child at (2,0,3)
  put(bytes,164,1);put(bytes,168,seq);writeText(bytes,seq,'motion');v.setFloat32(seq+32,24,true);put(bytes,seq+56,frames);
  put(bytes,seq+68,linearMotion?1:0);put(bytes,seq+72,0);put(bytes,seq+120,blends);put(bytes,seq+124,anim);
  put(bytes,172,1);put(bytes,176,grp);writeText(bytes,grp,'local');
  let stream=anim+blends*2*12;
  for(let b=0;b<blends;b++){
    const rec=anim+b*24;v.setUint16(rec+(rotations?10:0),stream-rec,true);
    if(blends>1) {bytes[stream]=1;bytes[stream+1]=frames;v.setInt16(stream+2,b*10,true);stream+=4;}
    else if(rotations) {
      // 0, 0, 90, 90, 90; no repeated interval at the first boundary.
      bytes.set([2,2,0,0,0,0,1,3,90,0],stream);stream+=10;
    } else {
      // Explicit 0,10; repeat 10; explicit 20,30.
      bytes.set([2,3,0,0,10,0,2,2,20,0,30,0],stream);stream+=12;
    }
  }
  put(bytes,72,stream);
  return bytes.slice(0,stream);
}

test('original demo is a normal Studio binary; enumerate its usable content',()=>{
  const data=createStudioDemo();assert.deepEqual(data,createStudioDemo());
  const m=parseStudioModel(data);
  assert.equal(get(data,72),data.length);assert.equal(m.name,'survey-bot.mdl');
  assert.equal(m.bones.length,5);assert.equal(m.boneControllers.length,1);assert.equal(m.hitboxes.length,3);assert.equal(m.attachments[0].name,'lens');
  assert.deepEqual(m.sequences.map(s=>[s.name,s.frames,s.fps,s.blends]),[['scan',41,20,1],['calibrate',25,16,2],['rest',1,1,1]]);
  assert.deepEqual(m.sequences[0].events.map(e=>e.options),['scan_left','scan_right']);
  assert.deepEqual(m.skinFamilies,[[0,1,2],[3,1,2]]);assert.equal(m.textures.length,4);assert.deepEqual(m.warnings,[]);
  assert.deepEqual(m.bodyParts.map(b=>b.models.length),[1,2]);assert.equal(m.bodyParts[1].models[1].meshes.length,0);
  assert.equal(m.bodyParts.flatMap(b=>b.models).flatMap(s=>s.meshes).reduce((a,t)=>a+t.triangles,0),352);
  for(const m0 of m.bodyParts.flatMap(s=>s.models).flatMap(s=>s.meshes)) {
    assert.equal(m0.positions.length,m0.triangles*9);assert.equal(m0.normals.length,m0.positions.length);
    assert.equal(m0.uvs.length,m0.triangles*6);assert.equal(m0.vertexBones.length,m0.triangles*3);assert.equal(m0.normalBones.length,m0.vertexBones.length);
    // Triangle winding agrees with independent geometric face normals on strips AND fans.
    for(let i=0;i<m0.positions.length;i+=9) {
      const [x,y,z,a,b,c,d,e,f]=m0.positions.subarray(i,i+9);
      const nx=(b-y)*(f-z)-(c-z)*(e-y),ny=(c-z)*(d-x)-(a-x)*(f-z),nz=(a-x)*(e-y)-(b-y)*(d-x);
      assert.ok(nx*m0.normals[i]+ny*m0.normals[i+1]+nz*m0.normals[i+2]>0);
    }
  }
});
test('absolute frame sampling: RLE explicit/repeated/boundary/subframes + hierarchical composition',()=>{
  const m=parseStudioModel(fixture());
  for(const [frame,expected] of [[-1,0],[.5,5],[1.5,10],[2,10],[2.5,15],[3.5,25],[4,30],[99,30]]) {
    const pose=sampleStudioPose(m,{frame});near(pose[12],expected);near(pose[16+12],expected+2);near(pose[16+14],3);
  }
  const moving=parseStudioModel(fixture({linearMotion:true}));
  near(sampleStudioPose(moving,{frame:3})[12],0);
  const rest=sampleStudioPose(m,{sequence:-1});near(rest[12],0);near(rest[16+12],2);
});
test('quaternion interpolation rotates child geometry and handles an RLE boundary',()=>{
  const m=parseStudioModel(fixture({rotations:true}));
  const mid=sampleStudioPose(m,{frame:1.5}),end=sampleStudioPose(m,{frame:2});
  near(mid[0],Math.SQRT1_2);near(mid[1],Math.SQRT1_2);near(mid[16+12],Math.SQRT2);near(mid[16+13],Math.SQRT2);
  near(end[0],0);near(end[1],1);near(end[16+13],2);
});
test('2-, 4- and 9-way subanimations blend bone-local poses in the native coordinate system',()=>{
  for(const [blends,x,y,expected] of [[2,.25,0,2.5],[4,.25,.5,12.5],[9,.75,.75,60]]) {
    const m=parseStudioModel(fixture({blends}));near(sampleStudioPose(m,{blend:[x,y]})[12],expected);
    near(sampleStudioPose(m,{blendIndex:blends-1})[12],(blends-1)*10);
  }
  const m=parseStudioModel(createStudioDemo());
  const a=sampleStudioPose(m,{sequence:0,frame:0}),b=sampleStudioPose(m,{sequence:0,frame:10});
  assert.notDeepEqual(a,b);near(b[16],Math.cos(.920));
  const apart=sampleStudioPose(m,{sequence:-1,controllers:[0]}),bpart=sampleStudioPose(m,{sequence:-1,controllers:[1]});
  near(apart[32+1],Math.sin(-50*Math.PI/180));near(bpart[32+1],Math.sin(50*Math.PI/180));
});
test('indexed textures preserve palette orientation, transparent index and remapping boundaries',()=>{
  const palette=new Uint8Array(768);
  for(let i=0;i<256;i++)palette.set([120,60,30],i*3);
  const tex={name:'DM_Base.bmp',pixels:Uint8Array.from([159,160,191,192,223,224,255,1]),palette,width:4,height:2,flags:64};
  let c=studioTextureRgba(tex,{topColor:85,bottomColor:170});
  const p=i=>[...c.slice(i*4,i*4+4)];
  assert.deepEqual(p(0),[120,60,30,255]);assert.deepEqual(p(1),[30,120,30,255]);assert.deepEqual(p(2),p(1));
  assert.deepEqual(p(3),[30,30,120,255]);assert.deepEqual(p(4),p(3));assert.deepEqual(p(5),p(0));assert.equal(p(6)[3],0);
  c=studioTextureRgba({...tex,flags:0,name:'plain.bmp'},{topColor:85,bottomColor:170});
  assert.deepEqual(p(1),p(0));assert.deepEqual(p(6),p(0));
});
test('external IDSQ: independently load selected sidecar by basename, or preserve bind pose with explicit warning',()=>{
  const orig=fixture(),srcAnim=get(orig,468+124);
  const grp=orig.slice(0,76+orig.length-srcAnim);
  sig(grp,'IDSQ');put(grp,72,grp.length);grp.set(orig.subarray(srcAnim),76);
  const b=new Uint8Array(orig.length+208);b.set(orig);put(b,72,b.length);put(b,172,2);put(b,176,orig.length);
  writeText(b,orig.length,'default');writeText(b,orig.length+104,'side');writeText(b,orig.length+104+32,'models/PROBE01.mdl');
  put(b,468+124,76);put(b,468+156,1);
  const partial=parseStudioModel(b);
  assert.equal(partial.sequences[0].available,false);assert.match(partial.warnings[0],/probe01\.mdl/i);near(sampleStudioPose(partial,{frame:4})[12],0);
  const combined=parseStudioModel(b,{companions:new Map([['C:\\Games\\Probe01.MDL',grp]])});
  assert.equal(combined.sequences[0].available,true);assert.deepEqual(combined.warnings,[]);near(sampleStudioPose(combined,{frame:4})[12],30);
  assert.throws(()=>parseStudioModel(b,{companions:{'probe01.mdl':orig}}),/signature IDSQ/);
});
test('external T.mdl resolves case-insensitively; missing files retain untextured geometry',()=>{
  const main=createStudioDemo(),tx=main.slice();
  for(const p of [180,184,188,192,196,200])put(main,p,0);
  for(const p of [140,148,156,164,172,204,212])put(tx,p,0);
  const partial=parseStudioModel(main);assert.equal(partial.textures.length,0);assert.match(partial.warnings[0],/survey-botT\.mdl/i);
  const m=parseStudioModel(main,{name:'path/Robot.mdl',companions:new Map([['ROBOTT.MDL',tx]])});
  assert.equal(m.textures.length,4);assert.deepEqual(m.skinFamilies[1],[3,1,2]);assert.deepEqual(m.warnings,[]);
});
test('parser rejects invalid magic, version, lengths, bone cycles, geometry offsets, material referents and unsafe allocations',()=>{
  assert.throws(()=>parseStudioModel(new Uint8Array(12)),/size/);
  const short=createStudioDemo().slice(0,300);assert.throws(()=>parseStudioModel(short),/declared file length/);
  poison(0,0,/signature/);poison(4,11,/version 10/);poison(140,257,/bones/);poison(164,-1,/sequences/);
  poison(b=>get(b,144)+32,0,/cyclic bone/);
  poison(b=>get(b,184)+68,10000000,/texture width/);
  poison(b=>get(b,184)+76,2147483647,/pixels and palette/);
  poison(b=>get(b,208)+72,2147483600,/submodels/);
  poison(b=>get(b,get(b,get(b,208)+72)+76)+8,600,/material slot/);
  const nan=createStudioDemo();view(nan).setFloat32(get(nan,144)+64,NaN,true);assert.throws(()=>parseStudioModel(nan),/non-finite/);
});
test('malformed triangle/animation commands fail before playback or oversized allocation',()=>{
  const b=createStudioDemo();const sm=get(b,get(b,208)+72),mesh=get(b,sm+76),cmd=get(b,mesh+4);
  view(b).setInt16(cmd,32767,true);assert.throws(()=>parseStudioModel(b),/command length/);
  const ix=createStudioDemo();view(ix).setInt16(cmd+2,30000,true);assert.throws(()=>parseStudioModel(ix),/index outside/);
  for(const values of [[0,0],[3,2],[0,2]]) {
    const a=fixture(),anim=get(a,468+124),p=anim+view(a).getUint16(anim,true);a.set(values,p);
    assert.throws(()=>parseStudioModel(a),/invalid animation run/);
  }
  const a=fixture();view(a).setUint16(get(a,468+124),65535,true);assert.throws(()=>parseStudioModel(a),/animation run header/);
});
test('offset typed views are supported; magic and offsets are relative to the selected bytes',()=>{
  const x=fixture(),p=new Uint8Array(x.length+17);p.set(x,7);
  const m=parseStudioModel(p.subarray(7,7+x.length));near(sampleStudioPose(m,{frame:4})[12],30);
});
test('optional external compiler fixtures: assimp man.mdl + manT.mdl + man01.mdl', {skip:!process.env.HLDS_STUDIO_FIXTURES},async()=>{
  // Assimp 5d26021, test/models/MDL/MDL (HL1)/. Do not fetch any remote user file in the application.
  const path=process.env.HLDS_STUDIO_FIXTURES,names=['man.mdl','manT.mdl','man01.mdl'];
  const [main,...side]=await Promise.all(names.map(n=>readFile(join(path,n))));
  const m=parseStudioModel(main,{name:names[0],companions:new Map(side.map((b,i)=>[names[i+1],b]))});
  assert.equal(m.bones.length,8);assert.equal(m.boneControllers.length,3);assert.equal(m.hitboxes.length,6);assert.equal(m.attachments.length,2);
  assert.equal(m.bodyParts.length,2);assert.equal(m.textures.length,5);assert.equal(m.skinFamilies.length,2);
  assert.deepEqual(m.sequences.map(s=>[s.name,s.frames,s.fps,s.blends]),[['reference',2,30,1],['walk',26,30,1],['arms_up',2,25,4]]);
  for(let id=0;id<m.sequences.length;id++)for(let f=0;f<=m.sequences[id].frames-1;f+=.5)assert.ok(sampleStudioPose(m,{sequence:id,frame:f}).every(Number.isFinite));
});

