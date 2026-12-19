import test from 'node:test';
import assert from 'node:assert/strict';
import { indexMapArchive, isMapArchive } from '../src/lib/goldsrc-assets/map-package-resources.ts';
const input=(...paths)=>paths.map(path=>({path,file:new File([new Uint8Array([9,7])],path.split('/').at(-1))}));
test('supports matching map-name or declared WAD, relative local assets and scoped multiple roots',async()=>{
 const entries=input('Pack/cstrike/maps/Italy.BSP','Pack/cstrike/Italy.WAD','Pack/cstrike/cached.wad',
  'Pack/cstrike/models/chick.mdl','Pack/cstrike/sound/misc/kill.wav','Pack/cstrike/sprites/foo.spr',
  'Pack/cstrike/gfx/env/nightft.tga','Pack/cstrike_downloads/maps/dust2.bsp','Pack/cstrike_downloads/Italy.WAD');
 const indexed=indexMapArchive(entries);
 assert.deepEqual(indexed.maps.map(x=>x.path),['pack/cstrike_downloads/maps/dust2.bsp','pack/cstrike/maps/italy.bsp'].sort((a,b)=>a.localeCompare(b)));
 const italy=indexed.maps.find(x=>x.stem==='italy');
 const files=indexed.resources(italy,['c:\\game\\cached.wad']);
 assert.equal(files.wads.length,2);
 assert.equal(files.models,1);
 assert.equal(files.sounds[0].path,'sound/misc/kill.wav');
 assert.equal(files.sprites[0].path,'sprites/foo.spr');
 assert.equal(files.sky,1);
 assert(files.has('models/chick.mdl'));
 const signal=new AbortController().signal;
 assert.deepEqual([...await files.read('models/chick.mdl',signal)],[9,7]);
 assert.equal(await files.read('../models/chick.mdl',signal),null);
 assert.equal(indexed.resources(indexed.maps.find(x=>x.stem==='dust2'),[]).models,0);
});
test('rejects ambiguous resource paths and only matches known archive extensions',async()=>{
 const indexed=indexMapArchive(input('maps/de_demo.bsp','maps/de_demo.wad','de_demo.wad','env/nightft.tga','gfx/env/nightft.tga','unsafe/../maps/no.bsp'));
 const files=indexed.resources(indexed.maps[0],[]);
 assert.equal(indexed.maps.length,1);
 assert.deepEqual(files.wads,[]);
 assert(files.has('gfx/env/nightft.tga'));
 assert.equal(await files.read('gfx/env/nightft.tga',new AbortController().signal),null);
 assert(['test.ZIP','test.rar','test.7Z'].every(isMapArchive));
 assert(!isMapArchive('test.zip.exe'));
});
