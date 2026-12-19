import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { execFile } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { comparePixels } from './compare-goldsrc-captures.mjs';
const exec = promisify(execFile);
const rgba = (...pixels) => Uint8Array.from(pixels.flatMap(p => [...p, 255]));
const base = rgba([0,0,0],[4,5,6]);
test('compares exact RGB, channel mean absolute error and PSNR', () => {
  const match=comparePixels(base,base,{width:2,height:1}).metrics;
  assert.equal(match.exactRate,1);
  assert.equal(match.psnrDb,null);
  const candidate=rgba([10,0,20],[4,5,6]);
  const {metrics,heatmap}=comparePixels(base,candidate,{width:2,height:1,heatmap:true});
  assert.equal(metrics.exactRate,0.5);
  assert.equal(metrics.mae,5);
  assert.equal(metrics.psnrDb,10*Math.log10(255*255*6/500));
  assert.deepEqual([...heatmap],[80,0,0,255,0,0,0,255]);
});
test('crop and mask compose in original coordinates; excludes transparent mask pixels', () => {
  const mask=Uint8Array.of(255,255,255,0, 255,255,255,255);
  const candidate=rgba([30,30,30],[4,5,6]);
  assert.equal(comparePixels(base,candidate,{width:2,height:1,mask}).metrics.exactRate,1);
  assert.equal(comparePixels(base,candidate,{width:2,height:1,crop:[0,0,1,1]}).metrics.exactRate,0);
  assert.throws(()=>comparePixels(base,candidate,{width:2,height:1,mask,crop:[0,0,1,1]}),/No pixels/);
  assert.throws(()=>comparePixels(base,candidate,{width:2,height:1,crop:[2,0,1,1]}),/inside/);
  assert.throws(()=>comparePixels(base,mask,{width:2,height:1}),/opaque/);
});
test('CLI validates physical dimensions, writes cropped PNG and never overwrites',async () => {
  const dir=await mkdtemp(path.join(tmpdir(),'goldsrc-png-test-'));
  const [ref,candidate,output]=['ref','candidate','heat'].map(s=>path.join(dir,s+'.png'));
  const cli=new URL('./compare-goldsrc-captures.mjs',import.meta.url).pathname;
  async function write(file,width,data){ await sharp(data,{raw:{width,height:1,channels:4}}).png().toFile(file); }
  try {
    await write(ref,2,base); await write(candidate,2,base);
    const args=[cli,ref,candidate,'--crop','1,0,1,1','--heatmap',output];
    const {stdout}=await exec(process.execPath,args);
    assert.equal(JSON.parse(stdout).comparedPixels,1);
    assert.equal((await sharp(await readFile(output)).metadata()).width,1);
    await assert.rejects(exec(process.execPath,args),/EEXIST/);
    await write(candidate,1,base.subarray(0,4));
    await assert.rejects(exec(process.execPath,[cli,ref,candidate]),/dimensions/);
  } finally { await rm(dir,{recursive:true,force:true}); }
});
