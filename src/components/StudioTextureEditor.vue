<script setup>
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
import { readStudioTextureImage, decodeIndexedBmp, encodeIndexedBmp } from '../lib/model-viewer/studio-edit.mjs';
import { STUDIO_FLAGS, studioTextureRgba, studioTextureTeamRanges } from '../lib/model-viewer/studio-model.mjs';
import { checkStudioTextureDimensions, inspectStudioTexturePng, makeStudioTexturePngDraft,
  MDL_TEXTURE_IMPORT_LIMITS, setStudioPaletteColor } from '../lib/model-viewer/studio-texture-draft.mjs';

const props = defineProps({ bytes: Uint8Array, texture: Object, index: Number, previewActive: {type:Boolean,default:true} });
const emit = defineEmits(['preview','apply','download']);
const draft = shallowRef(null), png = shallowRef(null), paletteIndex = ref(0), alphaThreshold = ref(128);
const matte = ref('#000000'), busy = ref(false), warning = ref(''), label = ref('');
const preview = ref(null), paletteGrid = ref(null);
const masked = computed(() => Boolean(props.texture?.flags & STUDIO_FLAGS.MASKED));
const remap = computed(() => studioTextureTeamRanges(props.texture?.name));
const original = computed(() => {
  try { return readStudioTextureImage(props.bytes, props.index); } catch { return null; }
});
const shown = computed(() => draft.value ?? original.value);
const canPreview = computed(() => Boolean(shown.value && shown.value.width * shown.value.height <= MDL_TEXTURE_IMPORT_LIMITS.pixels));
const colorHex = computed(() => {
  const offset = paletteIndex.value * 3;
  return '#' + Array.from(shown.value?.palette.subarray(offset,offset+3) ?? [0,0,0])
    .map(n=>n.toString(16).padStart(2,'0')).join('');
});
const transparentEntry = computed(() => masked.value && paletteIndex.value === 255);
let generation = 0;
const rgb = hex => [1,3,5].map(offset=>parseInt(hex.slice(offset,offset+2),16));
function clearDraft() {
  generation++;
  busy.value = false; warning.value = ''; label.value = ''; draft.value = null; png.value = null;
}
function resetEditor() { clearDraft(); paletteIndex.value = 0; alphaThreshold.value = 128; matte.value = '#000000'; }
watch(() => [props.bytes, props.index, props.texture?.name, props.texture?.flags],resetEditor);
watch(() => [props.previewActive,props.index,draft.value,canPreview.value], () => {
  emit('preview', props.previewActive && canPreview.value && draft.value ? { index:props.index, image:draft.value } : null);
}, {flush:'post'});
onBeforeUnmount(() => { generation++; emit('preview',null); });
function render() {
  const value = shown.value;
  if (!value) return;
  if (preview.value && canPreview.value) {
    const { width,height } = value;
    if (preview.value.width!==width) preview.value.width=width;
    if (preview.value.height!==height) preview.value.height=height;
    const rgba = studioTextureRgba({...value,name:props.texture?.name,flags:props.texture?.flags ?? 0});
    const context=preview.value.getContext('2d');
    context?.putImageData(new ImageData(new Uint8ClampedArray(rgba.buffer),width,height),0,0);
  }
  const context = paletteGrid.value?.getContext('2d');
  if (!context) return;
  for (let i=0;i<256;i++) {
    const x=(i%16)*12, y=Math.floor(i/16)*8, at=i*3;
    context.fillStyle='rgb('+value.palette[at]+' '+value.palette[at+1]+' '+value.palette[at+2]+')';
    context.fillRect(x,y,12,8);
    if (i===255 && masked.value) {
      context.fillStyle='#fff'; context.fillRect(x,y,6,4); context.fillRect(x+6,y+4,6,4);
      context.fillStyle='#444'; context.fillRect(x+6,y,6,4); context.fillRect(x,y+4,6,4);
    }
    if (i===paletteIndex.value) {
      context.strokeStyle='#000'; context.lineWidth=2; context.strokeRect(x+1,y+1,10,6);
      context.strokeStyle='#fff'; context.lineWidth=1; context.strokeRect(x+.5,y+.5,11,7);
    }
  }
}
watch([shown,paletteIndex,masked,preview,paletteGrid], render,{flush:'post'});
function choosePalette(event) {
  const bounds = event.currentTarget.getBoundingClientRect();
  const x = Math.max(0,Math.min(15,Math.floor((event.clientX - bounds.left) / bounds.width * 16)));
  const y = Math.max(0,Math.min(15,Math.floor((event.clientY - bounds.top) / bounds.height * 16)));
  paletteIndex.value = y * 16 + x;
}
function chooseIndex(event) {
  paletteIndex.value = Math.max(0,Math.min(255,Math.trunc(Number(event.target.value)||0)));
  event.target.value = String(paletteIndex.value);
}
function changeColor(event) {
  if (!shown.value || transparentEntry.value) return;
  png.value = null;
  try {
    draft.value = setStudioPaletteColor(shown.value,paletteIndex.value,event.target.value);
    label.value = 'Palette edit'; warning.value='';
  } catch (reason) { warning.value = reason?.message ?? String(reason); }
}
async function decodePng(file,{width,height}) {
  let bitmap, href;
  try {
    if (typeof createImageBitmap === 'function') {
      try { bitmap = await createImageBitmap(file,{ imageOrientation:'none',colorSpaceConversion:'none',premultiplyAlpha:'none' }); }
      catch { /* Older browsers use the local object URL decoder below. */ }
    }
    if (!bitmap) {
      href=URL.createObjectURL(file);
      bitmap=await new Promise((resolve,reject) => {
        const image = new Image();
        image.onload=()=>resolve(image);
        image.onerror=()=>reject(Error('Could not decode the local PNG.'));
        image.src=href;
      });
    }
    if (bitmap.width!==width || bitmap.height!==height) throw Error('Decoded image does not match the PNG header.');
    const scratch=document.createElement('canvas');
    scratch.width=width; scratch.height=height;
    const ctx=scratch.getContext('2d',{willReadFrequently:true});
    if(!ctx) throw Error('Canvas 2D is not available.');
    ctx.drawImage(bitmap,0,0);
    return {width,height,rgba:ctx.getImageData(0,0,width,height).data};
  } finally { bitmap?.close?.(); if(href)URL.revokeObjectURL(href); }
}
function convertPng(decoded) {
  return makeStudioTexturePngDraft(decoded,original.value,{
    name:props.texture?.name, flags:props.texture?.flags, alphaThreshold:Number(alphaThreshold.value), matte:rgb(matte.value),
  });
}
watch([alphaThreshold,matte],()=>{
  if (!png.value || busy.value) return;
  try { draft.value=convertPng(png.value.decoded); warning.value=''; }
  catch(reason){warning.value=reason?.message??String(reason);}
});
async function importImage(event) {
  const file=event.target.files?.[0];
  event.target.value='';
  if (!file || !original.value) return;
  const token=++generation;
  busy.value=true;
  warning.value='';
  try {
    const isBmp=/\.bmp$/i.test(file.name);
    if(file.size>(isBmp?MDL_TEXTURE_IMPORT_LIMITS.bmpBytes:MDL_TEXTURE_IMPORT_LIMITS.pngBytes)) throw Error('That image exceeds the input size limit.');
    const bytes=new Uint8Array(await file.arrayBuffer());
    if(token!==generation)return;
    if(isBmp) {
      const replacement=decodeIndexedBmp(bytes);
      checkStudioTextureDimensions(original.value,replacement.width,replacement.height);
      png.value=null;
      draft.value=replacement;
    } else {
      const dimensions=inspectStudioTexturePng(bytes,original.value,props.texture?.name);
      const decoded=await decodePng(file,dimensions);
      if(token!==generation)return;
      const replacement=convertPng(decoded);
      png.value={decoded};
      draft.value=replacement;
    }
    label.value=file.name;
  } catch(reason){if(token===generation)warning.value=reason?.message??String(reason);}
  finally { if(token===generation)busy.value=false; }
}
function apply() {
  if (!draft.value || busy.value) return;
  emit('apply',draft.value);
}
function exportBmp() {
  if (!shown.value) return;
  try { emit('download',encodeIndexedBmp(shown.value),(props.texture?.name || 'texture').replace(/\.[^.]*$/,'')+'.bmp','image/bmp'); }
  catch(reason){warning.value=reason?.message??String(reason);}
}
void nextTick(render);
</script>

