<script setup>
import GoldSrcStudioProgress from './GoldSrcStudioProgress.vue';
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
import gameFilesCode from '../lib/goldsrc-assets/studio-cs-game-files.mjs?raw';
import { collectCsGameAssets } from '../lib/goldsrc-assets/studio-cs-game-files.mjs';
import frameCode from '../lib/goldsrc-assets/studio-cs-playtest-frame.mjs?raw';
import { readPinnedCsRuntime, readLocalCsRuntime, hasLocalCsRuntime, copyLocalCsRuntime } from '../lib/goldsrc-assets/studio-cs-playtest-runtime.mjs';

const props=defineProps({
  mapName:{type:String,required:true}, mapBytes:{type:Uint8Array,required:true},
  mapResources:{type:Array,default:()=>[]}
});
const emit=defineEmits(['close']);
const dialog=ref(null), chooser=ref(null), runtimeChooser=ref(null), mount=ref(null);
const state=ref('idle'), status=ref(''), error=ref(''), progress=ref(null);
const setupGuide=import.meta.env.BASE_URL.replace(/\/$/,'')+'/tools/goldsrc-asset-studio/?guide=1#local-cs-playtest';
const hostedRuntime=import.meta.env.PUBLIC_STUDIO_CS_LOCAL_RUNTIME==='true';
const runtimeReady=ref(hostedRuntime||hasLocalCsRuntime());
let generation=0, abort, bridge, timer;

function clearSession(){
  generation++; clearTimeout(timer);
  abort?.abort(); abort=null;
  bridge?.close(); bridge=null;
  mount.value?.replaceChildren();
}
function close(){ clearSession();emit('close'); }
function fail(text){ clearSession();state.value='failed';error.value=text; }
function watchdog(serial){
  clearTimeout(timer);
  timer=setTimeout(()=>{
    if(serial===generation)fail('Playtest stopped responding. Last step: '+status.value);
  },60000);
}
async function openGameFolder(event){
  const files=[...(event.target.files??[])];
  if(!files.length){fail('No game files were selected. Choose the folder containing valve/ and cstrike/.');return;}
  clearSession();error.value='';state.value='loading';progress.value=null;
  status.value='Checking the selected game folder…';
  const serial=generation;
  abort=new AbortController();
  try{
    await nextTick();
    if(serial!==generation)return;
    const assets=collectCsGameAssets(files);
    status.value='Checking the local playtest runtime…';
    watchdog(serial);
    const root=new URL(import.meta.env.BASE_URL,location.origin);
    const binary=copyLocalCsRuntime()??(hostedRuntime?await readPinnedCsRuntime(new URL('studio-cs-runtime/',root),abort.signal):null);
    if(!binary)throw new Error('Choose the pinned runtime before the game folder.');
    if(serial!==generation)return;
    const map=new File([props.mapBytes.slice()],props.mapName,{type:'application/octet-stream'});
    const frame=document.createElement('iframe');
    frame.title='Counter-Strike playtest';
    frame.setAttribute('sandbox','allow-scripts allow-pointer-lock');
    const nonce=crypto.randomUUID();
    const channel=new MessageChannel();
    bridge=channel.port1;
    bridge.onmessage=({data})=>{
      if(serial!==generation)return;
      if(data?.kind==='exit')close();
      else if(data?.kind==='playing'){
        state.value='playing';clearTimeout(timer);
      }else if(data?.kind==='status'&&typeof data.text==='string'){
        const text=data.text.slice(0,180);
        if(state.value==='loading' && text!==status.value)watchdog(serial);
        status.value=text;
        progress.value=Number.isFinite(data.progress)?Math.max(0,Math.min(100,data.progress)):null;
      }
      else if(data?.kind==='error'&&typeof data.text==='string')fail(data.text.slice(0,400));
    };
    bridge.onmessageerror=()=>{if(serial===generation)fail('Could not read the isolated game session status.');};
    frame.addEventListener('load',()=>{
      if(serial!==generation)return;
      try{
        frame.contentWindow.postMessage({kind:'playtest',binary,assets,map,overrides:props.mapResources.map(item=>({path:item.path,file:item.file}))},'*',[channel.port2,...Object.values(binary)]);
      }catch{fail('Could not start the isolated game session.');}
    },{once:true});
    const policy="default-src 'none'; script-src 'nonce-"+nonce+"' 'unsafe-eval' blob:; connect-src blob:; style-src 'unsafe-inline'; img-src data: blob:; media-src blob:; base-uri 'none'; form-action 'none'";
    frame.srcdoc='<meta http-equiv="Content-Security-Policy" content="'+policy+'"><body style="margin:0;background:#000;color:white;display:flex;flex-direction:column;height:100dvh;font:14px system-ui">'
      +'<div style="padding:.4rem"><button id="capture">Capture mouse</button> <button id="return">Back to editor</button></div>'
      +'<canvas id="canvas" tabindex="0" style="display:block;width:100%;height:auto;max-height:calc(100dvh - 2.4rem);object-fit:contain;flex:1;min-height:0" width="960" height="600"></canvas>'
      +'<script type="module" nonce="'+nonce+'">'+(gameFilesCode+'\n'+frameCode).replaceAll('</script','<\\/script')+'<'+'/script>';
    status.value='Opening the isolated game session…';
    mount.value.replaceChildren(frame);
    watchdog(serial);
  }catch(reason){
    if(serial===generation)fail(reason instanceof Error?reason.message:'Unable to start the local playtest.');
  }
}
async function openRuntimeFolder(event){
  const files=[...(event.target.files??[])];
  if(!files.length)return;
  clearSession();state.value='loading';error.value='';progress.value=null;
  status.value='Checking the pinned runtime files…';
  const serial=generation;
  abort=new AbortController();
  try{
    await readLocalCsRuntime(files,abort.signal,(checked,total)=>{
      status.value='Checking the pinned runtime files… '+checked+'/'+total;
      progress.value=100*checked/total;
    });
    if(serial!==generation)return;
    runtimeReady.value=true;
    state.value='idle';
    await nextTick();
    dialog.value?.querySelector('[data-cs-game-folder]')?.focus();
  }catch(reason){
    if(serial===generation)fail(reason instanceof Error?reason.message:'Unable to check the local runtime.');
  }
}
function selectRuntimeFolder(){
  if(runtimeChooser.value){runtimeChooser.value.value='';runtimeChooser.value.click();}
}
function selectFolder(){
  if(chooser.value){chooser.value.value='';chooser.value.click();}
}
onMounted(async()=>{ await nextTick();dialog.value?.showModal(); });
onBeforeUnmount(clearSession);
</script>

