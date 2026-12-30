<script setup>
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import GoldSrcStudioIconButton from './GoldSrcStudioIconButton.vue'
import { SKY_FACES, SKY_SIZES, createSkyboxZip, decodeSkyTga, isSkyName, orientSkyFace, projectSkyPanorama, skyFaceFromName } from '../lib/goldsrc-assets/studio-skybox.mjs'

const fileTypes = 'image/png,image/jpeg,image/webp,image/bmp,image/avif,.tga'
const facePicker = ref(null), batchPicker = ref(null), panoPicker = ref(null)
const pickedSide = ref('ft')
const selectedSide = ref('ft')
const faceOrder = ['up','rt','ft','lf','bk','dn'].map(id=>SKY_FACES.find(([side])=>id===side))
const faceLabel = computed(()=>SKY_FACES.find(([id])=>id===selectedSide.value)?.[1] ?? 'Front')
const name = ref('custom_sky'), size = ref(256), heading = ref(0)
const originals = shallowRef({}), panorama = shallowRef(null)
const transforms = ref({}), busy = ref(false), error = ref(''), status = ref('')
const canvases = new Map()
let revision = 0

const output = computed(() => {
  const result = panorama.value ? projectSkyPanorama(panorama.value, size.value, heading.value) : {}
  for (const [side] of SKY_FACES) {
    const source = originals.value[side]
    if (source) result[side] = resizeFace(source, size.value)
    if (result[side] && transforms.value[side]) {
      const { turns, mirror } = transforms.value[side]
      result[side] = orientSkyFace(result[side], size.value, turns, mirror)
    }
  }
  return result
})
const ready = computed(() => SKY_FACES.every(([side]) => output.value[side]) && isSkyName(name.value))
const count = computed(() => Object.keys(output.value).length)

function canvasOf(width, height) {
  const canvas = document.createElement('canvas')
  canvas.width = width; canvas.height = height
  return canvas
}
function contextOf(canvas) {
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) throw Error('Canvas images are unavailable in this browser.')
  return context
}
function resizeFace(img, target) {
  if (img.width === target) return img.pixels
  const source = canvasOf(img.width,img.height), dest = canvasOf(target,target)
  contextOf(source).putImageData(new ImageData(img.pixels,img.width,img.height),0,0)
  const context = contextOf(dest)
  context.imageSmoothingQuality = 'high'
  context.drawImage(source,0,0,target,target)
  return context.getImageData(0,0,target,target).data
}
async function decodeFile(file, isPanorama) {
  if (!file || file.size < 1 || file.size > 32*1024*1024) throw Error('Choose an image smaller than 32 MiB.')
  const dimensions = (width,height) => {
    if (isPanorama ? width !== height*2 || width>4096 || height<2 : width !== height || width<64 || width>2048)
      throw Error(isPanorama ? 'A panorama must be 2:1, up to 4096 × 2048 pixels.' :
        'Faces must be square, between 64 and 2048 pixels per side.')
  }
  if (/\.tga$/i.test(file.name)) {
    const bytes = new Uint8Array(await file.arrayBuffer())
    if (bytes.length < 18) throw Error('Truncated TGA file.')
    const header = new DataView(bytes.buffer)
    dimensions(header.getUint16(12,true),header.getUint16(14,true))
    return decodeSkyTga(bytes)
  }
  if (!/\.(?:png|jpe?g|webp|bmp|avif)$/i.test(file.name)) throw Error('Choose a PNG, JPEG, WebP, BMP, AVIF or TGA.')
  const bitmap = await createImageBitmap(file)
  try {
    dimensions(bitmap.width,bitmap.height)
    const canvas = canvasOf(bitmap.width,bitmap.height), ctx = contextOf(canvas)
    ctx.drawImage(bitmap,0,0)
    return { width: canvas.width, height: canvas.height, pixels: ctx.getImageData(0,0,canvas.width,canvas.height).data }
  } finally { bitmap.close() }
}
function selectFace(side) {
  pickedSide.value = side
  facePicker.value?.click()
}
async function pick(event, kind) {
  const files = Array.from(event.target.files ?? [])
  event.target.value = ''
  if (!files.length) return
  const current = ++revision
  busy.value = true; error.value = ''; status.value = ''
  try {
    if (kind === 'panorama') {
      const image = await decodeFile(files[0],true)
      if (current !== revision) return
      panorama.value = image; originals.value = {}; transforms.value = {}; heading.value = 0
      status.value = 'Converted the panorama into six faces.'
      return
    }
    const add = {}
    if (kind === 'batch' && files.length > 6) throw Error('Choose up to six faces, one file for each suffix.')
    for (const file of files) {
      const side = kind === 'face' ? pickedSide.value : skyFaceFromName(file.name)
      if (!side || add[side]) throw Error('Name each image with a unique suffix: ft, rt, bk, lf, up or dn.')
      add[side] = await decodeFile(file,false)
      if (current !== revision) return
    }
    originals.value = { ...originals.value, ...add }
    const options = { ...transforms.value }
    for (const id of Object.keys(add)) delete options[id]
    transforms.value = options
    status.value = 'Loaded ' + Object.keys(add).length + (kind === 'face' ? ' face.' : ' named faces.')
  } catch (reason) { if (current === revision) error.value = reason?.message ?? String(reason) }
  finally { if (current === revision) busy.value = false }
}
function mountCanvas(side, item) {
  if (item) canvases.set(side,item)
  else canvases.delete(side)
}
async function paint() {
  await nextTick()
  for (const [side, data] of Object.entries(output.value)) {
    const canvas = canvases.get(side)
    if (canvas) contextOf(canvas).putImageData(new ImageData(new Uint8ClampedArray(data),size.value,size.value),0,0)
  }
}
watch(output, paint, { flush: 'post' })
function change(side, action) {
  const previous = transforms.value[side] ?? { turns: 0, mirror: false }
  transforms.value = { ...transforms.value, [side]: action === 'rotate'
    ? { turns: (previous.turns + (previous.mirror ? 3 : 1)) % 4, mirror: previous.mirror }
    : action === 'mirror' ? {...previous, mirror:!previous.mirror} : { turns:0, mirror:false } }
}
function clear() {
  revision++; panorama.value = null; originals.value = {}; transforms.value = {}; heading.value = 0
  busy.value = false; error.value = ''; status.value = ''
}
function download() {
  try {
    const blob = new Blob([createSkyboxZip(name.value,output.value,size.value)],{type:'application/zip'})
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url; link.download = name.value+'-skybox.zip'; link.click()
    setTimeout(() => URL.revokeObjectURL(url),1000)
  } catch (reason) { error.value = reason?.message ?? String(reason) }
}
onBeforeUnmount(() => { revision++; canvases.clear() })
function studioDocument(){return {name:name.value+' (Skybox)',stage:'edit'}}
function studioCommands(){return [{id:'GoldSrcSkyboxEditor:export',label:'Download skybox ZIP',group:'Export',stage:'export',disabled:!!(!ready.value||busy.value),run:download}]}
defineExpose({studioDocument,studioCommands})
</script>

