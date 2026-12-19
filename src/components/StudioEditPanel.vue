<script setup>
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue';
import { inspectStudioEditFields, applyStudioEdits, readStudioTextureImage, decodeIndexedBmp, encodeIndexedBmp } from '../lib/model-viewer/studio-edit.mjs';

import { HITBOX_AXES, hitboxBoneLabel, hitboxRecordLabel, readHitboxDraft } from '../lib/model-viewer/studio-hitbox-draft.mjs';

const props = defineProps({ bytes: Uint8Array, bones: Array, textureBytes: Uint8Array, sequenceIndex: Number, textureIndex: Number, revisions: Number, redoCount: Number });
const emit = defineEmits(['change','undo','redo','download','hitbox-selection','hitbox-preview']);
const selected = ref('sequences');
const index = ref(0);
const warning = ref('');
const selectedEvent = ref(0);
const eventFields = reactive({frame:0,event:0,type:0,options:''});
const fields = computed(() => {
  try { return props.bytes ? inspectStudioEditFields(props.bytes) : null; } catch { return null; }
});
const textureFields = computed(() => {
  if (!props.textureBytes) return fields.value;
  try { return inspectStudioEditFields(props.textureBytes); } catch { return null; }
});
const scopes = {
  sequences: [['name','Name','text'],['fps','Frames per second','number'],['loop','Loop','check'],['activity','Activity','number'],['activityWeight','Activity weight','number'],['linearMovement','Linear movement XYZ','vec'],['min','Bounds min XYZ','vec'],['max','Bounds max XYZ','vec']],
  hitboxes: [],
  textures: [['name','Name','text'],['flags','Flags (decimal)','number']],
  attachments: [['name','Name','text'],['bone','Bone','number'],['origin','Origin XYZ','vec']],
  boneControllers: [['start','Start','number'],['end','End','number'],['rest','Rest','number']],
  model: [['modelFlags','Model flags (decimal)','number'],['eyePosition','Eye position XYZ','vec'],['hullMin','Hull min XYZ','vec'],['hullMax','Hull max XYZ','vec'],['clipMin','Clip min XYZ','vec'],['clipMax','Clip max XYZ','vec']],
};
const currentFields = computed(() => selected.value === 'textures' ? textureFields.value : fields.value);
const rows = computed(() => currentFields.value?.[selected.value] ?? []);
const values = reactive({});
const hitboxDraft = reactive({ bone: '', group: '', min: [], max: [] });
const record = computed(() => selected.value === 'model' ? currentFields.value : rows.value[index.value]);
function reset() {
  const entry = record.value;
  warning.value = '';
  if (!entry) return;
  if (selected.value === 'hitboxes') {
    Object.assign(hitboxDraft, { bone: entry.bone, group: entry.group, min: [...entry.min], max: [...entry.max] });
    return;
  }
  for (const [key,,type] of scopes[selected.value]) {
    const value = entry[key];
    values[key] = type === 'vec' && value != null ? Array.from(value).join(', ') : value;
  }
}
watch([selected,index,fields,textureFields], reset, { immediate:true });
const hitboxSelection = computed(() => selected.value === 'hitboxes' && record.value ? index.value : null);
const hitboxState = computed(() => {
  if (hitboxSelection.value == null) return { preview:null, error:'' };
  try { return { preview:readHitboxDraft(hitboxDraft, index.value, props.bones), error:'' }; }
  catch (error) { return { preview:null, error:error.message }; }
});
watch(hitboxSelection, value => emit('hitbox-selection', value), { flush:'post' });
watch(hitboxState, ({preview}) => emit('hitbox-preview', preview), { flush:'post' });
onBeforeUnmount(() => {
  emit('hitbox-selection', null);
  emit('hitbox-preview', null);
});

