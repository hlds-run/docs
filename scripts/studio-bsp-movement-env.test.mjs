import test from 'node:test'
import assert from 'node:assert/strict'
import {createBspMovementEnvironment} from '../src/lib/goldsrc-assets/studio-bsp-movement-env.mjs'

const c=Math.SQRT1_2
function fixture({offset='40 20 0', classname='func_ladder', skin='', cycle=false, clipCycle=false, referenceNegative=false}={}) {
  const sums=[], planes=[], point=[], clips=[]
  function lump(id,count,stride,write) { sums.push({id,count,stride,write}) }
  function plane(n,d,type) { return planes.push([n,d,type])-1 }
  const empty=-1, solid=-2, current=-3, slime=-4 // render child indices encode leaf IDs
  point.push([plane([0,0,1],0,2),empty,cycle?0:1])
  point.push([plane([0,1,0],0,1),current,slime])
  const negative=plane([-1,0,0],4,0)
  if(referenceNegative) point[0][0]=negative
  // Diagonal slab (+/- diagonal across X and Y), origin-relative.
  function slab(rows,air,inside,wide,low,high) {
    const start=rows.length
    rows.push([plane([c,c,0],wide,3),air,start+1])
    rows.push([plane([c,c,0],-wide,3),start+2,air])
    rows.push([plane([0,0,1],high,2),air,start+3])
    rows.push([plane([0,0,1],low,2),inside,air])
    return start
  }
  const ladder=slab(point,empty,solid,3,0,64)
  const stand=slab(clips,-1,-2,25,-36,100)
  const duck=slab(clips,-1,-2,25,-18,82)
  if(clipCycle) clips[stand][1]=stand
  const ent=new TextEncoder().encode('{"classname" "worldspawn"}\n{"classname" "'+classname+'" "skin" "'+skin+'" "model" "*1" "origin" "'+offset+'"}\n\0')
  lump(0,ent.length,1,(v,p,j)=>v.setUint8(p,ent[j]))
  lump(1,planes.length,20,(v,p,j)=>{
    const [normal,d,type]=planes[j]
    normal.forEach((value,k)=>v.setFloat32(p+4*k,value,true))
    v.setFloat32(p+12,d,true);v.setInt32(p+16,type,true)
  })
  lump(5,point.length,24,(v,p,j)=>{
    v.setInt32(p,point[j][0],true);v.setInt16(p+4,point[j][1],true);v.setInt16(p+6,point[j][2],true)
  })
  lump(9,clips.length,8,(v,p,j)=>{
    v.setInt32(p,clips[j][0],true);v.setInt16(p+4,clips[j][1],true);v.setInt16(p+6,clips[j][2],true)
  })
  const raw=[-1,-2,-9,-4]
  lump(10,raw.length,28,(v,p,j)=>v.setInt32(p,raw[j],true))
  lump(14,2,64,(v,p,j)=>{
    const bounds=j?[-32,-32,0,32,32,64]:[-900,-900,-900,900,900,900]
    bounds.forEach((n,k)=>v.setFloat32(p+4*k,n,true))
    v.setInt32(p+36,j?ladder:0,true)
    v.setInt32(p+40,stand,true)
    v.setInt32(p+48,duck,true)
  })
  const result=new Uint8Array(sums.reduce((size,l)=>size+l.count*l.stride,124))
  const v=new DataView(result.buffer)
  v.setInt32(0,30,true)
  let start=124
  for(const {id,count,stride,write} of sums) {
    v.setInt32(4+id*8,start,true);v.setInt32(8+id*8,count*stride,true)
    for(let j=0;j<count;j++) write(v,start+j*stride,j)
    start+=count*stride
  }
  return result
}
test('world hull 0 resolves real BSP leaf contents and water probes at feet, middle and eye',()=>{
  const e=createBspMovementEnvironment(fixture())
  assert.equal(e.pointContents([0,1,1]),-1)
  assert.equal(e.pointContents([0,1,-1]),-9)
  assert.equal(e.pointContents([0,-1,-1]),-4)
  assert.equal(e.sampleWater([0,1,40]),null)
  assert.equal(e.sampleWater([0,1,22],true),null)
  assert.deepEqual(e.sampleWater([0,1,22]),{level:1,type:'water',contents:-3,rawContents:-9,current:[50,0,0]})
  assert.deepEqual(e.sampleWater([0,1,-15],false,28),{level:2,type:'water',contents:-3,rawContents:-9,current:[100,0,0]})
  assert.equal(e.sampleWater([0,-1,-15],true,12)?.level,3)
  assert.equal(e.sampleWater([0,-1,-15],true,12)?.type,'slime')
})
test('ladder honors entity translation, selects stand/duck hull and derives actual diagonal face',()=>{
  const e=createBspMovementEnvironment(fixture())
  assert.equal(e.ladderCount,1)
  const result=e.ladderAt([48,28,30])
  assert.equal(result?.entityIndex,1)
  assert.equal(result?.modelIndex,1)
  assert.ok(Math.abs(result.normal[0]-c)<1e-6&&Math.abs(result.normal[1]-c)<1e-6&&result.normal[2]===0)
  assert.ok(e.ladderAt([48,28,90]),'standing player intersects the expanded upper limit')
  assert.equal(e.ladderAt([48,28,90],true),null,'duck hull does not overlap')
  assert.equal(e.ladderAt([0,0,30]),null,'no virtual ladder without the entity origin')
  assert.equal(e.ladderAt([40,20,30]),null,'exact hull start inside has no entry plane')
  assert.equal(e.ladderAt([70,50,30]),null,'AABB alone is not contact')
})
test('invalid input, cyclic data, and invalid entity origin fail boundedly',()=>{
  const e=createBspMovementEnvironment(fixture({offset:'invalid'}))
  assert.equal(e.skippedLadders,1)
  assert.equal(e.pointContents([NaN,0,0]),null)
  assert.equal(e.sampleWater([Infinity,0,0]),null)
  assert.equal(e.ladderAt([0,0,NaN]),null)
  assert.throws(()=>createBspMovementEnvironment(fixture({cycle:true})),/cyclic/)
  assert.throws(()=>createBspMovementEnvironment(fixture({clipCycle:true})),/cyclic/)
})

