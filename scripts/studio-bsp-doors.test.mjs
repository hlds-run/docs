import test from 'node:test'
import assert from 'node:assert/strict'
import {existsSync,readFileSync} from 'node:fs'
import {join} from 'node:path'
import {createStudioBspDoors, inverseStudioDoorPoint} from '../src/lib/goldsrc-assets/studio-bsp-doors.mjs'
import {parseBspWalkCollision} from '../src/lib/goldsrc-assets/studio-bsp-walk.mjs'

const dt=.05
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,String(a)+' != '+b)
function bsp(bounds){
  const bytes=new Uint8Array(124+bounds.length*64)
  const v=new DataView(bytes.buffer)
  v.setInt32(0,30,true)
  v.setInt32(116,124,true)
  v.setInt32(120,bounds.length*64,true)
  bounds.forEach((box,i)=>box.forEach((n,j)=>v.setFloat32(124+64*i+4*j,n,true)))
  return bytes
}

test('open-start vertical door honors authored lip/speed/wait and passable flag',()=>{
  const bytes=bsp([[-128,-128,0,128,128,100],[0,0,0,10,40,52],[0,0,0,10,40,52]])
  const doors=createStudioBspDoors(bytes,[
    {classname:'func_door',model:'*1',angle:'-1',lip:'10',wait:'.25',speed:'40',spawnflags:'1'},
    {classname:'func_door',model:'*2',angle:'-2',speed:'100',spawnflags:'8'}])
  const player=[-20,20,20]
  assert.equal(doors.models.get(2).solid,false)
  assert.deepEqual(doors.pose(1).position,[0,0,40])
  doors.advance(dt,player,false,[1])
  near(doors.pose(1).position[2],38)
  for(let i=0;i<19;i++)doors.advance(dt,player,false,[])
  assert.equal(doors.models.get(1).state,'open')
  for(let i=0;i<25;i++)doors.advance(dt,player,false,[])
  near(doors.pose(1).position[2],40)
  assert.equal(doors.models.get(1).state,'closed')
})

test('use-only rotating door blocks through-wall use and follows authored backward axis',()=>{
  const bytes=bsp([[-128,-128,0,128,128,100],[0,0,0,10,40,52]])
  const doors=createStudioBspDoors(bytes,[{classname:'func_door_rotating',model:'*1',spawnflags:String(256|128|2|32),
    speed:'90',distance:'90',origin:'10 10 5'}])
  const player=[-15,30,30],forward=[1,0,0]
  doors.advance(dt,player,false,[1])
  assert.equal(doors.models.get(1).state,'closed')
  assert.equal(doors.use(player,player,forward,()=>false),false)
  assert.equal(doors.use(player,player,forward),true)
  for(let i=0;i<20;i++)doors.advance(dt,player,false,[])
  assert.equal(doors.models.get(1).state,'open')
  const pose=doors.pose(1)
  const local=inverseStudioDoorPoint(pose,[10,10,15])
  near(local[0],10);near(local[1],0);near(local[2],0)
  assert.equal(doors.active(),false)
})

test('touch doors ignore E, linked doors need their target, and use-only honors a targetname',()=>{
  const bytes=bsp([[-128,-128,0,128,128,100],...[0,1,2,3].map(()=>[0,0,0,10,40,52])])
  const player=[-20,20,20],forward=[1,0,0]
  const touch={classname:'func_door',model:'*1',movesnd:'9'}
  const linked={classname:'func_door',model:'*2',targetname:'linked'}
  const button={classname:'func_button',model:'*3',target:'linked'}
  const only={classname:'func_door',model:'*4',targetname:'also_linked',spawnflags:'256'}
  const doors=createStudioBspDoors(bytes,[touch,linked])
  assert.equal(doors.hasUseTargets,false)
  assert.equal(doors.use(player,player,forward),false)
  assert.deepEqual(doors.takeSoundEvents(),[])
  doors.advance(dt,player,false,[1,2])
  assert.equal(doors.models.get(1).state,'opening')
  assert.equal(doors.models.get(2).state,'closed')
  assert.deepEqual(doors.takeSoundEvents(),[{index:1,phase:'move',path:'sound/doors/doormove9.wav'}])
  const withButton=createStudioBspDoors(bytes,[touch,linked,button])
  assert.equal(withButton.hasUseTargets,true)
  assert.equal(withButton.use(player,player,forward),true)
  assert.equal(withButton.models.get(2).state,'opening')
  assert.equal(withButton.models.get(1).state,'closed')
  const withOnly=createStudioBspDoors(bytes,[only])
  withOnly.advance(dt,player,false,[4])
  assert.equal(withOnly.models.get(4).state,'closed')
  assert.equal(withOnly.hasUseTargets,true)
  assert.equal(withOnly.use(player,player,forward),true)
  assert.equal(withOnly.models.get(4).state,'opening')
})

