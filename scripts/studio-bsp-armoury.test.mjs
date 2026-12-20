import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {join} from 'node:path'
import {BSP_ARMOURY_MODELS,bspArmouryPickup,previewArmouryFloor} from '../src/lib/goldsrc-assets/studio-bsp-armoury.mjs'
import {collectBspStaticActors,createBspStaticActorLayer} from '../src/lib/goldsrc-assets/bsp-static-actors.ts'

const row=(index,item,count='1')=>({index,classname:'armoury_entity',origin:[32,64,96],
  fields:[...(item==null?[]:[['item',item]]),['count',count],['angles','10 270 20']]})
const table=[
  'mp5','tmp','p90','mac10','ak47','sg552','m4a1','aug','scout','g3sg1','awp','m3','xm1014','m249',
  'flashbang','hegrenade','kevlar','assault','smokegrenade','shield','famas','sg550','galil','ump45',
  'glock18','usp','elite','fiveseven','p228','deagle',
].map(name=>'models/w_'+name+'.mdl')
test('native item IDs include equipment and quantities, with no arbitrary model paths',()=>{
  assert.equal(BSP_ARMOURY_MODELS.size,30)
  assert.deepEqual([...BSP_ARMOURY_MODELS],table)
  for(const [id,path] of table.entries()){
    const item=bspArmouryPickup(row(id,String(id),'3'))
    assert.equal(item.model,path)
    assert.equal(item.count,3)
  }
  for(const invalid of ['-1','30','3x','Infinity','https://example.test/other.mdl'])
    assert.equal(bspArmouryPickup(row(0,invalid)),null)
  assert.equal(bspArmouryPickup(row(0,null,'0')).id,0)
  assert.equal(bspArmouryPickup(row(0,null,'-3')).count,1)
  assert.equal(bspArmouryPickup(row(0,'16')).label,'Kevlar')
  const rows=collectBspStaticActors([row(0,'4'),row(1,'16'),row(2,'19'),row(3,'30'),{
    ...row(4,'0'),fields:[['item','0'],['model','models/forged.mdl'],['angle','123']]
  }])
  assert.deepEqual(rows.map(e=>e.model),['models/w_ak47.mdl','models/w_kevlar.mdl','models/w_shield.mdl','models/w_mp5.mdl'])
  assert.deepEqual(rows.map(e=>e.angles),[[10,270,20],[10,270,20],[10,270,20],[0,123,0]])
  assert.ok(rows.every(e=>e.rate===0&&e.sequence===0))
})
test('pickup preview settles down onto the first world floor at its exact authored X/Y',()=>{
  const floor=previewArmouryFloor([32,64,96],(start,end)=>{
    assert.deepEqual(start,[32,64,96]);assert.deepEqual(end,[32,64,-160])
    return {fraction:.25,normal:[0,0,1]}
  })
  assert.equal(floor,32.03125)
  assert.equal(previewArmouryFloor([1,2,3],()=>({fraction:1,normal:[0,0,1]})),null)
  assert.equal(previewArmouryFloor([1,2,3],()=>({fraction:0,normal:[0,0,1],stuck:true})),null)
  assert.equal(previewArmouryFloor([1,2,3],()=>({fraction:.25,normal:[1,0,0]})),null)
})
test('nearby actor budgets stay independent and unavailable models keep their marker IDs',async()=>{
  const rows=[...Array.from({length:270},(_,i)=>row(i,'4')),{index:999,classname:'hostage_entity',origin:[0,0,0],fields:[]}]
  const models=collectBspStaticActors(rows)
  assert.equal(models.length,257)
  assert.equal(models[0].index,999)
  const ids=[]
  const layer=createBspStaticActorLayer(value=>ids.push(value))
  try{
    await layer.setRows(models.slice(0,2),async()=>null)
    assert.equal(layer.group.children.length,0)
    assert.deepEqual(ids.at(-1),[])
  }finally{layer.dispose()}
})
const pack=process.env.STUDIO_ARMOURY_STOCK_DIR
test('real approved world MDLs load, settle and preserve authored pose without animating or duplicating', {skip:!pack},async()=>{
  const instances=[]
  const layer=createBspStaticActorLayer(value=>instances.push(value))
  const rows=collectBspStaticActors([row(0,'4','5'),row(1,'16','2'),row(2,'19')])
  try{
    await layer.setRows(rows,path=>readFile(join(pack,path)),{
      tracePoint:()=>({fraction:.25,normal:[0,0,1]}),
    })
    assert.deepEqual(instances.at(-1),[0,1,2])
    for(const node of layer.group.children){
      assert.deepEqual(node.position.toArray(),[32,32.03125,-64])
      assert.notDeepEqual(node.quaternion.toArray(),[0,0,0,1])
      assert.equal(node.userData.bspActorBlueprint.animation,undefined)
      assert.ok(node.userData.bspActorBlueprint.vertices>10)
    }
  }finally{layer.dispose()}
})
