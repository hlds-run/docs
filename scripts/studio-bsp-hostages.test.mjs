import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {buildWalkHostage, collectWalkHostages, traceWalkHostage, walkHostageContains} from '../src/lib/goldsrc-assets/studio-bsp-hostages.mjs'
import {parseBspWalkCollision} from '../src/lib/goldsrc-assets/studio-bsp-walk.mjs'

test('only initial hostage classes receive a collision box; visual and map markers do not',()=>{
  const rows=[
    {classname:'hostage_entity',origin:'100 200 300'},
    {classname:'monster_scientist',origin:'130 200 320'},
    {classname:'cycler_sprite',model:'models/chick.mdl',origin:'110 200 300'},
    {classname:'env_sprite',origin:'128 200 300'},
    {classname:'hostage_entity',origin:'NaN 200 300'},
    {classname:'info_hostage_rescue',origin:'200 300 400'},
  ]
  assert.deepEqual(collectWalkHostages(rows,false),[[100,200,300]])
  assert.deepEqual(collectWalkHostages(rows,true),[[100,200,300],[130,200,320]])
})

test('fixed slidebox + GoldSrc standing/crouched hulls support robust clipping and clearance',()=>{
  const {stand,duck}=buildWalkHostage([100,200,30])
  assert.deepEqual(stand,{min:[74,174,-6],max:[126,226,128]})
  assert.deepEqual(duck,{min:[74,174,12],max:[126,226,110]})
  const blocked=traceWalkHostage(stand,[50,200,64],[150,200,64])
  assert.equal(blocked.point[0],73.96875)
  assert.deepEqual(blocked.normal,[-1,0,0])
  assert.equal(walkHostageContains(stand,blocked.point),false)
  assert.equal(traceWalkHostage(stand,[50,173,64],[150,173,64]),null)
  assert.equal(traceWalkHostage(stand,[50,200,111],[150,200,111]).stuck,false)
  assert.equal(traceWalkHostage(duck,[50,200,111],[150,200,111]),null)
  assert.equal(traceWalkHostage(duck,[100,200,70],[150,200,70]).stuck,true)
  const hit=traceWalkHostage(stand,[100,200,166],[100,200,80])
  assert.equal(hit.point[2],128.03125)
  assert.deepEqual(hit.normal,[0,0,1])
})

const stockDir=process.env.STUDIO_STOCK_BSP_DIR
test('real Assault and Italy use matching actor positions and do not invent chicken collision',{skip:!stockDir},async()=>{
  const {parseBsp}=await import('../src/vendor/cs-viewer/bsp/parser.ts')
  const rows=[
    ['cs_assault',[-1056,2592,336],336,[-1056,2550,372.1],[-1056,2634,372.1],1,2565.96875],
    ['cs_italy',[960,2352,32],.03125,[918,2352,36.13125],[1002,2352,36.13125],0,933.96875]
  ]
  for(const [name,origin,feet,start,end,axis,limit] of rows){
    const bytes=readFileSync(join(stockDir,name+'.bsp')),{entities}=parseBsp(bytes)
    const collision=parseBspWalkCollision(bytes,entities,null,null,true)
    const withoutActors=parseBspWalkCollision(bytes,entities.filter(e=>e.classname!=='hostage_entity'))
    assert.equal(collectWalkHostages(entities,true).length,4)
    assert.equal(collision.hostageRestHeight(origin),feet)
    const hit=collision.trace(start,end)
    assert.equal(hit.stuck,false)
    assert.equal(hit.point[axis],limit)
    assert.ok(withoutActors.trace(start,end).fraction>hit.fraction+.4)
    if(name==='cs_italy')for(const e of entities.filter(e=>e.model==='models/chick.mdl')){
      const p=e.origin.split(' ').map(Number)
      assert.equal(collision.hostageRestHeight(p),null)
      const [x,y,z]=p
      assert.deepEqual(collision.trace([x-40,y,z],[x+40,y,z]),withoutActors.trace([x-40,y,z],[x+40,y,z]))
    }
  }
})
