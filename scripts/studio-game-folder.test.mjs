import assert from 'node:assert/strict';
import test from 'node:test';
import { GAME_FOLDER_FILE_LIMIT, indexGameFolder } from '../src/lib/goldsrc-assets/studio-game-folder.mjs';

const file=(path,size=4)=>({size,name:path.split('/').at(-1),webkitRelativePath:path,arrayBuffer(){assert.fail('The folder index cannot read file bytes');}});

test('indexes game-root and component-relative paths without reading file contents',()=>{
  const models=['Half-Life/cstrike/models/crate.mdl','Half-Life/valve/models/crate.mdl'];
  const catalog=indexGameFolder([...models.map(path=>file(path)),file('Half-Life/valve/sound/ambience.ogg'),
    file('Half-Life/cstrike/sprites/mark.spr'),file('Half-Life/cstrike/maps/sample.bsp')]);
  assert.equal(catalog.name,'Half-Life');
  assert.equal(catalog.skipped,1);
  assert.deepEqual(catalog.entries.map(row=>row.category),['models','sprites','models','audio']);
  assert.deepEqual(catalog.entries.filter(row=>row.category==='models').map(row=>row.path),models);
});

test('same-directory conventional sidecars are suggested, not read or matched across directories',()=>{
  const primary=file('cstrike/models/crate.mdl');
  const texture=file('cstrike/models/crateT.mdl');
  const seq=file('cstrike/models/crate01.mdl');
  const other=file('cstrike/models/different/crateT.mdl');
  const catalog=indexGameFolder([primary,texture,seq,other]);
  const find=f=>catalog.entries.find(row=>row.file===f);
  assert.notEqual(find(primary).possibleSidecar,true);
  assert.equal(find(texture).possibleSidecar,true);
  assert.equal(find(seq).possibleSidecar,true);
  assert.notEqual(find(other).possibleSidecar,true);
  assert.deepEqual(find(primary).modelSiblings,[primary,texture,seq]);
  assert.deepEqual(find(other).modelSiblings,[other]);
});

test('unsafe paths, empty and oversized files are skipped, discovery work is bounded',()=>{
  const unsafe=['../a.mdl','a/../b.mdl','a//b.wav','/root/c.spr','a/C:d.spr','outside.wav'];
  const inputs=[...unsafe.map(path=>file(path)),file('valve/sound/empty.wav',0),file('valve/models/large.mdl',64*1024*1024+1)];
  assert.equal(indexGameFolder(inputs).entries.length,0);
  assert.equal(indexGameFolder(inputs).skipped,inputs.length);
  const sparse={length:GAME_FOLDER_FILE_LIMIT+1,[GAME_FOLDER_FILE_LIMIT-1]:file('valve/sound/last.wav'),
    get [GAME_FOLDER_FILE_LIMIT](){assert.fail('Do not inspect past the enumeration budget');}};
  const catalog=indexGameFolder(sparse);
  assert.equal(catalog.scanned,GAME_FOLDER_FILE_LIMIT);
  assert.equal(catalog.truncated,true);
  assert.deepEqual(catalog.entries.map(f=>f.path),['valve/sound/last.wav']);
});
