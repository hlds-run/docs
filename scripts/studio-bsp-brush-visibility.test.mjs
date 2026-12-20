import assert from 'node:assert/strict'
import test from 'node:test'
import { buildMapScene } from '../src/vendor/cs-viewer/bsp/scene.ts'

test('invisible brush shells and climb volumes do not occlude visible geometry', () => {
  const textures = ['lantern', 'default_zero_shell', 'explicit_zero_shell', 'visible_alpha', 'live_fx', 'lab1_bluxflr1b', 'tsroof']
    .map(name => ({ name, width: 1, height: 1, pixels: Uint8Array.of(128, 128, 128, 255) }))
  const bsp = {
    vertices: Float32Array.of(0, 0, 0, 16, 0, 0, 16, 16, 0, 0, 16, 0),
    edges: Uint16Array.of(0, 1, 1, 2, 2, 3, 3, 0),
    surfEdges: Int32Array.of(0, 1, 2, 3),
    faces: textures.map((_, texInfo) => ({
      firstEdge: 0, edgeCount: 4, texInfo, styles: [255, 255, 255, 255], lightmapOffset: -1
    })),
    models: [{ origin: [0, 0, 0], firstFace: 0, faceCount: 0 }, ...textures.map((_, firstFace) => ({
      origin: [0, 0, 0], firstFace, faceCount: 1
    }))],
    texInfo: textures.map((_, textureIndex) => ({
      s: [1, 0, 0], t: [0, 1, 0], sShift: 0, tShift: 0, flags: 0, textureIndex
    })),
    lighting: new Uint8Array(),
    textures,
    entities: [
      { model: '*1', classname: 'func_illusionary', rendermode: '0', renderamt: '0' },
      { model: '*2', classname: 'func_wall', rendermode: '2' },
      { model: '*3', classname: 'func_wall', rendermode: '2', renderamt: '0' },
      { model: '*4', classname: 'func_wall', rendermode: '2', renderamt: '128' },
      { model: '*5', classname: 'func_wall', rendermode: '2', renderamt: '0', renderfx: '1' },
      // Stock de_nuke's func_ladder has an ordinary textured face at its base.
      { model: '*6', classname: 'func_ladder' },
      { model: '*7', classname: 'func_vip_safetyzone' }
    ]
  }
  const built = buildMapScene(bsp)
  try {
    assert.deepEqual(built.root.children.map(mesh => mesh.name), ['lantern', 'visible_alpha', 'live_fx'])
  } finally {
    built.dispose()
  }
})

test('masked brush batches cull only reverse faces and keep both authored sides', () => {
  const bsp = {
    vertices:Float32Array.of(0,0,0, 16,0,0, 16,16,0, 0,16,0, 0,0,4, 16,0,4, 16,16,4, 0,16,4),
    edges:Uint16Array.of(0,1,1,2,2,3,3,0, 4,5,5,6,6,7,7,4),
    surfEdges:Int32Array.of(0,1,2,3, 4,5,6,7),
    // Both windings start identical: the bottom needs flipping to match its signed plane.
    faces:[
      {firstEdge:0,edgeCount:4,texInfo:0,styles:[255],lightmapOffset:-1,visibleNormal:[0,0,1]},
      {firstEdge:0,edgeCount:4,texInfo:0,styles:[255],lightmapOffset:-1,visibleNormal:[0,0,-1]},
      {firstEdge:4,edgeCount:4,texInfo:0,styles:[255],lightmapOffset:-1,visibleNormal:[0,0,1]}
    ],
    models:[{origin:[0,0,0],firstFace:0,faceCount:1},{origin:[0,0,0],firstFace:1,faceCount:2}],
    texInfo:[{s:[1,0,0],t:[0,1,0],sShift:0,tShift:0,flags:0,textureIndex:0}],
    lighting:new Uint8Array(),
    textures:[{name:'{fence',width:1,height:1,pixels:Uint8Array.of(128,128,128,255)}],
    entities:[{model:'*1',classname:'func_illusionary',rendermode:'4',renderamt:'255'}]
  }
  const built=buildMapScene(bsp);
  try {
    const [world,cutout]=built.root.children;
    assert.notEqual(world.material.side,cutout.material.side,'World and masked brush sharing a texture must not batch together');
    assert.equal(cutout.material.side,0,'Three.FrontSide');
    assert.equal(cutout.material.uniforms.masked.value,true);
    assert.equal(cutout.material.depthWrite,true);
    assert.equal(cutout.material.transparent,false);
    const pos=cutout.geometry.getAttribute('position'),index=cutout.geometry.getIndex().array;
    const signAt=(i)=>{
      const [a,b,c]=index.slice(i,i+3);
      return Math.sign((pos.getZ(b)-pos.getZ(a))*(pos.getX(c)-pos.getX(a))-
        (pos.getX(b)-pos.getX(a))*(pos.getZ(c)-pos.getZ(a)));
    };
    assert.deepEqual([signAt(0),signAt(6)],[-1,1]);
  } finally { built.dispose(); }
})

test('only stationary brush faces meeting an oppositely facing world plane yield the depth tie', () => {
  const vertices=[], edges=[], surfEdges=[], faces=[];
  const sides=[1,-1,1,-1,-1,-1,-1];
  const starts=[[0,0],[0,0],[0,0],[0,4],[32,0],[0,0],[0,0]];
  for(let i=0;i<starts.length;i++) {
    const [x,z]=starts[i], first=vertices.length/3, edge=edges.length/2;
    // Final slanted polygon overlaps the world AABB but not its convex area.
    if(i===6)vertices.push(15,22,z, 22,15,z, 24,18,z, 18,24,z);
    else vertices.push(x,0,z, x+16,0,z, x+16,16,z, x,16,z);
    edges.push(first,first+1,first+1,first+2,first+2,first+3,first+3,first);
    surfEdges.push(edge,edge+1,edge+2,edge+3);
    faces.push({firstEdge:edge,edgeCount:4,texInfo:i,styles:[255],lightmapOffset:-1,visibleNormal:[0,0,sides[i]]});
  }
  const names=['floor','contact','same_facing','elevated','outside','moving','bounds_only'];
  const textures=names.map(name=>({name,width:1,height:1,pixels:Uint8Array.of(128,128,128,255)}));
  const bsp={
    vertices:Float32Array.from(vertices),edges:Uint16Array.from(edges),surfEdges:Int32Array.from(surfEdges),faces,
    models:names.map((_,firstFace)=>({origin:[0,0,0],firstFace,faceCount:1})),
    texInfo:textures.map((_,textureIndex)=>({s:[1,0,0],t:[0,1,0],sShift:0,tShift:0,flags:0,textureIndex})),
    lighting:new Uint8Array(),textures,
    entities:names.slice(1).map((_,i)=>({classname:'func_wall',model:'*'+(i+1)})),
  };
  const built=buildMapScene(bsp,{movingBrushes:new Set([5])});
  try {
    assert.deepEqual(built.root.children.filter(mesh=>mesh.material.polygonOffset).map(mesh=>mesh.name),['contact']);
    assert.equal(built.root.children.find(mesh=>mesh.name==='contact').material.polygonOffsetUnits,8);
  } finally {built.dispose()}
});
