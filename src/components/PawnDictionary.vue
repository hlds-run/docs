<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { insertNewlineAndIndent, isolateHistory, toggleLineComment } from '@codemirror/commands';
import { setDiagnostics } from '@codemirror/lint';
import { Compartment, Transaction, type Extension } from '@codemirror/state';
import { EditorView, keymap, placeholder } from '@codemirror/view';
import { codeHighlighting, createCodeViewer } from '../lib/code-viewer';
import { pawnEditingExtensions, pawnEditingKeymap, pawnLintRange } from '../lib/pawn-workbench-editor';
import { pawnLintDocsHref, playgroundLintDocs } from '../lib/playground-lint-docs';
import { formatPawnOptions, loadPawnToolSettings, pawnFormatChange, pawnToolDefaults, pawnToolSettingsKey } from '../lib/playground-pawn-tools-settings.mjs';
import { pawnLintRules } from '../lib/playground-pawn-tools-manifest.mjs';
import type { PawnLintFinding } from '../lib/playground-pawn-tools.mjs';
import { STOCK_PAWN_TOOLS_SDK } from '../../public/playground-runtime/pawn-tools/stock-context.mjs';
import {
  extractPawnDictionary, PAWN_DICTIONARY_MAX_BYTES, type PawnDictionaryResult,
} from '../lib/pawn-dictionary.mjs';
import PlaygroundIcon from './PlaygroundIcon.vue';
import WorkbenchDownload from './workbench/WorkbenchDownload.vue';
import WorkbenchTab from './workbench/WorkbenchTab.vue';
import { nextTabIndex } from './workbench/tabs.mjs';
import './workbench/workbench.css';

const props = defineProps<{ base: string }>();

const example = '#include <amxmodx>\n\npublic stock const PluginName[] = "Welcome";\npublic stock const PluginVersion[] = "1.0";\npublic stock const PluginAuthor[] = "Example";\npublic stock const PluginURL[] = "https://hlds-run.github.io/docs/";\npublic stock const PluginDescription[] = "Extract translatable server and player messages.";\n\npublic plugin_init()\n{\n    server_print("Welcome to the server!");\n    server_print("Players online: %d", get_playersnum());\n}\n\npublic client_putinserver(id)\n{\n    client_print(id, print_chat, "Welcome to the server!");\n}\n';

const source = ref('');
const fileName = ref('plugin.sma');
const language = ref('en');
const includeOtherFunctions = ref(false);
const result = ref<PawnDictionaryResult | null>(null);
const notice = ref('');
const tab = ref<'source' | 'dictionary'>('dictionary');
const reading = ref(false);
const skipped = computed(() => result.value?.skipped.slice(0, 100) ?? []);
const toolRoot = ref<HTMLElement>();
const inputHost = ref<HTMLElement>();
const dictionaryHost = ref<HTMLElement>();
const rewrittenHost = ref<HTMLElement>();
const tabs = ref<HTMLElement>();
const editorReady = ref(false);
const editorError = ref('');
let disposed = false;
let original: EditorView | undefined;
let replacingSource = false;
let dictionary: EditorView | undefined;
let rewritten: EditorView | undefined;
let job: AbortController | undefined;
let formatJob: AbortController | undefined;
const formatting = ref(false);
const lintStatus = ref('');
const lintBusy = ref(false);
const lintResults = ref<PawnLintFinding[]>([]);
const settings = ref(loadPawnToolSettings(pawnToolDefaults, pawnLintRules));
const position = ref('Ln 1, Col 1');
const fullscreen = ref(false);
const wordWrap = ref(false);
const wrapInput = new Compartment(), wrapDict = new Compartment(), wrapRewrite = new Compartment();
const syncFullscreen = () => {
  fullscreen.value = document.fullscreenElement === toolRoot.value;
  for (const editor of [original, rewritten, dictionary]) editor?.requestMeasure();
};
async function toggleFullscreen() {
  try {
    if (fullscreen.value) await document.exitFullscreen();
    else await toolRoot.value?.requestFullscreen();
  } catch { notice.value = 'Fullscreen is unavailable in this browser.'; }
}
function toggleWordWrap() {
  wordWrap.value = !wordWrap.value;
  const extension = wordWrap.value ? EditorView.lineWrapping : [];
  original?.dispatch({ effects: wrapInput.reconfigure(extension) });
  dictionary?.dispatch({ effects: wrapDict.reconfigure(extension) });
  rewritten?.dispatch({ effects: wrapRewrite.reconfigure(extension) });
  return true;
}
const toolSource = () => original?.state.doc.toString() ?? source.value.replace(/\r\n?/g, '\n');
const workerFilename = () => /^[A-Za-z0-9_][A-Za-z0-9._ -]*\.sma$/i.test(fileName.value) ? fileName.value : 'plugin.sma';
const sdkContext = (path: string) => ({
  compiler: STOCK_PAWN_TOOLS_SDK, entry: path, workspacePaths: [path], compilerOptions: { defines: '' },
});
const safeSize = computed(() => new TextEncoder().encode(source.value).length <= PAWN_DICTIONARY_MAX_BYTES);
const canWork = computed(() => !!source.value.trim() && safeSize.value && !reading.value && editorReady.value);
const previewLabels = { dictionary: 'Dictionary', source: 'Rewritten Pawn' } as const;
const previewTabs = ['dictionary', 'source'] as const;

