<script setup>
import { computed, nextTick, onBeforeUnmount, reactive, ref, shallowRef, watch } from 'vue';
import { BSP_MAX_BYTES, parseStudioBsp } from '../lib/goldsrc-assets/studio-bsp.mjs';
import { createStudioWorkshopMap } from '../lib/goldsrc-assets/studio-bsp-workshop.mjs';
import { decodeIndexedBmp } from '../lib/model-viewer/studio-edit.mjs';
import {
  createOverviewBundle, createOverviewProjection, fitOverviewFrame, isOverviewGreen,
  normalizeOverviewFrame, overviewMapName, OVERVIEW_WIDTH, OVERVIEW_HEIGHT, parseOverviewDescriptor,
} from '../lib/goldsrc-assets/studio-overview.mjs';
import './workbench/workbench.css';

const props=defineProps({active:{type:Boolean,default:true},currentBsp:{type:Object,default:null}});
const image=shallowRef(null), bsp=shallowRef(null);
const imageName=ref(''), bspName=ref(''), settingsName=ref(''), mapName=ref('');
const source=ref('image'), showOutline=ref(true), busy=ref(false), message=ref(''), error=ref('');
const frame=reactive({x:0,y:0,z:0,height:0,zoom:1,rotated:true,inset:undefined});
const cursor=shallowRef(null), canvas=ref(null), overlay=ref(null);
const imports={image:0,bsp:0,settings:0};
let frameRequest=0, disposed=false;
const limitBytes=16*1024*1024, outlineLimit=150000;
const clampColor=(r,g,b,a)=>a<128||isOverviewGreen(r,g,b)?0:255;
const projection=computed(()=>{
  try {return createOverviewProjection(frame)} catch {return null}
});
const validation=computed(()=>{
  try {return {name:overviewMapName(mapName.value),frame:normalizeOverviewFrame(frame),error:''}}
  catch(problem) {return {error:problem.message}}
});
const visibleSource=computed(()=>source.value==='bsp' ? Boolean(bsp.value) : Boolean(image.value));
const coverage=computed(()=>{
  if(!projection.value||!bsp.value) return null;
  const {min,max}=projection.value, b=bsp.value.bounds;
  return b.min[0]>=min[0]&&b.min[1]>=min[1]&&b.max[0]<=max[0]&&b.max[1]<=max[1];
});
const coordinate=n=>Number.isFinite(n)?Number(n.toFixed(2)).toString():'—';
function inferName(name) {
  if(mapName.value) return;
  try {mapName.value=overviewMapName(name)} catch { /* Do not generate unsafe paths. */ }
}
function fileOf(event) {
  const file=event.target.files?.[0];
  event.target.value='';
  return file;
}
function installBounds(map,name,generate=false) {
  const before=Boolean(visibleSource.value);
  const fitted=fitOverviewFrame(map.bounds,{rotated:true});
  bsp.value=map;bspName.value=name;
  if(generate||!before) {
    source.value='bsp';
    Object.assign(frame,{...fitted,inset:undefined,decals:undefined});
  }
  inferName(name);
}
async function loadBsp(event) {
  const file=fileOf(event);
  if(!file) return;
  const current=++imports.bsp;
  try {
    if(file.size>BSP_MAX_BYTES) throw Error('BSP exceeds the 128 MiB inspection limit.');
    const bytes=await file.arrayBuffer();
    if(disposed||current!==imports.bsp) return;
    installBounds(parseStudioBsp(bytes),file.name);
    error.value='';message.value='BSP loaded locally.';
  } catch(problem) {if(!disposed&&current===imports.bsp) error.value=problem.message;}
}
function useCurrentBsp() {
  const panelMap=props.currentBsp;
  if(!panelMap?.map) return;
  ++imports.bsp;
  try {
    installBounds(panelMap.map,panelMap.name,!image.value);
    error.value='';message.value='Using the BSP currently opened in Maps.';
  } catch(problem) {error.value=problem.message;}
}
function sampleBsp() {
  ++imports.bsp;
  try {
    installBounds(parseStudioBsp(createStudioWorkshopMap()),'workshop_yard.bsp',true);
    mapName.value='workshop_yard';error.value='';message.value='Workshop Yard outline ready.';
  } catch(problem) {error.value=problem.message;}
}
async function loadSettings(event) {
  const file=fileOf(event);
  if(!file) return;
  const current=++imports.settings;
  try {
    if(file.size>65536) throw Error('Overview text must be 64 KiB or less.');
    const text=await file.text();
    if(disposed||current!==imports.settings) return;
    const parsed=parseOverviewDescriptor(text);
    Object.assign(frame,{inset:undefined,decals:undefined,...parsed.frame});
    settingsName.value=file.name;inferName(file.name);
    message.value='Imported framing. Select the corresponding image separately.'+(parsed.frame.decals?.length?' Existing CUSTOM decals will be carried through, not drawn here.':'');error.value='';
  } catch(problem) {if(!disposed&&current===imports.settings) error.value=problem.message;}
}
function dimensions(width,height) {
  if(width<4||height<3||width>4096||height>3072||width*height>4*1024*1024)
    throw Error('Choose an image within the 4 megapixel import limit.');
  if(width*3!==height*4) throw Error('The image must be 4:3. Crop it yourself so the map is not stretched.');
}
async function decodeImage(file) {
  const bytes=new Uint8Array(await file.arrayBuffer());
  let bitmap=null;
  const scratch=document.createElement('canvas');
  try {
    let width,height;
    const info=new DataView(bytes.buffer);
    if(bytes[0]===66&&bytes[1]===77) {
      if(bytes.length<54) throw Error('Incomplete BMP header.');
      dimensions(info.getInt32(18,true),Math.abs(info.getInt32(22,true)));
      const bmp=decodeIndexedBmp(bytes);
      ({width,height}=bmp);
      scratch.width=width;scratch.height=height;
      const ctx=scratch.getContext('2d',{alpha:true}), pixels=ctx.createImageData(width,height);
      for(let j=0;j<bmp.pixels.length;j++) {
        const a=bmp.pixels[j]*3,b=j*4;
        pixels.data[b]=bmp.palette[a];pixels.data[b+1]=bmp.palette[a+1];
        pixels.data[b+2]=bmp.palette[a+2];
        pixels.data[b+3]=255;
      }
      ctx.putImageData(pixels,0,0);
    } else {
      const signature=[137,80,78,71,13,10,26,10];
      if(bytes.length<33||!signature.every((v,i)=>bytes[i]===v)||info.getUint32(8)!==13||info.getUint32(12)!==0x49484452)
        throw Error('Choose a PNG or an uncompressed 8-bit BMP.');
      [width,height]=[info.getUint32(16),info.getUint32(20)];
      dimensions(width,height);
      bitmap=await createImageBitmap(new Blob([bytes],{type:'image/png'}));
      if(bitmap.width!==width||bitmap.height!==height) throw Error('Image decoder size mismatch.');
      scratch.width=width;scratch.height=height;
      scratch.getContext('2d',{alpha:true}).drawImage(bitmap,0,0);
    }
    const ctx=scratch.getContext('2d',{alpha:true}), masked=ctx.getImageData(0,0,width,height);
    for(let i=0;i<masked.data.length;i+=4)
      masked.data[i+3]=clampColor(masked.data[i],masked.data[i+1],masked.data[i+2],masked.data[i+3]);
    ctx.putImageData(masked,0,0);
    return scratch;
  } finally {bitmap?.close();}
}
async function loadImage(event) {
  const file=fileOf(event);
  if(!file) return;
  const current=++imports.image;
  try {
    if(file.size>limitBytes) throw Error('Image must be 16 MiB or less.');
    const decoded=await decodeImage(file);
    if(disposed||current!==imports.image) return;
    image.value=decoded;imageName.value=file.name;source.value='image';inferName(file.name);
    message.value='Image loaded locally. Verify its position against the framing.';error.value='';
  } catch(problem) {if(!disposed&&current===imports.image) error.value=problem.message;}
}
function fit() {
  try {
    const next=fitOverviewFrame(bsp.value?.bounds,{rotated:frame.rotated});
    Object.assign(frame,{...next,inset:undefined});error.value='';
    message.value=source.value==='image'?'BSP fitted. Check the image against the outline before export.':'BSP fitted with an 8% margin.';
  } catch(problem) {error.value=problem.message;}
}
function drawOutline(ctx,map,proj,color,lineWidth) {
  if(!map||!proj) return;
  const {worldEdges:edges,vertices}=map;
  const stride=2*Math.max(1,Math.ceil(edges.length/2/outlineLimit));
  ctx.beginPath();
  for(let i=0;i+1<edges.length;i+=stride) {
    const ia=edges[i]*3, ib=edges[i+1]*3;
    const uv=proj.toUv(vertices[ia],vertices[ia+1]), uv2=proj.toUv(vertices[ib],vertices[ib+1]);
    ctx.moveTo(uv[0]*OVERVIEW_WIDTH,uv[1]*OVERVIEW_HEIGHT);
    ctx.lineTo(uv2[0]*OVERVIEW_WIDTH,uv2[1]*OVERVIEW_HEIGHT);
  }
  ctx.strokeStyle=color;ctx.lineWidth=lineWidth;ctx.stroke();
}
function render() {
  frameRequest=0;
  if(!props.active||!canvas.value||!overlay.value) return;
  const ctx=canvas.value.getContext('2d',{alpha:true}), guide=overlay.value.getContext('2d',{alpha:true});
  ctx.clearRect(0,0,OVERVIEW_WIDTH,OVERVIEW_HEIGHT);
  guide.clearRect(0,0,OVERVIEW_WIDTH,OVERVIEW_HEIGHT);
  if(source.value==='image'&&image.value) {
    ctx.imageSmoothingEnabled=false;
    ctx.drawImage(image.value,0,0,OVERVIEW_WIDTH,OVERVIEW_HEIGHT);
    if(showOutline.value) drawOutline(guide,bsp.value,projection.value,'rgba(49, 224, 255, .9)',1.55);
  } else if(source.value==='bsp') {
    drawOutline(ctx,bsp.value,projection.value,'#b9d1db',2.2);
  }
}
function queueRender() {
  if(typeof requestAnimationFrame!=='undefined'&&!frameRequest) frameRequest=requestAnimationFrame(render);
}
watch([bsp,image,projection,source,showOutline,canvas,overlay,()=>props.active],queueRender,{flush:'post'});
onBeforeUnmount(()=>{disposed=true;if(frameRequest) cancelAnimationFrame(frameRequest);});
function locate(event) {
  const rect=canvas.value?.getBoundingClientRect();
  if(rect?.width&&rect.height) cursor.value=projection.value?.toWorld((event.clientX-rect.left)/rect.width,(event.clientY-rect.top)/rect.height)??null;
}
async function save() {
  if(busy.value||validation.value.error||!visibleSource.value) return;
  busy.value=true;message.value='';error.value='';
  try {
    await nextTick();await new Promise(resolve=>requestAnimationFrame(resolve));
    const {name,frame:settings,error:problem}=validation.value;
    if(problem||!visibleSource.value||disposed||!props.active) return;
    render();
    const rgba=canvas.value.getContext('2d',{alpha:true}).getImageData(0,0,OVERVIEW_WIDTH,OVERVIEW_HEIGHT).data;
    const {zip}=createOverviewBundle(name,settings,rgba);
    const url=URL.createObjectURL(new Blob([zip],{type:'application/zip'}));
    const link=document.createElement('a');link.href=url;link.download=name+'-overview.zip';link.click();
    setTimeout(()=>URL.revokeObjectURL(url),30000);
    message.value='Downloaded '+name+'-overview.zip. Extract both files into your game or mod’s overviews folder.';
  } catch(problem) {error.value=problem.message;}
  finally {busy.value=false;}
}
function studioDocument(){return {name:(mapName.value||'Map')+' (Overview)',stage:'edit'}}
function studioCommands(){return [{id:'GoldSrcOverviewEditor:export',label:'Download overview ZIP',group:'Export',stage:'export',disabled:!!(!visibleSource.value||!!validation.value.error||busy.value),run:save}]}
defineExpose({studioDocument,studioCommands})
</script>

