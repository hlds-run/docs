import test from 'node:test';
import assert from 'node:assert/strict';
import {findHudFolderSprite,indexHudSpriteFolder,sortHudSpriteLists} from '../src/lib/goldsrc-assets/studio-hud-sprite-folder.mjs';
const file=(path,size=1)=>({name:path.split('/').at(-1),webkitRelativePath:path,size});

test('scopes weapon lists and resolves case-insensitive local sprites before Valve fallback',()=>{
  const root=indexHudSpriteFolder([
    file('Game/valve/sprites/weapon_glock.txt'),file('Game/cstrike/sprites/weapon_deagle.TXT'),
    file('Game/valve/sprites/shared.spr'),file('Game/cstrike/sprites/SHARED.spr'),
    file('Game/cstrike/sprites/shared.spr'),file('Game/Valve/sprites/onlyvalve.spr'),
    file('Game/cstrike/maps/weapon_bad.txt'),file('Game/cstrike/sprites/sub/noshow.spr'),
    file('Game/../sprites/wrong.spr'),file('Game/cstrike/sprites/weapon_oversized.txt',65537),
  ],1);
  const [deagle,glock]=sortHudSpriteLists(root.lists);
  assert.equal(root.lists.length,2);
  assert.equal(deagle.filename,'weapon_deagle.TXT');
  assert.equal(findHudFolderSprite(root.sources,deagle,'Shared').path,'Game/cstrike/sprites/SHARED.spr');
  assert.equal(findHudFolderSprite(root.sources,deagle,'onlyvalve').path,'Game/Valve/sprites/onlyvalve.spr');
  assert.equal(findHudFolderSprite(root.sources,deagle,'noshow'),null);
  assert.equal(findHudFolderSprite(root.sources,glock,'shared').path,'Game/valve/sprites/shared.spr');
});
test('second sprites folder fills holes without changing local ownership or crossing directory limits',()=>{
  const a=indexHudSpriteFolder([file('sprites/weapon_local.txt'),file('sprites/own.spr')],1);
  const b=indexHudSpriteFolder([file('sprites/Crosshairs.spr'),file('sprites/own.spr')],2);
  const sources=[...a.sources,...b.sources], list=a.lists[0];
  assert.equal(findHudFolderSprite(sources,list,'crosshairs').file,b.sources[0].sheets.get('crosshairs').file);
  assert.equal(findHudFolderSprite(sources,list,'own').file,a.sources[0].sheets.get('own').file);
  assert.throws(()=>indexHudSpriteFolder({length:12001},1),/12,000/);
});
