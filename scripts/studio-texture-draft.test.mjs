import test from 'node:test';
import assert from 'node:assert/strict';
import { createStudioDemo } from '../src/lib/model-viewer/studio-demo.mjs';
import { applyStudioEdits, inspectStudioEditFields, readStudioTextureImage } from '../src/lib/model-viewer/studio-edit.mjs';
import { STUDIO_FLAGS, studioTextureRgba } from '../src/lib/model-viewer/studio-model.mjs';
import { checkStudioTextureDimensions, setStudioPaletteColor, makeStudioTexturePngDraft } from '../src/lib/model-viewer/studio-texture-draft.mjs';

test('masked PNG writes only index 255 for alpha below cutoff; opaque colors stay exact', () => {
  const shape={width:3,height:1};
  const image={...shape,rgba:Uint8Array.of(255,0,0,255,1,2,3,95,0,255,0,180)};
  const result=makeStudioTexturePngDraft(image,shape,{flags:STUDIO_FLAGS.MASKED,alphaThreshold:128});
  assert.equal(result.pixels[1],255);
  assert(result.pixels[0]<255&&result.pixels[2]<255);
  assert.deepEqual([...studioTextureRgba({...result,flags:STUDIO_FLAGS.MASKED})], [255,0,0,255,0,0,255,0,0,255,0,255]);
});
test('opaque PNG composites against matte without treating index 255 as transparent',()=>{
  const shape={width:2,height:1};
  const image={...shape,rgba:Uint8Array.of(255,200,40,0,128,255,0,128)};
  const result=makeStudioTexturePngDraft(image,shape,{matte:[32,64,96]});
  assert.deepEqual([...studioTextureRgba({...result,flags:0})],[32,64,96,255,80,160,48,255]);
});
test('many colors quantize deterministically and do not leak the reserved mask index',()=>{
  const width=64,height=64, rgba=new Uint8ClampedArray(width*height*4);
  for(let i=0;i<width*height;i++)rgba.set([(i*123)%256,Math.floor(i/16)%256,i%256,255],i*4);
  const old={width,height}, image={...old,rgba}, options={flags:STUDIO_FLAGS.MASKED};
  const a=makeStudioTexturePngDraft(image,old,options), b=makeStudioTexturePngDraft(image,old,options);
  assert(a.quantized);
  assert.deepEqual(a,b);
  assert(!a.pixels.includes(255));
});
test('bounds and team remap constraints are enforced',()=>{
  const shape={width:2,height:2}, image={...shape,rgba:new Uint8Array(16)};
  assert.throws(()=>checkStudioTextureDimensions(shape,2,3),/match the original/);
  assert.throws(()=>makeStudioTexturePngDraft(image,shape,{name:'path/DM_Base.bmp'}), /team-color/);
  assert.throws(()=>makeStudioTexturePngDraft(image,shape,{alphaThreshold:0}), /alpha settings/);
});
test('palette edit writes a new fixed-size copy, retains flags and untouched indexed pixels',()=>{
  const original=createStudioDemo(), snapshot=original.slice(), info=inspectStudioEditFields(original);
  const texture=readStudioTextureImage(original,0);
  const draft=setStudioPaletteColor(texture,4,'#aabbcc');
  assert.deepEqual(original,snapshot);
  assert.equal(texture.pixels,draft.pixels);
  assert.notEqual(texture.palette,draft.palette);
  const edited=applyStudioEdits(original,{textures:[{index:0,image:draft}]});
  assert.equal(edited.length,original.length);
  assert.deepEqual(original,snapshot);
  assert.deepEqual(readStudioTextureImage(edited,0),draft);
  assert.equal(inspectStudioEditFields(edited).textures[0].flags,info.textures[0].flags);
});
