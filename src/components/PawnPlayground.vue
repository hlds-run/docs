<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { Compartment, EditorState, type Extension } from '@codemirror/state';
import { EditorView, lineNumbers } from '@codemirror/view';
import { codeHighlighting, createCodeViewer } from '../lib/code-viewer';

type Compiler = { id: string; label: string; version: string; warningPragmas: boolean };
type WorkspaceFile = { name: string; source: string };
type Diagnostic = { file: string; line: number; severity: string; code?: string | number; message: string };
type CompileReply = { id: number; ok: boolean; log: string[]; diagnostics: Diagnostic[]; artifact: ArrayBuffer | null };

const props = defineProps<{ base: string }>();
const main = 'plugin.sma';
const starter = `#include <amxmodx>

public plugin_init()
{
    register_plugin("Hello Pawn", "1.0", "Playground");
    server_print("Hello from Pawn!");
}
`;
const host = ref<HTMLElement>();
const upload = ref<HTMLInputElement>();
const files = ref<WorkspaceFile[]>([{ name: main, source: starter }]);
const active = ref(main);
const includeName = ref('');
const fileNotice = ref('');
const compilers = ref<Compiler[]>([]);
const compilerId = ref('');
const compiler = computed(() => compilers.value.find(entry => entry.id === compilerId.value));
const debug = ref<0 | 1 | 2 | 3>(1);
const tabSize = ref(4);
const stackCells = ref(4096);
const verbosity = ref<0 | 1 | 2>(1);
const warningsAsErrors = ref(false);
const warningOverrides = ref('');
const effectiveOverrides = computed(() => warningOverrides.value.trim().replace(/\s+/g, ''));
const invalidOverrides = computed(() => {
  if (!effectiveOverrides.value) return false;
  const overrides = effectiveOverrides.value.split(',');
  return overrides.some(flag => !/^2\d{2}[+-]$/.test(flag))
    || new Set(overrides.map(flag => flag.slice(0, 3))).size !== overrides.length;
});
const busy = ref(false);
const ready = ref(false);
const status = ref('Loading compilers…');
const diagnostics = ref<Diagnostic[]>([]);
const output = ref<string[]>([]);
const downloadUrl = ref('');
const MAX_BYTES = 512 * 1024;
const MAX_INCLUDES = 24;
const deadline = 25_000;
const builtInNames = ref(new Set<string>());
const widthExtension = new Compartment();
const editorStates = new Map<string, EditorState>();
let disposed = false;
let view: EditorView | undefined;
let highlighting: Extension = [];
let worker: Worker | undefined;
let timer: number | undefined;
let sequence = 0;

const charBytes = (value: string) => new TextEncoder().encode(value).length;
const command = computed(() => {
  const name = compiler.value?.label.toLowerCase().includes('nova') ? 'pawncc' : 'amxxpc';
  const pragmas = effectiveOverrides.value.split(',').filter(Boolean)
    .map(flag => `-w${flag}`);
  return [name, main, '-i/extra', '-i/include', '-oplugin',
    `-d${debug.value}`, `-t${tabSize.value}`, `-v${verbosity.value}`, `-S${stackCells.value}`,
    ...(warningsAsErrors.value ? ['-E'] : []), ...pragmas].join(' ');
});

function showFile(name: string) {
  const file = files.value.find(entry => entry.name === name);
  if (!file || !host.value) return;
  if (view && files.value.some(entry => entry.name === active.value)) editorStates.set(active.value, view.state);
  view?.destroy();
  active.value = file.name;
  view = createCodeViewer(host.value, file.source, `Edit ${file.name}`, [
    highlighting,
    widthExtension.of(EditorState.tabSize.of(tabSize.value)),
    EditorView.contentAttributes.of({ spellcheck: 'false', autocapitalize: 'off', translate: 'no' }),
  ], lineNumbers(), {
    editable: true,
    onChange: source => { file.source = source; },
  });
  const state = editorStates.get(file.name);
  if (state) view.setState(state);
  updateTabSize();
}

function updateTabSize() {
  const width = Number(tabSize.value);
  if (Number.isInteger(width) && width >= 2 && width <= 16) {
    view?.dispatch({ effects: widthExtension.reconfigure(EditorState.tabSize.of(width)) });
  }
}
watch(tabSize, updateTabSize);