function selectPreview(kind: typeof tab.value, focus = false) {
  tab.value = kind;
  void nextTick(() => {
    (kind === 'dictionary' ? dictionary : rewritten)?.requestMeasure();
    if (focus) tabs.value?.querySelector<HTMLButtonElement>('[aria-selected="true"]')?.focus();
  });
}

function previewKeys(event: KeyboardEvent) {
  const index = nextTabIndex(event.key, previewTabs.indexOf(tab.value), previewTabs.length);
  if (index === null || index === undefined || index < 0) return;
  event.preventDefault();
  selectPreview(previewTabs[index], true);
}

function setText(editor: EditorView | undefined, text: string) {
  if (!editor || editor.state.doc.toString() === text.replace(/\r\n?/g, '\n')) return;
  replacingSource = editor === original;
  try {
    editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: text },
      annotations: Transaction.addToHistory.of(false) });
  } finally { replacingSource = false; }
}

function clearLint() {
  job?.abort();
  job = undefined;
  lintBusy.value = false;
  lintStatus.value = '';
  lintResults.value = [];
  if (original) original.dispatch(setDiagnostics(original.state, []));
}

function jump(lineNumber: number, finding?: PawnLintFinding) {
  if (!original || lineNumber < 1 || lineNumber > original.state.doc.lines) return;
  const line = original.state.doc.line(lineNumber);
  const { from, to } = (finding && pawnLintRange(original.state, finding)) || { from: line.from, to: line.from };
  original.dispatch({ selection: { anchor: from, head: to }, effects: EditorView.scrollIntoView(from, { y: 'center' }) });
  original.focus();
}

async function lint(manual = false) {
  if (!canWork.value || !original) return;
  job?.abort();
  const current = new AbortController();
  job = current;
  const snapshot = toolSource();
  const path = workerFilename();
  lintBusy.value = true;
  if (manual) lintStatus.value = 'Running Pawn lint…';
  try {
    const { lintPawn } = await import('../lib/playground-pawn-tools.mjs');
    const { findings } = await lintPawn({ base: props.base, files: [{ path, source: snapshot }],
      rules: settings.value.rules, sdkContext: sdkContext(path), signal: current.signal,
      complexity: { max: settings.value.complexityMax, variant: settings.value.complexityVariant } });
    if (job !== current || current.signal.aborted || !original || toolSource() !== snapshot) return;
    lintResults.value = findings.slice(0, 200);
    original.dispatch(setDiagnostics(original.state, lintResults.value.flatMap(finding => {
      const range = pawnLintRange(original!.state, finding);
      return range ? [{ ...range, source: finding.rule, severity: finding.severity, message: finding.message }] : [];
    })));
    lintStatus.value = findings.length ? `${findings.length} lint findings.` : 'No lint findings with the current rules.';
  } catch (error) {
    if (job === current && !current.signal.aborted) {
      lintStatus.value = `Lint failed: ${error instanceof Error ? error.message : String(error)}`;
    }
  } finally { if (job === current) { job = undefined; lintBusy.value = false; } }
}

