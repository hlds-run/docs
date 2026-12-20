<script setup>
import { computed,ref,watch } from 'vue';
import { createAxialBrush,intersectBrush,moveBrush,resizeAxialBrush } from '../lib/goldsrc-assets/map-workshop-geometry.mjs';
const props=defineProps({document:{type:Object,required:true},entityIndex:{type:Number,required:true},brushIndex:{type:Number,required:true}});
const emit=defineEmits(['edit','select','error']);
const VIEW_WIDTH=720,VIEW_HEIGHT=340,MAX_DRAW_BRUSHES=72,MAX_DRAW_FACES=24,MAX_SCAN=1024;
const projections={xy:[0,1],xz:[0,2],yz:[1,2]};
const plane=ref('xy'),zoom=ref(1);
const operation=ref('create'),delta=ref([0,0,0]),low=ref([0,0,0]),high=ref([64,64,64]),material=ref('signal_tiles');
const cachedGeometry=new WeakMap();
const selectedEntity=computed(()=>props.document.entities[props.entityIndex]);
const selected=computed(()=>selectedEntity.value?.brushes[props.brushIndex]);
const canCreate=computed(()=>!!selectedEntity.value&&(props.entityIndex===0||selectedEntity.value.brushes.length>0));

function mesh(brush,maxFaces=MAX_DRAW_FACES){
  if(!brush||brush.faces.length>maxFaces)return null;
  if(cachedGeometry.has(brush))return cachedGeometry.get(brush);
  let result=null;
  try {result=intersectBrush(brush);} catch {/* Unsupported brushes remain in source. */}
  cachedGeometry.set(brush,result);return result;
}
const selectionGeometry=computed(()=>mesh(selected.value,32));
const axial=computed(()=>selectionGeometry.value?.polygons.length===6 &&
  selectionGeometry.value.polygons.every(face=>face.normal.filter(n=>n!==0).length===1));
function setDefaults(){
  delta.value=[0,0,0];
  if(operation.value==='resize'&&selectionGeometry.value){
    low.value=[...selectionGeometry.value.bounds.min];high.value=[...selectionGeometry.value.bounds.max];
  }else if(operation.value==='create'){
    low.value=[0,0,0];high.value=[64,64,64];
    material.value=selected.value?.faces[0]?.material??'signal_tiles';
  }
}
watch([operation,()=>props.entityIndex,()=>props.brushIndex],setDefaults,{immediate:true});

const brushMeshes=computed(()=>{
  const items=[];let visited=0,skipped=0,stopped=false;
  outer:for(let e=0;e<props.document.entities.length;e++){
    const brushes=props.document.entities[e].brushes;
    for(let b=0;b<brushes.length;b++){
      if(e===props.entityIndex&&b===props.brushIndex)continue;
      if(++visited>MAX_SCAN||items.length>=MAX_DRAW_BRUSHES-1){stopped=true;break outer;}
      const shape=mesh(brushes[b]);
      if(shape)items.push({e,b,shape,active:false});else skipped++;
    }
  }
  if(selectionGeometry.value)items.push({e:props.entityIndex,b:props.brushIndex,shape:selectionGeometry.value,active:true});
  return {items,skipped,stopped};
});
const projected=computed(()=>{
  const [u,v]=projections[plane.value];
  const {items}=brushMeshes.value;
  let minU=Infinity,minV=Infinity,maxU=-Infinity,maxV=-Infinity;
  for(const {shape} of items){
    minU=Math.min(minU,shape.bounds.min[u]);maxU=Math.max(maxU,shape.bounds.max[u]);
    minV=Math.min(minV,shape.bounds.min[v]);maxV=Math.max(maxV,shape.bounds.max[v]);
  }
  if(!items.length)return [];
  const scale=Math.min((VIEW_WIDTH-64)/Math.max(1,maxU-minU),(VIEW_HEIGHT-48)/Math.max(1,maxV-minV))*Number(zoom.value);
  const midU=(minU+maxU)/2,midV=(minV+maxV)/2;
  const point=coords=>[(VIEW_WIDTH/2+(coords[u]-midU)*scale).toFixed(2),(VIEW_HEIGHT/2-(coords[v]-midV)*scale).toFixed(2)].join(' ');
  return items.map(({shape,...entry})=>{
    const edges=new Set(),fragments=[];
    for(const face of shape.polygons)for(let i=0;i<face.indices.length;i++){
      const a=face.indices[i],b=face.indices[(i+1)%face.indices.length],key=a<b?a+':'+b:b+':'+a;
      if(edges.has(key))continue;edges.add(key);
      fragments.push('M'+point(shape.vertices[a])+'L'+point(shape.vertices[b]));
    }
    return {...entry,path:fragments.join('')};
  });
});
function numbers(values){
  if(values.length!==3||values.some(v=>!String(v).trim()||!Number.isFinite(Number(v))||Math.abs(Number(v))>1048576))
    throw Error('Enter finite coordinates within ±1,048,576.');
  return values.map(Number);
}
function submit(){
  try{
    if(operation.value==='create'){
      if(!canCreate.value)throw Error('Select worldspawn or an existing brush entity to add a brush.');
      const brush=createAxialBrush(numbers(low.value),numbers(high.value),material.value);
      emit('edit',{kind:'append-brush',entity:props.entityIndex,brush});
    }else{
      if(!selectionGeometry.value)throw Error('This brush is outside the editable convex bounds.');
      const brush=operation.value==='translate'?moveBrush(selected.value,numbers(delta.value)):
        resizeAxialBrush(selected.value,numbers(low.value),numbers(high.value));
      emit('edit',{kind:'brush-points',entity:props.entityIndex,brush:props.brushIndex,points:brush.faces.map(face=>face.points)});
    }
  }catch(reason){emit('error',reason?.message??String(reason));}
}
</script>