<template>
  <section class="overview wb-kit" aria-label="GoldSrc spectator overview editor">
    <div class="overview-head">
      <div>
        <h3>Spectator overview</h3>
        <p>Prepare the bitmap and positioning file for a GoldSrc spectator or HLTV map. This does not change the in-play radar.</p>
      </div>
      <button type="button" class="overview-primary" :disabled="!visibleSource||Boolean(validation.error)||busy" @click="save">{{ busy?'Encoding…':'Download overview ZIP' }}</button>
    </div>

    <div class="overview-files">
      <label>Overview image <input type="file" accept=".bmp,.png,image/png,image/bmp" @change="loadImage" /><small>{{ imageName||'4:3 PNG or indexed BMP' }}</small></label>
      <label>BSP reference <input type="file" accept=".bsp" @change="loadBsp" /><small>{{ bspName||'Optional: align artwork or create an outline' }}</small></label>
      <button v-if="currentBsp" type="button" @click="useCurrentBsp">Use the open BSP map</button>
      <label>Overview settings <input type="file" accept=".txt,text/plain" @change="loadSettings" /><small>{{ settingsName||'Optional: import existing Valve-style framing' }}</small></label>
    </div>

    <div class="overview-grid">
      <div class="overview-main">
        <div class="overview-toolbar">
          <label>Artwork <select v-model="source" aria-label="Overview artwork"><option value="image" :disabled="!image">Uploaded image</option><option value="bsp" :disabled="!bsp">BSP outline draft</option></select></label>
          <label v-if="image && bsp && source==='image'"><input v-model="showOutline" type="checkbox" /> Show alignment guide</label>
          <button v-if="!bsp" type="button" @click="sampleBsp">Try Workshop Yard</button>
        </div>
        <div class="overview-stage" @pointermove="locate" @pointerleave="cursor=null">
          <canvas ref="canvas" :width="OVERVIEW_WIDTH" :height="OVERVIEW_HEIGHT" aria-label="Overview artwork preview"></canvas>
          <canvas ref="overlay" class="overview-guide" :width="OVERVIEW_WIDTH" :height="OVERVIEW_HEIGHT" aria-hidden="true"></canvas>
          <p v-if="!visibleSource" class="overview-empty">Open an overview image or use a BSP to create an outline draft.</p>
        </div>
        <p class="overview-readout">
          <span>1024 × 768 · indexed BMP</span>
          <span v-if="cursor">X {{ coordinate(cursor[0]) }} · Y {{ coordinate(cursor[1]) }}</span>
          <span v-else-if="projection">{{ coordinate(projection.unitsPerPixel) }} world units per pixel</span>
        </p>
        <p v-if="source==='bsp' && bsp" class="overview-note">BSP outline draft: world edges only. Floors can overlap; props and textures are not drawn. Review the result in-game.</p>
      </div>
      <aside class="overview-properties" aria-label="Overview framing">
        <h4>Map framing</h4>
        <label>Map name <input v-model="mapName" type="text" placeholder="de_example" maxlength="67" /></label>
        <div class="overview-fields">
          <label>Origin X <input v-model.number="frame.x" type="number" step="any" /></label>
          <label>Origin Y <input v-model.number="frame.y" type="number" step="any" /></label>
          <label>Zoom <input v-model.number="frame.zoom" type="number" min=".001" max="1000" step="any" /></label>
          <label>Camera origin Z <input v-model.number="frame.z" type="number" step="any" /></label>
          <label>Layer height <input v-model.number="frame.height" type="number" step="any" /></label>
          <label>Rotation
            <select v-model="frame.rotated">
              <option :value="true">1 · right is +X</option><option :value="false">0 · right is −Y</option>
            </select>
          </label>
        </div>
        <button v-if="bsp" type="button" @click="fit">Fit BSP bounds</button>
        <p v-if="projection" class="overview-note">Coverage: X {{ coordinate(projection.min[0]) }} to {{ coordinate(projection.max[0]) }} · Y {{ coordinate(projection.min[1]) }} to {{ coordinate(projection.max[1]) }}.</p>
        <p v-if="coverage===false" class="overview-warn">Some of the BSP is outside this frame. This may be intentional.</p>
        <p v-if="visibleSource&&validation.error" class="overview-warn">{{ validation.error }}</p>
        <p class="overview-note">Changing framing does not rotate or crop uploaded artwork. Transparent pixels and pure green are exported as the stock green key.</p>
      </aside>
    </div>
    <p v-if="error" class="overview-warn" role="alert">{{ error }}</p>
    <p v-if="message" class="overview-note" role="status">{{ message }}</p>
  </section>
