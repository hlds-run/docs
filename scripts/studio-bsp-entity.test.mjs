import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {bspBombZoneOutlines,bspLegacyBombSiteCircles,locateBspEntity} from '../src/lib/goldsrc-assets/studio-bsp-entity.mjs'

const brush={classname:'func_door',origin:null,fields:[['model','*1']]}
const mesh={
  models:[{}, {firstFace:0,faceCount:1}],
  vertices:new Float32Array([10,20,30, 30,20,30, 10,40,50]),
  edges:new Uint16Array([0,1,1,2,2,0]),
  surfEdges:new Int32Array([0,-1,2]),
  faces:[{firstEdge:0,edgeCount:3}]
}
test('point uses row data, never coerces absent or malformed coordinates to origin',()=>{
  const selected={classname:'light',origin:[1,2,3],fields:[]}
  assert.deepEqual(locateBspEntity(mesh,null,selected),{kind:'point',center:[1,2,3]})
  assert.equal(locateBspEntity(mesh,null,{...selected,origin:null}),null)
  assert.equal(locateBspEntity(mesh,null,{...selected,fields:[['origin','0 0 bad']]}),null)
  assert.equal(locateBspEntity(mesh,null,{...selected,classname:'worldspawn'}),null)
})
test('originless brush resolves center from its own geometry',()=>{
  const result=locateBspEntity(mesh,null,brush)
  assert.equal(result.kind,'brush')
  assert.deepEqual(result.min,[10,20,30])
  assert.deepEqual(result.max,[30,40,50])
  assert.deepEqual(result.center,[20,30,40])
  assert.equal(result.outline.length,18)
  assert.deepEqual(Array.from(result.outline.slice(6,12)),[30,20,30,10,40,50])
})
test('brush origin translates min, max and outline',()=>{
  const result=locateBspEntity(mesh,null,{...brush,fields:[...brush.fields,['origin','-20 1e1 5']]})
  assert.deepEqual(result.center,[0,40,45])
  assert.deepEqual(Array.from(result.outline.slice(0,3)),[-10,30,35])
})
test('must not treat world model, partial numeric brush index, or broken BSP as located',()=>{
  for(const name of ['*0','*1junk','*99','*1.1'])
    assert.equal(locateBspEntity(mesh,null,{...brush,fields:[['model',name]]}),null)
  assert.equal(locateBspEntity({...mesh,surfEdges:new Int32Array([50,51,52])},null,brush),null)
})
test('missing polygon data can use verified, padded brush bounds instead',()=>{
  const bytes=new Uint8Array(124+128)
  const v=new DataView(bytes.buffer)
  v.setInt32(0,30,true);v.setInt32(116,124,true);v.setInt32(120,128,true)
  ;[0,1,2,3,4,5].forEach((value,i)=>v.setFloat32(188+i*4,value,true))
  assert.deepEqual(locateBspEntity({...mesh,faces:[]},bytes,brush), {
    kind:'brush', min:[0,1,2], max:[3,4,5], center:[1.5,2.5,3.5], outline:null
  })
  v.setFloat32(188,NaN,true)
  assert.equal(locateBspEntity({...mesh,faces:[]},bytes,brush),null)
})
test('ReGameDLL test BSP resolves real originless brush geometry',{skip:!process.env.GOLDSRC_REAL_BSP},()=>{
  const b=readFileSync(process.env.GOLDSRC_REAL_BSP)
  const v=new DataView(b.buffer,b.byteOffset,b.byteLength)
  const sizes=[0,5,0,3,0,0,0,20,0,0,0,0,4,4,64]
  const lump=n=>{const from=v.getInt32(4+8*n,true);return [from,v.getInt32(8+8*n,true),sizes[n]]}
  const read=(n,fn)=>{const [off,len,stride]=lump(n);return Array.from({length:len/stride},(_,i)=>fn(off+i*stride))}
  const bsp={
    models:read(14,p=>({firstFace:v.getInt32(p+56,true),faceCount:v.getInt32(p+60,true)})),
    vertices:Float32Array.from(read(3,p=>[0,4,8].map(x=>v.getFloat32(p+x,true))).flat()),
    faces:read(7,p=>({firstEdge:v.getInt32(p+4,true),edgeCount:v.getUint16(p+8,true)})),
    surfEdges:read(13,p=>v.getInt32(p,true)), edges:read(12,p=>[v.getUint16(p,true),v.getUint16(p+2,true)]).flat()
  }
  const [offset,length]=lump(0),text=b.subarray(offset,offset+length).toString('utf8')
  const rows=Array.from(text.matchAll(/\{([^{}]*)\}/g),m=>m[1]).map(block=>{
    const fields=Array.from(block.matchAll(/"([^"]*)"\s*"([^"]*)"/g),m=>m.slice(1,3))
    return {classname:fields.find(([k])=>k==='classname')?.[1]??'',origin:null,fields}
  }).filter(row=>row.fields.some(([k,value])=>k==='model'&&/^\*\d+$/.test(value)) && !row.fields.some(([k])=>k==='origin'))
  const results=rows.map(row=>locateBspEntity(bsp,b,row)).filter(loc=>loc?.kind==='brush'&&loc.outline?.length)
  assert.ok(results.length>=10)
  assert.ok(results.some(loc=>loc.center.some(n=>Math.abs(n)>64)))
})

