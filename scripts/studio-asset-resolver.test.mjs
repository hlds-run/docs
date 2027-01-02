import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createReplayResolverSource} from '../src/lib/goldsrc-assets/replay-resolver-source.ts';
import {LocalAssetSource} from '../src/vendor/cs-viewer/local-assets/source.ts';
import {goldsrcMapCrc} from '../src/lib/goldsrc-assets/vendor/goldsrc-asset-resolver.mjs';
import {createStudioBspDemo} from '../src/lib/goldsrc-assets/studio-bsp.mjs';

const mapPath='maps/de_resolver.bsp', bsp=createStudioBspDemo(), crc=goldsrcMapCrc(bsp);
const fixtureFile=(name,bytes)=>new File([bytes],name,{lastModified:0});
const result={files:new Map([[mapPath,bsp],['wads/tiles.wad',Uint8Array.of(9)],['gfx/env/demoft.tga',Uint8Array.of(4)],['models/foo.mdl',Uint8Array.of(8)]]),mapPath,crc,verification:'matched',missing:[],warnings:[],source:{provider:'Fixture',url:'https://gamebanana.com/mods/1'}};
function session({files=[],primary,options={}}={}){
  const local=new LocalAssetSource(files),controller=new AbortController(),calls=[],receipts=[];
  const source=createReplayResolverSource(local,primary??local,{game:'cstrike',map:'de_resolver',expectedCrc:crc,signal:controller.signal,
    resolve:async opts=>{calls.push(opts);return {result}},onResolved:r=>receipts.push(r),...options});
  return {source,controller,calls,receipts};
}
test('selected map wins and community fallback is lazy',async()=>{
  const {source,calls}=session({files:[fixtureFile('de_resolver.bsp',bsp)]});
  assert.deepEqual(await source.read(mapPath),bsp);
  assert.equal(calls.length,0);
  const ambiguous=session({files:[fixtureFile('de_resolver.bsp',bsp),fixtureFile('de_resolver.bsp',bsp)]});
  assert.equal(await ambiguous.source.read(mapPath),null);
  assert.equal(ambiguous.calls.length,0);
});
test('resolved map installs WAD, models and sky, keeps explicit local bytes',async()=>{
  const {source,calls,receipts,controller}=session({files:[fixtureFile('foo.mdl',Uint8Array.of(7))],options:{stock:{paths:['sound/door.wav'],read:async()=>Uint8Array.of(5)}}});
  assert.deepEqual(await source.read(mapPath),bsp);
  assert.equal(calls.length,1);assert.equal(calls[0].expectedCrc,crc);
  assert.equal(receipts[0].crc,crc);
  assert.deepEqual(source.wadPaths(),['wads/tiles.wad']);
  assert.deepEqual(await source.read('wads/tiles.wad'),Uint8Array.of(9));
  assert.deepEqual(await source.read('env/demoft.tga'),Uint8Array.of(4));
  assert.deepEqual(await source.read('models/foo.mdl'),Uint8Array.of(7));
  assert.deepEqual(await source.read('sound/door.wav'),Uint8Array.of(5));
  assert.equal(await source.read('sound/missing.wav'),null);
  controller.abort();await assert.rejects(source.read(mapPath),{name:'AbortError'});
});
test('wrong stock CRC is rejected and no matching package fails safely',async()=>{
  const primary={read:async()=>Uint8Array.of(99)};
  const missing=session({primary,options:{resolve:async()=>null}});
  assert.equal(await missing.source.read(mapPath),null);
});

test('vendored resolver matches the immutable recorded source checksum',()=>{
  const root=new URL('../src/lib/goldsrc-assets/vendor/',import.meta.url);
  const pin=JSON.parse(readFileSync(new URL('resolver-pin.json',root),'utf8'));
  assert.equal(pin.repository,'https://github.com/hlds-run/replay-lab');
  assert.match(pin.revision,/^[0-9a-f]{40}$/);
  assert.equal(pin.path,'src/browser/assets/goldsrc-asset-resolver.js');
  assert.equal(createHash('sha256').update(readFileSync(new URL('goldsrc-asset-resolver.mjs',root))).digest('hex'),pin.sha256);
});

test('zero HLTV container CRC is recovered from matching parsed serverinfo',async()=>{
 const {readStartupMapCrc}=await import('../src/vendor/cs-viewer/demo/map-crc.ts');
 function demo(map,munged,serverMap=map){
  const strings=Buffer.from('cstrike\x00Fixture server\x00maps/'+serverMap+'.bsp\x00mapcycle\x00\x00');
  const msg=Buffer.alloc(32+strings.length);msg[0]=11;msg.writeUInt32LE(48,1);msg.writeUInt32LE(1,5);msg.writeUInt32LE(munged,9);msg[29]=32;msg[30]=31;msg[31]=1;strings.copy(msg,32);
  const bytes=Buffer.alloc(544+9+464+4+msg.length);
  bytes.write('HLDEMO');bytes.writeInt32LE(5,8);bytes.writeInt32LE(48,12);bytes.write(map,16);bytes.write('cstrike',276);bytes.writeUInt32LE(0,536);bytes.writeUInt32LE(bytes.length,540);
  bytes[544]=0;bytes.writeInt32LE(msg.length,544+9+464);msg.copy(bytes,544+9+464+4);
  return new Uint8Array(bytes);
 }
 assert.equal(readStartupMapCrc(demo('de_tuscan',0x0ee4f547)),4256015598);
 assert.equal(readStartupMapCrc(demo('de_mirage',0xf2bc7121)),2603219986);
 assert.equal(readStartupMapCrc(demo('de_tuscan',0xf2bc7121,'de_mirage')),0);
});

test('map prefetch overlaps demo work and renderer reuses its one request',async()=>{
 let finish, started;const began=new Promise(resolve=>started=resolve);
 const {source,receipts}=session({options:{resolve:async()=>{started();return new Promise(resolve=>finish=resolve)}}});
 source.prefetchMap();await began;
 const map=source.read(mapPath);source.prefetchMap();
 assert.equal(receipts.length,0);
 finish({result});assert.deepEqual(await map,bsp);
 assert.deepEqual(await source.read(mapPath),bsp);assert.equal(receipts.length,1);
});