<template>
  <section class="studio-skybox not-content" aria-label="GoldSrc skybox editor">
    <div class="sky-top">
      <div>
        <h3>Create a skybox</h3>
        <p>Load six named faces or convert a 2:1 panorama. Files stay in your browser.</p>
      </div>
      <div class="sky-actions">
        <button type="button" :disabled="busy" @click="batchPicker?.click()">Open named faces</button>
        <button type="button" :disabled="busy" @click="panoPicker?.click()">Open panorama</button>
      </div>
    </div>
    <input ref="facePicker" hidden type="file" :accept="fileTypes" @change="pick($event,'face')" />
    <input ref="batchPicker" hidden type="file" multiple :accept="fileTypes" @change="pick($event,'batch')" />
    <input ref="panoPicker" hidden type="file" :accept="fileTypes" @change="pick($event,'panorama')" />
    <div class="sky-options">
      <label>Sky name <input v-model.trim="name" maxlength="31" spellcheck="false" :aria-invalid="!isSkyName(name)" /></label>
      <label>Face size
        <select v-model.number="size"><option v-for="quality in SKY_SIZES" :key="quality" :value="quality">{{ quality }} × {{ quality }}</option></select>
      </label>
      <label v-if="panorama">Panorama heading <input v-model.number="heading" type="range" min="-180" max="180" step="1" /> {{ heading }}°</label>
    </div>
    <p v-if="busy || status" role="status">{{ busy ? 'Reading local images…' : status }}</p>
    <p v-if="error" class="sky-error" role="alert">{{ error }}</p>
    <div class="sky-net" role="group" aria-label="Skybox cube net">
      <button v-for="[side, label] in faceOrder" :key="side" type="button" class="sky-tile"
        :data-side="side" :aria-pressed="selectedSide===side" :aria-label="'Select ' + label + ' face'" @click="selectedSide=side">
        <canvas v-if="output[side]" :ref="el=>mountCanvas(side,el)" :width="size" :height="size"
          role="img" :aria-label="label + ' face preview'" />
        <span v-else class="sky-empty" aria-hidden="true">No image</span>
        <span class="sky-face-label" aria-hidden="true">{{ label }} <code>{{ side }}</code></span>
      </button>
    </div>
    <div class="sky-actions" role="group" :aria-label="faceLabel + ' face controls'">
      <strong>{{ faceLabel }}</strong>
      <button type="button" :aria-label="(output[selectedSide] ? 'Replace ' : 'Open ') + faceLabel + ' face'"
        :disabled="busy" @click="selectFace(selectedSide)">{{ output[selectedSide] ? 'Replace' : 'Open' }}</button>
      <GoldSrcStudioIconButton icon="restart" :label="'Rotate ' + faceLabel + ' 90° clockwise'" :disabled="!output[selectedSide]"
        @click="change(selectedSide,'rotate')" />
      <button type="button" :aria-pressed="Boolean(transforms[selectedSide]?.mirror)" :aria-label="'Mirror ' + faceLabel + ' horizontally'"
        :disabled="!output[selectedSide]" @click="change(selectedSide,'mirror')">Mirror</button>
      <button v-if="transforms[selectedSide]?.turns || transforms[selectedSide]?.mirror" type="button"
        :aria-label="'Reset ' + faceLabel + ' orientation'" @click="change(selectedSide,'reset')">Reset</button>
    </div>
    <div class="sky-actions sky-footer">
      <button class="sky-primary" type="button" :disabled="!ready || busy" @click="download">Download skybox ZIP</button>
      <button type="button" :disabled="!count && !busy" @click="clear">Clear images</button>
      <span>{{ count }} / 6 faces · 24-bit TGA</span>
    </div>
    <p v-if="!isSkyName(name)">Start the name with a lowercase letter or digit. Use up to 31 lowercase letters, digits, underscores or hyphens.</p>
    <p>Extract the six files into your mod’s <code>gfx/env/</code> folder, then set the map’s
      <code>worldspawn</code> <code>skyname</code> to <code>{{ isSkyName(name) ? name : 'your_sky_name' }}</code> without a face suffix.
      Transparent pixels are composited onto black. Panorama orientation follows the Studio viewer; verify your sky in game before publishing.</p>
  </section>
