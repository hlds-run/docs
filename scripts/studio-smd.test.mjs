import assert from 'node:assert/strict';
import test from 'node:test';

import { createStudioDemo } from '../src/lib/model-viewer/studio-demo.mjs';
import { parseStudioModel, sampleStudioPose } from '../src/lib/model-viewer/studio-model.mjs';
import {
  exportStudioReferenceSmd, exportStudioSequenceSmd, inspectStudioSmdReference,
  studioSmdMaterials, studioSmdStarterQc, STUDIO_SMD_LIMITS,
} from '../src/lib/model-viewer/studio-smd.mjs';

const EPS = 0.00005;
function approximate(a, b, epsilon = EPS) {
  assert.equal(a.length, b.length);
  for (let i = 0; i < a.length; i++) {
    assert.ok(Math.abs(a[i] - b[i]) <= epsilon, 'index ' + i + ': ' + a[i] + ' != ' + b[i]);
  }
}

// Authored rig: separate non-commuting XYZ rotations and positive/negative
// translations, on top of the original procedurally generated Scout demo.
function posedFixture({ reorder = false, singular = false } = {}) {
  const bytes = createStudioDemo();
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const bones = view.getInt32(144, true);
  const local = [
    [6.125, -2.25, 4, .27, -.38, 1.15],
    [0.5, 1.75, 18, -.4, singular ? Math.PI/2 : .1, -.6],
    [-2, 0.75, 8, .2, singular ? -Math.PI/2 : -.34, .1],
    [0, 8.25, 14, -.6, .22, .39],
    [-.125, 8, -1.5, .15, .55, -.5],
  ];
  for (let bone = 0; bone < local.length; bone++) {
    local[bone].forEach((value,i) => view.setFloat32(bones + bone*112 + 64 + i*4, value, true));
  }
  if (reorder) view.setInt32(bones + 112 + 32, 4, true);
  return parseStudioModel(bytes);
}

// Independent readback for the standard subset, using elementary rotation
// matrix multiplication rather than the exporter's decomposition equations.
const Rx = (a) => [[1,0,0],[0,Math.cos(a),-Math.sin(a)],[0,Math.sin(a),Math.cos(a)]];
const Ry = (a) => [[Math.cos(a),0,Math.sin(a)],[0,1,0],[-Math.sin(a),0,Math.cos(a)]];
const Rz = (a) => [[Math.cos(a),-Math.sin(a),0],[Math.sin(a),Math.cos(a),0],[0,0,1]];
const multiply = (a,b) => a.map(row => b[0].map((_,c) => row.reduce((sum,v,i) => sum + v*b[i][c], 0)));
const rotate = (r,v) => multiply(r,v.map(n=>[n])).map(([n])=>n);
const plus = (a,b) => a.map((v,i)=>v+b[i]);

function parseWrittenSmd(input) {
  const lines = input.trimEnd().split('\n');
  assert.equal(lines.shift(), 'version 1');
  assert.equal(lines.shift(), 'nodes');
  const nodes = [];
  let line;
  while ((line = lines.shift()) !== 'end') {
    const m = /^(\d+) "([^"]+)" (-?\d+)$/.exec(line);
    assert.ok(m, 'invalid node line: ' + line);
    const id = Number(m[1]), parent = Number(m[3]);
    assert.equal(id, nodes.length);
    assert.ok(parent >= -1 && parent < id);
    nodes.push({ name:m[2], parent });
  }
  assert.equal(lines.shift(),'skeleton');
  const frames = [];
  while ((line = lines.shift()) !== 'end') {
    assert.equal(line, 'time ' + frames.length);
    const locals = nodes.map((_,i) => {
      const row = lines.shift().split(' ').map(Number);
      assert.equal(row.length,7);
      assert.equal(row[0],i);
      assert.ok(row.every(Number.isFinite));
      return row.slice(1);
    });
    const world=[];
    for (let i=0;i<nodes.length;i++) {
      const p=locals[i].slice(0,3), [x,y,z]=locals[i].slice(3);
      const r=multiply(multiply(Rz(z),Ry(y)),Rx(x)), parent=world[nodes[i].parent];
      world.push(parent ? {p:plus(rotate(parent.r,p),parent.p), r:multiply(parent.r,r)} : {p,r});
    }
    frames.push({locals,world});
  }
  const triangles=[];
  if (lines.length) {
    assert.equal(lines.shift(),'triangles');
    while ((line=lines.shift()) !== 'end') {
      const material=line, vertices=[];
      for(let c=0;c<3;c++) {
        const row=lines.shift().split(' ').map(Number);
        assert.equal(row.length,9, 'GoldSrc rigid SMD must not carry Source weights');
        assert.ok(row.every(Number.isFinite));
        assert.ok(row[0]>=0 && row[0]<nodes.length);
        vertices.push(row);
      }
      triangles.push({material,vertices});
    }
  }
  assert.equal(lines.length,0);
  return {nodes,frames,triangles};
}