function addInclude(name: string, source: string) {
  const candidate = name.trim();
  if (!/^[a-z0-9_][a-z0-9_.-]{0,80}\.inc$/i.test(candidate) || candidate.includes('..')) {
    fileNotice.value = 'Use a plain .inc filename (letters, numbers, underscores, dots, or hyphens).';
  } else if (files.value.length > MAX_INCLUDES) {
    fileNotice.value = `The workspace supports up to ${MAX_INCLUDES} custom includes.`;
  } else if (files.value.some(file => file.name.toLowerCase() === candidate.toLowerCase())
    || builtInNames.value.has(candidate.toLowerCase())) {
    fileNotice.value = `An include named ${candidate} already exists in this workspace or compiler bundle.`;
  } else if (charBytes(source) > MAX_BYTES || source.includes('\0')) {
    fileNotice.value = `${candidate} must be a text file no larger than 512 KiB.`;
  } else {
    files.value.push({ name: candidate, source });
    showFile(candidate);
    return true;
  }
  return false;
}

function addNamedInclude() {
  const name = includeName.value.trim();
  if (name && addInclude(/\.inc$/i.test(name) ? name : `${name}.inc`, '')) {
    includeName.value = '';
    fileNotice.value = 'Include added. Use #include <name> in your plugin.';
    view?.focus();
  }
}

async function importIncludes(event: Event) {
  const input = event.target as HTMLInputElement;
  const selected = Array.from(input.files ?? []);
  input.value = '';
  if (!selected.length) return;
  const problems: string[] = [];
  let count = 0;
  for (const file of selected.filter((_, index) => index < MAX_INCLUDES)) {
    if (file.size > MAX_BYTES) { problems.push(`${file.name} exceeds 512 KiB.`); continue; }
    try {
      if (addInclude(file.name, await file.text())) count++;
      else problems.push(fileNotice.value);
    } catch { problems.push(`Could not open ${file.name}.`); }
  }
  if (selected.length > MAX_INCLUDES) problems.push(`Only the first ${MAX_INCLUDES} files were read.`);
  fileNotice.value = [count ? `Imported ${count} include${count === 1 ? '' : 's'}.` : '', ...problems].filter(Boolean).join(' ');
}

function removeInclude() {
  const name = active.value;
  if (name === main) return;
  files.value = files.value.filter(file => file.name !== name);
  editorStates.delete(name);
  showFile(main);
  fileNotice.value = `Removed ${name}.`;
}

function diagnosticFile(diagnostic: Diagnostic) {
  const name = diagnostic.file.split(/[\\/]/).pop()?.toLowerCase();
  return files.value.find(file => file.name.toLowerCase() === name);
}
function jumpTo(diagnostic: Diagnostic) {
  const file = diagnosticFile(diagnostic);
  if (!file) return;
  showFile(file.name);
  if (!view) return;
  const number = Math.min(view.state.doc.lines, Math.max(1, diagnostic.line));
  const position = view.state.doc.line(number).from;
  view.dispatch({ selection: { anchor: position }, effects: EditorView.scrollIntoView(position, { y: 'center' }) });
  view.focus();
}

