import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseStudioBsp, createStudioBspDemo, bspPlaneAxes, makeBspProjection, wadBasenames, isBspPlayerSpawn } from '../src/lib/goldsrc-assets/studio-bsp.mjs';
const enc=new TextEncoder(),dv=b=>new DataView(b.buffer,b.byteOffset,b.byteLength),get=(b,o)=>dv(b).getInt32(o,true),put=(b,o,n)=>dv(b).setInt32(o,n,true);
const lump=(b,id)=>get(b,4+8*id);
function minimal(id,bytes) {
  const b=new Uint8Array(124+bytes.length);put(b,0,30);put(b,4+id*8,124);put(b,8+id*8,bytes.length);b.set(bytes,124);return b;
}
test('original synthetic map includes bounded world outlines, categorized entities, case-preserving texture references and local WAD basenames',()=>{
  const data=createStudioBspDemo();assert.deepEqual(data,createStudioBspDemo());
  const m=parseStudioBsp(data);
  assert.equal(m.version,30);assert.equal(m.lumps.length,15);assert.equal(m.brushModelCount,1);assert.equal(m.faceCount,102);
  assert.equal(m.worldFaceCount,102);assert.equal(m.worldEdges.length,408);assert.equal(m.vertexCount,136);
  assert.deepEqual(m.bounds,{min:[-224,-112,-8],max:[224,112,60]});
  assert.equal(m.entities.length,6);assert.equal(m.spawnEntities.length,3);assert.equal(m.classCounts[0].classname,'info_player_deathmatch');
  assert.deepEqual(m.spawnEntities[0].origin,[-176,0,24]);assert.deepEqual(m.wadFiles,['tiles.wad','trim.wad']);
  assert.deepEqual(m.materials.map(x=>[x.name,x.kind]),[['TILE_GRAY','external'],['TRIM_GREEN','external']]);
  assert.ok(m.worldEdges.every(i=>i<m.vertexCount));assert.ok(m.vertices.every(Number.isFinite));
});
test('orthographic axes, independent world corners, center, screen Y inversion, zoom and pan',()=>{
  const bounds={min:[0,0,0],max:[100,200,300]};assert.deepEqual(bspPlaneAxes('YZ'),[1,2]);
  const top=makeBspProjection(bounds,'XY',242,242);assert.deepEqual(top.point([50,100,150]),[121,121]);
  assert.deepEqual(top.point([0,200,0]),[71,21]);assert.deepEqual(top.point([100,0,999]),[171,221]);
  const side=makeBspProjection(bounds,'YZ',342,342,2,[10,-10]);assert.deepEqual(side.point([0,100,150]),[181,161]);
  assert.deepEqual(side.point([999,110,155]),[201,151]);assert.deepEqual(bspPlaneAxes('XZ'),[0,2]);
});
test('entity text preserves ordinary values and duplicate keys; raw workstation paths are not exposed',()=>{
  const lumpText='// note\n{ "classname" "worldspawn" "wad" "C:\\work\\OLD.WAD;/other/old.wad;game/two.wad" "message" "<gallery>" }\n{ "classname" "info_player_start" "origin" "2 4.5 -6" "target" "a" "target" "b" }\n{ "classname" "info_player_start" "origin" "bad 4 5" }\0';
  const m=parseStudioBsp(minimal(0,enc.encode(lumpText)));
  assert.deepEqual(m.wadFiles,['OLD.WAD','two.wad']);
  assert.deepEqual(m.entities[0].fields,[['classname','worldspawn'],['wad','OLD.WAD; two.wad'],['message','<gallery>']]);
  assert.deepEqual(m.entities[1].fields.slice(-2),[['target','a'],['target','b']]);
  assert.deepEqual(m.spawnEntities.map(s=>s.origin),[[2,4.5,-6]]);assert.equal(m.entities[2].origin,null);
  assert.ok(isBspPlayerSpawn('info_tf_teamspawn'));assert.ok(!isBspPlayerSpawn('info_player_equip'));
  assert.deepEqual(wadBasenames('assets/WOOD.WAD;other\\wood.wad;README'),['WOOD.WAD']);
});
test('external, embedded and missing texture slots are distinct; validates each embedded mip footprint',()=>{
  const bytes=new Uint8Array(56+380+2+768);put(bytes,0,3);put(bytes,4,-1);put(bytes,8,16);put(bytes,12,56);
  for(const [off,name] of [[16,'wall'],[56,'inset']]){bytes.set(enc.encode(name),off);put(bytes,off+16,16);put(bytes,off+20,16);}
  [40,296,360,376].forEach((n,i)=>put(bytes,56+24+4*i,n));
  dv(bytes).setUint16(56+380,256,true);
  const a=parseStudioBsp(minimal(2,bytes));assert.deepEqual(a.materials.map(t=>t.kind),['missing','external','embedded']);
  put(bytes,56+24+4*3,5000);assert.throws(()=>parseStudioBsp(minimal(2,bytes)),/embedded mip level/);
});
test('only worldspawn face range is drawn, not every stored brush model',()=>{
  const b=createStudioBspDemo(),base=lump(b,14);put(b,base+56,6);put(b,base+60,6);
  const m=parseStudioBsp(b);assert.equal(m.faceCount,102);assert.equal(m.worldFaceCount,6);assert.equal(m.worldEdges.length,24);
  assert.deepEqual(m.bounds,{min:[-80,-40,-8],max:[64,40,0]});
});
test('rejects unsupported, truncated, overlapping or out-of-range data before drawing',()=>{
  assert.throws(()=>parseStudioBsp(new Uint8Array(12)),/length/);
  const set=(fn,re)=>{let b=createStudioBspDemo();fn(b);assert.throws(()=>parseStudioBsp(b),re);};
  set(b=>put(b,0,29),/version 30/);set(b=>put(b,8,-1),/bounds/);
  set(b=>put(b,4+3*8,lump(b,7)),/overlapping/);set(b=>put(b,4,50),/header/);
  set(b=>dv(b).setFloat32(lump(b,3),NaN,true),/vertex/);
  set(b=>dv(b).setUint16(lump(b,12)+4,65535,true),/missing vertex/);
  set(b=>put(b,lump(b,13),2147483647),/missing edge/);
  set(b=>put(b,lump(b,7)+4,-5),/face surface edges/);
  set(b=>put(b,lump(b,14)+60,2147483647),/brush model face range/);
  set(b=>put(b,lump(b,2),2147483647),/mip texture count/);
  assert.throws(()=>parseStudioBsp(minimal(0,enc.encode('{ "classname" "unterminated'))),/entity value/);
});
test('supports sliced typed-array views without reading adjacent bytes',()=>{
  const data=createStudioBspDemo(),padded=new Uint8Array(data.length+20);padded.set(data,7);
  assert.equal(parseStudioBsp(padded.subarray(7,7+data.length)).worldEdges.length,408);
});
test('optional ReGameDLL fixture: extra/Test Maps/regamedll_test_map_v8.bsp', {skip:!process.env.HLDS_STUDIO_BSP_FIXTURE},async()=>{
  const m=parseStudioBsp(await readFile(process.env.HLDS_STUDIO_BSP_FIXTURE));
  assert.equal(m.entities.length,443);assert.equal(m.spawnEntities.length,9);assert.equal(m.classCounts.length,87);
  assert.equal(m.vertexCount,5170);assert.equal(m.worldFaceCount,1370);assert.equal(m.worldEdges.length/2,3362);
  assert.equal(m.materials.length,80);assert.equal(m.materials.filter(t=>t.kind==='external').length,55);
  assert.deepEqual(m.wadFiles,['halflife.wad','torntextures.wad']);
});