<template>
  <section v-if="original" class="studio-texture-editor" aria-label="Indexed texture editor">
    <header class="studio-texture-heading">
      <strong>Indexed texture</strong>
      <span>{{ original.width }} × {{ original.height }} · {{ masked ? 'Masked' : 'Opaque' }}</span>
    </header>
    <canvas v-if="canPreview" ref="preview" class="studio-texture-image" role="img" :aria-label="draft ? 'Draft indexed texture' : 'Original indexed texture'" />
    <p v-else class="studio-texture-hint">Preview is available up to 1,048,576 pixels. Indexed BMP replacement still works for larger textures.</p>
    <div class="studio-texture-palette">
      <canvas ref="paletteGrid" width="192" height="128" class="studio-texture-colors" aria-hidden="true" @click="choosePalette" />
      <label>Palette index <input type="number" min="0" max="255" step="1" :value="paletteIndex" @change="chooseIndex" /></label>
      <label>Palette color <input type="color" :value="colorHex" :disabled="transparentEntry || busy" @input="changeColor" /></label>
      <span v-if="transparentEntry" class="studio-texture-hint">Index 255 is transparent.</span>
    </div>
    <label class="studio-texture-file">
      {{ remap ? 'Replace with indexed BMP' : 'Replace with PNG or indexed BMP' }}
      <input type="file" :accept="remap ? '.bmp,image/bmp' : '.png,.bmp,image/png,image/bmp'" @change="importImage" />
    </label>
    <template v-if="!remap">
      <label v-if="masked" class="studio-texture-option">PNG alpha cutoff <input v-model.number="alphaThreshold" type="number" min="1" max="255" step="1" /></label>
      <label v-else class="studio-texture-option">PNG matte <input v-model="matte" type="color" /></label>
    </template>
    <p v-if="remap" class="studio-texture-hint">This texture uses reserved team-color indices. A prepared 8-bit BMP preserves its indices; PNG import would reorder them.</p>
    <p v-else-if="masked" class="studio-texture-hint">PNG pixels below the cutoff use transparent index 255; other pixels use up to 255 opaque colors. No partial alpha is stored.</p>
    <p v-else class="studio-texture-hint">Opaque textures use up to 256 colors. Transparent PNG pixels are flattened against the matte; use a masked texture for cutouts.</p>
    <p class="studio-texture-hint">Replacement must match the original dimensions. Apply updates your local working copy; the original file is untouched.</p>
    <p v-if="busy" class="studio-texture-hint" role="status">Preparing local image…</p>
    <p v-else-if="draft" class="studio-texture-hint" role="status">Draft: {{ label }}{{ draft.quantized ? ' (quantized)' : '' }}. Not applied yet.</p>
    <div class="studio-texture-actions">
      <button type="button" :disabled="!draft || busy" @click="apply">Apply texture</button>
      <button type="button" :disabled="!draft && !busy" @click="clearDraft">Discard draft</button>
      <button type="button" @click="exportBmp">Export indexed BMP</button>
    </div>
    <p v-if="warning" class="studio-texture-error" role="alert">{{ warning }}</p>
  </section>