function clearArtifact() {
  if (downloadUrl.value) URL.revokeObjectURL(downloadUrl.value);
  downloadUrl.value = '';
}
function stop(message: string) {
  worker?.terminate();
  worker = undefined;
  if (timer !== undefined) window.clearTimeout(timer);
  timer = undefined;
  busy.value = false;
  status.value = message;
}
function compile() {
  if (!ready.value || !compiler.value || busy.value || invalidOverrides.value) return;
  if (!Number.isInteger(tabSize.value) || tabSize.value < 2 || tabSize.value > 16) {
    status.value = 'Tab width must be a whole number from 2 to 16.';
    return;
  }
  if (!Number.isInteger(stackCells.value) || stackCells.value < 256 || stackCells.value > 65536) {
    status.value = 'Stack/heap size must be a whole number from 256 to 65536 cells.';
    return;
  }
  if (!files.value[0].source.trim()) { status.value = 'Enter some Pawn code first.'; return; }
  if (files.value.reduce((sum, file) => sum + charBytes(file.source), 0) > MAX_BYTES) {
    status.value = 'Source and includes must total no more than 512 KiB.';
    return;
  }
  if (files.value.some(file => file.source.includes('\0'))) { status.value = 'Source files must not contain NUL bytes.'; return; }
  clearArtifact();
  output.value = [];
  diagnostics.value = [];
  status.value = `Compiling with ${compiler.value.label}…`;
  busy.value = true;
  const id = ++sequence;
  try {
    const current = new Worker(`${props.base}/playground-runtime/compile-worker.mjs`, { type: 'module' });
    worker = current;
    timer = window.setTimeout(() => stop('Compilation timed out. Try again with a smaller workspace.'), deadline);
    current.onmessage = ({ data }: MessageEvent<CompileReply>) => {
      if (worker !== current || data.id !== id) return;
      output.value = data.log;
      diagnostics.value = data.diagnostics;
      if (data.ok && data.artifact instanceof ArrayBuffer && data.artifact.byteLength) {
        downloadUrl.value = URL.createObjectURL(new Blob([data.artifact], { type: 'application/octet-stream' }));
        stop('Build succeeded. Your .amxx file is ready.');
      } else {
        stop(data.ok ? 'The compiler did not produce an .amxx file.' : 'Build failed. See compiler output below.');
      }
    };
    current.onerror = () => { if (worker === current) stop('The compiler could not load. Check your connection and try again.'); };
    current.onmessageerror = () => { if (worker === current) stop('The compiler returned an unreadable response.'); };
    current.postMessage({
      id, compiler: compilerId.value, source: files.value[0].source,
      includes: files.value.slice(1).map(({ name, source }) => ({ name, source })),
      options: { debug: debug.value, warningsAsErrors: warningsAsErrors.value, warningOverrides: effectiveOverrides.value,
        tabSize: tabSize.value, verbosity: verbosity.value, stackCells: stackCells.value },
    });
  } catch {
    stop('The compiler could not start in this browser.');
  }
}

onMounted(async () => {
  try {
    const registryUrl = new URL(`${props.base}/playground-runtime/registry.mjs`, window.location.origin).href;
    const [registry, language] = await Promise.all([import(/* @vite-ignore */ registryUrl), codeHighlighting('pawn')]);
    if (disposed) return;
    if (!Array.isArray(registry.COMPILERS) || !registry.COMPILERS.length) throw new Error('Empty compiler registry');
    compilers.value = registry.COMPILERS;
    compilerId.value = compilers.value[0].id;
    const reserved = registry.BUILTIN_INCLUDES;
    if (Array.isArray(reserved)) builtInNames.value = new Set(reserved.map(name => String(name).toLowerCase()));
    highlighting = language;
    showFile(main);
    ready.value = true;
    status.value = 'Ready to compile.';
  } catch {
    if (!disposed) status.value = 'The Playground could not load. Reload the page to try again.';
  }
});
onBeforeUnmount(() => {
  disposed = true;
  stop('');
  clearArtifact();
  view?.destroy();
});
</script>