test('spawn angles prefer the triple, honor up/down and reject malformed fields',async()=>{
  const {readBspSpawnAngles,bspSpawnArrowLines}=await import('../src/lib/goldsrc-assets/studio-bsp-entity.mjs')
  assert.deepEqual(readBspSpawnAngles('15 270 0','14'),{pitch:15,yaw:270})
  assert.deepEqual(readBspSpawnAngles('bad -20 0','-1'),{pitch:-90,yaw:0})
  assert.deepEqual(readBspSpawnAngles(undefined,'-2'),{pitch:90,yaw:0})
  assert.deepEqual(readBspSpawnAngles(undefined,'10foo'),{pitch:0,yaw:0})
  const north=bspSpawnArrowLines([0,0,0],{pitch:0,yaw:90})
  const up=bspSpawnArrowLines([0,0,0],readBspSpawnAngles(undefined,'-1'))
  assert.ok(Math.abs(north[3])<1e-8 && north[4]===42 && Math.abs(north[5])<1e-8)
  assert.ok(Math.abs(up[3])<1e-8 && Math.abs(up[4])<1e-8 && up[5]===42)
  assert.equal(up.length,30)
})

test('bomb-site outlines honor brush geometry and translation without inventing legacy shapes',()=>{
  const translated={classname:'func_bomb_target',model:'*1',origin:'-20 10 5'}
  const expected=locateBspEntity(mesh,null,{classname:translated.classname,fields:Object.entries(translated)})
  const result=bspBombZoneOutlines({...mesh,entities:[
    {classname:'func_door',model:'*1'}, translated,
    {classname:'info_bomb_target',origin:'0 0 0'},
    {classname:'func_bomb_target',model:'*99'},
  ]},null)
  assert.equal(result.count,1)
  assert.deepEqual(result.segments,Array.from(expected.outline))
  assert.equal(bspBombZoneOutlines({...mesh,entities:Array(35).fill(translated)},null).count,32)
})

test('legacy sites show an independent GoldSrc spherical radius, not a brush box',()=>{
  const result=bspLegacyBombSiteCircles({entities:[
    {classname:'info_bomb_target',origin:'20 -50 12'}, {classname:'info_bomb_target'},
    {classname:'func_bomb_target',origin:'1 2 3'}
  ]})
  assert.equal(result.count,1)
  assert.equal(result.segments.length,32*6*3)
  for(let i=0;i<result.segments.length;i+=3) {
    const [x,y,z]=result.segments.slice(i,i+3)
    assert(Math.abs(Math.hypot(x-20,y+50,z-12)-256)<1e-8)
  }
})