function rowsOfPose(pose, i) {
  const at=i*16;
  return {p:Array.from(pose.subarray(at+12,at+15)),r:[0,1,2].map(j =>
    [pose[at+j], pose[at+j+4], pose[at+j+8]])};
}

function comparePose(parsed, frameIndex, model, expected) {
  parsed.nodes.forEach(({name},i) => {
    const source=model.bones.findIndex((bone)=>bone.name===name);
    assert.ok(source>=0);
    const fromSmd=parsed.frames[frameIndex].world[i], target=rowsOfPose(expected,source);
    approximate(fromSmd.p,target.p);
    approximate(fromSmd.r.flat(),target.r.flat(),0.000008);
  });
}

test('round-trips origins, compound XYZ rotations and every selected triangle from a fractional pose', () => {
  const model=posedFixture();
  const opts={sequence:1, frame:9.75, blend:[.33,0], controllers:[.74], bodygroups:[0,1], skin:1};
  const sampled=sampleStudioPose(model,opts);
  const smd=exportStudioReferenceSmd(model,opts);
  // Literal exact origin from the first line at time 0, not normalized to scene.
  const parsed=parseWrittenSmd(smd);
  assert.deepEqual(parsed.frames[0].locals[0].slice(0,3), [6.125,-2.25,4]);
  approximate(parsed.frames[0].locals[0].slice(3), [.27,-.38,1.15], 0.000001);
  comparePose(parsed,0,model,sampled);

  const inspect=inspectStudioSmdReference(model,opts);
  const lookup=new Map(inspect.materials.map(m=>[m.textureIndex,m]));
  let current=0, corners=0;
  for (const mesh of model.bodyParts[0].models[0].meshes) {
    const texture=lookup.get(model.skinFamilies[1][mesh.skinRef]);
    for (let t=0;t<mesh.triangles;t++) {
      const tri=parsed.triangles[current++];
      assert.equal(tri.material,texture.name);
      for (let c=0;c<3;c++,corners++) {
        const v=t*3+c, result=tri.vertices[c], origVB=mesh.vertexBones[v], origNB=mesh.normalBones[v];
        assert.equal(parsed.nodes[result[0]].name,model.bones[origVB].name);
        const point=Array.from(mesh.positions.subarray(v*3,v*3+3));
        const normal=Array.from(mesh.normals.subarray(v*3,v*3+3));
        const wp=rowsOfPose(sampled,origVB), wn=rowsOfPose(sampled,origNB);
        approximate(result.slice(1,4),plus(rotate(wp.r,point),wp.p));
        approximate(result.slice(4,7),rotate(wn.r,normal),0.000008);
        // Recreate StudioMDL's selected BMP pixel coordinates from SMD UV.
        approximate([result[7]*(texture.width-1), (1-result[8])*(texture.height-1)],
          Array.from(mesh.uvs.subarray(v*2,v*2+2)),1e-8);
        // Recreate the bone-local position that StudioMDL obtains from the written world vertex.
        const bone=parsed.frames[0].world[result[0]];
        const inv=bone.r.map((_,r)=>bone.r.map(row=>row[r]));
        approximate(rotate(inv,result.slice(1,4).map((x,i)=>x-bone.p[i])),point);
      }
    }
  }
  assert.ok(corners>300);
  assert.equal(current,parsed.triangles.length);
  assert.equal(inspect.triangles,current);
  assert.ok(inspect.materials.some(t=>t.name==='sand.bmp'));
  assert.ok(!inspect.materials.some(t=>t.name==='Remap1_160_191_223.bmp'));
  const all=inspectStudioSmdReference(model,{skin:0,bodygroups:[0,0]});
  assert.ok(all.triangles>inspect.triangles);
  assert.ok(all.materials.some(t=>t.name==='Remap1_160_191_223.bmp'));
});