</template>

<style scoped>
.studio-skybox { display:grid; gap:.9rem; min-width:0; }
.sky-top,.sky-actions,.sky-options { display:flex; flex-wrap:wrap; align-items:center; gap:.5rem; }
.sky-top { justify-content:space-between; }
.sky-top p, .studio-skybox > p { margin:0; color:var(--sl-color-gray-2); }
.sky-top h3 { margin:0; }
.sky-options label { display:grid; gap:.2rem; }
.sky-net { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:2px; width:min(100%,52rem); }
.sky-net > .sky-tile { position:relative; isolation:isolate; display:grid; min-width:0; width:100%; aspect-ratio:1; padding:0; border:0; border-radius:0; overflow:hidden; background:var(--sl-color-bg-nav); cursor:pointer; }
.sky-tile[data-side=up]{grid-area:1/2}
.sky-tile[data-side=rt]{grid-area:2/1}
.sky-tile[data-side=ft]{grid-area:2/2}
.sky-tile[data-side=lf]{grid-area:2/3}
.sky-tile[data-side=bk]{grid-area:2/4}
.sky-tile[data-side=dn]{grid-area:3/2}
/* Align the original TGA edges for the net without modifying exported faces. */
.sky-tile[data-side=up] canvas{transform:rotate(90deg)}
.sky-tile[data-side=dn] canvas{transform:rotate(-90deg)}
.sky-tile canvas,.sky-empty { display:block; object-fit:contain; width:100%; aspect-ratio:1; background:#000; }
.sky-empty { display:grid; place-items:center; font-size:clamp(.65rem,2vw,.85rem); color:var(--sl-color-gray-3); background:var(--sl-color-bg-nav); }
.sky-face-label { position:absolute; inset:.25rem auto auto .25rem; padding:.1rem .27rem; font-size:clamp(.65rem,2vw,.8rem); max-width:calc(100% - .5rem); white-space:nowrap; color:white; background:#000a; border-radius:.2rem; }
.sky-face-label code{font-size:.85em;color:inherit;background:none;padding:0}
.sky-tile[aria-pressed=true]:after,.sky-tile:focus-visible:after{content:'';position:absolute;inset:0;border:2px solid var(--sl-color-accent-high);pointer-events:none}
.sky-tile:focus-visible{outline:2px solid var(--sl-color-accent-high);outline-offset:1px}
@media (max-width:400px){.sky-face-label code{display:none}}
button,input:not([type=range]),select { font:inherit; max-width:100%; border:1px solid var(--sl-color-gray-5); border-radius:.35rem; padding:.32rem .5rem; background:var(--sl-color-bg); color:inherit; }
button.sky-primary { background:var(--sl-color-accent-high); color:var(--sl-color-black); font-weight:650; }
button:disabled { opacity:.55; cursor:not-allowed; }
.sky-footer span { color:var(--sl-color-gray-3); }
p.sky-error { color:var(--sl-color-red-high,#ff9292); }
</style>
