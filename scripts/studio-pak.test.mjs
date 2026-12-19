import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readStudioPak,modelCompanionsInPak} from '../src/lib/goldsrc-assets/studio-pak.mjs';
function pack(paths) {
  const data = new Uint8Array(24+paths.length*64);
  data.set(Buffer.from('PACK'));
  const v = new DataView(data.buffer);
  v.setUint32(4,24,true); v.setUint32(8,paths.length*64,true);
  paths.forEach((value,i)=>{
    const at =24+i*64; data.set(Buffer.from(value),at);
    v.setUint32(at+56,12,true); v.setUint32(at+60,3,true);
  });
  data.set([1,2,3],12);
  return new Blob([data]);
}
test('PAK reads a stored asset and selects companions only in the same path',async()=>{
  const parsed=await readStudioPak(pack(['models/Scout.mdl','models/scout01.mdl','models/scoutT.mdl','other/scoutT.mdl','models/scoutmine.mdl']));
  assert.deepEqual(modelCompanionsInPak(parsed.entries,0),[1,2]);
  assert.deepEqual(new Uint8Array(await parsed.readEntry(1).arrayBuffer()),Uint8Array.of(1,2,3));
  assert.throws(()=>parsed.readEntry(100),/entry/);
});
test('PAK rejects relative traversal and a truncated directory',async()=>{
  await assert.rejects(readStudioPak(pack(['../outside.mdl'])),/unsafe/);
  await assert.rejects(readStudioPak(pack(['models/file']).slice(0,28)),/directory/);
});