async function format() {
  if (!canWork.value || !original || formatting.value) return;
  const editor = original, before = toolSource(), path = workerFilename();
  const controller = new AbortController();
  formatJob = controller;
  formatting.value = true;
  try {
    const { formatPawn } = await import('../lib/playground-pawn-tools.mjs');
    const formatted = await formatPawn({ base: props.base, path, source: before,
      options: formatPawnOptions(settings.value), sdkContext: sdkContext(path), signal: controller.signal });
    if (formatJob !== controller || controller.signal.aborted || toolSource() !== before || path !== workerFilename()) return;
    const change = pawnFormatChange(before, formatted.source.replace(/\r\n?/g, '\n'));
    if (!change) { notice.value = 'No safe formatting edits needed.'; return; }
    editor.dispatch({ changes: change, annotations: isolateHistory.of('full'), userEvent: 'input.format' });
    notice.value = 'Formatted the original. Undo to restore it.';
    editor.focus();
  } catch (error) {
    if (!controller.signal.aborted) notice.value = `Format failed: ${error instanceof Error ? error.message : String(error)}`;
  } finally { if (formatJob === controller) { formatJob = undefined; formatting.value = false; } }
}

watch([source, fileName, language, includeOtherFunctions], () => {
  result.value = null;
  notice.value = '';
  selectPreview('dictionary');
}, { flush: 'sync' });
watch(source, value => setText(original, value), { flush: 'post' });
watch(result, value => {
  setText(dictionary, value?.changes ? value.dictionary : '');
  setText(rewritten, value?.changes ? value.source : '');
});
watch([source, fileName, () => settings.value.liveLint, editorReady], (_value, _previous, cleanup) => {
  clearLint();
  if (!canWork.value || !settings.value.liveLint) return;
  const timer = setTimeout(() => { if (!job) void lint(); }, 600);
  cleanup(() => clearTimeout(timer));
});

const contentSafety = EditorView.contentAttributes.of({ spellcheck: 'false', autocapitalize: 'off', translate: 'no' });
const editorTheme = EditorView.theme({
  '&': { minWidth: '0' },
  '.cm-scroller': { overflow: 'auto' },
});
onMounted(async () => {
  document.addEventListener('fullscreenchange', syncFullscreen);
  try {
    // Share tool preferences only; never save or recover the source.
    const stored = localStorage.getItem(pawnToolSettingsKey);
    if (stored) settings.value = loadPawnToolSettings(JSON.parse(stored), pawnLintRules);
  } catch { /* Tool defaults still work if storage is unavailable. */ }
  try {
    const syntax = await codeHighlighting('pawn');
    if (disposed || !inputHost.value || !dictionaryHost.value || !rewrittenHost.value) return;
    const plain: Extension[] = [contentSafety, editorTheme];
    original = createCodeViewer(inputHost.value, source.value, 'Original Pawn source', [
      syntax, plain, playgroundLintDocs(props.base), pawnEditingExtensions(), wrapInput.of([]),
      placeholder('Paste your .sma source here'),
      keymap.of([
        { key: 'Enter', run: insertNewlineAndIndent },
        { key: 'Mod-/', run: toggleLineComment },
        { key: 'Alt-z', mac: 'Alt-Ω', run: toggleWordWrap },
        ...pawnEditingKeymap,
      ]),
      EditorView.domEventHandlers({ keydown(event) {
        const formatKey = event.code === 'KeyF'
          || ((!event.code || event.code === 'Unidentified') && event.key.toLowerCase() === 'f');
        if (!formatKey || !event.altKey || !event.shiftKey || event.ctrlKey || event.metaKey
          || event.isComposing || event.getModifierState('AltGraph')) return false;
        if (!event.repeat) void format();
        return true;
      } }),
      EditorView.updateListener.of(({ state, docChanged, selectionSet }) => {
        if (!docChanged && !selectionSet) return;
        const head = state.selection.main.head, line = state.doc.lineAt(head);
        position.value = `Ln ${line.number}, Col ${head - line.from + 1}`;
      }),
    ], undefined, { editable: true, onChange: value => { if (!replacingSource) source.value = value; } });
    dictionary = createCodeViewer(dictionaryHost.value, '', 'Generated AMXX dictionary', [plain, wrapDict.of([]), placeholder('Extracted dictionary entries will appear here')]);
    rewritten = createCodeViewer(rewrittenHost.value, '', 'Rewritten Pawn source', [syntax, plain, wrapRewrite.of([]), placeholder('Rewritten code will appear here')]);
    editorReady.value = true;
  } catch { editorError.value = 'The code editor could not start. Reload to try again.'; }
});