<template>
  <div class="pawn-playground not-content ym-hide-content ym-disable-keys ym-disable-clickmap">
    <div class="pg-controls">
      <label class="pg-compiler" for="pg-compiler">Compiler
        <select id="pg-compiler" v-model="compilerId" :disabled="!ready || busy">
          <option value="" disabled>Loading compilers…</option>
          <option v-for="entry in compilers" :key="entry.id" :value="entry.id">{{ entry.label }}</option>
        </select>
      </label>
      <button type="button" class="pg-primary" :disabled="!ready || busy || invalidOverrides" @click="compile">Compile</button>
      <button v-if="busy" type="button" @click="stop('Build canceled.')">Cancel</button>
      <a v-if="downloadUrl" :href="downloadUrl" download="plugin.amxx" class="pg-download ym-disable-tracklink">Download .amxx</a>
    </div>

    <details class="pg-options">
      <summary>Compiler settings</summary>
      <div class="pg-settings">
        <label for="pg-debug">Debug and optimization
          <select id="pg-debug" v-model.number="debug">
            <option :value="0">0 · No checks or debug symbols</option>
            <option :value="1">1 · Runtime checks</option>
            <option :value="2">2 · Runtime checks and symbols</option>
            <option :value="3">3 · Debug, no optimization</option>
          </select>
        </label>
        <label for="pg-verbosity">Output verbosity
          <select id="pg-verbosity" v-model.number="verbosity">
            <option :value="0">0 · Quiet</option><option :value="1">1 · Normal</option><option :value="2">2 · Verbose</option>
          </select>
        </label>
        <label for="pg-tab">Tab width<input id="pg-tab" v-model.number="tabSize" type="number" min="2" max="16" step="1"></label>
        <label for="pg-stack">Stack / heap size (cells)<input id="pg-stack" v-model.number="stackCells" type="number" min="256" max="65536" step="1" aria-describedby="pg-stack-help"><small id="pg-stack-help">Playground default: 4096 cells.</small></label>
        <label class="pg-check"><input v-model="warningsAsErrors" type="checkbox"> Treat warnings as errors</label>
        <label for="pg-warning">Warning overrides
          <input id="pg-warning" v-model="warningOverrides" type="text" spellcheck="false" maxlength="160" placeholder="203-,204+" aria-describedby="pg-warning-help" :aria-invalid="invalidOverrides">
          <small id="pg-warning-help">{{ invalidOverrides ? 'Use distinct warning numbers with + or -, separated by commas.' : 'Use − to disable a warning or + to enable it. Example: 203-,204+.' }}</small>
        </label>
      </div>
      <p v-if="compiler?.warningPragmas" class="pg-pragma-note">This compiler also supports <code>#pragma warning</code> in Pawn source.</p>
      <small>Equivalent command</small>
      <pre class="pg-command"><code>{{ command }}</code></pre>
    </details>

    <div class="pg-workspace">
      <section class="pg-pane" aria-label="Source editor">
        <div class="pg-file-tabs" role="group" aria-label="Workspace files">
          <button v-for="file in files" :key="file.name" type="button" :disabled="!ready" :aria-pressed="active === file.name" @click="showFile(file.name)">{{ file.name }}</button>
        </div>
        <div ref="host" class="pg-editor"></div>
        <details class="pg-files">
          <summary>Custom includes ({{ files.length - 1 }})</summary>
          <p>Standard AMX Mod X includes are bundled. Add third-party .inc files here; use their filenames without <code>.inc</code> in <code>#include &lt;name&gt;</code>.</p>
          <div class="pg-file-actions">
            <label for="pg-include-name" class="pg-sr">New include filename</label>
            <input id="pg-include-name" v-model="includeName" type="text" placeholder="my_include.inc" maxlength="85" spellcheck="false" @keydown.enter.prevent="addNamedInclude">
            <button type="button" :disabled="!ready || !includeName.trim()" @click="addNamedInclude">Add blank .inc</button>
            <button type="button" :disabled="!ready" @click="upload?.click()">Open .inc files</button>
            <input ref="upload" type="file" accept=".inc" multiple hidden @change="importIncludes">
            <button v-if="active !== main" type="button" @click="removeInclude">Remove current include</button>
          </div>
          <small role="status">{{ fileNotice }}</small>
        </details>
      </section>

      <section class="pg-pane pg-console" aria-label="Compiler output">
        <h2>Compiler output</h2>
        <p class="pg-status" role="status">{{ status }}</p>
        <ul v-if="diagnostics.length" class="pg-diagnostics" aria-label="Diagnostics">
          <li v-for="(item, index) in diagnostics" :key="index">
            <button v-if="item.line > 0 && diagnosticFile(item)" type="button" class="pg-diagnostic-link" @click="jumpTo(item)">{{ item.file.split(/[\\/]/).pop() }}:{{ item.line }}</button>
            <span v-else>{{ item.file }}{{ item.line > 0 ? ':' + item.line : '' }}</span>
            <span class="pg-severity" :data-severity="item.severity">{{ item.severity }} {{ item.code }}</span>
            {{ item.message }}
          </li>
        </ul>
        <pre v-if="output.length" class="pg-log" tabindex="0">{{ output.join('\n') }}</pre>
      </section>
    </div>
  </div>
</template>