</template>

<style scoped>
.overview { --overview-border:var(--sl-color-gray-5); --overview-panel:var(--sl-color-bg-nav); min-width:0; color:var(--sl-color-text); }
.overview h3,.overview h4,.overview p { margin:0; }
.overview h3 { font-size:1.04rem; }
.overview h4 { font-size:.92rem; }
.overview-head { display:flex; flex-wrap:wrap; justify-content:space-between; align-items:start; gap:.65rem; margin-block-end:.65rem; }
.overview-head p,.overview-note,.overview-warn { font-size:.8rem; }
.overview-note,.overview-files small,.overview-readout { color:var(--sl-color-gray-2); overflow-wrap:anywhere; }
.overview-warn { color:var(--sl-color-orange-high,#ffc371); }
.overview-files { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,13rem),1fr)); gap:.45rem; margin-block-end:.65rem; }
.overview-files label,.overview-properties { background:var(--overview-panel); border:1px solid var(--overview-border); border-radius:.42rem; padding:.46rem; min-width:0; }
.overview label { display:grid; gap:.2rem; font-size:.81rem; }
.overview input,.overview select,.overview button { min-width:0; max-width:100%; font:inherit; font-size:.82rem; color:inherit; }
.overview input:is([type=text],[type=number]),.overview select,.overview button { padding:.34rem .43rem; background:var(--sl-color-bg); border:1px solid var(--overview-border); border-radius:.34rem; }
.overview input[type=file] { width:100%; }
.overview button { cursor:pointer; }
.overview button:disabled { opacity:.54; cursor:not-allowed; }
.overview button.overview-primary { border-color:var(--sl-color-text-accent); font-weight:650; }
.overview-grid { display:grid; grid-template-columns:minmax(0,1.8fr) minmax(13rem,1fr); gap:.55rem; }
.overview-main,.overview-properties { display:grid; align-content:start; gap:.44rem; min-width:0; }
.overview-fields { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:.36rem; }
.overview-toolbar { display:flex; flex-wrap:wrap; align-items:center; gap:.35rem .65rem; }
.overview-toolbar label { display:flex; align-items:center; gap:.35rem; }
.overview-stage { position:relative; border:1px solid var(--overview-border); border-radius:.4rem; overflow:hidden; background:repeating-conic-gradient(#293340 0 25%,#202831 0 50%) 0 0/24px 24px; }
.overview-stage canvas { display:block; width:100%; height:auto; aspect-ratio:4/3; }
.overview-stage .overview-guide,.overview-empty { position:absolute; inset:0; pointer-events:none; }
.overview-empty { display:grid; place-content:center; text-align:center; font-size:.87rem; padding:1rem; color:#e4edf7; }
.overview-readout { display:flex; justify-content:space-between; flex-wrap:wrap; gap:.3rem; font: .73rem var(--sl-font-mono); }
.overview > :is(.overview-note,.overview-warn) { margin-block-start:.45rem; }
@media (max-width:45rem) { .overview-grid { grid-template-columns:minmax(0,1fr); } }
</style>