</template>

<style scoped>
.studio-texture-editor { display:grid; gap:.45rem; min-width:0; border-top:1px solid var(--sl-color-gray-5); margin-block-start:.45rem; padding-block-start:.55rem; }
.studio-texture-heading,.studio-texture-actions { display:flex; flex-wrap:wrap; align-items:baseline; gap:.35rem .5rem; }
.studio-texture-heading span,.studio-texture-hint { color:var(--sl-color-gray-2); font-size:.75rem; overflow-wrap:anywhere; }
.studio-texture-hint,.studio-texture-error { margin:0; }
.studio-texture-error { color:var(--sl-color-red-high,#ff9292); overflow-wrap:anywhere; }
.studio-texture-image { display:block; width:100%; max-height:15rem; object-fit:contain; border:1px solid var(--sl-color-gray-5); border-radius:.35rem; image-rendering:pixelated;
  background:conic-gradient(#2c3643 25%,#3b4755 0 50%,#2c3643 0 75%,#3b4755 0) 0 0/14px 14px; }
.studio-texture-palette { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:.28rem .4rem; }
.studio-texture-colors { grid-column:1/-1; width:100%; max-width:18rem; aspect-ratio:3/2; display:block; image-rendering:pixelated; cursor:crosshair; }
.studio-texture-palette span { grid-column:1/-1; }
.studio-texture-editor label { display:grid; gap:.15rem; font-size:.75rem; min-width:0; }
.studio-texture-editor input,.studio-texture-editor button { min-width:0; max-width:100%; color:inherit; font:inherit; }
.studio-texture-editor input[type=color] { inline-size:100%; min-block-size:1.75rem; }
.studio-texture-editor button,.studio-texture-editor input:not([type=file]) { border:1px solid var(--sl-color-gray-5); border-radius:.32rem; background:var(--sl-color-bg-nav); padding:.25rem .4rem; }
.studio-texture-actions button { min-height:2rem; font-size:.75rem; }
@media (pointer:coarse) { .studio-texture-actions button { min-height:2.55rem; } }
</style>
