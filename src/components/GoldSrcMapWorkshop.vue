<script setup>
import { computed, onBeforeUnmount, ref, shallowRef, useId, watch } from 'vue';
import GoldSrcMapWorkshopGeometry from './GoldSrcMapWorkshopGeometry.vue';
import GoldSrcStudioEmpty from './GoldSrcStudioEmpty.vue';
import GoldSrcBspEntityList from './GoldSrcBspEntityList.vue';
import { parseValve220Map, VALVE220_LIMITS, writeValve220Map } from '../lib/goldsrc-assets/studio-map-valve220.mjs';
import { createDemoStudioWad } from '../lib/goldsrc-assets/studio-wad.mjs';
import example from '../../scripts/fixtures/map-workshop/workshop-yard.map?raw';

const name=ref(''), loading=ref(false), error=ref(''), notice=ref('');
const source=shallowRef(null), preview=shallowRef(null), originalBytes=shallowRef(null), currentBytes=shallowRef(null);
const changeCount=ref(0);
const undo=shallowRef([]), redo=shallowRef([]);
const query=ref(''), selected=ref(0), propertyIndex=ref(-1), brushIndex=ref(-1), faceIndex=ref(-1);
const fieldText=ref(''), vector=ref(['','','']), material=ref('');
const encoding=ref('auto'), sampleActive=ref(false);
const countId='map-source-count-'+useId();
let generation=0;

function property(entity,key){return [...entity.properties].reverse().find(item=>item.key===key)?.value??'';}
function vec(value){
  const words=value.trim().split(/\s+/);
  return words.length===3&&words.every(word=>/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(word)&&Number.isFinite(Number(word)))?words:null;
}
const rows=computed(()=>preview.value?.entities.map((entity,index)=>({
  index,classname:property(entity,'classname')||'(unnamed entity)',origin:vec(property(entity,'origin'))?.map(Number)??null,
  brushCount:entity.brushes.length,
}))??[]);
const filtered=computed(()=>{
  const q=query.value.trim().toLowerCase();
  return q?rows.value.filter(row=>row.classname.toLowerCase().includes(q)||String(row.index).includes(q)):rows.value;
});
const totals=computed(()=>(preview.value?.entities??[]).reduce((out,entity)=>{
  out.brushes+=entity.brushes.length;for(const brush of entity.brushes)out.faces+=brush.faces.length;
  return out;
},{brushes:0,faces:0}));
const entity=computed(()=>preview.value?.entities[selected.value]);
const fields=computed(()=>entity.value?.properties.map((row,index)=>({...row,index}))
  .filter(row=>!['classname','mapversion'].includes(row.key.toLowerCase()))??[]);
const field=computed(()=>fields.value.find(row=>row.index===propertyIndex.value));
const vectorLabels=computed(()=>field.value&&['origin','angles'].includes(field.value.key.toLowerCase())&&vec(field.value.value)
  ? (field.value.key.toLowerCase()==='angles'?['Pitch','Yaw','Roll']:['X','Y','Z']) : null);
const scalarNumber=computed(()=>field.value?.key.toLowerCase()==='angle'&&Number.isFinite(Number(field.value.value)));
const brush=computed(()=>entity.value?.brushes[brushIndex.value]);
const face=computed(()=>brush.value?.faces[faceIndex.value]);
const same=(a,b)=>a===b||!!a&&!!b&&a.length===b.length&&a.every((byte,i)=>byte===b[i]);
const edited=computed(()=>!same(currentBytes.value,originalBytes.value));
const capture=()=>({bytes:currentBytes.value,count:changeCount.value,entity:selected.value,
  property:propertyIndex.value,brush:brushIndex.value,face:faceIndex.value});
function withHistory(stack,state){
  const next=[...stack,state].slice(-16);
  let byteCount=next.reduce((sum,item)=>sum+item.bytes.length,0);
  while(next.length>1&&byteCount>32*1024*1024)byteCount-=next.shift().bytes.length;
  return next;
}

function selectEntity(index){
  selected.value=index;
  propertyIndex.value=fields.value.find(item=>item.key.toLowerCase()==='origin')?.index??fields.value[0]?.index??-1;
  brushIndex.value=entity.value?.brushes.length?0:-1;
  faceIndex.value=brush.value?.faces.length?0:-1;
}
watch(brushIndex,()=>{if(faceIndex.value<0||faceIndex.value>=(brush.value?.faces.length??0)) faceIndex.value=brush.value?.faces.length?0:-1;});
watch(field,row=>{
  fieldText.value=row?.value??'';
  vector.value=row?vec(row.value)??['','','']:['','',''];
},{immediate:true});
watch(face,row=>{material.value=row?.material??'';},{immediate:true});

