import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { changeBspSpawn, readEditableBspEntities, writeEditedBspEntities } from '../src/lib/goldsrc-assets/studio-bsp-edit.mjs';
import { createStudioBspDemo, parseStudioBsp } from '../src/lib/goldsrc-assets/studio-bsp.mjs';
function lengths(bytes,i){
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  return [view.getInt32(4+i*8,true),view.getInt32(8+i*8,true)];
}
function assertOtherLumps(before,after){
  for(let i=1;i<15;i++){
    const [offset,len]=lengths(before,i);
    assert.deepEqual(lengths(after,i),[offset,len]);
    assert.deepEqual(after.subarray(offset,offset+len),before.subarray(offset,offset+len));
  }
}
test('add, transform, clone, delete retain exact unrelated entities and raw unknown spawn fields',()=>{
  const base=createStudioBspDemo(), initial=readEditableBspEntities(base);
  const raw=initial.replace('"angle" "0"','"angle" "0"\n"custom" "caf\xe9" // raw text');
  const moved=changeBspSpawn(raw,{type:'set',index:1,origin:[17,25,48],angles:[12,270,5]});
  assert.match(moved.raw,/"custom" "caf\xe9" \/\/ raw text/);
  const cloned=changeBspSpawn(moved.raw,{type:'clone',index:1});
  assert.equal(cloned.raw.split('"custom" "caf\xe9"').length,3);
  const added=changeBspSpawn(cloned.raw,{type:'add',classname:'info_player_deathmatch',origin:[32,-56,48]});
  const removed=changeBspSpawn(added.raw,{type:'delete',index:1});
  for(const rawEdit of [initial,moved.raw,cloned.raw,added.raw,removed.raw]){
    const edited=writeEditedBspEntities(base,rawEdit);
    assertOtherLumps(base,edited);
    assert.equal(readEditableBspEntities(edited),rawEdit);
    assert.equal(readEditableBspEntities(base),initial);
    assert.doesNotThrow(()=>parseStudioBsp(edited));
  }
  assert.deepEqual(parseStudioBsp(writeEditedBspEntities(base,moved.raw)).entities[1].origin,[17,25,48]);
  assert.deepEqual(parseStudioBsp(writeEditedBspEntities(base,moved.raw)).entities[1].fields.find(([key])=>key==='angles'),['angles','12 270 5']);
});
test('input bounds reject world deletion, unsafe values and corrupt header/lump',()=>{
  const data=createStudioBspDemo(),raw=readEditableBspEntities(data);
  assert.throws(()=>changeBspSpawn(raw,{type:'delete',index:0}),/player spawn/);
  assert.throws(()=>changeBspSpawn(raw,{type:'set',index:1,origin:[NaN,2,3]}),/origin/);
  assert.throws(()=>changeBspSpawn(raw,{type:'set',index:1,angles:['12',2,3]}),/angles/);
  assert.throws(()=>writeEditedBspEntities(data,raw+'{'),/entity fields/);
  const bad=data.slice();
  new DataView(bad.buffer).setInt32(4,4,true);
  assert.throws(()=>readEditableBspEntities(bad),/range/);
});
test('optional original stock BSP: reparse edited map and compare every nonentity lump', {skip:!process.env.STUDIO_STOCK_EDIT_BSP},async()=>{
  const data=new Uint8Array(await readFile(process.env.STUDIO_STOCK_EDIT_BSP));
  const map=parseStudioBsp(data), spawn=map.spawnEntities[0];
  const raw=readEditableBspEntities(data);
  const moved=changeBspSpawn(raw,{type:'set',index:spawn.index,origin:spawn.origin.map((x,i)=>x+i+1),angles:[5,75,0]});
  const bytes=writeEditedBspEntities(data,moved.raw);
  assertOtherLumps(data,bytes);
  assert.equal(parseStudioBsp(bytes).spawnEntities.length,map.spawnEntities.length);
  assert.deepEqual(parseStudioBsp(bytes).entities[spawn.index].origin,spawn.origin.map((x,i)=>x+i+1));
});