const editableEvent = computed(() => selected.value === 'sequences' ? record.value?.events?.[selectedEvent.value] : null);
watch(record, () => { selectedEvent.value = 0; });
watch(editableEvent, entry => {
  if (!entry) return;
  for (const key of ['frame','event','type','options']) eventFields[key] = entry[key];
}, {immediate:true});
function applyEvent() {
  try {
    if (!editableEvent.value) return;
    if (['frame','event','type'].some(key => eventFields[key] === '' || !Number.isInteger(Number(eventFields[key]))))
      throw Error('Frame, event ID and type must be integers.');
    emit('change',applyStudioEdits(props.bytes,{sequences:[{index:index.value,events:[{index:selectedEvent.value,...eventFields}]}]}),false);
    warning.value = '';
  } catch (reason) { warning.value = reason?.message ?? String(reason); }
}
function changeScope() {
  index.value = selected.value === 'sequences' ? Math.max(0,props.sequenceIndex ?? 0)
     : selected.value === 'textures' ? Math.max(0,props.textureIndex ?? 0) : 0;
  warning.value = '';
  reset();
}
function setHitboxBound(hitbox, side, axis, value) {
  if (hitbox !== hitboxSelection.value || !hitboxState.value.preview
    || !['min','max'].includes(side) || !HITBOX_AXES[axis] || !Number.isFinite(value)) return;
  // Match the exact representation written to the model on Apply.
  hitboxDraft[side][axis] = Math.fround(value);
}
defineExpose({ setHitboxBound });
function apply() {
  const changes = {};
  try {
    if (selected.value === 'hitboxes') {
      if (!hitboxState.value.preview) return;
      emit('change', applyStudioEdits(props.bytes, { hitboxes:[hitboxState.value.preview] }), false);
      warning.value = '';
      return;
    }
    for (const [key,label,type] of scopes[selected.value]) {
      const current = record.value[key];
      if (current == null) continue;
      const value = values[key];
      if (type === 'vec') {
        const parts = String(value).trim().split(/[\s,]+/);
        if (parts.length !== 3 || parts.some(p => !p || !Number.isFinite(Number(p)))) throw Error(label + ' must contain three finite numbers.');
        changes[key] = parts.map(Number);
      } else if (type === 'number') {
        if (value === '' || !Number.isFinite(Number(value))) throw Error(label + ' must be a finite number.');
        changes[key] = Number(value);
      } else if (type === 'check') changes[key] = Boolean(value);
      else changes[key] = String(value);
    }
    const editingTexture = selected.value === 'textures' && Boolean(props.textureBytes);
    const patch = selected.value === 'model' ? changes : { [selected.value]: [{ index:index.value, ...changes }] };
    emit('change', applyStudioEdits(editingTexture ? props.textureBytes : props.bytes, patch), editingTexture);
    warning.value = '';
  } catch (reason) { warning.value = reason?.message ?? String(reason); }
}
async function importBmp(event) {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file) return;
  try {
    if (file.size > 32 * 1024 * 1024) throw Error('The BMP exceeds 32 MiB.');
    const image = decodeIndexedBmp(new Uint8Array(await file.arrayBuffer()));
    const from = props.textureBytes || props.bytes;
    emit('change', applyStudioEdits(from, { textures:[{index:index.value,image}] }), Boolean(props.textureBytes));
    warning.value = '';
  } catch (reason) { warning.value = reason?.message ?? String(reason); }
}
function exportBmp() {
  try {
    const image = readStudioTextureImage(props.textureBytes || props.bytes,index.value);
    const bytes = encodeIndexedBmp(image);
    emit('download', bytes, (record.value?.name || 'texture').replace(/\.[^.]*$/, '') + '.bmp', 'image/bmp');
  } catch (reason) { warning.value = reason?.message ?? String(reason); }
}
</script>