const stockDir=process.env.STUDIO_STOCK_BSP_DIR
test('stock Assault: E does not operate any of the three unnamed touch doors',{skip:!stockDir||!existsSync(join(stockDir,'cs_assault.bsp'))},()=>{
  const bytes=readFileSync(join(stockDir,'cs_assault.bsp'))
  const offset=bytes.readInt32LE(4),size=bytes.readInt32LE(8)
  const entities=[...bytes.subarray(offset,offset+size).toString().matchAll(/\{([^{}]*)\}/g)].map(([,entry])=>
    Object.fromEntries([...entry.matchAll(/"([^"]+)"\s+"([^"]*)"/g)].map(([,key,value])=>[key,value])))
  const doors=createStudioBspDoors(bytes,entities)
  assert.deepEqual([...doors.models.keys()],[11,71,72])
  assert.equal(doors.hasUseTargets,false)
  const collision=parseBspWalkCollision(bytes,entities,doors)
  const start=[650,2208,56],end=[700,2208,56]
  assert.equal(doors.use(start,start,[1,0,0]),false)
  assert.deepEqual(doors.takeSoundEvents(),[])
  const hit=collision.trace(start,end)
  assert.ok(hit.fraction>0&&hit.fraction<1)
  assert.deepEqual(collision.touchDoors(hit.point,false),[11])
  doors.advance(dt,hit.point,false,[11],collision.doorBlocked,collision.triggerTouch)
  assert.equal(doors.models.get(11).state,'opening')
  assert.deepEqual(doors.takeSoundEvents(),[{index:11,phase:'move',path:'sound/doors/doormove9.wav'}])
  for (const [id,y] of [[71,2528],[72,2592]]) {
    const d=doors.models.get(id)
    assert.equal(d.flags,0); assert.equal(d.target,'')
    const start=[-725,y,384], hit=collision.trace(start,[-696,y,384])
    near(hit.point[0],-716.03125)
    const touches=collision.touchDoors(hit.point,false)
    assert.deepEqual(touches,[id])
    assert.equal(doors.use(start,start,[1,0,0]),false)
    doors.advance(dt,hit.point,false,touches,collision.doorBlocked,collision.triggerTouch)
    assert.equal(d.state,'opening')
    assert.deepEqual(doors.takeSoundEvents(),[{index:id,phase:'move',path:'sound/doors/doormove2.wav'}])
  }
})

