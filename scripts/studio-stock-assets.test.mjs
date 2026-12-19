import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createStockAssetClient, identifyStockMap, parseStockManifest, stockAssetPath } from '../src/lib/goldsrc-assets/studio-stock-assets.ts';

const bsp = new Uint8Array([30,0,0,0,13,44,58]);
const maps = { de_train: { bsp:'maps/de_train.bsp', wad:'maps/de_train.wad', sha256:createHash('sha256').update(bsp).digest('hex') } };
const files = { 'maps/de_train.bsp':{bytes:bsp.length}, 'maps/de_train.wad':{bytes:3}, 'gfx/env/trainbk.tga':{bytes:5}, 'sound/weapons/test.wav':{bytes:10} };
const metadata = { version:1,maps,files };

test('validates canonical logical paths and rejects external destinations',()=>{
  assert.equal(stockAssetPath('env/TrainBK.tga'),'gfx/env/trainbk.tga');
  assert.equal(stockAssetPath('sound\\weapons\\test.wav'),'sound/weapons/test.wav');
  for(const name of ['https://evil.example/maps/map.bsp','maps/../maps/map.bsp','/maps/map.bsp','maps/%2fmap.bsp',
    'maps/./map.bsp','bin/client.dll','sound/ambience/cmd.cfg','sound//test.wav','maps/a?code.bsp']) assert.equal(stockAssetPath(name),null,name);
  assert.throws(()=>createStockAssetClient('https://evil.example/stock-assets/v1/'),/Invalid/);
  assert.throws(()=>parseStockManifest({...metadata,files:{...files,'bin/client.dll':{bytes:4}}}),/invalid entry/);
  assert.throws(()=>parseStockManifest({...metadata,maps:{de_train:{...maps.de_train,wad:'maps/other.wad'}}}),/invalid map/);
});
test('loads no runtime files with the index and fetches only requested known assets',async()=>{
  const requests=[];
  const client=createStockAssetClient('/docs/stock-assets/v1/',async (url,opts)=>{
    requests.push({url,opts});
    if(url.endsWith('/manifest.json'))return new Response(JSON.stringify(metadata));
    if(url.endsWith('/maps/de_train.bsp'))return new Response(bsp);
    return new Response(null,{status:404});
  });
  assert.equal(requests.length,0);
  const manifest=await client.load();
  assert.equal((await client.load()).maps.de_train.bsp,maps.de_train.bsp);
  assert.equal(requests.length,1);
  assert.equal(await client.read(manifest,'maps/not-packaged.bsp'),null);
  assert.equal(await client.read(manifest,'../../secret.txt'),null);
  assert.equal(requests.length,1);
  assert.deepEqual(await client.read(manifest,'maps/de_train.bsp'),bsp);
  assert.equal(requests.length,2);
  assert.equal(requests[1].opts.credentials,'omit');
  assert.equal(requests[1].opts.redirect,'error');
  assert.equal(requests[1].opts.referrerPolicy,'no-referrer');
  assert.equal(requests[1].opts.cache,'force-cache');
});
test('accepts a stock BSP by exact byte digest, never just by filename or size',async()=>{
  const manifest=parseStockManifest(metadata);
  assert.equal((await identifyStockMap(manifest,bsp,'de_train.bsp')).bsp,'maps/de_train.bsp');
  assert.equal((await identifyStockMap(manifest,bsp,'copy-of-map.bsp')).bsp,'maps/de_train.bsp');
  const custom=Uint8Array.from(bsp);custom[4]++;
  assert.equal(await identifyStockMap(manifest,custom,'de_train.bsp'),null);
  const abort=new AbortController();abort.abort();
  await assert.rejects(()=>identifyStockMap(manifest,bsp,'de_train.bsp',abort.signal), {name:'AbortError'});
});
test('simultaneously enforces exact decoded byte limits and cancellation',async()=>{
  const manifest=parseStockManifest(metadata);
  let streamCanceled=false;
  const oversized=createStockAssetClient('/stock-assets/v1/',async()=>new Response(new ReadableStream({
    start(controller){controller.enqueue(new Uint8Array(4));},cancel(){streamCanceled=true;}
  })));
  await assert.rejects(()=>oversized.read(manifest,'maps/de_train.wad'),/exceeds/);
  assert(streamCanceled);
  const short=createStockAssetClient('/stock-assets/v1/',async()=>new Response(new Uint8Array(1)));
  await assert.rejects(()=>short.read(manifest,'maps/de_train.wad'),/does not match/);
  const ctl=new AbortController();
  const stopped=createStockAssetClient('/stock-assets/v1/',async (_url,opts)=>new Promise((resolve,reject)=>{
    opts.signal.addEventListener('abort',()=>reject(opts.signal.reason),{once:true});
  }));
  const request=stopped.read(manifest,'maps/de_train.wad',ctl.signal);ctl.abort();
  await assert.rejects(request,{name:'AbortError'});
});
test('stock archive declarations are bounded and fetch only their canonical versioned path',async()=>{
  const sha='a'.repeat(64), path='wads/halflife.wad';
  const wads={'halflife.wad':{path,sha256:sha}};
  const source={...metadata,files:{...files,[path]:{bytes:3}},wads};
  const verified=parseStockManifest(source);
  assert.deepEqual(verified.wads['halflife.wad'],{path,sha256:sha});
  for (const bad of [{path:'wads/alternate.wad',sha256:sha},{path,sha256:'other'},{path:'../halflife.wad',sha256:sha}]) {
    assert.throws(()=>parseStockManifest({...source,wads:{'halflife.wad':bad}}),/invalid stock WAD/);
  }
  assert.throws(()=>parseStockManifest({...source,files}),/invalid stock WAD/);
  const observed=[];
  const client=createStockAssetClient('/docs/stock-assets/v1/',async url=>{
    observed.push(url);
    return new Response(new Uint8Array(3));
  });
  assert.equal(await client.read(verified,'wads/nonstock.wad'),null);
  await client.read(verified,path,undefined,sha);
  assert.deepEqual(observed,['/docs/stock-assets/v1/'+path+'?v='+sha]);
});
test('the separate production stock branch is narrowly allowlisted and loads anonymously with CORS',async()=>{
  const repo='https://raw.githubusercontent.com/hlds-run/goldsrc-builds/web-assets-v1/stock-assets/v1/';
  const seen=[];
  const client=createStockAssetClient(repo,async(url,options)=>{
    seen.push({url,options});return new Response(JSON.stringify(metadata));
  });
  await client.load();
  assert.equal(seen[0].url,repo+'manifest.json');
  assert.equal(seen[0].options.mode,'cors');
  assert.equal(seen[0].options.credentials,'omit');
  assert.equal(seen[0].options.referrerPolicy,'no-referrer');
  assert.throws(()=>createStockAssetClient(repo.replace('web-assets-v1','main')),/Invalid/);
});
