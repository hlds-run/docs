import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createStudioWorldPvs} from '../src/lib/goldsrc-assets/studio-bsp-pvs.mjs'
import {buildMapScene} from '../src/vendor/cs-viewer/bsp/scene.ts'

function fixture(compressed=Uint8Array.of(0,8,2)){
  const lumps=Array(15).fill(null)
  const data=(id,size)=>new DataView((lumps[id]=new Uint8Array(size)).buffer)
  const pl=data(1,40)
  pl.setFloat32(0,1,true); pl.setFloat32(24,1,true)
  lumps[4]=compressed
  const nd=data(5,48)
  nd.setInt16(4,1,true); nd.setInt16(6,-3,true)
  nd.setInt32(24,1,true); nd.setInt16(28,-2,true); nd.setInt16(30,-1,true)
  data(7,60)
  const lf=data(10,84)
  lf.setInt32(0,-2,true); lf.setInt32(4,-1,true)
  lf.setInt32(28,-1,true); lf.setInt32(32,0,true); lf.setUint16(50,3,true)
  lf.setInt32(56,-1,true); lf.setInt32(60,2,true); lf.setUint16(76,3,true); lf.setUint16(78,1,true)
  const marks=data(11,8)
  marks.setUint16(0,0,true);marks.setUint16(2,0,true);marks.setUint16(4,2,true);marks.setUint16(6,1,true)
  const m=data(14,64)
  m.setInt32(36,0,true);m.setInt32(52,2,true);m.setInt32(56,0,true);m.setInt32(60,2,true)
  const bytes=new Uint8Array(124+lumps.reduce((sum,b)=>sum+(b?.length??0),0))
  const header=new DataView(bytes.buffer)
  header.setInt32(0,30,true)
  let cursor=124
  lumps.forEach((b,id)=>{
    if(!b)return
    header.setInt32(4+id*8,cursor,true);header.setInt32(8+id*8,b.length,true)
    bytes.set(b,cursor);cursor+=b.length
  })
  return bytes
}

test('world PVS decodes padded rows, unions duplicate marksurfaces, and caches the current leaf',()=>{
  const pvs=createStudioWorldPvs(fixture())
  assert(pvs)
  const room=pvs.from([16,16,0])
  assert.equal(room.leaf,1)
  assert.equal(room.visibleFaces,1)
  assert.deepEqual([...room.mask],[1,0])
  assert.equal(room.contains([-1,1,0]),false)
  assert.equal(pvs.from([1,1,0]),room)
  const other=pvs.from([-1,1,0])
  assert.equal(other.leaf,2)
  assert.deepEqual([...other.mask],[0,1])
  assert.equal(pvs.from([16,-16,0]),null,'solid/outside uses the full editing scene')
  assert.equal(pvs.from([Infinity,0,0]),null)
  assert.deepEqual([...createStudioWorldPvs(fixture(Uint8Array.of(3,0,2))).from([1,1,0]).mask],[1,1])
})

test('missing and malformed PVS data falls back instead of hiding the map',()=>{
  assert.equal(createStudioWorldPvs(new Uint8Array(124)),null)
  assert.equal(createStudioWorldPvs(fixture(Uint8Array.of(0,0,2))).from([1,1,0]),null)
  assert.equal(createStudioWorldPvs(fixture(Uint8Array.of(0,9,2))).from([1,1,0]),null)
  const broken=fixture(), h=new DataView(broken.buffer)
  h.setUint16(h.getUint32(4+11*8,true),65535,true)
  assert.equal(createStudioWorldPvs(broken).from([1,1,0]),null)
})

test('baked rendering changes only eligible world index ranges and preserves geometry bounds',()=>{
  const shared='shared'
  const bsp={
    models:[{origin:[0,0,0],firstFace:0,faceCount:2},{origin:[0,0,0],firstFace:2,faceCount:1}],
    vertices:Float32Array.of(0,0,0, 16,0,0, 16,16,0, 0,16,0),
    edges:Uint16Array.of(0,1,1,2,2,3,3,0),surfEdges:Int32Array.of(0,1,2,3),
    faces:Array.from({length:3},()=>({firstEdge:0,edgeCount:4,texInfo:0,styles:[255],lightmapOffset:-1})),
    texInfo:[{s:[1,0,0],t:[0,1,0],sShift:0,tShift:0,flags:0,textureIndex:0}],
    lighting:new Uint8Array(),textures:[{name:shared,width:1,height:1,pixels:Uint8Array.of(190,150,120,255)}],
    entities:[{classname:'func_wall',model:'*1'}],
  };
  const built=buildMapScene(bsp,{worldVisibility:true})
  const [world,brush]=built.root.children
  const bounds=built.bounds.clone()
  try {
    assert.equal(world.geometry.index.count,12)
    assert.equal(brush.geometry.index.count,6)
    built.setWorldFaceMask(Uint8Array.of(0,1))
    assert.equal(world.geometry.drawRange.count,6)
    assert.deepEqual([...world.geometry.index.array.slice(0,6)],[4,5,6,4,6,7])
    assert.equal(brush.geometry.drawRange.count,Infinity)
    built.setWorldFaceMask(null)
    assert.equal(world.geometry.drawRange.count,12)
    assert.deepEqual([...world.geometry.index.array.slice(0,6)],[0,1,2,0,2,3])
    assert.deepEqual(built.bounds,bounds)
  }finally{built.dispose()}
});

const actual=process.env.STUDIO_35HP_BSP
test('local user fixture: game arena, independent launch volumes and exterior', {skip:!actual},()=>{
  const pvs=createStudioWorldPvs(readFileSync(actual))
  const state=pvs.from([-144,-2045,-701])
  assert.equal(state.visibleFaces,972)
  assert.equal(state.contains([-175,-2081,544]),false)
  assert.equal(state.contains([1984,-240,544]),false)
  assert.equal(pvs.from([-175,-2081,544]).visibleFaces,126)
  assert.equal(pvs.from([1984,-240,544]).visibleFaces,102)
  assert.equal(pvs.from([900,-1000,1300]),null)
})
