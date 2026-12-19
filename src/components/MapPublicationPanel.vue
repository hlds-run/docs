<script setup>
import { computed, ref, watch } from 'vue';
import { buildMapPublicationAudit, MAP_PREFLIGHT_SOURCES, renderMapAuditJson, renderMapResSuggestion } from '../lib/goldsrc-assets/studio-map-preflight.mjs';

const props=defineProps({map:{type:Object,required:true},filename:{type:String,default:''},wadCatalog:{type:Array,default:()=>[]}});
const expanded=ref(false),chosen=ref([]),texturePage=ref(0),mode=ref('all'),entityPage=ref(0),preview=ref(null);
const pageSize=25;
const audit=computed(()=>expanded.value?buildMapPublicationAudit(props.map,{filename:props.filename,wadCatalog:props.wadCatalog}):null);
const manifest=computed(()=>audit.value?renderMapResSuggestion(audit.value,chosen.value):null);
const filteredReferences=computed(()=>audit.value?.entityFileReferences.filter(x=>mode.value==='all'||mode.value===x.mode)??[]);
const shownReferences=computed(()=>filteredReferences.value.slice(entityPage.value*pageSize,(entityPage.value+1)*pageSize));
const shownTextures=computed(()=>audit.value?.externalTextures.slice(texturePage.value*pageSize,(texturePage.value+1)*pageSize)??[]);
const issueCount=computed(()=>Object.values(audit.value?.diagnostics.counts??{}).reduce((a,b)=>a+b,0));
const labels={
  'one-declared-match':'One matching name in open declared WADs','multiple-declared-matches':'Multiple matching entries in open declared WADs',
  'only-unlisted-matches':'Only matches unlisted open WADs','no-open-match':'No open WAD match','invalid-name':'Invalid external name',
  'legacy-res-candidate':'Legacy .res candidate','stock':'Common stock basename (excluded)','client-decal':'Client decal file (excluded)','embedded-only':'BSP has no external texture slots',
  'typed-precache':'Check typed precache','common-stock':'Common stock asset path','mod-dependent':'Check target mod',
};
const reasons={
  'unsafe-or-nonportable-wad-name':'Unsafe or non-portable WAD names omitted',
  'unsafe-or-nonportable-path':'Unsafe or non-portable entity paths omitted',
  'unsupported-file-value':'Unexpected file extension or non-file value omitted',
  'unexpected-asset-directory':'Entity asset outside the expected model/sprite directory omitted',
  'invalid-external-texture-name':'Invalid texture identifiers omitted',
  'unsafe-or-nonportable-sky-name':'Unsafe or non-portable sky identifiers omitted',
  'entity-path-case-variants':'Distinct path capitalizations to check on a case-sensitive host',
  'unusable-open-wad-catalog':'Open archive names not usable as WAD references',
  'file-reference-limit':'File reference scan capped','wad-directory-limit':'Worldspawn WAD scan capped','material-directory-limit':'Texture inventory capped',
  'open-wad-scan-limit':'Open WAD entry scan capped','open-wad-catalog-limit':'Open archive scan capped',
  'entity-field-scan-limit':'Entity fields scan capped','sky-name-limit':'Sky inventory capped',
};
watch(()=>props.map,()=>{chosen.value=[];texturePage.value=0;entityPage.value=0;mode.value='all';});
watch(mode,()=>{entityPage.value=0;});
function download(text,name,type) {
  const blob=new Blob([text],{type}),url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
function downloadManifest() {const m=manifest.value;if(m?.selected.length)download(m.text,m.filename,'text/plain;charset=utf-8');}
function downloadAudit() {
  const a=audit.value;if(a)download(renderMapAuditJson(a,chosen.value),a.manifestFilename.slice(0,-4)+'-publication-audit.json','application/json');
}
function selectManifest(){preview.value?.focus();preview.value?.select();}
</script>

<template>
  <details class="map-publication" @toggle="expanded=$event.currentTarget.open">
    <summary>Publication check and .res draft</summary>
    <div v-if="audit && manifest" class="preflight-body">
      <p>Check what this BSP declares before you publish it. The comparison uses WADs already open in Studio and never uploads or runs the map.</p>
      <p><strong>{{ audit.summary.withDeclaredNameMatch }} / {{ audit.summary.externalTextureSlots }}</strong> external texture slots match names in open, declared WADs. <span v-if="audit.summary.ambiguouslyMatchedSlots">{{ audit.summary.ambiguouslyMatchedSlots }} have multiple matches. </span><span v-if="audit.summary.unopenedDeclaredWads">{{ audit.summary.unopenedDeclaredWads }} declared WADs are not open.</span></p>

      <details>
        <summary>WADs and external texture coverage</summary>
        <p>Open the map’s WADs in the WAD textures tab to fill in this comparison. A name match does not establish texture integrity or the game’s search order.</p>
        <ul v-if="audit.wads.length" class="check-list">
          <li v-for="wad in audit.wads" :key="wad.name">
            <code>{{ wad.name }}</code> · {{ labels[wad.mode] }} · {{ wad.copies ? wad.matchedTextureSlots + ' matching slots across ' + wad.copies + ' open copies' : 'not open' }}
            <span v-if="wad.copies && !wad.exactNameCopies"> · archive filename case differs</span>
          </li>
        </ul>
        <p v-else>No portable worldspawn WAD names were detected.</p>
        <ul v-if="shownTextures.length" class="check-list">
          <li v-for="mat in shownTextures" :key="mat.index">
            <code>{{ mat.name || '(unnamed)' }}</code> · {{ labels[mat.status] }}
            <small v-for="(match,i) in [...mat.declaredMatches,...mat.otherMatches]" :key="i">{{ i===0 ? ': ' : ', ' }}{{ match.archiveName }}</small>
          </li>
        </ul>
        <div v-if="audit.externalTextures.length>pageSize" class="check-actions">
          <button type="button" :disabled="texturePage===0" @click="texturePage--">Previous textures</button>
          <button type="button" :disabled="(texturePage+1)*pageSize>=audit.externalTextures.length" @click="texturePage++">Next textures</button>
        </div>
      </details>

      <details>
        <summary>Entity model, sprite and sound references ({{ audit.entityFileReferences.length }})</summary>
        <p>A typed precache is not a <code>.res</code> entry. Check that the target GameDLL registers the file during map startup; custom entities may behave differently.</p>
        <label>Show <select v-model="mode"><option value="all">All references</option><option value="typed-precache">Typed precache checks</option><option value="common-stock">Common stock paths</option><option value="mod-dependent">Mod-dependent references</option></select></label>
        <ul class="check-list">
          <li v-for="entry in shownReferences" :key="entry.path">
            <code>{{ entry.path }}</code> · {{ labels[entry.mode] }} <span v-if="entry.caseVariants">· case varies</span>
            <small> · {{ entry.references }} {{ entry.references===1?'reference':'references' }} <span v-if="entry.sources.length">(first: #{{ entry.sources[0].entityIndex }} {{ entry.sources[0].classname }}.{{ entry.sources[0].key }})</span></small>
          </li>
        </ul>
        <p v-if="!shownReferences.length">No file references in this group.</p>
        <div v-if="filteredReferences.length>pageSize" class="check-actions">
          <button type="button" :disabled="entityPage===0" @click="entityPage--">Previous references</button>
          <button type="button" :disabled="(entityPage+1)*pageSize>=filteredReferences.length" @click="entityPage++">Next references</button>
        </div>
      </details>

      <details>
        <summary>Sky files and manual checks</summary>
        <p>Compare the target install for the six sides of a named sky. These are possible locations, not confirmed files. Fixed ReHLDS checks TGA first and BMP second; it may already advertise the selected set.</p>
        <p v-if="!audit.skies.length">No portable sky name was explicitly declared.</p>
        <ul v-else class="check-list">
          <li v-for="sky in audit.skies" :key="sky.name">
            <code>{{ sky.name }}</code><span v-if="sky.mode==='stock-fallback'"> · standard ReHLDS fallback</span>
            <ul><li v-for="(path,i) in sky.tga" :key="path"><code>{{ path }}</code> or <code>{{ sky.bmp[i] }}</code></li></ul>
          </li>
        </ul>
        <p v-if="issueCount">{{ issueCount }} issues or omitted values:</p>
        <ul v-if="issueCount" class="check-list"><li v-for="(count,reason) in audit.diagnostics.counts" :key="reason">{{ reasons[reason] || reason }}: {{ count }}</li></ul>
      </details>

      <fieldset v-if="audit.resCandidates.length">
        <legend>Confirm custom WADs for the compatibility draft</legend>
        <p>Only select files you actually ship and are allowed to distribute. Stock basenames and unconfirmed files are not included. <a :href="MAP_PREFLIGHT_SOURCES.wad">Fixed ReHLDS may already announce these WADs</a>.</p>
        <label v-for="name in audit.resCandidates" :key="name" class="pick-wad"><input v-model="chosen" type="checkbox" :value="name" /> <code>{{ name }}</code></label>
      </fieldset>
      <p v-else>No WADs were suggested for a legacy <code>.res</code> file. A clean client test is still needed.</p>
      <label v-if="audit.resCandidates.length" class="check-preview">Draft for <code>maps/{{ manifest.filename }}</code>
        <textarea ref="preview" :value="manifest.text" readonly rows="6" spellcheck="false" aria-label="Proposed GoldSrc resource list"></textarea>
      </label>
      <div class="check-actions">
        <button v-if="audit.resCandidates.length" type="button" :disabled="!manifest.selected.length" @click="downloadManifest">Download {{ manifest.filename }}</button>
        <button v-if="audit.resCandidates.length" type="button" @click="selectManifest">Select draft text</button>
        <button type="button" @click="downloadAudit">Download JSON audit</button>
      </div>
      <p class="preflight-limit">This does not find assets added by plugins at runtime, resolve model companions or check FastDL. Verify the files and their exact case on your server and on a clean client.</p>
    </div>
  </details>
</template>

<style scoped>
.map-publication {padding:.6rem 0; border-top:1px solid var(--sl-color-gray-5); min-width:0;}
.map-publication summary {cursor:pointer;font-weight:650;}
.preflight-body {background:var(--sl-color-bg-nav);color:var(--sl-color-text);border:1px solid var(--sl-color-gray-5);border-radius:.5rem;padding:.7rem;margin-top:.55rem;min-width:0}
.preflight-body p {margin:.45rem 0;overflow-wrap:anywhere}
.preflight-body details,.preflight-body fieldset {border:1px solid var(--sl-color-gray-5);border-radius:.35rem;padding:.42rem .5rem;margin:.5rem 0}
.preflight-body legend {padding:0 .25rem;font-weight:650}
.check-actions {display:flex;flex-wrap:wrap;gap:.45rem;margin:.45rem 0}
.preflight-body button,.preflight-body select,.preflight-body textarea {font:inherit;background:var(--sl-color-bg);color:inherit;border:1px solid var(--sl-color-gray-4);border-radius:.32rem;padding:.34rem .5rem;max-width:100%}
.preflight-body button:not(:disabled) {cursor:pointer}
.check-list {margin:.45rem 0;padding-inline-start:1.28rem;overflow-wrap:anywhere}
.check-list li {margin:.16rem 0}
.check-preview,.pick-wad {display:block}
.check-preview textarea {width:100%;margin-top:.25rem;font-family:var(--__sl-font-mono,monospace);font-size:.84rem;min-width:0;resize:vertical;box-sizing:border-box}
.preflight-limit,.check-list small {color:var(--sl-color-gray-2);font-size:.84rem}
</style>

