<script setup>
import { fromContextGroups } from "../lib/goldsrc-assets/studio-command-registry.mjs";
import GoldSrcViewerContextMenu from './GoldSrcViewerContextMenu.vue';
import GoldSrcStudioIconButton from './GoldSrcStudioIconButton.vue';
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
const props = defineProps({ active: { type:Boolean,default:true } });
const input = ref(null), player = ref(null), url = ref(''), label = ref(''), error = ref('');
const duration = ref(0), time = ref(0), frameRate = ref(30), speed = ref(1), marks = ref([]), markText = ref('');
const width = ref(0), height = ref(0);
const format = seconds => {
  const ms = Math.max(0,Math.round(seconds*1000));
  return Math.floor(ms/60000) + ':' + String(Math.floor(ms/1000)%60).padStart(2,'0') + '.' + String(ms%1000).padStart(3,'0');
};
async function openFiles(files) {
  const file = Array.from(files ?? []).find(value => value.type?.startsWith('video/') || /\.(mp4|webm|mov|mkv|ogv|avi|m4v)$/i.test(value.name));
  if (!file) return false;
  if (file.size > 2 * 1024 ** 3) { error.value = 'Use a video smaller than 2 GiB.'; return false; }
  player.value?.pause();
  if (url.value) URL.revokeObjectURL(url.value);
  url.value = URL.createObjectURL(file);
  label.value = file.name; duration.value=0; time.value=0; width.value=0; height.value=0; marks.value=[]; error.value='';
  await nextTick();
  if (player.value) player.value.playbackRate = Number(speed.value);
  return true;
}
function studioDocument(){return url.value?{name:label.value}:null}
function studioCommands(){if(!(url.value))return [];return [...fromContextGroups(menuGroups.value,selectViewerOption,'goldsrcvideoviewer').map(command=>({...command,stage:/export|download|save frame/i.test(command.label)?'export':undefined})),{id:'video:markers',label:'Export video markers',group:'Export',stage:'export',run:downloadMarkers}]}
function openStudioMenu(event){if(!(url.value)||!viewerMenu.value)return false;void viewerMenu.value.openEvent(event);return true}
defineExpose({openFiles,studioDocument,studioCommands,openStudioMenu});
function onPick(event) { void openFiles(event.target.files); event.target.value=''; }
function updateMetadata() {
  const video=player.value;
  duration.value=Number.isFinite(video.duration) ? video.duration : 0;
  width.value=video.videoWidth; height.value=video.videoHeight;
}
function seek(target) {
  if (player.value && duration.value) player.value.currentTime=Math.max(0,Math.min(duration.value,target));
}
function step(by) {
  if (!player.value) return;
  player.value.pause();
  seek(player.value.currentTime + by / (Number(frameRate.value) || 30));
}
function addMarker() {
  const now=player.value?.currentTime ?? 0;
  marks.value=[...marks.value,{time:now,text:markText.value.trim() || 'Marker ' + (marks.value.length + 1)}].sort((a,b)=>a.time-b.time);
  markText.value='';
}
function download(blob,name) {
  const a=document.createElement('a'), link=URL.createObjectURL(blob);
  a.href=link; a.download=name; a.click();
  setTimeout(()=>URL.revokeObjectURL(link),1000);
}
function downloadMarkers() {
  download(new Blob([JSON.stringify({name:label.value,duration:duration.value,markers:marks.value},null,2)],{type:'application/json'}),
    label.value.replace(/\.[^.]*$/,'')+'-markers.json');
}
function saveFrame() {
  const video=player.value;
  if (!video || video.readyState < 2 || !width.value || width.value * height.value > 33554432) {
    error.value='No decoded frame is available, or this frame exceeds the export size limit.';
    return;
  }
  video.pause();
  const canvas=document.createElement('canvas');
  canvas.width=width.value; canvas.height=height.value;
  const context=canvas.getContext('2d');
  if (!context) { error.value='Unable to create the frame canvas.'; return; }
  context.drawImage(video,0,0);
  canvas.toBlob(blob=>{ if (blob) download(blob,label.value.replace(/\.[^.]*$/,'')+'-'+Math.round(video.currentTime*1000)+'ms.png'); },'image/png');
}
const viewerMenu = ref(null);
function openViewerMenu(event) {
  if (event.type === 'keydown' && !((event.shiftKey && event.key === 'F10') || event.key === 'ContextMenu')) return;
  viewerMenu.value?.openEvent(event);
}
const playbackRates = [0.25, 0.5, 1, 1.5, 2];
const muted = ref(false);
const menuGroups = computed(() => [
  { id: 'speed', label: 'Playback speed', items: playbackRates.map(rate => ({
    id: 'speed-' + rate, label: rate + '×', role: 'menuitemradio', checked: speed.value === rate,
  })) },
  { id: 'preview', label: 'Video preview', items: [
    { id: 'mute', label: 'Mute audio', role: 'menuitemcheckbox', checked: muted.value },
    { id: 'png', label: 'Save frame as PNG', disabled: !width.value },
  ] },
]);
function selectViewerOption(id) {
  if (id.startsWith('speed-')) speed.value = Number(id.slice(6));
  else if (id === 'mute' && player.value) player.value.muted = !player.value.muted;
  else if (id === 'png') saveFrame();
}
watch(url, () => { muted.value = false; viewerMenu.value?.close(); });
watch(speed,value=>{ if(player.value) player.value.playbackRate=Number(value); });
watch(()=>props.active,value=>{if(!value) { viewerMenu.value?.close(); player.value?.pause(); }});
onBeforeUnmount(()=>{if(url.value) URL.revokeObjectURL(url.value);});
</script>