test('round-trips all sampled animation frames, reordering non-topological nodes and handling gimbal lock', () => {
  const model=posedFixture({ reorder:true,singular:true });
  const opts={startFrame:0,endFrame:12,controllers:[.38]};
  const parsed=parseWrittenSmd(exportStudioSequenceSmd(model,0,opts));
  assert.equal(parsed.triangles.length,0);
  assert.equal(parsed.frames.length,13);
  assert.deepEqual(parsed.nodes.map(n=>n.name), ['base','arm','probe','scanner','antenna']);
  assert.deepEqual(parsed.nodes.map(n=>n.parent), [-1,0,1,2,3]);
  for(let f=0;f<parsed.frames.length;f++) {
    comparePose(parsed,f,model,sampleStudioPose(model,{sequence:0,frame:f,controllers:[.38]}));
  }
  const sliced=parseWrittenSmd(exportStudioSequenceSmd(model,0,{startFrame:6,endFrame:7}));
  assert.equal(sliced.frames.length,2);
  comparePose(sliced,0,model,sampleStudioPose(model,{sequence:0,frame:6}));
  comparePose(sliced,1,model,sampleStudioPose(model,{sequence:0,frame:7}));
});

test('selected discrete blend differs from its interpolation and crosses pi without a gratuitous full revolution', () => {
  const model=posedFixture();
  const chosen=parseWrittenSmd(exportStudioSequenceSmd(model,1,{startFrame:3,endFrame:3,blendIndex:1}));
  const mixed=parseWrittenSmd(exportStudioSequenceSmd(model,1,{startFrame:3,endFrame:3,blend:[.5,0]}));
  comparePose(chosen,0,model,sampleStudioPose(model,{sequence:1,frame:3,blendIndex:1}));
  comparePose(mixed,0,model,sampleStudioPose(model,{sequence:1,frame:3,blend:[.5,0]}));
  assert.ok(Math.abs(chosen.frames[0].locals[1][5]-mixed.frames[0].locals[1][5])>.2);

  const raw=createStudioDemo(), dv=new DataView(raw.buffer,raw.byteOffset,raw.byteLength);
  const seq=dv.getInt32(168,true), base=dv.getInt32(seq+124,true);
  const scanner=base+12, channel=scanner+dv.getUint16(scanner+10,true);
  [3139,3142,3147].forEach((rad,i)=>dv.setInt16(channel+2+i*2,rad,true));
  const spin=parseStudioModel(raw), sample=parseWrittenSmd(exportStudioSequenceSmd(spin,0,{endFrame:2}));
  for(let i=0;i<3;i++) comparePose(sample,i,spin,sampleStudioPose(spin,{sequence:0,frame:i}));
  assert.ok(Math.abs(sample.frames[0].locals[1][5]-sample.frames[2].locals[1][5])<.02);
});