<template>
  <div v-if="fields" class="edit-panel">
    <p>Edits are applied to a local copy. Download the revised files to keep them.</p>
    <div class="edit-controls">
      <button type="button" :disabled="!revisions" @click="emit('undo')">Undo</button>
      <button type="button" :disabled="!redoCount" @click="emit('redo')">Redo</button>
      <button type="button" @click="emit('download')">Download MDL</button>
      <button v-if="textureBytes" type="button" @click="emit('download',textureBytes,'','application/octet-stream')">Download texture companion</button>
    </div>
    <label>Section
      <select aria-label="Section" v-model="selected" @change="changeScope">
        <option value="model">Model</option><option value="sequences">Sequences</option>
        <option value="hitboxes">Hitboxes</option><option value="textures">Textures</option>
        <option value="attachments">Attachments</option><option value="boneControllers">Bone controllers</option>
      </select>
    </label>
    <label v-if="selected !== 'model' && rows.length">{{ selected === 'hitboxes' ? 'Hitbox' : 'Record' }}
      <select v-model.number="index"><option v-for="(row,i) in rows" :key="i" :value="i">{{ selected === 'hitboxes' ? hitboxRecordLabel(bones, row, i) : `#${i} · ${row.name || row.group || row.bone || ''}` }}</option></select>
    </label>
    <form v-if="record" @submit.prevent="apply">
      <template v-if="selected === 'hitboxes'">
        <p class="hitbox-hint">Bounds are relative to the selected bone, in model units. Valid changes appear in the viewport before you apply them.</p>
        <div class="hitbox-meta">
          <label>Bone
            <select v-if="bones?.length" v-model.number="hitboxDraft.bone">
              <option v-for="(_,i) in bones" :key="i" :value="i">{{ hitboxBoneLabel(bones, i) }}</option>
            </select>
            <input v-else v-model.number="hitboxDraft.bone" type="number" step="1" min="0" />
          </label>
          <label>Hit group <input v-model.number="hitboxDraft.group" type="number" step="1" min="0" max="2147483647" /></label>
        </div>
        <fieldset v-for="[key,title] in [['min','Minimum'],['max','Maximum']]" :key="key" class="hitbox-bound">
          <legend>{{ title }}</legend>
          <label v-for="(axis,i) in HITBOX_AXES" :key="axis">{{ axis }}
            <input v-model.number="hitboxDraft[key][i]" :aria-label="`${title} ${axis}`" type="number" step="any" />
          </label>
        </fieldset>
        <p v-if="hitboxState.error" class="hitbox-hint" role="status">{{ hitboxState.error }}</p>
      </template>
      <template v-for="[key,label,type] in scopes[selected]" :key="key">
        <label v-if="record[key] != null">
          <span>{{ label }}</span>
          <input v-if="type==='check'" v-model="values[key]" type="checkbox" />
          <input v-else-if="type==='number'" v-model.number="values[key]" type="number" step="any" />
          <input v-else v-model="values[key]" type="text" spellcheck="false" />
        </label>
      </template>
      <button type="submit" :disabled="selected === 'hitboxes' && !hitboxState.preview">Apply changes</button>
    </form>
    <p v-else>No editable records in this section.</p>
    <details v-if="editableEvent">
      <summary>Sequence event properties</summary>
      <label>Event record
        <select v-model.number="selectedEvent"><option v-for="(entry,i) in record.events" :key="i" :value="i">#{{ i }} · frame {{ entry.frame }} · event {{ entry.event }}</option></select>
      </label>
      <form @submit.prevent="applyEvent">
        <label>Frame <input v-model.number="eventFields.frame" type="number" step="1" min="0" /></label>
        <label>Event ID <input v-model.number="eventFields.event" type="number" step="1" /></label>
        <label>Event type <input v-model.number="eventFields.type" type="number" step="1" /></label>
        <label>Options <input v-model="eventFields.options" type="text" /></label>
        <button type="submit">Apply event changes</button>
      </form>
    </details>
    <div v-if="selected==='textures' && record" class="edit-controls">
      <label>Replace with 8-bit BMP <input type="file" accept=".bmp,image/bmp" @change="importBmp" /></label>
      <button type="button" @click="exportBmp">Export indexed BMP</button>
    </div>
    <p v-if="warning" role="alert">{{ warning }}</p>
  </div>
</template>

<style scoped>
.edit-panel label { display:grid; gap:.2rem; margin:.4rem 0; font-size:.82rem; }
.edit-panel input,.edit-panel select,.edit-panel button { max-width:100%; min-width:0; color:inherit; font:inherit; }
.edit-panel input:not([type=checkbox]),.edit-panel select,.edit-panel button { border:1px solid var(--sl-color-gray-5); border-radius:.35rem; background:var(--sl-color-bg-nav); padding:.25rem .4rem; }
.edit-controls { display:flex; flex-wrap:wrap; gap:.3rem; }
.hitbox-hint { font-size:.82rem; margin:.4rem 0; }
.hitbox-meta { display:grid; grid-template-columns:minmax(0, 2fr) minmax(0, 1fr); gap:.4rem; }
.hitbox-bound { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:.4rem; min-inline-size:0; margin:.4rem 0; border:1px solid var(--sl-color-gray-5); border-radius:.35rem; padding:0 .4rem; }
.hitbox-bound legend { padding:0 .2rem; font-size:.82rem; }
.hitbox-bound label { margin:.2rem 0 .4rem; }
.hitbox-meta input,.hitbox-meta select,.hitbox-bound input { width:100%; }
</style>
