<script setup>
import { fromContextGroups } from "../lib/goldsrc-assets/studio-command-registry.mjs";
import {computed,ref,shallowRef} from 'vue';
import GoldSrcViewerContextMenu from './GoldSrcViewerContextMenu.vue';
import {readStudioPak,modelCompanionsInPak} from '../lib/goldsrc-assets/studio-pak.mjs';
const emit = defineEmits(['open-assets']);
const input = ref(null), archive = shallowRef(null), filename = ref(''), query = ref(''), selected = ref(-1), error = ref(''), working = ref(false), page = ref(0);
const pageSize = 100;
const filtered = computed(() => (archive.value?.entries ?? []).flatMap((entry,index) => entry.path.toLowerCase().includes(query.value.toLowerCase().trim()) ? [{...entry,index}] : []));
const list = computed(() => filtered.value.slice(page.value*pageSize,(page.value+1)*pageSize));
const active = computed(() => archive.value?.entries[selected.value]);
const previewable = computed(() => /\.(mdl|spr|wad|wav|mp3|ogg|flac|m4a|bsp|dem|webm|mp4)$/i.test(active.value?.name ?? ''));
const entryMenu=ref(null);
const entryActions=computed(()=>[{id:'entry',label:'Archive entry',items:[
  {id:'open',label:'Open in Studio',disabled:!previewable.value},
  {id:'download',label:'Download file',disabled:!archive.value},
]}]);
function showEntryMenu(event,index){
  if (event.type==='keydown' && !(event.key==='ContextMenu' || (event.shiftKey && event.key==='F10'))) return;
  selected.value=index;
  void entryMenu.value?.openEvent(event);
}
function chooseEntryAction(id){if(id==='open')void openInStudio();else if(id==='download')download();}
let generation = 0;
async function openFiles(files) {
  const file = Array.from(files ?? []).find(item=>/\.pak$/i.test(item.name));
  if (!file) return;
  const token = ++generation;
  working.value = true; error.value = '';
  try {
    const parsed = await readStudioPak(file);
    if (token !== generation) return;
    archive.value = parsed; filename.value = file.name; selected.value = -1; page.value = 0; query.value = '';
  } catch (reason) { if (token===generation) error.value = reason?.message ?? String(reason); }
  finally { if (token===generation) working.value = false; }
}
function studioDocument(){return archive.value?{name:filename.value}:null}
function studioCommands(){if(!(active.value))return [];return [...fromContextGroups(entryActions.value,chooseEntryAction,'goldsrcpakviewer').map(command=>({...command,stage:/export|download|save frame/i.test(command.label)?'export':undefined})),]}
function openStudioMenu(event){if(!(active.value)||!entryMenu.value)return false;void entryMenu.value.openEvent(event);return true}
defineExpose({openFiles,studioDocument,studioCommands,openStudioMenu});
function change(event) { void openFiles(event.target.files); event.target.value = ''; }
async function openInStudio() {
  const parsed = archive.value;
  if (!parsed || !active.value) return;
  const indexes = [selected.value,...modelCompanionsInPak(parsed.entries,selected.value)];
  const files = indexes.map(i => new File([parsed.readEntry(i)],parsed.entries[i].name));
  emit('open-assets',files);
}
function download() {
  if (!active.value) return;
  const link = document.createElement('a');
  const url = URL.createObjectURL(archive.value.readEntry(selected.value));
  link.href = url; link.download = active.value.name; link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
</script>

<template>
  <section class="pak-panel" aria-label="PAK archive browser">
    <button type="button" :disabled="working" @click="input.click()">Open a PAK archive</button>
    <input ref="input" type="file" accept=".pak" hidden @change="change" />
    <p>Browse stored files without unpacking the archive to disk. Select a model, sprite, WAD or audio file to open it in the Studio.</p>
    <p v-if="error" role="alert">{{ error }}</p>
    <template v-if="archive">
      <label>Filter paths <input v-model="query" type="search" @input="page=0" /></label>
      <p role="status">{{ filename }} · {{ filtered.length }} of {{ archive.entries.length }} entries</p>
      <ol class="pak-list">
        <li v-for="entry in list" :key="entry.index">
          <button type="button" aria-haspopup="menu" :aria-pressed="selected===entry.index" @click="selected=entry.index" @contextmenu="showEntryMenu($event,entry.index)" @keydown="showEntryMenu($event,entry.index)">{{ entry.path }} <small>{{ entry.length.toLocaleString() }} bytes</small></button>
        </li>
      </ol>
      <GoldSrcViewerContextMenu ref="entryMenu" label="Archive entry actions" :groups="entryActions" @select="chooseEntryAction" />
      <div class="pak-actions">
        <button type="button" :disabled="page===0" @click="page--">Previous page</button>
        <button type="button" :disabled="(page+1)*pageSize>=filtered.length" @click="page++">Next page</button>
        <button type="button" :disabled="!active" @click="download">Download selected file</button>
        <button type="button" :disabled="!previewable" @click="openInStudio">Open selected in Studio</button>
      </div>
    </template>
  </section>
</template>

<style scoped>
.pak-panel { border:1px solid var(--sl-color-gray-5); padding:.75rem; border-radius:.55rem; }
.pak-panel p { margin:.5rem 0; }
.pak-panel button,.pak-panel input { border:1px solid var(--sl-color-gray-5); background:var(--sl-color-bg-nav); color:inherit; font:inherit; border-radius:.35rem; padding:.28rem .4rem; }
.pak-panel button:not(:disabled) { cursor:pointer; }
.pak-panel button[aria-pressed=true] { border-color:var(--sl-color-accent); }
.pak-list { list-style:none; margin:.45rem 0; padding:0; max-height:24rem; overflow:auto; }
.pak-list button { width:100%; text-align:left; overflow-wrap:anywhere; }
.pak-list small { color:var(--sl-color-gray-2); }
.pak-actions { display:flex; flex-wrap:wrap; gap:.3rem; }
</style>