onBeforeUnmount(() => {
  document.removeEventListener('fullscreenchange', syncFullscreen);
  disposed = true;
  job?.abort();
  formatJob?.abort();
  original?.destroy();
  dictionary?.destroy();
  rewritten?.destroy();
});

function loadExample() {
  source.value = example;
  fileName.value = 'welcome.sma';
  language.value = 'en';
  includeOtherFunctions.value = false;
  notice.value = 'Example loaded. Select Extract to preview the result.';
}
async function loadFile(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  input.value = '';
  if (!/\.sma$/i.test(file.name)) { notice.value = 'Choose a .sma file.'; return; }
  if (file.size > PAWN_DICTIONARY_MAX_BYTES) { notice.value = 'Choose a file up to 256 KiB.'; return; }
  reading.value = true;
  try {
    source.value = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(await file.arrayBuffer());
    fileName.value = file.name;
    notice.value = 'File opened locally. Select Extract to preview the result.';
  } catch {
    notice.value = 'Could not read the file. Save it as UTF-8 and retry.';
  } finally { reading.value = false; }
}
function extract() {
  result.value = extractPawnDictionary(source.value, { file: fileName.value, language: language.value.trim().toLowerCase(), includeOtherFunctions: includeOtherFunctions.value });
  selectPreview('dictionary');
  notice.value = result.value.changes
    ? result.value.entries.length + ' dictionary entries · ' + result.value.changes + ' call sites updated' + (result.value.skipped.length ? ' · ' + result.value.skipped.length + ' left unchanged' : '')
    : 'No dictionary generated. Your source is unchanged.';
}
const sourceDownloadName = computed(() => (fileName.value.replace(/\.sma$/i, '').replace(/[^a-z0-9._-]+/ig, '_').slice(0, 80) || 'plugin') + '.localized.sma');
const downloads = ref({ dictionary: '', source: '' });
watch(result, (value, _previous, cleanup) => {
  if (!value?.changes) { downloads.value = { dictionary: '', source: '' }; return; }
  const dict = URL.createObjectURL(new Blob([value.dictionary], { type: 'text/plain;charset=utf-8' }));
  const code = URL.createObjectURL(new Blob([value.source], { type: 'text/plain;charset=utf-8' }));
  downloads.value = { dictionary: dict, source: code };
  cleanup(() => { URL.revokeObjectURL(dict); URL.revokeObjectURL(code); });
});
</script>