<style scoped>
.pawn-playground { display: grid; gap: .75rem; min-width: 0; }
.pg-controls, .pg-file-actions { display: flex; flex-wrap: wrap; align-items: end; gap: .55rem; }
.pg-compiler { flex: 1 1 18rem; max-width: 24rem; }
label:not(.pg-check) { display: grid; align-content: start; gap: .25rem; font-size: .88rem; font-weight: 600; min-width: 0; }
button, .pg-download, select, input:not([type="checkbox"]) { font: inherit; border: 1px solid var(--sl-color-gray-4); border-radius: .4rem; min-height: 2.6rem; padding: .35rem .65rem; color: var(--sl-color-white); background: var(--sl-color-bg-nav); }
select, input:not([type="checkbox"]) { box-sizing: border-box; width: 100%; }
button, summary, select { cursor: pointer; }
button:disabled, select:disabled { opacity: .58; cursor: not-allowed; }
button:focus-visible, .pg-download:focus-visible, summary:focus-visible, input:focus-visible, select:focus-visible { outline: 2px solid var(--sl-color-text-accent); outline-offset: 3px; }
button:not(:disabled):hover, .pg-download:hover { border-color: var(--sl-color-text-accent); }
.pg-primary { background: var(--sl-color-accent-high); color: var(--sl-color-accent-low); border-color: transparent; font-weight: 700; }
.pg-download { display: inline-flex; align-items: center; text-decoration: none; }
.pg-workspace { display: grid; grid-template-columns: minmax(0, 3fr) minmax(0, 2fr); gap: .75rem; }
.pg-pane, .pg-options { min-width: 0; background: var(--sl-color-bg); border: 1px solid var(--sl-color-gray-5); border-radius: .6rem; padding: .75rem; }
.pg-settings { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 14rem), 1fr)); gap: .65rem; padding-block: .7rem; }
.pg-pragma-note { margin: 0 0 .45rem; font-size: .85rem; }
.pg-settings small { font-weight: 400; }
.pg-check { display: flex; gap: .5rem; align-items: center; min-height: 2.6rem; align-self: end; }
.pg-check input { accent-color: var(--sl-color-accent); width: 1.15rem; height: 1.15rem; }
.pg-file-tabs { display: flex; overflow: auto; gap: .35rem; padding: .15rem .2rem .55rem; }
.pg-file-tabs button { white-space: nowrap; border-color: transparent; font-family: var(--__sl-font-mono); font-size: .8rem; }
.pg-file-tabs button[aria-pressed="true"] { background: var(--sl-color-accent-low); color: var(--sl-color-accent-high); border-color: var(--sl-color-accent); }
.pg-file-actions input:not([type="file"]) { width: min(100%, 13rem); }
.pg-files { margin-block-start: .65rem; font-size: .86rem; }
.pg-files p { margin-block: .4rem; }
.pg-console h2 { font-size: .99rem; margin: 0; }
.pg-status { margin-block: .4rem .65rem; font-size: .87rem; }
.pg-command, .pg-log { overflow: auto; max-width: 100%; background: var(--sl-color-bg-nav); border-radius: .35rem; margin-block: .25rem 0; padding: .5rem .65rem; font: .81rem/1.55 var(--__sl-font-mono); }
.pg-log { max-height: 19rem; }
.pg-diagnostics { max-height: 16rem; overflow: auto; list-style: none; margin-block: 0 .45rem; padding: 0; font-size: .83rem; }
.pg-diagnostics li { margin-block: .25rem; overflow-wrap: anywhere; }
.pg-diagnostic-link { min-height: 1.75rem; margin-inline-end: .25rem; padding: .15rem .35rem; font-family: var(--__sl-font-mono); }
.pg-severity { font-weight: 700; color: var(--sl-color-orange-high, var(--sl-color-text)); }
.pg-severity[data-severity="error"], .pg-severity[data-severity="fatal error"] { color: var(--sl-color-red-high, var(--sl-color-text)); }
.pg-editor :deep(.cm-scroller) { min-height: 19rem; max-height: min(62dvh, 37rem); }
.pg-sr { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
@media (max-width: 57rem) { .pg-workspace { grid-template-columns: minmax(0, 1fr); } .pg-editor :deep(.cm-scroller) { min-height: 15rem; } }
</style>
