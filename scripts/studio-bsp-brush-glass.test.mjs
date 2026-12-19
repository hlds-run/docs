import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import {buildMapScene} from '../src/vendor/cs-viewer/bsp/scene.ts'

test('authored brush alpha/additive keeps world batches, cutout fences, and invisible clip brushes separate',()=>{
  const face=(z,texInfo=0)=>({firstEdge:4*z,edgeCount:4,texInfo,
    styles:[255,255,255,255],lightmapOffset:-1,visibleNormal:[0,0,1]})
  const vertices=[], edges=[], surfEdges=[]
  for(let i=0;i<8;i++) {
    const z=i*20, x=i*8
    vertices.push(x,0,z,x+16,0,z,x+16,16,z,x,16,z)
    edges.push(i*4,i*4+1,i*4+1,i*4+2,i*4+2,i*4+3,i*4+3,i*4)
    for(let j=0;j<4;j++) surfEdges.push(i*4+j)
  }
  const bsp={
    vertices:new Float32Array(vertices),edges:new Uint16Array(edges),surfEdges:new Int32Array(surfEdges),
    faces:[face(0),face(1),face(2),face(3),face(4),face(5,1),face(6),face(7)],
    models:[
      {firstFace:0,faceCount:1}, {firstFace:1,faceCount:2}, {firstFace:3,faceCount:1}, {firstFace:4,faceCount:1},
      {firstFace:5,faceCount:1},{firstFace:6,faceCount:1},{firstFace:7,faceCount:1}
    ],
    textures:['glass_shared','{mask'].map(name=>({name,width:1,height:1,pixels:Uint8Array.of(128,142,255,255)})),
    texInfo:[0,1].map(textureIndex=>({s:[1,0,0],t:[0,1,0],sShift:0,tShift:0,flags:0,textureIndex})),
    lighting:new Uint8Array(),
    entities:[
      {model:'*1',classname:'func_breakable',rendermode:'2',renderamt:'50',origin:'100 0 0'},
      {model:'*2',classname:'func_wall',rendermode:'2',renderamt:'170',rendercolor:'0 0 0'},
      {model:'*3',classname:'func_illusionary',rendermode:'5',renderamt:'22'},
      {model:'*4',classname:'func_wall',rendermode:'4',renderamt:'255'},
      {model:'*5',classname:'func_wall',rendermode:'2',renderamt:'0'},
      {model:'*6',classname:'func_breakable',rendermode:'2'}
    ]
  }
  const built=buildMapScene(bsp)
  try {
    assert.equal(built.root.children.length,6)
    const [world,...others]=built.root.children
    assert.equal(world.material.transparent,false)
    assert.equal(world.material.depthWrite,true)
    const [near, far, light, additive, mask]=others
    assert.deepEqual([near,far,light,additive].map(mesh=>mesh.material.uniforms.opacity.value),[50,50,170,22].map(x=>x/255))
    assert.ok([near,far,light,additive].every(mesh=>mesh.material.transparent&&!mesh.material.depthWrite&&mesh.material.uniforms.brushUnlit.value))
    assert.ok([near,far,light,additive].every(mesh=>mesh.material.side===THREE.FrontSide))
    assert.strictEqual(near.material.uniforms.diffuseMap.value,world.material.uniforms.diffuseMap.value)
    assert.equal(near.material.blending,THREE.NormalBlending)
    assert.equal(additive.material.blending,THREE.AdditiveBlending)
    assert.deepEqual(near.position.toArray(),[116,20,-8])
    assert.deepEqual(far.position.toArray(),[124,40,-8])
    assert.equal(built.bounds.max.x,132)
    assert.equal(mask.material.uniforms.masked.value,true)
    assert.equal(mask.material.transparent,false)
    assert.equal(mask.material.depthWrite,true)
  } finally {built.dispose()}
})