test('keeps reference normals in their own bone space and reports SMD rigid-weight loss', () => {
  const model=posedFixture(), mesh=model.bodyParts[0].models[0].meshes[0];
  assert.equal(inspectStudioSmdReference(model).normalBoneMismatches,0);
  mesh.normalBones[0]=(mesh.vertexBones[0]+1)%model.bones.length;
  assert.equal(inspectStudioSmdReference(model).normalBoneMismatches,1);
  const sample=sampleStudioPose(model,{sequence:-1});
  const result=parseWrittenSmd(exportStudioReferenceSmd(model)).triangles[0].vertices[0];
  approximate(result.slice(4,7),rotate(rowsOfPose(sample,mesh.normalBones[0]).r,Array.from(mesh.normals.subarray(0,3))));
});

test('filenames are safe and unique; selected texture names match triangle and matching starter QC names', () => {
  const model=posedFixture();
  model.bones[0].name='bad"\nend';
  model.bones[1].name='BAD__END';
  model.textures[0].name='../../CON.bmp';
  model.textures[1].name='con.BMP';
  model.textures[2].name='C:/evil/../end.bmp';
  model.sequences[1].name='bad"\n$include bad';
  const smd=parseWrittenSmd(exportStudioReferenceSmd(model));
  assert.equal(smd.nodes[0].name,'bad__end');
  assert.equal(smd.nodes[1].name,'BAD__END_2');
  const materials=studioSmdMaterials(model);
  assert.deepEqual(materials.map(m=>m.name),['_CON.bmp','_con_2.bmp','end.bmp']);
  assert.deepEqual(new Set(smd.triangles.map(t=>t.material)),new Set(materials.map(m=>m.name)));
  const plan=studioSmdStarterQc(model,{name:'../Robot.mdl',sequenceIndices:[0,1]});
  assert.equal(plan.referenceFile,'Robot_reference.smd');
  assert.equal(plan.modelFile,'Robot.mdl');
  assert.match(plan.qc,/\$origin 0 0 0 -90/);
  assert.match(plan.qc,/\$sequence "scan" "Robot_seq_0\.smd" fps 20 loop/);
  assert.match(plan.qc,/\$sequence "bad___include bad" "Robot_seq_1\.smd" fps 16 loop/);
  assert.doesNotMatch(plan.qc,/\n\$include/);
});

test('fails closed on broken selections, missing texture companions and unavailable/oversized clips', () => {
  const demo=createStudioDemo(), model=parseStudioModel(demo);
  assert.throws(()=>exportStudioReferenceSmd(model,{bodygroups:[0,2]}),/Body group index/);
  assert.throws(()=>exportStudioReferenceSmd(model,{skin:2}),/Skin index/);
  assert.throws(()=>exportStudioReferenceSmd(model,{sequence:1,frame:26}),/outside the selected sequence/);
  assert.throws(()=>exportStudioReferenceSmd(model,{sequence:1,blend:[-1,0]}),/Blend X/);
  assert.throws(()=>exportStudioSequenceSmd(model,1,{maxFrames:5}),/shorter frame range/);
  assert.throws(()=>exportStudioSequenceSmd(model,1,{maxFrames:STUDIO_SMD_LIMITS.frames+1}),/Export frame limit/);
  assert.throws(()=>exportStudioSequenceSmd(model,9),/Sequence index/);
  model.sequences[1].available=false;
  assert.throws(()=>exportStudioSequenceSmd(model,1),/missing animation group/);
  assert.throws(()=>exportStudioReferenceSmd(model,{sequence:1}),/missing animation group/);
  const broken=demo.slice(), data=new DataView(broken.buffer,broken.byteOffset,broken.byteLength);
  [180,192,196].forEach(p=>data.setInt32(p,0,true));
  const missing=parseStudioModel(broken);
  assert.throws(()=>exportStudioReferenceSmd(missing),/texture companion/);
  model.bodyParts[0].models[0].meshes[0].positions[0]=Infinity;
  assert.throws(()=>exportStudioReferenceSmd(model),/Coordinate is not finite/);
});