test('stock Nuke: linked sliding doors, swung hinge and breakable window render and collide correctly',{skip:!stockDir||!existsSync(join(stockDir,'de_nuke.bsp'))},async()=>{
  const {parseBsp}=await import('../src/vendor/cs-viewer/bsp/parser.ts')
  const {buildMapScene}=await import('../src/vendor/cs-viewer/bsp/scene.ts')
  const THREE=await import('three')
  const bytes=readFileSync(join(stockDir,'de_nuke.bsp'))
  const map=parseBsp(bytes), doors=createStudioBspDoors(bytes,map.entities)
  const collision=parseBspWalkCollision(bytes,map.entities,doors)
  assert.equal(doors.models.size,17);assert.equal(doors.triggers.length,4)
  assert.ok([...doors.models.values()].every(d=>d.solid))
  // Geometry proof needs no WAD data: keep the original faces and UVs, fill
  // only missing palette images with a 1px placeholder.
  for(const texture of map.textures) if(!texture.pixels){
    texture.pixels=new Uint8Array([128,128,128,255]);texture.width=texture.height=1
  }
  const scene=buildMapScene(map,{movingBrushes:new Set(doors.models.keys())})
  const face=id=>scene.root.children.find(child=>child.userData.bspMovingBrush===id)
  const slideMesh=face(41), swingMesh=face(60)
  assert.ok(slideMesh&&swingMesh)
  const slideClosed=slideMesh.position.clone()
  const swingClosed=new THREE.Vector3().fromBufferAttribute(swingMesh.geometry.getAttribute('position'),0).applyMatrix4(swingMesh.matrixWorld)
  const pump=(steps,p,contact=false)=>{
    for(let i=0;i<steps;i++){
      const changed=doors.advance(dt,p,false,contact?collision.touchDoors(p,false):[],collision.doorBlocked,collision.triggerTouch)
      if(changed)for(const [id,d] of doors.models)scene.setMovingBrushPose(id,d.pose.position,d.pose.matrix)
    }
  }
  try{
    const approach=[210,-980,-700],goal=[275,-980,-700],away=[196,-980,-700]
    assert.equal(collision.triggerTouch(40,approach,false),true)
    assert.equal(collision.triggerTouch(40,away,false),false)
    near(collision.trace(approach,goal).point[0],219.96875)
    for(const id of [41,42,43,44])assert.equal(doors.models.get(id).state,'closed')
    pump(30,approach)
    for(const id of [41,42,43,44])assert.equal(doors.models.get(id).state,'open')
    assert.equal(doors.models.get(67).state,'closed','unrelated door group must not move')
    near(slideMesh.position.z-slideClosed.z,62)
    assert.equal(collision.trace(approach,goal).fraction,1)
    pump(170,away)
    assert.equal(doors.models.get(41).state,'open')
    pump(90,away)
    near(collision.trace(approach,goal).point[0],219.96875)
    near(slideMesh.position.z-slideClosed.z,0)

    const rotaryApproach=[275,-1272,-362],rotaryGoal=[345,-1272,-362],contact=[287.96875,-1272,-362]
    near(collision.trace(rotaryApproach,rotaryGoal).point[0],287.96875)
    assert.deepEqual(collision.touchDoors(contact,false),[60])
    // Use the contact sample to trigger, then step back outside the swing.
    pump(1,contact,true)
    pump(24,rotaryApproach)
    assert.equal(doors.models.get(60).state,'open')
    near(doors.pose(60).matrix[0],0)
    assert.equal(collision.trace(rotaryApproach,rotaryGoal).fraction,1)
    const swingOpen=new THREE.Vector3().fromBufferAttribute(swingMesh.geometry.getAttribute('position'),0).applyMatrix4(swingMesh.matrixWorld)
    const hinge=new THREE.Vector3(306,-368,1310), initial=swingClosed.clone().sub(hinge), next=swingOpen.sub(hinge)
    near(next.x,initial.z*-1);near(next.z,initial.x);near(next.y,initial.y)
    pump(100,rotaryApproach)
    assert.equal(doors.models.get(60).state,'open','stock toggle does not auto-return')
    const rotaryUse=[334,-1360,-362]
    assert.equal(doors.use(rotaryUse,rotaryUse,[0,1,0]),false)
    assert.equal(doors.models.get(60).state,'open')
    doors.advance(dt,rotaryUse,false,[60],collision.doorBlocked,collision.triggerTouch)
    assert.equal(doors.models.get(60).state,'closing')
    pump(24,rotaryUse)
    assert.equal(doors.models.get(60).state,'closed')
    near(collision.trace(rotaryApproach,rotaryGoal).point[0],287.96875)

    const glass=[1054,-596,-572],far=[1106,-596,-572]
    const pane=map.entities.find(e=>e.model==='*27')
    assert.equal(pane.classname,'func_breakable');assert.equal(pane.rendermode,'2')
    near(collision.trace(glass,far).point[0],1059.96875)
    assert.equal(parseBspWalkCollision(bytes,map.entities.filter(e=>e!==pane),doors).trace(glass,far).fraction,1)
  }finally{scene.dispose()}
})