<template>
  <section class="workshop-geometry" aria-label="Workshop brush viewport">
    <div class="geometry-toolbar">
      <label>Projection <select v-model="plane" aria-label="Brush projection">
        <option value="xy">Top · X/Y</option><option value="xz">Front · X/Z</option><option value="yz">Side · Y/Z</option>
      </select></label>
      <label>Zoom <input v-model.number="zoom" type="range" min=".25" max="4" step=".25" aria-label="Brush viewport zoom" /></label>
      <button type="button" @click="zoom=1">Fit brushes</button>
    </div>
    <svg viewBox="0 0 720 340" class="geometry-canvas" role="group" aria-label="Orthographic brush wireframe">
      <path v-for="shape in projected" :key="shape.e+':'+shape.b" :d="shape.path"
        role="button" tabindex="0" :aria-label="'Select entity '+shape.e+' brush '+(shape.b+1)" :aria-pressed="shape.active"
        @click="emit('select',shape.e,shape.b)" @keydown.enter.prevent="emit('select',shape.e,shape.b)" @keydown.space.prevent="emit('select',shape.e,shape.b)" />
    </svg>
    <p class="geometry-note">{{ projected.length }} brushes shown<span v-if="brushMeshes.skipped"> · {{ brushMeshes.skipped }} unsupported or detailed brushes omitted</span><span v-if="brushMeshes.stopped"> · preview capped</span>. Select a wire outline to edit that brush.</p>
    <form class="geometry-form" @submit.prevent="submit">
      <label>Brush operation <select v-model="operation" aria-label="Brush operation">
        <option value="create">Create axial box</option><option value="translate">Translate brush</option><option value="resize">Resize axial box</option>
      </select></label>
      <div v-if="operation==='translate'" class="geometry-vector">
        <label v-for="(axis,i) in ['X','Y','Z']" :key="axis">Δ{{ axis }}
          <input v-model.number="delta[i]" type="number" step="any" :aria-label="'Brush delta '+axis" />
        </label>
      </div>
      <div v-else class="geometry-vector">
        <label v-for="(axis,i) in ['X','Y','Z']" :key="'min-'+axis">Min {{ axis }}
          <input v-model.number="low[i]" type="number" step="any" :aria-label="'Brush minimum '+axis" />
        </label>
        <label v-for="(axis,i) in ['X','Y','Z']" :key="'max-'+axis">Max {{ axis }}
          <input v-model.number="high[i]" type="number" step="any" :aria-label="'Brush maximum '+axis" />
        </label>
      </div>
      <label v-if="operation==='create'">Texture name
        <input v-model="material" type="text" maxlength="15" spellcheck="false" aria-label="New brush texture" />
      </label>
      <div>
        <button type="submit"
          :disabled="operation==='create'?!canCreate:operation==='resize'?!axial:!selectionGeometry">
          {{ operation==='create'?'Create axial brush':operation==='resize'?'Resize axial brush':'Translate brush' }}
        </button>
      </div>
      <p v-if="operation==='create'&&!canCreate" class="geometry-note">Select worldspawn or an entity with brushes.</p>
      <p v-if="operation==='resize'&&!axial" class="geometry-note">Resize requires a closed six-face axial box.</p>
      <p class="geometry-note">Translate and resize keep existing world-space UV axes and shifts. This is a source preview, not BSP compilation or CSG.</p>
    </form>
  </section>
</template>

<style scoped>
.workshop-geometry { display:grid; min-width:0; gap:.45rem; }
.geometry-toolbar { display:flex; flex-wrap:wrap; align-items:center; gap:.35rem .65rem; }
.geometry-toolbar label,.geometry-form label { display:grid; gap:.22rem; font-size:.8rem; min-width:0; }
.geometry-canvas { display:block; width:100%; min-width:0; height:auto; background:#101723; border:1px solid #354354; border-radius:.45rem; }
.geometry-canvas path { fill:none; stroke:#6296a2; stroke-width:2; vector-effect:non-scaling-stroke; pointer-events:stroke; cursor:pointer; }
.geometry-canvas path:is(:focus-visible,[aria-pressed=true],:hover) { stroke:#ffce5e; stroke-width:3; outline:none; }
.geometry-form { display:grid; gap:.45rem; max-width:32rem; }
.geometry-vector { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:.37rem; }
.geometry-vector input { min-width:0; width:100%; box-sizing:border-box; }
.geometry-form input,.geometry-toolbar select,.workshop-geometry button { color:inherit; border:1px solid var(--sl-color-gray-4); background:var(--sl-color-bg-nav); border-radius:.35rem; padding:.3rem .46rem; font:inherit; }
.workshop-geometry button { cursor:pointer; min-height:2.4rem; font-size:.8rem; }
.workshop-geometry button:disabled { cursor:not-allowed; opacity:.5; }
.geometry-note { color:var(--sl-color-gray-3); font-size:.77rem; margin:0; }
</style>
