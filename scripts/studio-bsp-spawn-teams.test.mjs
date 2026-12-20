import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {isCounterStrikeBsp,bspSpawnTeam,bspSpawnSymbol,bspSpawnTeamLines} from '../src/lib/goldsrc-assets/studio-bsp-spawn-teams.mjs'

const generic=[{classname:'info_player_start'},{classname:'info_player_deathmatch'}]
test('CS generic team mapping is conditional; actual explicit team classes remain meaningful',()=>{
  assert.equal(isCounterStrikeBsp('crossfire.bsp',generic),false)
  assert.equal(isCounterStrikeBsp('c1a0.bsp',generic),false)
  assert.equal(isCounterStrikeBsp('workshop_yard.bsp',generic),false)
  assert.equal(isCounterStrikeBsp('maps/DE_train.BSP',generic),true)
  assert.equal(isCounterStrikeBsp('as_oilrig.bsp',generic),true)
  assert.equal(isCounterStrikeBsp('custom.bsp',[...generic,{classname:'info_map_parameters'}]),true)
  assert.equal(isCounterStrikeBsp('custom.bsp',[...generic,{classname:'game_player_equip',weapon_crowbar:'1'}]),false)
  assert.equal(isCounterStrikeBsp('custom.bsp',[...generic,{classname:'game_player_equip',fields:[['weapon_knife','1']]}]),true)
  assert.equal(isCounterStrikeBsp('custom.bsp',[{classname:'worldspawn',wad:'C:\\Games\\cstrike\\halflife.wad'}]),true)
  assert.equal(bspSpawnTeam('info_player_start'), 'neutral')
  assert.equal(bspSpawnTeam('info_player_deathmatch'), 'neutral')
  assert.equal(bspSpawnTeam('info_player_start',true), 'ct')
  assert.equal(bspSpawnTeam('info_player_deathmatch',true), 't')
  assert.equal(bspSpawnTeam('info_player_counterterrorist'), 'ct')
  assert.equal(bspSpawnTeam('info_player_terrorist'), 't')
  assert.equal(bspSpawnTeam('info_player_start2',true), 'neutral')
})
test('symbols distinguish team without relying on color and share the same 3D origin',()=>{
  const sizes=[bspSpawnSymbol('ct',4),bspSpawnSymbol('t',4),bspSpawnSymbol('neutral',4)]
  assert.deepEqual(sizes[0][0],[-4,-4])
  assert.deepEqual(sizes[1][0],[0,-5.4])
  assert.deepEqual(sizes[2],[])
  const square=bspSpawnTeamLines([100,110,120],'ct',4)
  const diamond=bspSpawnTeamLines([100,110,120],'t',4)
  assert.equal(square.length,24)
  assert.deepEqual(square.slice(0,6),[96,106,120,104,106,120])
  assert.equal(diamond.length,24)
  assert.ok(diamond.filter((_,i)=>i%3===2).every(v=>v===120))
})
const stock=process.env.STUDIO_STOCK_BSP_DIR
test('real stock Train agrees between both parsers on CT/T identities',{skip:!stock},async()=>{
  const bytes=readFileSync(join(stock,'de_train.bsp'))
  const {parseStudioBsp}=await import('../src/lib/goldsrc-assets/studio-bsp.mjs')
  const {parseBsp}=await import('../src/vendor/cs-viewer/bsp/parser.ts')
  const inspector=parseStudioBsp(bytes).spawnEntities.map(e=>bspSpawnTeam(e.classname,true)).sort()
  const render=parseBsp(bytes).entities.map(e=>bspSpawnTeam(e.classname,true)).filter(s=>s!=='neutral').sort()
  assert.deepEqual(inspector,render)
  assert.ok(inspector.includes('ct')&&inspector.includes('t'))
})
