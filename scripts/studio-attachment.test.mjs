import test from 'node:test';
import assert from 'node:assert/strict';
import { createStudioPropMount } from '../src/lib/model-viewer/studio-attachment.mjs';
import { parseStudioModel, sampleStudioPose } from '../src/lib/model-viewer/studio-model.mjs';
import { createStudioDemo } from '../src/lib/model-viewer/studio-demo.mjs';

const near=(a,b)=>{
  assert.equal(a.length,b.length);
  for(const [i,v] of a.entries()) assert.ok(Math.abs(v-b[i])<0.0001, `element ${i}: ${v} != ${b[i]}`);
};
const point=(m,v,i=0)=>[0,1,2].map(r=>m[i+r]*v[0]+m[i+r+4]*v[1]+m[i+r+8]*v[2]+m[i+r+12]);

test('parsed animated fixture carries a second prop with its attachment exactly aligned over fractional frames',()=>{
  const host=parseStudioModel(createStudioDemo()), prop=parseStudioModel(createStudioDemo());
  const anchor={kind:'attachment',index:0};
  const socket=host.attachments[0], attachmentBone=socket.bone*16;
  const mount=createStudioPropMount(prop,sampleStudioPose(prop,{sequence:-1}),anchor);
  const history=[];
  for(const frame of [0,5.25,10,15.5,20,25.25,30,40]){
    const pose=sampleStudioPose(host,{sequence:0,frame});
    const result=mount.update(host,pose,anchor);
    const expected=point(pose,socket.origin,attachmentBone);
    near(result.frame.slice(12,15),expected);
    near(point(result.matrices,socket.origin,attachmentBone),expected);
    near(result.frame.slice(0,3),pose.slice(attachmentBone,attachmentBone+3));
    history.push(Array.from(expected));
  }
  assert.notDeepEqual(history[0],history[2]);
});

test('direct bone mount preserves forward direction and sampled prop pose',()=>{
  const host=parseStudioModel(createStudioDemo()), prop=parseStudioModel(createStudioDemo());
  const propPose=sampleStudioPose(prop,{sequence:0,frame:7}),hostPose=sampleStudioPose(host,{sequence:0,frame:10});
  const result=createStudioPropMount(prop,propPose).update(host,hostPose,{kind:'bone',index:1});
  near(result.frame,hostPose.slice(16,32));
  near(point(result.matrices,[0,0,0],32),point(result.frame,propPose.slice(44,47)));
});

test('zero or mirrored vectors inherit bone orientation and retain attachment origin',()=>{
  const model=parseStudioModel(createStudioDemo()), pose=sampleStudioPose(model,{sequence:0,frame:9});
  const socket=model.attachments[0], mount=createStudioPropMount(model,pose), offset=socket.bone*16;
  for(const vectors of [[[0,0,0],[0,0,0],[0,0,0]],[[1,0,0],[0,1,0],[0,0,-1]]]){
    const host={...model,attachments:[{...socket,vectors}]};
    const result=mount.update(host,pose,{kind:'attachment',index:0});
    near(result.frame.slice(0,12),pose.slice(offset,offset+12));
    near(result.frame.slice(12,15),point(pose,socket.origin,offset));
  }
  assert.throws(()=>mount.update(model,pose,{kind:'attachment',index:99}),/valid posed bone/);
});
