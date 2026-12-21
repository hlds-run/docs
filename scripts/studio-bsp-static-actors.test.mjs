import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { collectBspStaticActors, createBspStaticActorLayer, previewHostageFloor } from '../src/lib/goldsrc-assets/bsp-static-actors.ts';
import { parseStudioBsp } from '../src/lib/goldsrc-assets/studio-bsp.mjs';
import { createBspMovementEnvironment } from '../src/lib/goldsrc-assets/studio-bsp-movement-env.mjs';

const hostage = {index:2,classname:'hostage_entity',origin:[12,42,32]};
test('grounding uses a bounded standable floor, not walls, unresolved traces or chickens',()=>{
  let called=0;
  const trace=(start,end)=>{
    called++;
    assert.deepEqual(start,[12,42,36]); assert.deepEqual(end,[12,42,-64]);
    return {fraction:.36,normal:[0,0,1],stuck:false};
  };
  assert.equal(previewHostageFloor(hostage,trace),0);
  assert.equal(previewHostageFloor({...hostage,classname:'cycler_sprite'},trace),null);
  assert.equal(called,1);
  assert.equal(previewHostageFloor(hostage,()=>({fraction:.36,normal:[1,0,0],stuck:false})),null);
  assert.equal(previewHostageFloor(hostage,()=>({fraction:1,normal:[0,0,1],stuck:false})),null);
  assert.equal(previewHostageFloor(hostage,()=>({fraction:0,normal:null,stuck:true})),null);
});

const pack=process.env.STOCK_MAPS_PACK;
test('real stock maps position posed hostage feet on world floors and preserve chicken origins', {skip:!pack}, async()=>{
  const expected={
    cs_italy:{2:0,23:128,24:0,25:128,126:null,137:null},
    cs_assault:{151:336,152:336,153:336,154:336},
    cs_office:{51:-160,52:-160,53:-160,54:-160},
  };
  for(const [map,floors] of Object.entries(expected)){
    const bytes=await readFile(join(pack,'maps',map+'.bsp'));
    const rows=collectBspStaticActors(parseStudioBsp(bytes).entities);
    const { tracePoint }= createBspMovementEnvironment(bytes);
    const layer=createBspStaticActorLayer(()=>{});
    try{
      await layer.setRows(rows,path=>readFile(join(pack,path)),{tracePoint,sampleLight:(_,color)=>color.setRGB(.28,.32,.38)});
      assert.deepEqual(rows.map(row=>String(row.index)),Object.keys(floors));
      for(const row of rows){
        const actor=layer.group.children.find(item=>item.userData.bspEntityIndex===row.index);
        assert(actor);
        assert.equal(previewHostageFloor(row,tracePoint),floors[row.index]);
        if(floors[row.index]!==null)assert(Math.abs(layer.boundsFor(row.index).min.y-floors[row.index]-.125)<1e-8);
        else assert.equal(actor.position.y,row.origin[2]);
        assert.equal(actor.children[0].material.color.r,.28);
      }
    }finally{layer.dispose()}
  }
});

test('authored loops update shared mesh geometry, stop off-camera, and pause without changing world position',async()=>{
  const [{createStudioDemo},{PerspectiveCamera}]=await Promise.all([
    import('../src/lib/model-viewer/studio-demo.mjs'),import('three'),
  ]);
  const bytes=createStudioDemo(), camera=new PerspectiveCamera(65,1,.25,4000);
  camera.position.set(45,28,125);camera.lookAt(0,20,0);
  const rows=collectBspStaticActors([1,2].map((index)=>({
    index,classname:'hostage_entity',origin:[(index-1)*25,0,0],fields:[['sequence','0'],['model','models/hostage.mdl']],
  })));
  const layer=createBspStaticActorLayer(()=>{});
  let requests=0;
  try {
    await layer.setRows(rows,async()=>{requests++;return bytes});
    const [first,second]=layer.group.children;
    assert.equal(first.children[0].geometry,second.children[0].geometry);
    const snapshot=()=>first.children.flatMap(mesh=>[...mesh.geometry.getAttribute('position').array]);
    const initial=snapshot(), position=first.position.clone();
    assert(layer.advance(100,camera));
    assert(layer.advance(150,camera));
    const moving=snapshot();
    assert.notDeepEqual(initial,moving);
    assert.deepEqual(first.position,position);
    layer.setAnimationEnabled(false);
    assert.equal(layer.advance(250,camera),false);
    assert.deepEqual(snapshot(),moving);
    layer.setAnimationEnabled(true);
    camera.lookAt(1000,30,1000);
    assert.equal(layer.advance(400,camera),false);
    assert.deepEqual(snapshot(),moving);
    assert.equal(requests,1);
    layer.clear();
    assert.equal(layer.advance(500,camera),false);
  }finally{layer.dispose()}
});

test('a map-authored zero playback rate leaves the specified pose frozen',async()=>{
  const [{createStudioDemo},{PerspectiveCamera}]=await Promise.all([
    import('../src/lib/model-viewer/studio-demo.mjs'),import('three'),
  ]);
  const [actor]=collectBspStaticActors([{
    index:1,classname:'hostage_entity',origin:[0,0,0],fields:[['sequence','0'],['framerate','0']],
  }]);
  assert.equal(actor.sequence,0);
  assert.equal(actor.rate,0);
  const bytes=createStudioDemo(), camera=new PerspectiveCamera(65,1,.25,4000);
  camera.position.set(45,28,125);camera.lookAt(0,20,0);
  const layer=createBspStaticActorLayer(()=>{});
  try {
    await layer.setRows([actor],async()=>bytes);
    assert.equal(layer.group.children.length,1);
    assert.equal(layer.advance(500,camera),false);
  }finally{layer.dispose()}
});