<template>
  <dialog ref="dialog" class="cs-playtest" aria-label="Play in Counter-Strike" @cancel.prevent="close">
    <header>
      <div><strong>Play in CS</strong> <span>{{ mapName }}</span></div>
      <button type="button" autofocus @click="close">Exit to editor</button>
    </header>
    <div v-if="state==='idle'||state==='failed'" class="cs-playtest__setup">
      <p>Run the selected map in a local Counter-Strike session, separate from the preview. Choose your CS 1.6 installation folder with <code>valve/</code> and <code>cstrike/</code>. A dedicated-server-only folder may not include the client assets. No files are uploaded.</p>
      <p v-if="error" role="alert">{{ error }}</p>
      <div v-if="!runtimeReady">
        <p>First choose the local folder containing the seven files from the pinned runtime build. This site does not distribute the runtime in local mode. <a :href="setupGuide" target="_blank" rel="noopener noreferrer">Setup and build instructions</a>.</p>
        <input ref="runtimeChooser" aria-label="Pinned Counter-Strike runtime folder" type="file" webkitdirectory multiple hidden @change="openRuntimeFolder" />
        <button type="button" @click="selectRuntimeFolder">Choose runtime folder</button>
      </div>
      <template v-else>
      <input ref="chooser"  aria-label="Counter-Strike game folder" type="file" webkitdirectory multiple hidden @change="openGameFolder" />
      <button type="button" data-cs-game-folder @click="selectFolder">Choose game folder</button>
      </template>
    </div>
    <div v-if="state==='loading'" class="cs-playtest__setup">
      <GoldSrcStudioProgress :label="status" :value="progress ?? undefined" />
    </div>
    <div ref="mount" class="cs-playtest__frame" :class="{ 'cs-playtest__frame--loading':state!=='playing' }" />
  </dialog>
</template>

<style scoped>
.cs-playtest{width:min(70rem,calc(100vw - 24px));max-width:calc(100vw - 24px);height:min(50rem,calc(100dvh - 24px));max-height:calc(100dvh - 24px);padding:0;border:1px solid var(--sl-color-gray-5);border-radius:.7rem;background:var(--sl-color-bg-nav);color:var(--sl-color-text);overflow:hidden}
.cs-playtest[open]{display:flex;flex-direction:column}.cs-playtest::backdrop{background:#000c}
/* The setup/validation screen is a compact dialog, not an empty game viewport.
 * Reserve the larger size only once the isolated game iframe is mounted. */
.cs-playtest:not(:has(iframe)){width:min(44rem,calc(100vw - 24px));height:fit-content}
.cs-playtest:not(:has(iframe)) .cs-playtest__frame{flex:none;height:0}
.cs-playtest header{display:flex;flex:none;justify-content:space-between;align-items:center;gap:.7rem;padding:.65rem .85rem;min-width:0}.cs-playtest header>div{min-width:0;overflow-wrap:anywhere}.cs-playtest header>button{flex:none}
.cs-playtest header span{margin-inline-start:.5rem;font-size:.85em;color:var(--sl-color-gray-2)}
.cs-playtest button{padding:.37rem .65rem;border:1px solid var(--sl-color-gray-5);border-radius:.35rem;color:var(--sl-color-text);background:var(--sl-color-bg);font:inherit;cursor:pointer}
.cs-playtest__setup{padding:.85rem 1rem 1rem;max-width:48rem;min-height:0;overflow:auto;overscroll-behavior:contain;overflow-wrap:anywhere}
.cs-playtest__setup p{margin:0 0 .75rem;line-height:1.5}
.cs-playtest__frame{flex:1;min-height:0}.cs-playtest__frame--loading{opacity:0;pointer-events:none}
.cs-playtest__frame :deep(iframe){display:block;width:100%;height:100%;border:0}
</style>