<template>
  <div ref="toolRoot" class="dict-tool wb-kit wb-panel not-content ym-hide-content ym-disable-keys ym-disable-clickmap" data-clarity-mask="True">
    <div class="dict-toolbar" aria-label="Dictionary tools">
      <label class="dict-file wb-compact-control"><PlaygroundIcon name="open" /> Open .sma
        <input aria-label="Open a local .sma file" type="file" accept=".sma,text/plain" :disabled="reading" @change="loadFile">
      </label>
      <button type="button" class="wb-compact-control" :disabled="reading" @click="loadExample">Load example</button>
      <label>Filename <input v-model="fileName" type="text" maxlength="100" autocomplete="off" spellcheck="false"></label>
      <label>Language <input v-model="language" type="text" maxlength="2" autocomplete="off" spellcheck="false" class="lang-field"></label>
      <label class="dict-check"><input v-model="includeOtherFunctions" type="checkbox"> Include other functions</label>
      <button type="button" class="wb-compact-control" :aria-pressed="wordWrap" :disabled="!editorReady" @click="toggleWordWrap">Word wrap</button>
      <button type="button" class="wb-compact-control" :disabled="!editorReady" @click="toggleFullscreen">{{ fullscreen ? 'Exit fullscreen' : 'Fullscreen' }}</button>
    </div>
    <div class="dict-editors">
      <section class="dict-pane wb-panel" aria-label="Input">
        <div class="dict-pane-title"><span class="wb-file-tab"><span class="wb-file-badge" aria-hidden="true">P</span>{{ fileName || 'plugin.sma' }}</span>
          <div class="dict-actions">
            <button type="button" class="wb-compact-control" :disabled="!canWork || formatting" @click="format">Format</button>
            <select v-model="settings.style" class="wb-compact-control" aria-label="Format preset">
              <option value="default">Default</option><option value="stock-tabs">Stock tabs</option><option value="strict">Strict AMXX</option>
            </select>
            <button type="button" class="wb-compact-control" :disabled="!canWork || lintBusy" @click="lint(true)">Lint</button>
          </div>
        </div>
        <div ref="inputHost" class="dict-editor"></div>
        <div class="dict-statusbar"><span>{{ position }}</span><span>UTF-8</span></div>
      </section>
      <section class="dict-pane wb-panel" aria-label="Preview">
        <div ref="tabs" class="wb-tab-bar" role="tablist" aria-label="Preview" @keydown="previewKeys">
          <WorkbenchTab v-for="kind in previewTabs" :id="'dictionary-tab-' + kind" :key="kind"
            :selected="tab === kind" :controls="'dictionary-panel-' + kind" @click="selectPreview(kind)">{{ previewLabels[kind] }}</WorkbenchTab>
        </div>
        <div v-show="tab === 'dictionary'" id="dictionary-panel-dictionary" role="tabpanel" aria-labelledby="dictionary-tab-dictionary">
          <div ref="dictionaryHost" class="dict-editor"></div>
        </div>
        <div v-show="tab === 'source'" id="dictionary-panel-source" role="tabpanel" aria-labelledby="dictionary-tab-source">
          <div ref="rewrittenHost" class="dict-editor"></div>
        </div>
        <div class="dict-statusbar"><span>{{ result?.changes ? result.filename : 'Preview · read only' }}</span><span>UTF-8</span></div>
      </section>
    </div>
    <div class="dict-toolbar dict-results">
      <button type="button" class="wb-compact-control wb-build-action wb-primary" :disabled="!canWork" @click="extract">Extract dictionary</button>
      <WorkbenchDownload v-if="downloads.dictionary" :href="downloads.dictionary" label="Download dictionary" :filename="result?.filename" />
      <WorkbenchDownload v-if="downloads.source" :href="downloads.source" label="Download rewritten .sma" :filename="sourceDownloadName" />
      <label class="dict-check"><input v-model="settings.liveLint" type="checkbox"> Lint while typing</label>
      <a :href="pawnLintDocsHref(props.base)">Pawn lint rules</a>
    </div>
    <p v-if="editorError" class="dict-message" role="alert">{{ editorError }}</p>
    <p v-if="!safeSize" class="dict-message" role="alert">This tool supports sources up to 256 KiB.</p>
    <p v-if="notice" class="dict-message" role="status">{{ notice }}</p>
    <section v-if="lintStatus" class="dict-message" aria-label="Pawn lint results">
      <p role="status">{{ lintStatus }}</p>
      <ul v-if="lintResults.length" class="dict-findings">
        <li v-for="(finding, index) in lintResults" :key="index">
          <button type="button" class="dict-location" @click="jump(finding.start.line, finding)">{{ finding.start.line }}:{{ finding.start.column }}</button>
          <span>{{ finding.severity }} · {{ finding.message }}</span>
          <a :href="pawnLintDocsHref(props.base, finding.rule)">{{ finding.rule }}</a>
        </li>
      </ul>
    </section>
    <details v-if="skipped.length" class="dict-message dict-notes" :open="!result?.changes">
      <summary>Why calls or files were skipped ({{ result?.skipped.length }})</summary>
      <ul><li v-for="({ line, message }, index) in skipped" :key="index">
        <button v-if="line" type="button" class="dict-location" @click="jump(line)">Line {{ line }}</button> {{ message }}
      </li></ul>
      <p v-if="(result?.skipped.length ?? 0) > skipped.length">Showing the first {{ skipped.length }} reasons.</p>
    </details>
  </div>
