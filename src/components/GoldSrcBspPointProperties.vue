<script setup>
import { computed,ref,watch } from 'vue';
import { BSP_POINT_BATCH_LIMIT } from '../lib/goldsrc-assets/studio-bsp-point-fields.mjs';
const props=defineProps({
  fields:{type:Array,required:true},links:{type:Object,required:true},editing:Boolean,
  className:{type:String,required:true},batch:{type:Object,required:true},resources:{type:Object,required:true},
});
const emit=defineEmits(['edit','apply','apply-class','inspect']);
const batchKey=ref(''),batchValue=ref(''),batchTouched=ref(false);
const batchField=computed(()=>props.batch.fields.find(field=>field.key===batchKey.value));
watch(()=>props.batch, batch=>{
  if(!batch.fields.some(field=>field.key===batchKey.value))batchKey.value=batch.fields[0]?.key??'';
},{immediate:true});
watch(batchField, field=>{
  batchValue.value=field?.mixed?(field.type==='choices'?null:''):field?.value??'';
  batchTouched.value=false;
},{immediate:true});
const resourceLabels={
  present:'In opened map package',stock:'Listed in stock catalog',ambiguous:'Ambiguous paths in opened map package',
  absent:'Not found in scanned sources',unscanned:'Not checked: no eligible source index',
  unavailable:'Not checked: stock index unavailable',invalid:'Invalid or unsupported game path',
};
const key=ref(''), value=ref('');
const selected=computed(()=>props.fields.find(field=>field.key===key.value));
watch(()=>props.fields,fields=>{
  if(!fields.some(field=>field.key===key.value))key.value=fields[0]?.key??'';
},{immediate:true});
watch(selected,field=>{value.value=field?.value??'';},{immediate:true});
const groups=computed(()=>[['Outgoing target',props.links.outgoing],['Incoming references',props.links.incoming]]);
</script>
<template>
  <div class="point-panel" aria-label="FGD point properties">
    <button v-if="fields.length&&!editing" type="button" @click="emit('edit')">Edit point properties</button>
    <div v-if="fields.length&&editing" class="point-fields">
      <label>FGD property
        <select v-model="key" aria-label="FGD property">
          <option v-for="field in fields" :key="field.key" :value="field.key">{{ field.label }} · {{ field.key }}</option>
        </select>
      </label>
      <template v-if="selected">
        <p v-if="selected.description">{{ selected.description }}</p>
        <label>Property value
          <select v-if="selected.type==='choices'" v-model="value" aria-label="Property value">
            <option v-for="option in selected.options" :key="option.value" :value="option.value">{{ option.label }}</option>
          </select>
          <input v-else v-model="value" aria-label="Property value" maxlength="1024" spellcheck="false"
            :inputmode="selected.type==='float'?'decimal':['integer','flags'].includes(selected.type)?'numeric':'text'" />
        </label>
        <button type="button" :disabled="value===selected.value" @click="emit('apply',key,value)">Apply property</button>
      </template>
      <p>Changes are saved in the BSP copy. Runtime effects and dependencies are not simulated here.</p>
      <p v-if="selected?.key==='_light'">This edits the light entity value only; baked BSP lighting is not recomputed.</p>
    </div>
    <details v-if="batch.count>1">
      <summary>Edit exact class · {{ batch.count }} {{ className }}</summary>
      <p>Applies to the whole exact class, regardless of Outliner filter. Other classes are untouched.</p>
      <p v-if="batch.count>BSP_POINT_BATCH_LIMIT">Class edit is limited to {{ BSP_POINT_BATCH_LIMIT }} entities. Edit entities individually.</p>
      <p v-else-if="!batch.fields.length">No existing editable property is shared by all {{ batch.count }} entities.</p>
      <button v-else-if="!editing" type="button" @click="emit('edit')">Enable exact-class edit</button>
      <div v-else-if="batchField" class="point-fields">
        <label>Shared FGD property
          <select v-model="batchKey" aria-label="Shared FGD property">
            <option v-for="field in batch.fields" :key="field.key" :value="field.key">{{ field.label }} · {{ field.key }}</option>
          </select>
        </label>
        <p v-if="batchField.mixed">Current values differ. Applying replaces them all.</p>
        <label>New exact-class value
          <select v-if="batchField.type==='choices'" v-model="batchValue" aria-label="New exact-class value" @change="batchTouched=true">
            <option v-if="batchField.mixed" disabled :value="null">Choose a new value</option>
            <option v-for="option in batchField.options" :key="option.value" :value="option.value">{{ option.label }}</option>
          </select>
          <input v-else v-model="batchValue" aria-label="New exact-class value" maxlength="1024" spellcheck="false" @input="batchTouched=true" />
        </label>
        <button type="button" :disabled="!batchTouched||(!batchField.mixed&&batchValue===batchField.value)"
          @click="emit('apply-class',batchKey,batchValue,batch.count)">Apply to all {{ batch.count }} {{ className }}</button>
        <p v-if="batchField.key==='_light'">This does not recompute baked BSP lighting.</p>
      </div>
    </details>
    <details v-if="resources.total">
      <summary>Literal file references · {{ resources.total }}</summary>
      <p>Checks existing indexes only. The game installation and runtime dependencies are not scanned.</p>
      <ul>
        <li v-for="(row,index) in resources.rows" :key="index">
          <p>{{ row.key }}: <code>{{ row.path ?? row.value }}</code> · {{ resourceLabels[row.status] }}</p>
        </li>
      </ul>
      <p v-if="resources.total>resources.rows.length">Showing {{ resources.rows.length }} of {{ resources.total }} references.</p>
    </details>
    <details v-if="links.outgoing.name||links.incoming.name" open>
      <summary>Literal BSP target links</summary>
      <template v-for="[title,group] in groups" :key="title">
        <div v-if="group.name">
          <p>{{ title }}: <code>{{ group.name }}</code> · {{ group.total }} {{ group.total===1 ? 'match' : 'matches' }}</p>
          <p v-if="!group.total">{{ title==='Outgoing target' ? 'Unresolved in this BSP. Runtime targets are not checked.' : 'No literal reference in this BSP.' }}</p>
          <ul v-else>
            <li v-for="entry in group.rows" :key="entry.index">
              <button type="button" @click="emit('inspect',entry.index)">#{{ entry.index }} {{ entry.classname }}{{ entry.self ? ' (self)' : '' }}</button>
            </li>
          </ul>
          <p v-if="group.total>group.rows.length">Showing {{ group.rows.length }} of {{ group.total }} matches.</p>
        </div>
      </template>
    </details>
  </div>
</template>
<style scoped>
.point-panel { margin-block:.45rem; display:grid; gap:.3rem; justify-items:start; min-width:0; }
.point-fields { display:grid; gap:.3rem; width:100%; min-width:0; }
.point-fields label { display:grid; min-width:0; font-size:.75rem; }
.point-fields input,.point-fields select { width:100%; min-width:0; box-sizing:border-box; }
.point-panel p { margin:.12rem 0; font-size:.74rem; color:var(--sl-color-gray-2); overflow-wrap:anywhere; }
.point-panel ul { margin:.2rem 0; padding:0; list-style:none; }
.point-panel button,.point-panel summary { cursor:pointer; font-size:.76rem; max-width:100%; }
.point-panel button:disabled { cursor:not-allowed; }
</style>
