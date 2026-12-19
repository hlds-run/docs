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
