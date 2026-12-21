import test from 'node:test';
import assert from 'node:assert/strict';
import {collectCsGameAssets, unpackCsGameAssets, isCsGameAssetPath} from '../src/lib/goldsrc-assets/studio-cs-game-files.mjs';

const file=(path,bytes='fixture')=>Object.assign(new File([bytes],path.split('/').at(-1)),{webkitRelativePath:path});
const root='Linux HLDS/';
const stock=[
  file(root+'Valve/halflife.wad'),
  file(root+'CStrike/Models/player.mdl'),
  file(root+'cstrike/events/ak47.sc'),
];
test('a large HLDS directory sends only approved local assets with explicit paths',()=>{
  const noise=Array.from({length:4980},(_,i)=>file(root+'cstrike/addons/file'+i+'.so'));
  const chosen=collectCsGameAssets([...noise,...stock,
    file(root+'cstrike/maps/unselected.bsp'),file(root+'cstrike/config.cfg'),
    file(root+'cstrike/other/script.sc'),file(root+'cstrike/Models/../escape.mdl'),
    file(root+'cstrike/models/PLAYER.mdl','duplicate')]);
  assert.deepEqual(chosen.map(([path])=>path),['valve/halflife.wad','cstrike/models/player.mdl','cstrike/events/ak47.sc']);
  const crossed=structuredClone(chosen);
  assert.deepEqual([...unpackCsGameAssets(crossed).keys()],chosen.map(([path])=>path));
  assert.equal(crossed[1][1].name,'player.mdl');
});
test('missing root or client asset directories produce an actionable error',()=>{
  for(const selection of [[],[stock[0]],stock.slice(1),[stock[0],file(root+'cstrike/dlls/cs.so')]])
    assert.throws(()=>collectCsGameAssets(selection),/both valve\/ and cstrike\/.*client assets/);
  assert.throws(()=>collectCsGameAssets(Array(16001).fill(stock[0])),/smaller game folder/);
});
test('sandbox revalidates explicit paths rather than trusting transfer metadata',()=>{
  for(const path of ['VALVE/a.wad','valve/../a.wad','valve//a.wad','cstrike/models\\a.mdl','cstrike/dlls/cs.so','cstrike/other/a.sc','cstrike/a.bsp'])
    assert.equal(isCsGameAssetPath(path),false,path);
  assert.deepEqual([...unpackCsGameAssets([['/valve/a.wad',stock[0]],['valve/a.wad',stock[0]],['cstrike/models/a.mdl',{}]]).keys()],['valve/a.wad']);
});