const currentLocalFile = shallowRef(null);
function hasOpenLocalFile(file) {
  return !!file && !loading.value && currentLocalFile.value === file;
}
function install(bytes,filename,isSample=false,localFile=null){
  const parsed=parseValve220Map(bytes,{encoding:encoding.value});
  source.value=preview.value=parsed;name.value=filename;sampleActive.value=isSample;
  currentLocalFile.value=localFile;
  originalBytes.value=currentBytes.value=bytes;changeCount.value=0;undo.value=[];redo.value=[];query.value='';error.value='';notice.value='';
  selectEntity(0);
}
function allowReplace(){return !edited.value||window.confirm('Replace this edited draft? Download a MAP copy first to keep its changes.');}
async function openFiles(files){
  const maps=Array.from(files??[]).filter(file=>/\.map$/i.test(file.name));
  if(maps.length!==1){error.value='Choose one Valve 220 .map file.';return;}
  if(maps[0].size>VALVE220_LIMITS.bytes){error.value='Choose a MAP file no larger than 8 MiB.';return;}
  if(!allowReplace())return;
  const request=++generation;
  loading.value=true;error.value='';notice.value='';
  try{
    const bytes=new Uint8Array(await maps[0].arrayBuffer());
    if(request===generation)install(bytes,maps[0].name,false,maps[0]);
  }catch(reason){if(request===generation)error.value=reason?.message??String(reason);}
  finally{if(request===generation)loading.value=false;}
}
function tryExample(){
  if(!allowReplace())return;
  generation++;loading.value=false;encoding.value='auto';
  try{install(new TextEncoder().encode(example),'workshop-yard.map',true);}
  catch(reason){error.value=reason?.message??String(reason);}
}
function renderState(state,parsed){
  preview.value=parsed??parseValve220Map(state.bytes,{encoding:source.value.encoding});
  currentBytes.value=state.bytes;changeCount.value=state.count;
  selected.value=Math.min(state.entity,preview.value.entities.length-1);
  propertyIndex.value=state.property;
  brushIndex.value=Math.min(state.brush,(entity.value?.brushes.length??0)-1);
  faceIndex.value=Math.min(state.face,(brush.value?.faces.length??0)-1);
}
function applySourceEdit(edit){
  if(!preview.value)return;
  try{
    const before=capture();
    const bytes=writeValve220Map(preview.value,[edit]);
    if(same(bytes,before.bytes))return;
    const parsed=parseValve220Map(bytes,{encoding:source.value.encoding});
    const next={...before,bytes,count:before.count+1};
    if(edit.kind==='append-brush')next.brush=parsed.entities[edit.entity].brushes.length-1,next.face=0;
    renderState(next,parsed);
    undo.value=withHistory(undo.value,before);
    redo.value=[];error.value='';notice.value='Changed the local MAP draft.';
  }catch(reason){error.value=reason?.message??String(reason);}
}
function selectBrush(entityId,brushId){
  if(entityId!==selected.value){query.value='';selectEntity(entityId);}
  brushIndex.value=brushId;
  faceIndex.value=0;
}
function applyField(){
  if(!field.value)return;
  let value=String(fieldText.value);
  if(vectorLabels.value){
    const checked=vec(vector.value.join(' '));
    if(!checked||!checked.every((item,i)=>String(vector.value[i]).trim().length&&Math.abs(Number(item))<=1048576)){
      error.value='Enter three finite coordinates or angles within ±1,048,576.';return;
    }
    value=checked.join(' ');
  }else if(scalarNumber.value&&(!value.trim()||!Number.isFinite(Number(value))||Math.abs(Number(value))>360000)){
    error.value='Enter a finite angle within ±360,000 degrees.';return;
  }
  const i=selected.value,j=propertyIndex.value;
  applySourceEdit({kind:'property',entity:i,property:j,value});
}
function applyMaterial(){
  if(!face.value)return;
  applySourceEdit({kind:'material',entity:selected.value,brush:brushIndex.value,face:faceIndex.value,material:material.value});
}
function history(reverse){
  const from=reverse?redo:undo,to=reverse?undo:redo;
  if(!from.value.length)return;
  const before=capture();
  try{
    renderState(from.value.at(-1));to.value=withHistory(to.value,before);from.value=from.value.slice(0,-1);
    notice.value=reverse?'Redid the MAP edit.':'Undid the MAP edit.';error.value='';
  }catch(reason){error.value=reason?.message??String(reason);}
}
function reset(){
  if(!edited.value)return;
  const before=capture();
  try{
    renderState({...before,bytes:originalBytes.value,count:0},source.value);
    undo.value=withHistory(undo.value,before);redo.value=[];error.value='';
    notice.value='Restored the original MAP bytes. You can undo this reset.';
  }catch(reason){error.value=reason?.message??String(reason);}
}
function save(bytes,filename){
  const url=URL.createObjectURL(new Blob([bytes],{type:'application/octet-stream'}));
  const anchor=Object.assign(document.createElement('a'),{href:url,download:filename});anchor.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function download(){
  try{
    const stem=name.value.replace(/\.map$/i,'').replace(/[^a-z0-9._-]/gi,'_').slice(0,80)||'workshop';
    save(currentBytes.value,stem+(edited.value?'_edited':'_copy')+'.map');
  }catch(reason){error.value=reason?.message??String(reason);}
}
onBeforeUnmount(()=>{generation++;});
function getOpenDocumentStatus(file) {
  return hasOpenLocalFile(file) ? (edited.value ? 'edited' : 'open') : null;
}
function studioDocument(){return source.value?{name:name.value,file:currentLocalFile.value,stage:'edit'}:null}
function studioCommands(){return [{id:'GoldSrcMapWorkshop:export',label:'Download MAP copy',group:'Export',stage:'export',disabled:!!(!currentBytes.value),run:download}]}
defineExpose({openFiles,getOpenDocumentStatus,activateOpenLocalFile:hasOpenLocalFile,studioDocument,studioCommands});
</script>

<template>
  <section class="workshop" aria-label="Map Workshop editor">
    <div class="workshop-toolbar">
      <button type="button" :disabled="loading" @click="tryExample">Try the Workshop Yard source</button>
      <label>Source encoding
        <select v-model="encoding" aria-label="Source encoding">
          <option value="auto">Auto</option><option value="utf-8">UTF-8</option>
          <option value="windows-1252">Windows-1252</option><option value="windows-1251">Windows-1251</option>
        </select>
      </label>
    </div>
    <p class="workshop-muted">Valve 220 MAP source only, up to 8 MiB. The Workshop does not compile BSPs or open files named in a map. Your original stays untouched.</p>
    <p v-if="loading" role="status">Reading MAP source…</p>
    <p v-if="error" role="alert" class="workshop-warning">{{ error }}</p>
    <p v-if="notice" role="status">{{ notice }}</p>
    <GoldSrcStudioEmpty v-if="!preview" icon="maps" format="VALVE 220 / MAP SOURCE" title="Open editable map source">
      Use the folder button to open a MAP source. Inspect entities, brush faces and textures, then export an edited copy.
    </GoldSrcStudioEmpty>
    <template v-else>
      <header class="workshop-filebar">
        <h4>{{ name }}</h4>
        <span>{{ preview.entities.length }} entities · {{ totals.brushes }} brushes · {{ totals.faces }} faces · {{ preview.encoding }}</span>
        <span v-if="edited" class="workshop-badge">Local draft · {{ changeCount }} edit(s)</span>
      </header>
      <div class="workshop-toolbar">
        <button type="button" :disabled="!undo.length" @click="history(false)">Undo MAP edit</button>
        <button type="button" :disabled="!redo.length" @click="history(true)">Redo MAP edit</button>
        <button type="button" :disabled="!edited" @click="reset">Reset to original</button>
        <button type="button" class="workshop-primary" @click="download">Download MAP copy</button>
        <button v-if="sampleActive" type="button" @click="save(createDemoStudioWad(),'workshop-demo.wad')">Download sample WAD</button>
      </div>
      <GoldSrcMapWorkshopGeometry :document="preview" :entity-index="selected" :brush-index="brushIndex"
        @edit="applySourceEdit" @select="selectBrush" @error="error=$event" />
      <div class="workshop-grid">
        <section class="workshop-pane" aria-label="Workshop Outliner">
          <h4>Outliner</h4>
          <label>Find an entity<input v-model="query" type="search" aria-label="Find an entity" /></label>
          <GoldSrcBspEntityList :entities="filtered" :selection="selected" :count-id="countId" @select="selectEntity">
            <template #description="{entity:entry}"><small>{{ entry.brushCount }} brush(es)</small></template>
          </GoldSrcBspEntityList>
          <p :id="countId" class="workshop-muted">{{ filtered.length }} entities shown</p>
        </section>
        <section v-if="entity" class="workshop-pane" aria-label="Workshop Inspector">
          <h4>#{{ selected }} {{ rows[selected].classname }}</h4>
          <p class="workshop-muted">Existing entity properties</p>
          <label v-if="fields.length">Property
            <select v-model="propertyIndex" aria-label="MAP property">
              <option v-for="row in fields" :key="row.index" :value="row.index">{{ row.key }} · #{{ row.index + 1 }}</option>
            </select>
          </label>
          <div v-if="field">
            <div v-if="vectorLabels" class="workshop-vector">
              <label v-for="(label,i) in vectorLabels" :key="label">{{ label }}
                <input v-model="vector[i]" type="number" step="any" :aria-label="'MAP '+label" />
              </label>
            </div>
            <label v-else>Value<input v-model="fieldText" :type="scalarNumber?'number':'text'" step="any" maxlength="4095" aria-label="MAP property value" /></label>
            <button type="button" @click="applyField">Apply property edit</button>
          </div>
          <p v-else class="workshop-muted">No editable property on this entity.</p>
          <div v-if="entity.brushes.length" class="workshop-brush">
            <label>Brush
              <select v-model="brushIndex" aria-label="MAP brush">
                <option v-for="(candidate,i) in entity.brushes" :key="i" :value="i">#{{ i + 1 }} · {{ candidate.faces.length }} faces</option>
              </select>
            </label>
            <label>Face
              <select v-model="faceIndex" aria-label="MAP face">
                <option v-for="(candidate,i) in brush?.faces ?? []" :key="i" :value="i">#{{ i + 1 }} · {{ candidate.material }}</option>
              </select>
            </label>
            <div v-if="face">
              <label>Texture name<input v-model="material" aria-label="MAP texture name" maxlength="15" spellcheck="false" /></label>
              <button type="button" @click="applyMaterial">Apply face texture</button>
              <details>
                <summary>Face geometry (read-only)</summary>
                <dl>
                  <dt>Plane points</dt><dd>{{ face.points.map(point=>point.join(' ')).join(' · ') }}</dd>
                  <dt>Texture U / V</dt><dd>{{ face.uAxis.join(' ') }} / {{ face.vAxis.join(' ') }}</dd>
                  <dt>Rotation / scale</dt><dd>{{ face.rotation }}° / {{ face.scale.join(' ') }}</dd>
                </dl>
              </details>
            </div>
          </div>
        </section>
      </div>
    </template>
  </section>
</template>
<style scoped>
.workshop { display:grid; gap:.65rem; min-width:0; }
.workshop p,.workshop h4 { margin:0; overflow-wrap:anywhere; }
.workshop-toolbar,.workshop-filebar { display:flex; flex-wrap:wrap; align-items:center; gap:.4rem .65rem; }
.workshop-filebar h4,.workshop-pane h4 { font-size:.9rem; }
.workshop-filebar span,.workshop-muted { color:var(--sl-color-gray-3); font-size:.8rem; }
.workshop-badge { border:1px solid var(--sl-color-accent); padding:.12rem .38rem; border-radius:.3rem; }
.workshop-warning { color:#e6ab55; }
.workshop-grid { display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1.3fr); gap:.65rem; }
.workshop-pane { display:grid; align-content:start; gap:.4rem; min-width:0; padding:.6rem; border:1px solid var(--sl-color-gray-5); border-radius:.45rem; background:var(--sl-color-bg-sidebar); }
.workshop-pane label { display:grid; min-width:0; gap:.22rem; }
.workshop-pane label+button,.workshop-vector+button,.workshop-brush details { margin-top:.4rem; }
.workshop-vector { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:.4rem; }
.workshop-brush { display:grid; gap:.35rem; border-top:1px solid var(--sl-color-gray-5); padding-top:.45rem; }
.workshop select,.workshop input:not([type=file]) { min-width:0; max-width:100%; box-sizing:border-box; color:inherit; background:var(--sl-color-bg); padding:.32rem .42rem; border:1px solid var(--sl-color-gray-4); border-radius:.32rem; font:inherit; }
.workshop-pane select,.workshop-pane input { width:100%; }
.workshop button { cursor:pointer; padding:.36rem .62rem; min-height:2.4rem; color:inherit; border:1px solid var(--sl-color-gray-4); background:var(--sl-color-bg-nav); border-radius:.4rem; font:600 .82rem var(--sl-font); }
.workshop button.workshop-primary { color:var(--sl-color-accent-high); background:var(--sl-color-accent-low); border-color:var(--sl-color-accent); }
.workshop button:disabled { opacity:.55; cursor:not-allowed; }
.workshop button:focus-visible { outline:2px solid var(--sl-color-text-accent); outline-offset:2px; }
.workshop dt,.workshop dd { font-size:.75rem; overflow-wrap:anywhere; }
.workshop dd { margin:0 0 .28rem; }
@media (max-width:680px) { .workshop-grid { grid-template-columns:minmax(0,1fr); } }
</style>
