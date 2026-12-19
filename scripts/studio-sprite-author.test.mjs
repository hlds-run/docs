import test from 'node:test';
import assert from 'node:assert/strict';
import { crc32, deflateSync } from 'node:zlib';
import {
  authoredSpriteOrigin, encodeStudioSprite, inspectSpritePng, SPRITE_AUTHOR_LIMITS,
} from '../src/lib/goldsrc-assets/studio-sprite-author.mjs';
import { parseStudioSprite, spriteFrameRgba } from '../src/lib/goldsrc-assets/studio-sprite.mjs';

function frame(rgba, props = {}) {
  const { width = rgba.length / 4, height = 1, ...overrides } = props;
  return { width, height, rgba: Uint8ClampedArray.from(rgba), ...overrides };
}

function pixelsOf(sprite, slot = 0, index = 0) {
  return [...spriteFrameRgba(sprite, sprite.slots[slot].frames[index])];
}

function pngChunk(type, payload = Buffer.alloc(0)) {
  const key = Buffer.from(type, 'ascii');
  const bytes = Buffer.alloc(payload.length + 12);
  bytes.writeUInt32BE(payload.length);
  key.copy(bytes, 4);
  payload.copy(bytes, 8);
  bytes.writeUInt32BE(crc32(Buffer.concat([key, payload])), bytes.length - 4);
  return bytes;
}

function onePixelPng(extra = []) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(1, 0);
  header.writeUInt32BE(1, 4);
  header[8] = 8; header[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', header), ...extra,
    pngChunk('IDAT', deflateSync(Buffer.from([0, 60, 120, 180, 255]))),
    pngChunk('IEND'),
  ]);
}

test('round-trips orientation, sync, offsets and unequal native cumulative group durations', () => {
  const red = [200, 30, 15, 255], cyan = [23, 205, 182, 255];
  const a = frame(Array.from({ length: 8 }, () => red).flat(), {
    width: 4, height: 2, originX: -2, originY: 2, durationMs: 125,
  });
  const b = frame([...cyan, ...red], { originX: 3, originY: -1, durationMs: 375 });
  const compiled = encodeStudioSprite([a,b], { orientation: 4, syncType: 1 });
  const parsed = parseStudioSprite(compiled.bytes);
  assert.equal(parsed.trailingBytes,0);
  assert.equal(parsed.orientation,4);
  assert.equal(parsed.textureFormat,3);
  assert.equal(parsed.syncType,1);
  assert.equal(parsed.slotCount,1);
  assert.equal(parsed.imageCount,2);
  assert.deepEqual(parsed.slots[0].intervals,[0.125,0.5]);
  assert.deepEqual(parsed.bounds,{left:-2,right:5,top:-2,bottom:2});
  assert.deepEqual([parsed.width,parsed.height],[10,4]);
  assert(parsed.boundingRadius >= Math.hypot(5,2));
  assert.equal(parsed.slots[0].frames[1].originX,3);
  assert.equal(parsed.slots[0].frames[1].originY,-1);
  assert.deepEqual(pixelsOf(parsed,0,1),[...cyan,...red]);
  assert.equal(compiled.quantized,false);
  assert.equal(compiled.visibleColors,2);
});

test('native independent and singleton exports never fabricate embedded playback times', () => {
  const a = frame([10, 20, 30, 255], { durationMs: 123 });
  const b = frame([40, 50, 60, 255], { durationMs: 400 });
  const independent = encodeStudioSprite([a,b], { layout:'single' });
  assert.equal(independent.durationSeconds,null);
  assert.deepEqual(parseStudioSprite(independent.bytes).slots.map(x => x.kind),['single','single']);
  const only = encodeStudioSprite([a], { layout:'group' });
  assert.equal(only.durationSeconds,null);
  assert.equal(parseStudioSprite(only.bytes).slots[0].kind,'single');
});

test('alpha-test never uses palette index 255 for visible art, even after reduction', () => {
  const rgba = new Uint8Array(512 * 4);
  for (let i = 0; i < 512; i++) {
    rgba.set([(i & 31) * 8 + 3, ((i >>> 5) & 31) * 8 + 4, (i * 3) & 255, i === 511 ? 127 : 128], i * 4);
  }
  const input = [{ rgba, width:32, height:16 }];
  const a = encodeStudioSprite(input,{textureFormat:3,alphaThreshold:128});
  const b = encodeStudioSprite(input,{textureFormat:3,alphaThreshold:128});
  const parsed = parseStudioSprite(a.bytes);
  const indices = parsed.slots[0].frames[0].indices;
  assert.equal(a.quantized,true);
  assert(a.visibleColors > 64 && a.visibleColors <= 255);
  assert(indices.subarray(0,511).every(value => value < 255));
  assert.equal(indices[511],255);
  assert.equal(pixelsOf(parsed).at(-1),0);
  assert.deepEqual(a.bytes,b.bytes);
  assert.deepEqual([...parsed.palette.subarray(255 * 3)],[0,0,255]);
});