</template>

<style scoped>
.dict-tool { display: grid; gap: var(--wb-gap); background: var(--wb-panel); }
.dict-tool:fullscreen { overflow: auto; align-content: start; padding: .3rem; }
.dict-tool:fullscreen .dict-editor { height: max(16rem, 70dvh); }
.dict-toolbar, .dict-actions { display: flex; flex-wrap: wrap; align-items: center; gap: .35rem; min-width: 0; }
.dict-toolbar { padding: .45rem; }
.dict-toolbar :is(label, a), .dict-statusbar, .dict-pane-title { font-size: .79rem; }
.dict-toolbar label, .dict-pane-title { display: flex; gap: .35rem; align-items: center; min-width: 0; }
.dict-toolbar :is(button,input:not([type="checkbox"])), .dict-actions :is(button,select), .dict-file {
  color: var(--sl-color-text); background: var(--sl-color-bg); border: 1px solid var(--wb-border); border-radius: .35rem; padding: .22rem .5rem;
}
.dict-toolbar input:not([type="checkbox"]) { max-width: 10rem; min-height: var(--wb-control-height); font: inherit; }
.dict-file { cursor: pointer; position: relative; }
.dict-file input[type="file"] { position: absolute; inset: 0; max-width: none; width: 100%; opacity: 0; cursor: pointer; }
.dict-file:focus-within { outline: 2px solid var(--sl-color-text-accent); outline-offset: 1px; }
.dict-file :deep(svg) { width: .9rem; height: .9rem; }
.dict-file:has(input:disabled), button:disabled { opacity: .58; cursor: not-allowed; }
button:not(:disabled) { cursor: pointer; }
:where(button, input, a):focus-visible { outline: 2px solid var(--sl-color-text-accent); outline-offset: 1px; }
.lang-field { width: 3rem; }
.dict-editors { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--wb-gap); }
.dict-pane { display: grid; grid-template-rows: auto minmax(0, 1fr) auto; background: var(--sl-color-bg); }
.dict-pane-title { justify-content: space-between; padding: .22rem .45rem; background: var(--wb-tab-bar); border-bottom: 1px solid var(--wb-border); }
.dict-pane-title > span { min-width: 0; overflow-wrap: anywhere; }
.dict-statusbar { display: flex; justify-content: space-between; gap: .4rem; border-top: 1px solid var(--wb-border); padding: .22rem .5rem; color: var(--sl-color-gray-2); overflow-wrap: anywhere; }
.dict-editor { height: clamp(16rem, 42vh, 37rem); min-width: 0; }
.dict-editor :deep(.cm-editor) { height: 100%; border: 0; border-radius: 0; }
.dict-editor :deep(.cm-scroller) { max-height: 100%; }
.dict-editor :deep(.cm-editor.cm-focused) { outline-offset: -2px; }
.dict-message { margin: 0; padding: .15rem .55rem .45rem; font-size: .88rem; }
.dict-message p, .dict-findings, .dict-notes ul { margin: 0; }
.dict-findings, .dict-notes ul { padding-inline-start: 1.15rem; }
.dict-findings li { margin-block: .2rem; }
.dict-location { font: inherit; font-family: var(--__sl-font-mono); color: var(--sl-color-text-accent); background: transparent; padding: .15rem .3rem; border: 0; }
.dict-findings a, .dict-results a:not(.wb-download) { color: var(--sl-color-text-accent); text-decoration: underline; }
.dict-findings a { margin-inline-start: .45rem; overflow-wrap: anywhere; }
.dict-notes summary { cursor: pointer; }
@media (max-width: 48rem) {
  .dict-editors { grid-template-columns: minmax(0, 1fr); }
  .dict-editor { height: clamp(13rem, 35vh, 23rem); }
}
</style>