test('unused negative axial plane pairs are accepted; hull nodes require the SDK positive axis convention',()=>{
  assert.equal(createBspMovementEnvironment(fixture()).pointContents([0,0,1]),-1)
  assert.throws(()=>createBspMovementEnvironment(fixture({referenceNegative:true})),/negative axial hull plane/)
})

test('authored liquid brush uses its contents key and exact translated geometry',()=>{
  const e=createBspMovementEnvironment(fixture({classname:'func_water',skin:'-3'}))
  assert.equal(e.pointContents([40,20,20]),-3)
  assert.equal(e.pointContents([40,20,65]),-1)
  assert.equal(e.pointContents([50,30,20]),-1,'outside the diagonal hull but within the model bounds')
  assert.equal(e.pointContents([0,0,20]),-1,'entity translation is applied')
  assert.equal(e.sampleWater([40,20,20],true,12)?.level,3)
  assert.equal(e.sampleWater([40,20,56],true,12)?.level,2)
  assert.equal(e.sampleWater([40,20,70],true,12)?.level,1)
  assert.equal(e.tracePoint([40,20,16],[40,20,96]).fraction,1,'liquid does not obstruct point traces')
  assert.equal(createBspMovementEnvironment(fixture({classname:'func_illusionary',skin:'-4'})).pointContents([40,20,20]),-4)
  assert.equal(createBspMovementEnvironment(fixture({classname:'func_illusionary'})).pointContents([40,20,20]),-1)
  const overlap=createBspMovementEnvironment(fixture({classname:'func_illusionary',skin:'-4',offset:'40 20 -30'}))
  assert.deepEqual(overlap.sampleWater([40,20,-10],true,12),{level:3,type:'slime',contents:-4,rawContents:-4,current:[150,0,0]})
})
