import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createStudioBspTravel} from '../src/lib/goldsrc-assets/studio-bsp-travel.mjs'
import {createBspWalker,parseBspWalkCollision} from '../src/lib/goldsrc-assets/studio-bsp-walk.mjs'

const destination=(name,origin,angles='0 0 0')=>({classname:'info_target',targetname:name,origin,angles})
const tele=(model,target,spawnflags='0')=>({classname:'trigger_teleport',model:'*'+model,target,spawnflags})
const push=(model,speed,angles,spawnflags='0')=>({classname:'trigger_push',model:'*'+model,speed,angles,spawnflags})
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,String(a)+' != '+b)

test('teleport uses authored foot origin, view angles and optional velocity/landmark flags; blocked cycles rearm only on exit',()=>{
  const a=destination('North','100 200 300','15 90 0'), b=destination('South','0 0 0'), lm=destination('anchor','1000 0 10')
  const t=createStudioBspTravel([a,b,lm,tele(1,'nOrTh'),tele(2,'South'),{...tele(3,'North','1792'),landmark:'anchor'}, {...tele(4,'North'),master:'gate'}])
  const collision={
    triggerTouch:(id,p)=>p[0]===0&&id===1||p[0]===100&&id===2||p[0]===1005&&id===3||p[0]===200&&id===4,
    isSolid:()=>false
  }
  assert.equal(t.volumeModels.size,3)
  assert.deepEqual(t.sample(8,[0,0,37],false,collision).teleport,{origin:[100,200,337],angles:[15,90,0],keep:false,redirect:null})
  assert.equal(t.sample(8,[100,200,337],false,collision).teleport,null,'newly contacted destination must not immediately teleport back')
  t.sample(8,[300,300,300],false,collision)
  assert.deepEqual(t.sample(8,[100,200,337],true,collision).teleport.origin,[0,0,19])
  t.sample(8,[300,300,300],false,collision)
  const landmark=t.sample(8,[1005,17,25],false,collision).teleport
  assert.deepEqual(landmark,{origin:[105,217,315],angles:null,keep:true,redirect:Math.PI/2})
  t.resituate()
  assert.equal(t.sample(8,[0,0,37],false,{...collision,isSolid:()=>true}).teleport,null)
})

test('push fields add directions and one-shot impulses while start-off and unrelated entities remain inert',()=>{
  const t=createStudioBspTravel([push(1,'500','-90 0 0'),push(2,'120','0 90 0'),push(3,'400','0 180 0','1'),push(4,'200','0 0 0','2')])
  const collision={triggerTouch:()=>true}
  const a=t.sample(8,[0,0,0],false,collision)
  assert.deepEqual(a.base,[0,120,500]);assert.deepEqual(a.kick,[-400,0,0])
  assert.deepEqual(t.sample(8,[0,0,0],false,collision).kick,[0,0,0])
  assert.equal(t.volumeModels.size,3)
})

test('pressure-only preview waits, hides once and leaves ordinary glass and unbreakable glass alone',()=>{
  const breakable=(i,flags,material)=>({classname:'func_breakable',model:'*'+i,spawnflags:String(flags),material:String(material)})
  const t=createStudioBspTravel([breakable(1,6,8),breakable(2,0,0),breakable(3,5,0),breakable(4,4,7)])
  assert.deepEqual([...t.pressure.keys()],[1])
  const c={pressureContact:()=>true}
  t.sample(8,[0,0,0],false,c)
  assert.equal(t.active,true)
  for(let i=0;i<12;i++)t.sample(8,[0,0,0],false,c)
  assert.equal(t.pressure.get(1).broken,false)
  t.sample(8,[0,0,0],false,c)
  assert.equal(t.pressure.get(1).broken,true)
  assert.deepEqual(t.takeHidden(),[1])
  t.sample(8,[0,0,0],false,c)
  assert.deepEqual(t.takeHidden(),[])
})

const localPigeon=process.env.STUDIO_PIGEON_BSP
test('local Pigeon: both initial spawns escape via the authored floor and teleport; trigger push displaces a swimming player',{skip:!localPigeon},async()=>{
  const {parseBsp}=await import('../src/vendor/cs-viewer/bsp/parser.ts')
  const {createBspMovementEnvironment}=await import('../src/lib/goldsrc-assets/studio-bsp-movement-env.mjs')
  const bytes=readFileSync(localPigeon),{entities}=parseBsp(bytes)
  const setup=()=>{
    const travel=createStudioBspTravel(entities)
    const collision=Object.assign(parseBspWalkCollision(bytes,entities,null,travel),createBspMovementEnvironment(bytes))
    return {travel,collision}
  }
  for(const [spawn,expected] of [[[1664,-544,1312],[3328,1536]],[[1664,-672,1312],[568,80]]]){
    const {travel,collision}=setup()
    const floor=collision.spawnPoint(spawn)
    const w=createBspWalker(collision,floor)
    near(floor[2],1308.03125)
    assert.equal(collision.pressureContact(111,floor,false),true)
    let arrived=false
    for(let i=0;i<70;i++){
      w.step({},8)
      if(w.origin[0]===expected[0]&&w.origin[1]===expected[1]){arrived=true;break}
    }
    assert.equal(arrived,true)
    assert.deepEqual(travel.takeHidden(),[111])
    assert.deepEqual(w.takeTeleportView(),[0,0,0])
  }
  const {collision}=setup()
  const origin=[804,1828,568]
  assert.equal(collision.triggerTouch(86,origin,false),true)
  assert.equal(collision.sampleWater(origin).level,2)
  const w=createBspWalker(collision,origin)
  for(let i=0;i<8;i++)w.step({},8)
  assert.ok(w.origin[0]-origin[0]>80,'push applies to the actual swim path')
  const unpowered=Object.assign(parseBspWalkCollision(bytes,entities),createBspMovementEnvironment(bytes))
  const baseline=createBspWalker(unpowered,origin)
  for(let i=0;i<8;i++)baseline.step({},8)
  near(baseline.origin[0],origin[0])
})

const localHp2=process.env.STUDIO_HP2_BSP
test('local 35hp_2: both high spawns fall through their authored teleport before the shaft floor',{skip:!localHp2},async()=>{
  const {parseBsp}=await import('../src/vendor/cs-viewer/bsp/parser.ts')
  const bytes=readFileSync(localHp2),{entities}=parseBsp(bytes)
  for(const [spawn,expected] of [[[1984,-240,544],[2168,-1912]],[[-175,-2081,544],[-57,-1894]]]){
    const travel=createStudioBspTravel(entities)
    const collision=parseBspWalkCollision(bytes,entities,null,travel)
    assert.equal(travel.volumeModels.size,24)
    assert.deepEqual(collision.spawnPoint(spawn),spawn,'air spawn stays at authored height')
    const w=createBspWalker(collision,spawn)
    for(let i=0;i<155;i++)w.step({},8)
    assert.deepEqual(w.origin.slice(0,2),expected)
    near(w.origin[2],-715.96875)
  }
})