<template>
  <section class="video-tool" aria-label="Local video review">
    <button type="button" @click="input.click()">Open a video</button>
    <input ref="input" type="file" accept="video/*,.mkv,.mov" hidden @change="onPick" />
    <p>Review a local recording, save a PNG frame, and export timestamped notes. The formats you can open depend on this browser’s decoder.</p>
    <p v-if="error" role="alert">{{ error }}</p>
    <template v-if="url">
      <video :key="url" ref="player" :src="url" controls playsinline preload="metadata" @loadedmetadata="updateMetadata"
        @timeupdate="time=player.currentTime" @seeked="time=player.currentTime" @error="error='This browser could not decode the video or its codecs.'" aria-label="Video preview" aria-haspopup="menu" tabindex="0"
        @contextmenu="openViewerMenu" @keydown="openViewerMenu" @volumechange="muted = player.muted"></video>
      <GoldSrcViewerContextMenu ref="viewerMenu" label="Video view settings" :groups="menuGroups" @select="selectViewerOption" />
      <p>{{ label }} · {{ width }} × {{ height }} · {{ format(time) }} / {{ format(duration) }}</p>
      <label>Seek <input type="range" min="0" :max="duration" step="0.001" :value="time" :disabled="!duration" @input="seek(Number($event.target.value))" /></label>
      <div class="video-actions">
        <label>Speed <select v-model.number="speed"><option v-for="rate in playbackRates" :key="rate" :value="rate">{{ rate }}×</option></select></label>
        <label>Step rate <select v-model.number="frameRate"><option v-for="rate in [24,25,30,50,60]" :key="rate" :value="rate">{{ rate }} fps</option></select></label>
        <GoldSrcStudioIconButton icon="previous" label="Step back" :disabled="!duration" @click="step(-1)" />
        <GoldSrcStudioIconButton icon="next" label="Step forward" :disabled="!duration" @click="step(1)" />
        <button type="button" :disabled="!width" @click="saveFrame">Save frame as PNG</button>
      </div>
      <small>Step buttons seek by the selected frame interval; variable-frame-rate video may not land on the adjacent decoded frame.</small>
      <form class="video-actions" @submit.prevent="addMarker">
        <label>Marker note <input v-model="markText" type="text" maxlength="160" /></label>
        <button type="submit" :disabled="!duration">Add marker</button>
      </form>
      <ul v-if="marks.length"><li v-for="(mark,i) in marks" :key="i"><button type="button" @click="seek(mark.time)">{{ format(mark.time) }}</button> {{ mark.text }} <button type="button" @click="marks.splice(i,1)">Remove marker</button></li></ul>
      <button v-if="marks.length" type="button" @click="downloadMarkers">Export markers JSON</button>
    </template>
  </section>
</template>

<style scoped>
.video-tool { padding:.75rem; border:1px solid var(--sl-color-gray-5); border-radius:.55rem; }
.video-tool p { margin:.5rem 0; overflow-wrap:anywhere; }
.video-tool video { display:block; width:100%; max-height:60vh; background:#10141a; }
.video-tool button,.video-tool input:not([type=range]),.video-tool select { background:var(--sl-color-bg-nav); color:inherit; border:1px solid var(--sl-color-gray-5); border-radius:.35rem; padding:.25rem .4rem; font:inherit; max-width:100%; }
.video-tool input[type=range] { width:100%; }
.video-actions { display:flex; flex-wrap:wrap; gap:.4rem; align-items:center; margin-block:.45rem; }
</style>
