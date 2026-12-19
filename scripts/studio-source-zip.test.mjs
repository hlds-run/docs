import test from 'node:test';
import assert from 'node:assert/strict';
import {createStudioSourceZip} from '../src/lib/goldsrc-assets/studio-source-zip.mjs';
test('writes a named ZIP with an exact checksum and raw binary bytes',()=>{
  const text='123456789';
  const zip=createStudioSourceZip([{name:'data.smd',source:text},{name:'pixel.bmp',source:Uint8Array.of(0,255)}]);
  const v=new DataView(zip.buffer);
  assert.equal(v.getUint32(0,true),0x04034b50);
  assert.equal(v.getUint32(14,true),0xcbf43926);
  assert.equal(new TextDecoder().decode(zip.slice(38,47)),text);
  assert.deepEqual(zip.slice(86,88),Uint8Array.of(0,255));
  assert.equal(v.getUint32(zip.length-22,true),0x06054b50);
  assert.equal(v.getUint16(zip.length-12,true),2);
});
test('rejects path traversal and ambiguous duplicate names',()=>{
  assert.throws(()=>createStudioSourceZip([{name:'../model.smd',source:'1'}]));
  assert.throws(()=>createStudioSourceZip([{name:'TEST.smd',source:'1'},{name:'test.smd',source:'2'}]));
});