test('preserves exact visible RGB in a small shared palette and reserves transparent pixels', () => {
  const a = frame([230,36,77,128,128,100,32,127]);
  const b = frame([31,201,100,255,230,36,77,230]);
  const out = encodeStudioSprite([a,b],{textureFormat:3});
  const parsed = parseStudioSprite(out.bytes);
  assert.deepEqual(pixelsOf(parsed,0,0),[230,36,77,255,0,0,0,0]);
  assert.deepEqual(pixelsOf(parsed,0,1),[31,201,100,255,230,36,77,255]);
  assert.equal(parsed.slots[0].frames[0].indices[0],parsed.slots[0].frames[1].indices[1]);
  assert.equal(out.visibleColors,2);

  const clear = encodeStudioSprite([frame([211,190,115,0])]);
  assert.equal(clear.visibleColors,0);
  assert.equal(parseStudioSprite(clear.bytes).slots[0].frames[0].indices[0],255);
});

test('normal composites the requested matte and additive encodes PNG alpha over black', () => {
  const a = frame([255,0,0,127,255,200,100,0]);
  const normal = parseStudioSprite(encodeStudioSprite([a],{textureFormat:0,matte:[0,20,255]}).bytes);
  assert.deepEqual(pixelsOf(normal),[127,10,128,255,0,20,255,255]);
  const additive = parseStudioSprite(encodeStudioSprite([
    frame([255,200,100,64,200,100,50,0]),
  ],{textureFormat:1,matte:[255,255,255]}).bytes);
  assert.deepEqual(pixelsOf(additive),[64,50,25,255,0,0,0,255]);
});

test('index alpha writes exact alpha indices and the chosen tint, with optional luminance', () => {
  const input = [frame([20,80,40,0,240,100,20,1,30,40,170,128,200,130,50,255])];
  const tint = [15,175,229];
  const typed = parseStudioSprite(encodeStudioSprite(input,{textureFormat:2,tint}).bytes);
  assert.deepEqual([...typed.palette.subarray(255 * 3)],tint);
  assert.deepEqual([...typed.slots[0].frames[0].indices],[0,1,128,255]);
  assert.deepEqual(pixelsOf(typed),[...tint,0,...tint,1,...tint,128,...tint,255]);

  const luma = parseStudioSprite(encodeStudioSprite([
    frame([255,0,0,255,0,0,255,128,255,255,255,0]),
  ],{textureFormat:2,indexAlphaSource:'luminance'}).bytes);
  assert.deepEqual([...luma.slots[0].frames[0].indices],[54,10,0]);
});

test('origin presets use integer GoldSrc coordinates and symmetric header padding', () => {
  assert.deepEqual(authoredSpriteOrigin(3,5,'center'),{originX:-1,originY:2});
  assert.deepEqual(authoredSpriteOrigin(3,5,'bottom-center'),{originX:-1,originY:5});
  assert.deepEqual(authoredSpriteOrigin(3,5,'top-left'),{originX:0,originY:0});
  assert.deepEqual(authoredSpriteOrigin(1,1,'center'),{originX:0,originY:0});
  const rgba = new Uint8ClampedArray(3*5*4);
  const out = encodeStudioSprite([{ width:3, height:5, rgba, ...authoredSpriteOrigin(3,5,'bottom-center') }]);
  assert.deepEqual([out.width,out.height],[4,10]);
  assert.equal(parseStudioSprite(out.bytes).slots[0].frames[0].height,5);
});

test('rejects invalid frame sizes, offsets, options, or unrepresentable group timing', () => {
  const good = frame([2,4,8,255]);
  assert.throws(() => encodeStudioSprite([]),/between 1/);
  assert.throws(() => encodeStudioSprite([{...good,width:5000}]),/dimensions/);
  assert.throws(() => encodeStudioSprite([{...good,rgba:new Uint8Array(3)}]),/four RGBA/);
  assert.throws(() => encodeStudioSprite([{...good,originX:1.2}]),/integer origins/);
  assert.throws(() => encodeStudioSprite([{...good,originY:3000}]),/4096-unit header bounds/);
  assert.throws(() => encodeStudioSprite([good],{orientation:5}),/orientation/);
  assert.throws(() => encodeStudioSprite([good],{textureFormat:4}),/color mode/);
  assert.throws(() => encodeStudioSprite([good],{alphaThreshold:0}),/cutoff/);
  assert.throws(() => encodeStudioSprite([good],{tint:[11,0,260]}),/RGB/);
  assert.throws(() => encodeStudioSprite([good,{...good,durationMs:null}]),/duration/);
  const long = Array.from({length:64},() => ({...good,durationMs:SPRITE_AUTHOR_LIMITS.durationMs}));
  assert.throws(() => encodeStudioSprite([...long,{...good,durationMs:1}]),/too short to represent/);
});

test('PNG header check limits decode size and rejects APNG or broken containers', () => {
  const valid = onePixelPng();
  assert.deepEqual(inspectSpritePng(valid),{width:1,height:1,pixels:1});
  assert.deepEqual(inspectSpritePng(new Uint8Array(valid).buffer),{width:1,height:1,pixels:1});
  const bad = Buffer.from(valid); bad.writeUInt32BE(4097,16);
  assert.throws(() => inspectSpritePng(bad),/dimension/);
  assert.throws(() => inspectSpritePng(valid.subarray(0,valid.length - 3)),/complete end/);
  assert.throws(() => inspectSpritePng(Buffer.from('not PNG')),/PNG file/);
  assert.throws(() => inspectSpritePng(onePixelPng([pngChunk('acTL',Buffer.alloc(8))])),/animated PNG/);
});