test('stock Oilrig selects its authored helicopter without accepting other unspecified models', () => {
  const row = { index:54, classname:'cycler_sprite', origin:[1760,-400,134],
    fields:[['model','models/orange.mdl'],['angle','90'],['rendermode','0'],['renderamt','0']] };
  const actors = collectBspStaticActors([row, { ...row, index:55, fields:[['model','models/untrusted.mdl']] }]);
  assert.equal(actors.length,1);
  assert.equal(actors[0].model,'models/orange.mdl');
  assert.deepEqual(actors[0].origin,[1760,-400,134]);
  assert.deepEqual(actors[0].angles,[0,90,0]);
});

test('cyclers play a flagged authored idle without an ACT_IDLE code, but not another fallback',async()=>{
  const [{createStudioDemo},{parseStudioModel},{buildBspActorBlueprint}]=await Promise.all([
    import('../src/lib/model-viewer/studio-demo.mjs'),
    import('../src/lib/model-viewer/studio-model.mjs'),
    import('../src/lib/goldsrc-assets/bsp-static-actors.ts')
  ]);
  const model=parseStudioModel(createStudioDemo());
  const [actor]=collectBspStaticActors([{
    index:1, classname:'cycler_sprite', origin:[0,0,0], fields:[['model','models/orange.mdl']]
  }]);
  const check=(name,flags,expected)=>{
    model.sequences[0].name=name;
    model.sequences[0].flags=flags;
    const bp=buildBspActorBlueprint(model,actor);
    try {assert.equal(Boolean(bp.animation),expected);}
    finally {
      for (const {geometry, material, colorMap} of bp.entries) {
        geometry.dispose();material.dispose();colorMap.dispose();
      }
    }
  };
  check('idle',1,true);
  check('idle',0,false);
  check('charge',1,false);
});

test('stock hostage gaze starts at zero degrees and stays centered during pose updates',async()=>{
  const [{createStudioDemo},{parseStudioModel,sampleStudioPose},{PerspectiveCamera}]=await Promise.all([
    import('../src/lib/model-viewer/studio-demo.mjs'),
    import('../src/lib/model-viewer/studio-model.mjs'),import('three'),
  ]);
  const bytes=createStudioDemo().slice();
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const controllers=view.getInt32(152,true);
  // Reuse the demo controller table, but give its first slot the stock head setup.
  const bone=view.getInt32(controllers,true);
  const boneOffset=view.getInt32(144,true)+bone*112;
  bytes.fill(0,boneOffset,boneOffset+32);
  bytes.set(new TextEncoder().encode('Bip02 Head'),boneOffset);
  for(let axis=0;axis<6;axis++) if(view.getInt32(boneOffset+40+axis*4,true)===0)
    view.setInt32(boneOffset+40+axis*4,-1,true);
  view.setInt32(boneOffset+56,0,true);
  view.setInt32(controllers+4,8,true);
  view.setFloat32(controllers+8,-60,true);
  view.setFloat32(controllers+12,60,true);
  view.setInt32(controllers+16,0,true);
  view.setInt32(controllers+20,0,true);
  const model=parseStudioModel(bytes);
  const mapping=(classname,index)=>({index,classname,origin:[index*24,0,0],fields:[
    ['sequence','0'],['angle','90'],['model','models/hostage.mdl'],
  ]});
  const rows=collectBspStaticActors([mapping('hostage_entity',1),mapping('cycler',2)]);
  const layer=createBspStaticActorLayer(()=>{});
  const camera=new PerspectiveCamera(65,1,.25,4000);
  camera.position.set(45,28,125);camera.lookAt(0,20,0);
  try{
    await layer.setRows(rows,async()=>bytes);
    const [hostage,cycler]=layer.group.children;
    assert(hostage&&cycler);
    assert.deepEqual(hostage.quaternion.toArray(),cycler.quaternion.toArray(),'Map-authored body yaw is intact');
    const capture=actor=>actor.children.flatMap(mesh=>[...mesh.geometry.getAttribute('position').array]);
    assert.notDeepEqual(capture(hostage),capture(cycler),'Cycler retains the same model’s authored rest pose');
    function expected(frame,controllers){
      const pose=sampleStudioPose(model,{sequence:0,frame,controllers});
      return model.bodyParts.flatMap(part=>part.models[0].meshes.flatMap(mesh=>{
        return Array.from({length:mesh.positions.length},(_,i)=>{
          const j=i-i%3, o=mesh.vertexBones[j/3]*16;
          const [x,y,z]=mesh.positions.subarray(j,j+3), a=[0,2,1][i%3];
          return Math.fround((i%3===2?-1:1)*(pose[o+a]*x+pose[o+a+4]*y+pose[o+a+8]*z+pose[o+a+12]));
        });
      }));
    }
    assert.deepEqual(capture(hostage),expected(0,[.5]));
    assert.deepEqual(capture(cycler),expected(0,[]));
    assert(layer.advance(100,camera));
    assert(layer.advance(150,camera));
    assert.deepEqual(capture(hostage),expected(model.sequences[0].fps*.05,[.5]));
    assert.deepEqual(capture(cycler),expected(model.sequences[0].fps*.05,[]));
  }finally{layer.dispose()}
});
