<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowReactive, shallowRef, watch } from 'vue';
import { Compartment, countColumn, EditorSelection, EditorState, type Extension } from '@codemirror/state';
import { EditorView, highlightActiveLine, highlightActiveLineGutter, highlightWhitespace, keymap, lineNumbers } from '@codemirror/view';
import { acceptCompletion, autocompletion, closeBrackets, closeBracketsKeymap, type CompletionContext } from '@codemirror/autocomplete';
import { bracketMatching, indentService, indentUnit, syntaxTree } from '@codemirror/language';
import { lintGutter, lintKeymap, setDiagnostics, type Diagnostic as EditorDiagnostic } from '@codemirror/lint';
import { highlightSelectionMatches, openSearchPanel } from '@codemirror/search';
import { copyLineDown, copyLineUp, indentLess, indentMore, insertNewlineAndIndent, isolateHistory, moveLineDown, moveLineUp, redo, redoDepth, selectAll, toggleLineComment, undo, undoDepth } from '@codemirror/commands';
import {
  MAX_FILE_BYTES, MAX_WORKSPACE_BYTES, MAX_WORKSPACE_FILES, ancestors, baseName, createWorkspacePaths,
  isPawnEntry, parentPath, projectIncludeRoots,
} from '../../public/playground-runtime/workspace-paths.mjs';
import { droppedWorkspaceFiles, pickedWorkspaceFiles, readWorkspaceFiles } from '../lib/playground-folder-import.mjs';
import { clampPaneSize, playgroundLayoutDefaults, playgroundLayoutKey, playgroundSplitLimits, readPlaygroundLayout } from '../lib/playground-layout.mjs';
import { searchWorkspace, workspaceSearchQueryLimit } from '../lib/playground-workspace-search.mjs';
import { parseQuickNavigation, rankQuickFiles } from '../lib/playground-quick-navigation.mjs';
import { readWorkspaceRecovery, recoveryBlockedByLink, workspaceRecoveryKey, writeWorkspaceRecovery, type RecoveryState } from '../lib/playground-recovery.mjs';
import { encodeWorkspace, decodeWorkspace, type SharedWorkspace } from '../lib/playground-share.mjs';
import {
  formatPawnOptions, loadPawnToolSettings, normalizePawnToolSettings, pawnFormatChange, pawnToolColumn, pawnToolDefaults, pawnToolSettingsKey, pawnLintShowcaseComplexity,
} from '../lib/playground-pawn-tools-settings.mjs';
import { matchesVerifiedPackageLayout, normalizeStockContext } from '../../public/playground-runtime/pawn-tools/stock-context.mjs';
import { pawnLintRules } from '../lib/playground-pawn-tools-manifest.mjs';
import { pawnLintDocsHref, playgroundLintDocs } from '../lib/playground-lint-docs';
import PlaygroundCommand from './PlaygroundCommand.vue';
import PlaygroundCompilerLog from './PlaygroundCompilerLog.vue';
import lintShowcaseStock from '../../examples/playground_lint_showcase.sma?raw';
import lintShowcaseLanguage from '../../examples/playground_lint_showcase_language.sma?raw';
import formatShowcaseSource from '../../examples/format_showcase.sma?raw';
import preprocessorStrings from '../../examples/preprocessor_strings.sma?raw';
import { createWorkspaceZip } from '../lib/playground-zip.mjs';
import PlaygroundIcon from './PlaygroundIcon.vue';
import PlaygroundIncludeLibrary from './PlaygroundIncludeLibrary.vue';
import { combineIncludeHeaders, fetchIncludeHeaders, includePackagePins, type PackagePin } from '../lib/playground-include-packages';
import { playgroundIncludeNavigation, playgroundIncludeTarget, refreshIncludeNavigation, type PlaygroundIncludeDestination } from '../lib/playground-include-editor';
import { codeHighlighting, createCodeViewer } from '../lib/code-viewer';

type Compiler = { id: string; label: string; version: string; warningPragmas: boolean; supportsWarningsAsErrors?: boolean; supportsWarningOverrides?: boolean };
type WorkspaceFile = { name: string; source: string };
type NovaOptions = {
  traceIncludes: boolean; estimateStack: boolean; compactEncoding: 'default' | 'enabled' | 'disabled';
  semicolons: 'default' | 'required' | 'optional'; parentheses: 'default' | 'required' | 'optional';
};
type Diagnostic = { file: string; line: number; severity: string; code?: string | number; message: string; logIndex: number };
type CompileReply = { id: number; ok: boolean; log: string[]; diagnostics: Diagnostic[]; artifact: ArrayBuffer | null };
type BuildResult = { compiler: Compiler; log: string[]; diagnostics: Diagnostic[]; download: string; size: number; error: string };
type ToolShowcase = 'strict-format' | 'all-lint';

type Example = { showcase?: ToolShowcase; title: string; description: string; source: string; files?: readonly WorkspaceFile[]; compiler?: string; compare?: string; defines?: string; docs: string };

const props = defineProps<{ base: string; includeSources: Record<string, string | null> }>();
const main = 'plugin.sma';
const starter = `#include <amxmodx>

public plugin_init()
{
    register_plugin("Hello Pawn", "1.0", "Playground");
    server_print("Hello from Pawn!");
}
`;
const examples: Example[] = [
  {
    title: 'Format showcase · Strict AMXX',
    description: 'Load, then click Format. Compare indentation, spacing, braces, blank lines, and semicolons. The example uses Strict AMXX without changing your settings.',
    docs: 'concepts/amxx-how-pawn-playground-works/',
    compiler: 'amxx-1.10.0.5490',
    showcase: 'strict-format',
    source: formatShowcaseSource,
  },
  {
    title: 'Lint showcase · all rules',
    description: 'Load, then click Lint. The demo enables every rule across both example files without changing your settings. Select any finding to jump to it.',
    docs: 'concepts/amxx-how-pawn-playground-works/',
    compiler: 'amxx-1.10.0.5490',
    showcase: 'all-lint',
    source: lintShowcaseStock,
    files: [{ name: 'language_checks.sma', source: lintShowcaseLanguage }],
  },
  {
    title: 'Try Format · fix indentation',
    description: 'Load this example, then click Format above the editor. Watch the body indent and the closing brace line up. Undo restores the original.',
    docs: 'concepts/amxx-how-pawn-playground-works/',
    compiler: 'amxx-1.10.0.5490',
    source: `#include <amxmodx>
#pragma semicolon 1

public plugin_init()
{
register_plugin("Format Demo", "1.0", "Playground");
if (get_playersnum() > 0)
{
  server_print("Players are online.");
    }
 }
`,
  },
  {
    title: 'Try Lint · find unreachable code',
    description: 'Load this example, then click Lint above the editor. One branch returns and the other exits, so the final return cannot run. Click the warning in Pawn lint to jump there.',
    docs: 'concepts/amxx-how-pawn-playground-works/',
    compiler: 'amxx-1.10.0.5490',
    source: `#include <amxmodx>
#pragma semicolon 1

public plugin_init()
{
    register_plugin("Lint Demo", "1.0", "Playground");
    new result = player_bonus(get_playersnum());
    server_print("Player bonus: %d", result);
}

public player_bonus(players)
{
    if (players > 0) {
        return 10;
    } else {
        exit 0;
    }
    return 5; // Neither branch can reach here.
}
`,
  },
  { title: 'Build strings at compile time', description: 'Build a namespaced server command and dictionary-style keys from one macro.', docs: 'concepts/amxx-pawn-preprocessor-strings/', source: preprocessorStrings, compiler: 'amxx-1.10.0.5490' },
  { title: 'Hello AMX Mod X', description: 'Register a first plugin and print to the server console.', source: starter, docs: 'tutorials/amxx-first-plugin/' },
  { title: 'Show a HUD message', description: 'Register a player command that shows a HUD message.', source: `#include <amxmodx>

public plugin_init()
{
    register_plugin("Hello HUD", "1.0", "Playground");
    register_clcmd("say /hello", "show_hello");
}

public show_hello(id)
{
    set_hudmessage(90, 200, 255, -1.0, 0.3);
    show_hudmessage(id, "Hello from Pawn!");
    return PLUGIN_HANDLED;
}
`, docs: 'tutorials/amxx-first-hud-message/' },
  { title: 'Pass a build-time constant', description: 'Change MESSAGE_COUNT in Compiler settings and build the same source again.', defines: 'MESSAGE_COUNT=3', source: `#include <amxmodx>

#if !defined MESSAGE_COUNT
    #define MESSAGE_COUNT 1
#endif

public plugin_init()
{
    for (new i = 0; i < MESSAGE_COUNT; i++)
        server_print("Configured at compile time.");
}
`, docs: 'guides/amxx-use-compiler-options/#pass-a-number-into-the-build' },
  { title: 'Check API compatibility', description: 'Compare AMXX 1.8.2 and 1.9.0.5303 with the same code. The older SDK does not have client_printex.', compiler: 'amxx-1.8.2', compare: 'amxx-1.9.0.5303', source: `#include <amxmodx>
#include <message_stocks>

public plugin_init()
{
    client_printex(0, print_chat, "Hello from AMX Mod X!");
}
`, docs: 'concepts/amxx-how-pawn-playground-works/' },
  {
    title: 'Mini Ban · layered JSON project',
    description: 'Trace an admin ban through command, service, domain and JSON repository. Compiles here; test only on a private Linux server with AMX Mod X 1.10.',
    docs: 'guides/amxx-reload-json-snapshots/',
    source: `// Demo for a private AMX Mod X 1.10 Linux server with the JSON module.
// In the admin console: amx_miniban #42 15 "Griefing"
// Replace #42 with a live player's userid. Reconnecting checks the saved expiry.
// Store: addons/amxmodx/data/playground-miniban.json
// This example trusts the server's SteamID authentication. It is not a full ban system.

#include <amxmodx>
#include <miniban_commands>

// Composition root: wire entry points to the use cases.
public plugin_init()
{
    register_plugin("Mini Ban", "1.0", "Playground");
    if (!is_linux_server() || !miniban_repo_open())
    {
        set_fail_state("Mini Ban requires Linux and a readable JSON ban store.");
        return;
    }

    miniban_register_commands();
}

public client_authorized(id, const authid[])
{
    if (miniban_has_active_ban(authid, get_systime()))
        miniban_disconnect(id);
}

public plugin_end()
{
    miniban_repo_close();
}
`,
    files: [
      {
        name: 'miniban_commands.inc',
        source: `#if defined _miniban_commands_included
    #endinput
#endif
#define _miniban_commands_included

#include <amxmisc>
#include <miniban_service>

// Presentation adapter: AMXX command permissions, player lookup and feedback.
stock miniban_register_commands()
{
    register_concmd("amx_miniban", "cmd_miniban", ADMIN_BAN, "<name|#userid> <minutes> <reason>");
}

public cmd_miniban(id, level, cid)
{
    if (!cmd_access(id, level, cid, 4))
        return PLUGIN_HANDLED;

    new targetArg[32], minutesArg[16], reason[128], authid[32];
    read_argv(1, targetArg, charsmax(targetArg));
    read_argv(2, minutesArg, charsmax(minutesArg));
    read_argv(3, reason, charsmax(reason)); // Quote reasons containing spaces.
    trim(reason);

    new target = cmd_target(id, targetArg, CMDTARGET_OBEY_IMMUNITY | CMDTARGET_NO_BOTS);
    if (!target || target == id)
        return PLUGIN_HANDLED;

    if (!is_str_num(minutesArg) || strlen(minutesArg) > 4)
    {
        console_print(id, "[Mini Ban] Enter a duration in whole minutes.");
        return PLUGIN_HANDLED;
    }

    get_user_authid(target, authid, charsmax(authid));
    switch (miniban_issue(authid, str_to_num(minutesArg), reason, get_systime()))
    {
        case MiniBanIssued:
        {
            console_print(id, "[Mini Ban] Ban saved for %s.", authid);
            miniban_disconnect(target); // Never kick for a ban that failed to save.
        }
        case MiniBanInvalid: console_print(id, "[Mini Ban] Need an authorized Steam player, 1-1440 minutes and a reason of 1-63 bytes.");
        case MiniBanAlreadyActive: console_print(id, "[Mini Ban] That player already has an active ban.");
        case MiniBanStoreError: console_print(id, "[Mini Ban] Could not update the ban store; no ban applied.");
    }
    return PLUGIN_HANDLED;
}

stock miniban_disconnect(id)
{
    new userid = get_user_userid(id);
    // Never interpolate a player name, SteamID or an admin-entered reason.
    if (userid > 0)
        server_cmd("kick #%d ^"Temporary server ban^"", userid);
}
`,
      },
      {
        name: 'miniban_service.inc',
        source: `#if defined _miniban_service_included
    #endinput
#endif
#define _miniban_service_included

#include <miniban_domain>
#include <miniban_repository>

// Application service: reject replacements of active bans, persist before enforcement.
enum MiniBanResult
{
    MiniBanInvalid,
    MiniBanAlreadyActive,
    MiniBanStoreError,
    MiniBanIssued
};

stock bool:miniban_has_active_ban(const authid[], now)
{
    if (!miniban_is_steam_id(authid))
        return false;

    new ban[MiniBanRecord];
    return miniban_repo_read(authid, ban) == MiniBanRecordFound && miniban_is_active(ban, now);
}

stock MiniBanResult:miniban_issue(const authid[], minutes, const reason[], now)
{
    new proposed[MiniBanRecord], existing[MiniBanRecord];
    if (!miniban_is_steam_id(authid) || !miniban_create(proposed, now, minutes, reason))
        return MiniBanInvalid;

    new MiniBanRead:status = miniban_repo_read(authid, existing);
    if (status == MiniBanRecordInvalid)
        return MiniBanStoreError;

    if (status == MiniBanRecordFound && miniban_is_active(existing, now))
        return MiniBanAlreadyActive;

    return miniban_repo_save(authid, proposed) ? MiniBanIssued : MiniBanStoreError;
}
`,
      },
      {
        name: 'miniban_domain.inc',
        source: `#if defined _miniban_domain_included
    #endinput
#endif
#define _miniban_domain_included

// Domain: no menus, disk I/O or JSON. All time-dependent rules receive now explicitly.
const MINIBAN_MAX_MINUTES = 1440;
const MINIBAN_REASON_CAPACITY = 64;
const MINIBAN_CELL_MAX = 2147483647;
enum MiniBanRecord
{
    MiniBanCreatedAt,
    MiniBanExpiresAt,
    MiniBanReason[MINIBAN_REASON_CAPACITY]
};

stock bool:miniban_is_steam_id(const value[])
{
    // Match STEAM_U:Y:Z. Reject pending IDs, bots and anonymous/LAN identifiers.
    new len = strlen(value);
    if (len < 11 || len > 20 || !equal(value, "STEAM_", 6) ||
        value[6] < '0' || value[6] > '5' || value[7] != ':' ||
        (value[8] != '0' && value[8] != '1') || value[9] != ':')
        return false;

    for (new i = 10; i < len; i++)
        if (value[i] < '0' || value[i] > '9')
            return false;

    return true;
}

stock bool:miniban_valid_record(const ban[MiniBanRecord])
{
    return ban[MiniBanCreatedAt] > 0 && ban[MiniBanExpiresAt] > ban[MiniBanCreatedAt] &&
        ban[MiniBanExpiresAt] - ban[MiniBanCreatedAt] <= MINIBAN_MAX_MINUTES * 60 && ban[MiniBanReason][0] != 0;
}

stock bool:miniban_create(ban[MiniBanRecord], now, minutes, const reason[])
{
    if (minutes < 1 || minutes > MINIBAN_MAX_MINUTES || !reason[0] || strlen(reason) >= MINIBAN_REASON_CAPACITY ||
        now <= 0 || now > MINIBAN_CELL_MAX - minutes * 60)
        return false;

    ban[MiniBanCreatedAt] = now;
    ban[MiniBanExpiresAt] = now + minutes * 60;
    copy(ban[MiniBanReason], MINIBAN_REASON_CAPACITY - 1, reason);
    return true;
}

stock bool:miniban_is_active(const ban[MiniBanRecord], now)
{
    return now < ban[MiniBanExpiresAt]; // At the exact expiry timestamp it is no longer active.
}
`,
      },
      {
        name: 'miniban_repository.inc',
        source: `#if defined _miniban_repository_included
    #endinput
#endif
#define _miniban_repository_included

#include <amxmisc>
#include <json>
#include <miniban_domain>

// Infrastructure: own the JSON handle and map persistent fields to the domain record.
enum MiniBanRead
{
    MiniBanRecordAbsent,
    MiniBanRecordInvalid,
    MiniBanRecordFound
};

new g_miniBanPath[192], g_miniBanTemp[192];
new JSON:g_miniBanStore = Invalid_JSON;

stock bool:miniban_repo_open()
{
    new directory[128];
    get_datadir(directory, charsmax(directory));
    formatex(g_miniBanPath, charsmax(g_miniBanPath), "%s/playground-miniban.json", directory);
    formatex(g_miniBanTemp, charsmax(g_miniBanTemp), "%s.tmp", g_miniBanPath);
    g_miniBanStore = file_exists(g_miniBanPath) ? json_parse(g_miniBanPath, true) : json_init_object();
    return g_miniBanStore != Invalid_JSON && json_get_type(g_miniBanStore) == JSONObject;
}

stock miniban_repo_close()
{
    if (g_miniBanStore != Invalid_JSON)
        json_free(g_miniBanStore);
}

stock MiniBanRead:miniban_repo_read(const authid[], ban[MiniBanRecord])
{
    if (!json_object_has_value(g_miniBanStore, authid))
        return MiniBanRecordAbsent;

    new JSON:record = json_object_get_value(g_miniBanStore, authid);
    if (record == Invalid_JSON)
        return MiniBanRecordInvalid;

    new bool:valid = json_get_type(record) == JSONObject &&
        json_object_has_value(record, "created_at", JSONNumber) &&
        json_object_has_value(record, "expires_at", JSONNumber) &&
        json_object_has_value(record, "reason", JSONString);
    if (valid)
    {
        new reason[128];
        ban[MiniBanCreatedAt] = json_object_get_number(record, "created_at");
        ban[MiniBanExpiresAt] = json_object_get_number(record, "expires_at");
        json_object_get_string(record, "reason", reason, charsmax(reason));
        copy(ban[MiniBanReason], MINIBAN_REASON_CAPACITY - 1, reason);
        valid = strlen(reason) < MINIBAN_REASON_CAPACITY && miniban_valid_record(ban);
    }

    json_free(record);
    return valid ? MiniBanRecordFound : MiniBanRecordInvalid;
}

stock bool:miniban_repo_save(const authid[], const ban[MiniBanRecord])
{
    new JSON:draft = json_deep_copy(g_miniBanStore);
    if (draft == Invalid_JSON)
        return false;

    new JSON:record = json_init_object();
    new bool:saved = record != Invalid_JSON
        && json_object_set_number(record, "created_at", ban[MiniBanCreatedAt])
        && json_object_set_number(record, "expires_at", ban[MiniBanExpiresAt])
        && json_object_set_string(record, "reason", ban[MiniBanReason])
        && json_object_set_value(draft, authid, record)
        && json_serial_to_file(draft, g_miniBanTemp, true)
        && bool:rename_file(g_miniBanTemp, g_miniBanPath, 1);

    if (record != Invalid_JSON)
        json_free(record);

    if (!saved)
    {
        delete_file(g_miniBanTemp);
        json_free(draft);
        return false;
    }

    // POSIX rename replaces a same-directory file. Adopt the new state only after that succeeds.
    json_free(g_miniBanStore);
    g_miniBanStore = draft;
    return true;
}
`,
      },
    ],
  },
];
const examplesDialog = ref<HTMLDialogElement>();
let examplesOrigin: HTMLElement | undefined;
const selectedExample = ref(-1);
const exampleToolShowcase = ref<ToolShowcase>();
const examplePending = ref(false);
const example = computed(() => examples[selectedExample.value]);
const host = ref<HTMLElement>();
const upload = ref<HTMLInputElement>();
const uploadFolder = ref<HTMLInputElement>();
const files = ref<WorkspaceFile[]>([{ name: main, source: starter }]);
const includePins = ref<PackagePin[]>([]);
const includePackageBusy = ref(false);
const packageNotice = ref('');
let includeWorkspaceRevision = 0;
const includeHeaderCache = shallowReactive(new Map<string, WorkspaceFile[]>());
const packageKey = ({ id, version }: PackagePin) => `${id}@${version}`;
async function loadPackage(pin: PackagePin) {
  const key = packageKey(pin);
  const existing = includeHeaderCache.get(key);
  if (existing) return existing;
  const headers = await fetchIncludeHeaders(props.base, pin, AbortSignal.timeout(10_000));
  includeHeaderCache.set(key, headers);
  return headers;
}
async function filesWithPackages(project: WorkspaceFile[], folders: string[], pins: PackagePin[]) {
  const headers = await Promise.all(pins.map(loadPackage));
  return combineIncludeHeaders(project, folders, headers, builtInNames.value);
}

const active = ref(main);
const fileBreadcrumbs = computed(() => {
  const segments = active.value.split('/');
  return segments.length < 2 ? [] : segments.map((label, index) => ({
    label, path: segments.slice(0, index + 1).join('/'), folder: index < segments.length - 1,
  }));
});
const entryFile = ref(main);
const openTabs = ref([main]);
const closedTabs = ref<string[]>([]);
const tabBar = ref<HTMLElement>();
const fileName = ref('');
const nameInput = ref<HTMLInputElement>();
const fileList = ref<HTMLElement>();
const newFileButton = ref<HTMLButtonElement>();
const naming = ref(false);
const renameFrom = ref('');
const nameKind = ref<'file' | 'folder'>('file');
const explicitFolders = ref<string[]>([]);
const expandedFolders = ref<string[]>([]);
const selectedFolder = ref('');
type ContextTarget = { kind: 'tree'; path: string; folder: boolean } | { kind: 'tab'; path: string }
  | { kind: 'editor'; path: string; position: number };
type ContextAction = { label: string; run: () => void; shortcut?: string; disabled?: boolean; group?: boolean };
const contextMenu = ref<{ target: ContextTarget; left: number; top: number }>();
const menuNotice = ref('');
let contextAnchor: HTMLElement | undefined;
const menuRoot = ref<HTMLElement>();
const findFiles = ref(false);
const searchingWorkspace = ref(false);
const workspaceQuery = ref('');
const workspaceMatchCase = ref(false);
const workspaceWholeWord = ref(false);
const workspaceSearchFolder = ref('');
let workspaceSearchOriginFolder = '';
const workspaceSearchInput = ref<HTMLInputElement>();
const explorerActivityButton = ref<HTMLButtonElement>();
const searchActivityButton = ref<HTMLButtonElement>();
const workspaceSearchList = ref<HTMLUListElement>();
const workspaceMatches = computed(() => searchingWorkspace.value
  ? searchWorkspace(files.value, workspaceQuery.value, { matchCase: workspaceMatchCase.value, wholeWord: workspaceWholeWord.value, folder: workspaceSearchFolder.value })
  : { groups: [], count: 0, truncated: false });
const recentFiles = ref<string[]>([]);
const fileQuery = ref('');
const fileSearch = ref<HTMLInputElement>();
const quickIndex = ref(0);
const sortedFiles = computed(() => [files.value[0], ...files.value.slice(1).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))]);
const explorerRows = computed(() => {
  const folders = new Set([...explicitFolders.value, ...files.value.flatMap(file => ancestors(file.name)),
    ...explicitFolders.value.flatMap(ancestors)]);
  type Row = { path: string; folder: boolean; depth: number };
  const lookup = new Map<string, Row[]>();
  function add(path: string, folder: boolean) {
    const parent = parentPath(path);
    if (!lookup.has(parent)) lookup.set(parent, []);
    lookup.get(parent)!.push({ path, folder, depth: path.split('/').length - 1 });
  }
  for (const folder of folders) add(folder, true);
  for (const file of files.value) add(file.name, false);
  const expanded = new Set(expandedFolders.value);
  const visible: Row[] = [];
  function pushChildren(parent = '') {
    const list = lookup.get(parent);
    if (!list) return;
    list.sort((a, b) => Number(b.folder) - Number(a.folder) || a.path.localeCompare(b.path, undefined, { numeric: true }));
    for (const row of list) {
      visible.push(row);
      if (row.folder && expanded.has(row.path)) pushChildren(row.path);
    }
  }
  pushChildren();
  return visible;
});
const quickNavigation = computed(() => parseQuickNavigation(fileQuery.value));
const quickCommands = computed(() => fileQuery.value.trimStart().startsWith('>'));
type QuickItem = { key: string; name: string; detail?: string; file?: string; run: () => void };
const quickItems = computed<QuickItem[]>(() => {
  if (quickCommands.value) {
    const commands = [
      { key: 'compile', name: 'Compile project', detail: 'Ctrl / ⌘ + Enter', enabled: !busy.value && !pawnToolBusy.value, run: () => { void compile(); } },
      { key: 'format-pawn', name: 'Format document', detail: 'Alt / ⌥ + Shift + F', enabled: canFormatPawn.value, run: () => { void formatDocument(); } },
      { key: 'examples', name: 'Open Examples', enabled: !busy.value && !uploadLock.value, run: openExamples },
      { key: 'preview-safe-fixes', name: 'Preview Safe Lint Fixes', enabled: canPreviewSafeLintFixes.value, run: () => { void previewSafeLintFixes(); } },
      { key: 'preview-format', name: 'Preview Format Changes', enabled: canFormatPawn.value, run: () => { void previewFormatChanges(); } },
      { key: 'lint-pawn', name: 'Run Pawn lint', enabled: canUsePawnTools.value, run: () => { void lintWorkspace(); } },
      { key: 'next-issue', name: 'Go to next problem', detail: 'F8', enabled: navigableIssues.value.length > 0, run: () => { navigateIssue(1); } },
      { key: 'previous-issue', name: 'Go to previous problem', detail: 'Shift + F8', enabled: navigableIssues.value.length > 0, run: () => { navigateIssue(-1); } },
      { key: 'format-settings', name: 'Format settings', run: () => { void openPawnToolSettings('format'); } },
      { key: 'lint-settings', name: 'Lint settings', run: () => { void openPawnToolSettings('lint'); } },
      { key: 'find-in-file', name: 'Find in Current File', detail: 'Ctrl / ⌘ + F', run: () => { if (view) openSearchPanel(view); } },
      { key: 'find-in-files', name: 'Find in Files', detail: 'Ctrl / ⌘ + Shift + F', run: () => { void openWorkspaceSearch(); } },
      { key: 'find-file', name: 'Go to file', detail: 'Ctrl / ⌘ + P', run: () => { void openQuickFiles(); } },
      { key: 'go-line', name: 'Go to line', detail: 'Ctrl + G', run: () => { void openQuickFiles(':'); } },
      { key: 'word-wrap', name: 'Toggle Word Wrap', detail: 'Alt / ⌥ + Z', run: toggleWordWrap },
      { key: 'focus-other-editor', name: 'Focus Other Editor', enabled: canFocusOtherEditor.value, run: focusOtherEditor },
      { key: 'reopen-closed-editor', name: 'Reopen Closed Editor', enabled: closedTabs.value.length > 0, run: reopenClosedEditor },
      { key: 'copy-workspace', name: 'Copy workspace link', enabled: !sharing.value, run: () => { void copyWorkspace(); } },
      { key: 'compiler-settings', name: 'Compiler settings', run: openCompilerSettings },
      { key: 'workspace-recovery', name: 'Workspace recovery', run: () => editorSettings.value?.showModal() },
      { key: 'editor-settings', name: 'Editor settings', run: () => editorSettings.value?.showModal() },
      { key: 'explorer', name: explorerOpen.value ? 'Hide Explorer' : 'Show Explorer', run: toggleExplorer },
      { key: 'output', name: panelVisible.value ? 'Hide bottom panel' : 'Show bottom panel', run: togglePanel },
      { key: 'maximise', name: expanded.value ? 'Exit full screen' : 'Open full screen', run: () => { void setExpanded(!expanded.value); } },
      { key: 'reset-layout', name: 'Reset panel layout', run: resetLayout },
    ];
    return rankQuickFiles(commands.filter(item => item.enabled !== false), fileQuery.value.trimStart().slice(1));
  }
  const { query, position } = quickNavigation.value;
  const matches = !query && position ? sortedFiles.value.filter(file => file.name === active.value)
    : rankQuickFiles(sortedFiles.value, query, recentFiles.value);
  return matches.map(file => {
    const directory = parentPath(file.name);
    return { key: file.name, file: file.name, name: baseName(file.name), detail: directory ? directory + '/' : undefined,
      run: () => chooseQuickFile(file.name) };
  });
});
let quickAnchor: HTMLElement | undefined;
const tabFocus = ref(false);
const useTabs = ref(false);
const cursor = ref({ line: 1, column: 1 });
const fileLabel = new Compartment();
const pendingRemoval = ref<{ paths: string[]; origin: string; next: string }>();
const explorerSelection = ref<string[]>([]);
let explorerAnchor = '';
const selectedVisibleRows = computed(() => {
  const selected = new Set(explorerSelection.value);
  return new Set(explorerRows.value.filter(row => selected.has(row.path)).map(row => row.path));
});
watch(explorerRows, () => {
  explorerSelection.value = [...selectedVisibleRows.value];
  if (!explorerRows.value.some(row => row.path === explorerAnchor)) explorerAnchor = '';
});
const removalLabelText = (paths: string[]) => paths.length === 1 ? paths[0] : `${paths.length} selected items`;
const removalLabel = computed(() => removalLabelText(pendingRemoval.value?.paths ?? []));
const auxiliaryFiles = computed(() => files.value.slice(1));
const fileNotice = ref('');
const shareNotice = ref('');
const sharing = ref(false);
const dragDepth = ref(0);
const canDrop = computed(() => dragDepth.value > 0);
const uploadLock = ref(false);
const compilers = ref<Compiler[]>([]);
const compilerId = ref('');
const compareId = ref('');
const compareCompiler = computed(() => compilers.value.find(entry => entry.id === compareId.value));
const comparison = ref<BuildResult>();
const primaryResult = ref<BuildResult>();
const compiler = computed(() => compilers.value.find(entry => entry.id === compilerId.value));
const debug = ref<0 | 1 | 2 | 3>(1);
const tabSize = ref(4);
const stackCells = ref(4096);
const verbosity = ref<0 | 1 | 2>(1);
const defaultNova: NovaOptions = { traceIncludes: false, estimateStack: false, compactEncoding: 'default', semicolons: 'default', parentheses: 'default' };
const nova = ref<NovaOptions>({ ...defaultNova });
const usingNova = computed(() => compilerId.value === 'nova');
const novaTokenize = ref<((options: NovaOptions) => { text: string; help: string }[]) | null>(null);
const warningsAsErrors = ref(false);
const supportsWarningsAsErrors = computed(() => compiler.value?.supportsWarningsAsErrors !== false);
const supportsWarningOverrides = computed(() => compiler.value?.supportsWarningOverrides !== false);
const warningOverrides = ref('');
const defines = ref('');
const defineParser = ref<((source: string) => string[]) | null>(null);
const definePreview = computed(() => {
  try { return { args: defineParser.value?.(defines.value) ?? [], error: '' }; }
  catch (error) { return { args: [], error: error instanceof Error ? error.message : 'Invalid compiler constants.' }; }
});
const effectiveOverrides = computed(() => supportsWarningOverrides.value ? warningOverrides.value.trim().replace(/\s+/g, '') : '');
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
const outputCopyNotice = ref('');
const copiedComparison = ref('');
const downloadUrl = ref('');

const deadline = 25_000;
const builtInNames = ref(new Set<string>());
const widthExtension = new Compartment();
const whitespaceExtension = new Compartment();
const showWhitespace = ref(false);
const wordWrapExtension = new Compartment();
const wordWrap = ref(false);
const wordWrapKey = 'pawn-playground-word-wrap-v1';
const expanded = ref(false);
const expandedDialog = ref<HTMLDialogElement>();
const expandButton = ref<HTMLButtonElement>();
const mainPane = ref<HTMLElement>();
const panel = ref<HTMLElement>();
const panelVisible = ref<boolean>(playgroundLayoutDefaults.outputVisible);
const showPanelButton = ref<HTMLButtonElement>();
const bottomTabs = ['output', 'lint'] as const;
type BottomTab = typeof bottomTabs[number];
const bottomTab = ref<BottomTab>('output');
const consoleTabs = ref<HTMLElement>();
const preferredPanelHeight = ref<number>(playgroundLayoutDefaults.outputHeight);
const workspaceRoot = ref<HTMLElement>();
const explorer = ref<HTMLElement>();
const explorerVisible = ref<boolean>(playgroundLayoutDefaults.explorerVisible);
const preferredExplorerWidth = ref<number>(playgroundLayoutDefaults.explorerWidth);
const preferredExplorerHeight = ref<number>(playgroundLayoutDefaults.explorerHeight);
const preferredIncludeLibraryHeight = ref<number>(playgroundLayoutDefaults.includeLibraryHeight);
const narrowWorkspace = ref(false);
const narrowExplorerOverride = ref<boolean>();
const explorerOpen = computed(() => narrowWorkspace.value
  ? narrowExplorerOverride.value ?? explorerVisible.value
  : explorerVisible.value);
const workspaceSize = ref({ width: 0, height: 0 });
const explorerMinimum = computed(() => narrowWorkspace.value ? 72 : 160);
const explorerMaximum = computed(() => {
  const size = workspaceSize.value;
  const max = narrowWorkspace.value
    ? (expanded.value ? Math.min(420, size.height * .50, size.height - 185) : 420)
    : (size.width ? Math.min(520, size.width * .55, size.width - 255) : 520);
  return Math.max(explorerMinimum.value, Math.floor(max));
});
const currentExplorerSize = computed(() => clampPaneSize(narrowWorkspace.value ? preferredExplorerHeight.value : preferredExplorerWidth.value,
  explorerMinimum.value, explorerMaximum.value));
let workspaceResizeObserver: ResizeObserver | undefined;
let narrowQuery: MediaQueryList | undefined;
let explorerDrag: { pointerId: number; coordinate: number; size: number; horizontal: boolean; direction: 1 | -1 } | undefined;
const mainHeight = ref(0);
const panelMaximum = computed(() => mainHeight.value
  ? Math.floor(Math.min(720, mainHeight.value * 0.55, Math.max(0, mainHeight.value - 150)))
  : 720);
const panelMinimum = computed(() => Math.min(108, panelMaximum.value));
const panelHeight = computed(() => Math.min(panelMaximum.value, Math.max(panelMinimum.value, preferredPanelHeight.value)));
let panelResizeObserver: ResizeObserver | undefined;
let panelDrag: { pointerId: number; y: number; height: number } | undefined;
const junctionPointer = ref<number>();
const compilerSettings = ref<HTMLDialogElement>();
const editorSettings = ref<HTMLDialogElement>();
const recovery = shallowRef<RecoveryState>({ state: 'off', raw: null, draft: null, valid: true });
const recoveryPending = ref(false);
const recoveryConfirm = ref(false);
const recoveryNotice = ref('');
const recoveryOnSharedUrl = ref(false);
let recoveryTimer: number | undefined;
const recoveryTimestamp = computed(() => recovery.value.draft
  ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(recovery.value.draft.savedAt)
  : '');
const recoverySummary = computed(() => {
  const draft = recovery.value.draft?.workspace;
  if (!draft) return '';
  const count = draft.files.length;
  return `${count} ${count === 1 ? 'file' : 'files'} · Entry: ${draft.entry ?? main}`;
});
const editorSettingsButton = ref<HTMLButtonElement>();
let compilerSettingsOrigin: HTMLElement | undefined;

let settingsDrag: {
  pointer: number; dialog: HTMLDialogElement; x: number; y: number; left: number; top: number;
} | undefined;

function beginSettingsDrag(event: PointerEvent) {
  if (settingsDrag || !event.isPrimary || event.button !== 0 ||
    (event.target instanceof Element && event.target.closest('button'))) return;
  const header = event.currentTarget as HTMLElement;
  const dialog = header.closest('dialog');
  if (!dialog?.open) return;
  const rect = dialog.getBoundingClientRect();
  const viewport = document.documentElement;
  settingsDrag = {
    pointer: event.pointerId, dialog, x: event.clientX, y: event.clientY,
    left: rect.left - (viewport.clientWidth - rect.width) / 2,
    top: rect.top - (viewport.clientHeight - rect.height) / 2,
  };
  header.setPointerCapture(event.pointerId);
  event.preventDefault();
}

function moveSettingsDialog(event: PointerEvent) {
  const drag = settingsDrag;
  if (!drag || drag.pointer !== event.pointerId) return;
  drag.dialog.style.setProperty('--pg-settings-x', `${drag.left + event.clientX - drag.x}px`);
  drag.dialog.style.setProperty('--pg-settings-y', `${drag.top + event.clientY - drag.y}px`);
}

function endSettingsDrag(event: PointerEvent) {
  if (settingsDrag?.pointer === event.pointerId) settingsDrag = undefined;
}

function resetSettingsPosition(event: Event) {
  const dialog = event.currentTarget as HTMLDialogElement;
  if (settingsDrag?.dialog === dialog) settingsDrag = undefined;
  dialog.style.removeProperty('--pg-settings-x');
  dialog.style.removeProperty('--pg-settings-y');
}

function openCompilerSettings() {
  const dialog = compilerSettings.value;
  if (!dialog || dialog.open) return;
  compilerSettingsOrigin = document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
  dialog.showModal();
}

function closeCompilerSettings() {
  compilerSettings.value?.close();
}

function restoreCompilerSettingsFocus() {
  compilerSettingsOrigin?.focus({ preventScroll: true });
  compilerSettingsOrigin = undefined;
}
type PawnToolFinding = Awaited<ReturnType<typeof import('../lib/playground-pawn-tools.mjs').lintPawn>>['findings'][number];
const pawnLintRuleHelp: Readonly<Record<string, string>> = {
  'flow.cyclomatic-complexity': 'Reports functions above the configured branch score.',
  'scope.unused-private-stock': 'Flags a private stock function with no references in the analyzed source.',
  'scope.parameter-shadows-function': 'Flags a parameter whose name hides a known file-scope function.',
  'flow.unreachable-after-branch': 'Flags code after an if/else when one branch returns and the other exits.',
  'tags.repeated-cast': 'Flags two consecutive casts to the same Pawn tag.',
  'style.todo-comment': 'Reports TODO markers in comments so unfinished work is easy to find.',
  'amxx.deprecated-native': 'Flags calls to deprecated natives in the verified SDK, such as md5().',
  'amxx.missing-literal-callback': 'Flags a callback name passed as a string when the matching public function is missing.',
  'amxx.literal-format': 'Flags literal format strings that require more arguments than the call supplies.',
  'amxx.literal-format-type': 'Flags literal arguments that do not match a known format specifier, such as a string passed to %d.',
  'amxx.literal-callback-arity': 'Flags extra parameters in callback declarations when the SDK proves how many arguments the callback receives.',
  'amxx.array-after-destroy': 'Flags ArraySize immediately after ArrayDestroy on the same local handle.',
  'amxx.trie-after-destroy': 'Flags TrieGetSize immediately after TrieDestroy on the same local handle.',
  'amxx.datapack-after-destroy': 'Flags GetPackPosition immediately after DestroyDataPack on the same local handle.',
  'amxx.empty-array-read': 'Flags an indexed read from a known-empty Array. Reserved capacity does not add elements.',
};
const pawnToolSettings = ref(normalizePawnToolSettings(pawnToolDefaults, pawnLintRules));
const pawnLintRuleGroups = [
  { title: 'Pawn language rules', rules: pawnLintRules.filter(rule => !rule.id.startsWith('amxx.')) },
  { title: 'AMX Mod X SDK rules', rules: pawnLintRules.filter(rule => rule.id.startsWith('amxx.')) },
];
const pawnToolDialog = ref<HTMLDialogElement>();
const formatSettingsButton = ref<HTMLButtonElement>();
const pawnToolSection = ref<'format' | 'lint'>('format');
const pawnToolSettingsTitle = computed(() => pawnToolSection.value === 'format' ? 'Format settings' : 'Lint settings');
let pawnToolSettingsOrigin: HTMLElement | undefined;
const pawnToolBusy = ref<'format' | 'lint' | 'fix' | ''>('');
const pawnToolNotice = ref('');
const manualPawnLintFindings = ref<PawnToolFinding[]>([]);
const manualPawnLintPaths = shallowRef(new Set<string>());
const livePawnLintFindings = ref<PawnToolFinding[]>([]);
const pawnLintFindings = computed(() => [
  ...manualPawnLintFindings.value,
  ...livePawnLintFindings.value.filter(item => !manualPawnLintPaths.value.has(item.path)),
].slice(0, pawnLintResultLimit));
const pawnLintFilter = ref('');
const pawnLintFilterInput = ref<HTMLInputElement>();
const pawnLintCopyNotice = ref('');
const shownPawnLintFindings = computed(() => {
  const terms = pawnLintFilter.value.toLowerCase().trim().split(/\s+/).filter(Boolean);
  if (!terms.length) return pawnLintFindings.value;
  return pawnLintFindings.value.filter(item => {
    const text = `${item.path} ${item.severity} ${item.rule} ${item.message}`.toLowerCase();
    return terms.every(term => text.includes(term));
  });
});

async function copyPawnLintFindings() {
  const findings = shownPawnLintFindings.value;
  if (!findings.length) return;
  const lines = findings.map(({ path, start, severity, rule, message }) =>
    `${path}:${start.line}:${start.column}: ${severity} [${rule}] ${message.replace(/[\r\n]+/g, ' ')}`);
  try {
    await navigator.clipboard.writeText(lines.join('\n'));
    if (shownPawnLintFindings.value === findings) pawnLintCopyNotice.value = 'Shown lint findings copied.';
  } catch {
    if (shownPawnLintFindings.value === findings) pawnLintCopyNotice.value = 'Could not copy lint findings.';
  }
}
watch(shownPawnLintFindings, () => { pawnLintCopyNotice.value = ''; }, { flush: 'sync' });

function clearPawnLintFilter() {
  pawnLintFilter.value = '';
  pawnLintFilterInput.value?.focus({ preventScroll: true });
}
const pawnLintResultLimit = 200;
let pawnToolJob: AbortController | undefined;
const formatPreviewDialog = ref<HTMLDialogElement>();
const formatPreview = shallowRef<{
  kind: 'format' | 'fix'; path: string; firstLine: number; before: string; after: string;
  editor: EditorView; doc: EditorView['state']['doc']; revision: number; change: NonNullable<ReturnType<typeof pawnFormatChange>>;
}>();
let pawnToolRevision = 0;
let formatPreviewOrigin: HTMLElement | undefined;
const canUsePawnTools = computed(() => ready.value && !busy.value && !uploadLock.value && !pawnToolBusy.value);
const isPawnToolFile = (name: string) => /\.(?:sma|inc|i|h)$/i.test(name);
const canFormatPawn = computed(() => canUsePawnTools.value && isPawnToolFile(active.value));
const canPreviewSafeLintFixes = computed(() => {
  if (!canUsePawnTools.value || compareId.value || includePins.value.length || files.value.length !== 1
    || active.value !== entryFile.value || !isPawnEntry(active.value)) return false;
  return Boolean(normalizeStockContext(pawnStockContext(), [{ path: active.value }]));
});

async function openPawnToolSettings(section: 'format' | 'lint') {
  const dialog = pawnToolDialog.value;
  if (!dialog || dialog.open) return;
  pawnToolSettingsOrigin = document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
  pawnToolSection.value = section;
  await nextTick();
  if (dialog.isConnected && !dialog.open) dialog.showModal();
}

function resetPawnToolSection() {
  const defaults = normalizePawnToolSettings(pawnToolDefaults, pawnLintRules);
  const { style, indent, width, braces, liveLint, scope, rules, complexityMax, complexityVariant } = defaults;
  Object.assign(pawnToolSettings.value, pawnToolSection.value === 'format'
    ? { style, indent, width, braces }
    : { liveLint, scope, rules, complexityMax, complexityVariant });
}

async function saveStrictDemoPreset() {
  pawnToolSettings.value.style = 'strict';
  exampleToolShowcase.value = undefined;
  await nextTick();
  pawnToolDialog.value?.querySelector<HTMLSelectElement>('#pg-format-preset')?.focus({ preventScroll: true });
}

function restorePawnToolSettingsFocus() {
  if (pawnToolSettingsOrigin?.isConnected) pawnToolSettingsOrigin.focus({ preventScroll: true });
  else if (pawnToolSection.value === 'format') formatSettingsButton.value?.focus({ preventScroll: true });
  pawnToolSettingsOrigin = undefined;
}

function clearPawnTools(message = '') {
  pawnToolRevision++;
  const hadResults = pawnLintFindings.value.length > 0 || pawnToolNotice.value.startsWith('Lint');
  const wasRunning = Boolean(pawnToolJob);
  pawnToolJob?.abort();
  pawnToolJob = undefined;
  pawnToolBusy.value = '';
  manualPawnLintFindings.value = [];
  manualPawnLintPaths.value = new Set();
  if (hadResults || wasRunning) pawnToolNotice.value = message;
}
watch(() => files.value.map(file => [file.name, file.source]), () => clearPawnTools('Source changed. Run lint again to refresh findings.'), { flush: 'sync' });
watch([includePins, compilerId, compareId, entryFile, debug, tabSize, stackCells, verbosity, warningsAsErrors, warningOverrides, nova, defines],
  () => clearPawnTools('Compiler settings changed. Run lint again to refresh findings.'),
  { flush: 'sync', deep: true });

const verifiedLintPackages = computed(() => {
  const keys = new Set<string>();
  const headers: WorkspaceFile[] = [];
  for (const pin of includePins.value) {
    const key = packageKey(pin);
    const cached = includeHeaderCache.get(key);
    if (!cached || !matchesVerifiedPackageLayout(key, cached)) continue;
    keys.add(key);
    headers.push(...cached);
  }
  return { keys, headers: headers.length ? headers : undefined };
});
const lintPackageHeaders = computed(() => verifiedLintPackages.value.headers);
function pawnStockContext(forLint = false) {
  const target = compiler.value;
  if (target?.id !== 'amxx-1.10.0.5490') return;
  const packs = forLint ? verifiedLintPackages.value : undefined;
  return {
    compiler: target.id,
    entry: entryFile.value,
    workspacePaths: [...files.value.map(file => file.name), ...includePins.value.flatMap(pin => {
      const headers = includeHeaderCache.get(packageKey(pin));
      return headers && !packs?.keys.has(packageKey(pin)) ? headers.map(file => file.name) : [];
    })],
    ...(packs?.headers ? { packageHeaders: packs.headers } : {}),
    compilerOptions: buildOptions(target),
  };
}

watch([active, exampleToolShowcase], () => {
  pawnToolRevision++;
  if (pawnToolBusy.value === 'format' || pawnToolBusy.value === 'fix') clearPawnTools('Formatting canceled because the active file or preset changed.');
}, { flush: 'sync' });
watch(pawnToolSettings, settings => {
  clearPawnTools('Pawn tool settings changed. Run lint again to refresh findings.');
  try { localStorage.setItem(pawnToolSettingsKey, JSON.stringify(normalizePawnToolSettings(settings, pawnLintRules))); }
  catch { /* Tool settings still work for this session. */ }
}, { flush: 'sync', deep: true });

function startPawnTool(kind: 'format' | 'lint' | 'fix') {
  const job = new AbortController();
  pawnToolJob = job;
  pawnToolBusy.value = kind;
  pawnToolNotice.value = kind === 'format' ? 'Formatting…' : kind === 'fix' ? 'Preparing safe lint fixes…' : 'Running Pawn lint…';
  return job;
}

function endPawnTool(job: AbortController) {
  if (pawnToolJob !== job) return;
  pawnToolJob = undefined;
  pawnToolBusy.value = '';
}

function applyFormat(editor: EditorView, path: string, change: NonNullable<ReturnType<typeof pawnFormatChange>>) {
  editor.dispatch({ changes: change, annotations: isolateHistory.of('full'), userEvent: 'input.format' });
  pawnToolNotice.value = `Formatted ${path}. Undo to restore previous formatting.`;
  editor.focus();
}

function dismissFormatPreview() {
  formatPreview.value = undefined;
  if (formatPreviewOrigin?.isConnected) formatPreviewOrigin.focus({ preventScroll: true });
  else view?.focus();
  formatPreviewOrigin = undefined;
}

function applyFormatPreview() {
  const preview = formatPreview.value;
  if (!preview) return;
  formatPreviewDialog.value?.close();
  if (preview.revision !== pawnToolRevision || view !== preview.editor || preview.editor.state.doc !== preview.doc
    || active.value !== preview.path || !(preview.kind === 'fix' ? canPreviewSafeLintFixes.value : canFormatPawn.value)) {
    pawnToolNotice.value = preview.kind === 'fix' ? 'Lint fix preview expired. Preview the current file again.'
      : 'Format preview expired. Preview the current file again.';
    return;
  }
  formatPreviewOrigin = undefined;
  if (preview.kind === 'format') { applyFormat(preview.editor, preview.path, preview.change); return; }
  preview.editor.dispatch({ changes: preview.change, annotations: isolateHistory.of('full'), userEvent: 'input.fix' });
  pawnToolNotice.value = `Applied safe lint fixes to ${preview.path}. Undo to restore the previous source.`;
  preview.editor.focus();
}

function formatDocument() { return runFormatter(false); }
function previewFormatChanges() { return runFormatter(true); }

async function runFormatter(preview: boolean) {
  const editor = view;
  if (!editor || !canFormatPawn.value) return;
  const path = active.value;
  const origin = document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
  const doc = editor.state.doc;
  const source = doc.toString();
  const options = formatPawnOptions(exampleToolShowcase.value === 'strict-format'
    ? { ...pawnToolSettings.value, style: 'strict' } : pawnToolSettings.value);
  const sdkContext = pawnStockContext();
  const job = startPawnTool('format');
  try {
    const { formatPawn } = await import('../lib/playground-pawn-tools.mjs');
    const result = await formatPawn({ base: props.base, path, source, options, sdkContext, signal: job.signal });
    if (job.signal.aborted || pawnToolJob !== job || view !== editor || editor.state.doc.toString() !== source) return;
    const change = pawnFormatChange(source, result.source.replace(/\r\n?/g, '\n'));
    endPawnTool(job);
    if (!change) { pawnToolNotice.value = `${path} needed no safe formatting edits.`; return; }
    if (!preview) { applyFormat(editor, path, change); return; }
    showPawnChangePreview('format', editor, path, doc, change, origin);
  } catch (error) {
    if (!job.signal.aborted) pawnToolNotice.value = `Format failed: ${error instanceof Error ? error.message : String(error)}`;
  } finally { endPawnTool(job); }
}

function showPawnChangePreview(kind: 'format' | 'fix', editor: EditorView, path: string,
  doc: EditorView['state']['doc'], change: NonNullable<ReturnType<typeof pawnFormatChange>>, origin?: HTMLElement) {
  const dialog = formatPreviewDialog.value;
  if (!dialog || dialog.open) return;
  const source = doc.toString();
  const firstLine = doc.lineAt(change.from);
  const lastLine = doc.lineAt(change.to);
  formatPreview.value = { kind, path, firstLine: firstLine.number, before: source.slice(firstLine.from, lastLine.to),
    after: source.slice(firstLine.from, change.from) + change.insert + source.slice(change.to, lastLine.to),
    editor, doc, revision: pawnToolRevision, change };
  formatPreviewOrigin = origin;
  pawnToolNotice.value = '';
  void nextTick(() => { if (dialog.isConnected && !dialog.open && formatPreview.value?.doc === doc) dialog.showModal(); });
}

async function previewSafeLintFixes() {
  const editor = view;
  if (!editor || !canPreviewSafeLintFixes.value) return;
  const path = active.value, doc = editor.state.doc, revision = pawnToolRevision;
  const origin = document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
  const source = doc.toString();
  const rules = { ...pawnToolSettings.value.rules };
  const job = startPawnTool('fix');
  try {
    const { previewPawnSafeFixes } = await import('../lib/playground-pawn-tools.mjs');
    const result = await previewPawnSafeFixes({ base: props.base, files: [{ path, source }], rules, signal: job.signal });
    if (job.signal.aborted || pawnToolJob !== job || revision !== pawnToolRevision || view !== editor
      || editor.state.doc !== doc || active.value !== path) return;
    endPawnTool(job);
    if (!canPreviewSafeLintFixes.value) return;
    const change = result.count > 0 && pawnFormatChange(source, result.source);
    if (change) showPawnChangePreview('fix', editor, path, doc, change, origin);
    else pawnToolNotice.value = 'No safe lint fixes available. Findings can still be fixed by hand.';
  } catch (error) {
    if (!job.signal.aborted) pawnToolNotice.value = `Lint fix preview failed: ${error instanceof Error ? error.message : String(error)}`;
  } finally { endPawnTool(job); }
}

// This is an input budget, not an include resolver. The toolchain proves
// actual quoted include paths, macro behavior and symbol identity itself.
function pawnLintHeaderCandidates(path: string, source: string) {
  const hasQuotedInclude = /^[ \t]*#[ \t]*(?:try)?include[ \t]*"/m;
  if (!hasQuotedInclude.test(source)) return [];
  const selected: { path: string; source: string }[] = [];
  let remaining = 128 * 1024;
  for (const file of files.value) {
    if (file.name === path || !/\.inc$/.test(file.name)) continue;
    if (selected.length >= 24 || file.source.length > 64 * 1024) return [];
    const bytes = charBytes(file.source);
    if (bytes > remaining || bytes > 64 * 1024) return [];
    remaining -= bytes;
    selected.push({ path: file.name, source: file.source });
  }
  return selected;
}

async function lintWorkspace() {
  if (!canUsePawnTools.value) return;
  const settings = normalizePawnToolSettings(pawnToolSettings.value, pawnLintRules);
  const currentPath = active.value;
  const showcase = exampleToolShowcase.value === 'all-lint';
  const wholeWorkspace = showcase || settings.scope === 'workspace';
  const rules = showcase
    ? Object.fromEntries(pawnLintRules.map(rule => [rule.id, 'warning' as const])) : settings.rules;
  const inputs = files.value.filter(file => wholeWorkspace || file.name === currentPath)
    .filter(file => isPawnToolFile(file.name)).map(file => ({ path: file.name, source: file.source }));
  if (!inputs.length) { pawnToolNotice.value = 'Open a Pawn source or include file to run lint.'; return; }
  const knownPaths = new Set(inputs.map(file => file.path));
  const snapshot = wholeWorkspace ? inputs : [...inputs, ...pawnLintHeaderCandidates(inputs[0].path, inputs[0].source)];
  manualPawnLintFindings.value = [];
  manualPawnLintPaths.value = new Set();
  openBottomTab('lint');
  const sdkContext = pawnStockContext(true);
  const job = startPawnTool('lint');
  try {
    const { lintPawn } = await import('../lib/playground-pawn-tools.mjs');
    const complexity = showcase ? pawnLintShowcaseComplexity
      : { max: settings.complexityMax, variant: settings.complexityVariant };
    const result = await lintPawn({ base: props.base, files: snapshot, rules, complexity, sdkContext, signal: job.signal });
    if (job.signal.aborted || pawnToolJob !== job) return;
    const findings = result.findings.filter(item => knownPaths.has(item.path));
    manualPawnLintFindings.value = findings.slice(0, pawnLintResultLimit);
    manualPawnLintPaths.value = knownPaths;
    const target = wholeWorkspace ? `${inputs.length} Pawn ${inputs.length === 1 ? 'file' : 'files'}` : currentPath;
    pawnToolNotice.value = findings.length
      ? `Lint found ${findings.length} ${findings.length === 1 ? 'issue' : 'issues'} in ${target}.${findings.length > pawnLintResultLimit ? ` Showing the first ${pawnLintResultLimit}.` : ''}`
      : `Lint found no issues in ${target} with the current rules.`;
  } catch (error) {
    if (!job.signal.aborted) pawnToolNotice.value = `Lint failed: ${error instanceof Error ? error.message : String(error)}`;
  } finally { endPawnTool(job); }
}

// Workers are local and isolated. Keep background work bounded, independent
// of foreground commands, and require proof for SDK-specific rules.
const livePawnLintDelay = 750;
const livePawnLintMaxBytes = 64 * 1024;
const livePawnLintFile = computed(() => files.value.find(file => file.name === active.value));
const livePawnLintSettings = computed(() => {
  const { rules, complexityMax, complexityVariant } = normalizePawnToolSettings(pawnToolSettings.value, pawnLintRules);
  return JSON.stringify({ rules, complexity: { max: complexityMax, variant: complexityVariant } });
});
const livePawnLintStock = computed(() => {
  const sdk = active.value === entryFile.value ? pawnStockContext(true) : undefined;
  if (!sdk) return 'null';
  const { packageHeaders: _headers, ...stock } = sdk;
  return JSON.stringify(stock);
});
const livePawnLintHeaders = computed(() => {
  const file = livePawnLintFile.value;
  return JSON.stringify(file ? pawnLintHeaderCandidates(file.name, file.source) : []);
});
let finishedLivePawnLint: { path: string; source: string; settings: string; stock: string; headers: string; packages: WorkspaceFile[] | undefined } | undefined;

watch(
  [active, () => livePawnLintFile.value?.source, livePawnLintSettings, livePawnLintStock, livePawnLintHeaders, lintPackageHeaders, () => pawnToolSettings.value.liveLint,
    canUsePawnTools, manualPawnLintPaths],
  ([path, source, settings, stock, headers, packages, enabled, idle, checkedPaths], _, onCleanup) => {
    const unchanged = finishedLivePawnLint?.path === path && finishedLivePawnLint.source === source
      && finishedLivePawnLint.settings === settings && finishedLivePawnLint.stock === stock && finishedLivePawnLint.headers === headers && finishedLivePawnLint.packages === packages;
    if (!enabled || !unchanged) {
      finishedLivePawnLint = undefined;
      if (livePawnLintFindings.value.length) livePawnLintFindings.value = [];
    }
    if (!enabled || !idle || source === undefined || !isPawnToolFile(path)
      || !source.trim() || source.length > livePawnLintMaxBytes || unchanged || checkedPaths.has(path)) return;
    const job = new AbortController();
    const timer = setTimeout(async () => {
      if (new TextEncoder().encode(source).length > livePawnLintMaxBytes) return;
      try {
        const { lintPawn } = await import('../lib/playground-pawn-tools.mjs');
        const sdk = JSON.parse(stock);
        const result = await lintPawn({
          base: props.base, files: [{ path, source }, ...JSON.parse(headers)], ...JSON.parse(settings),
          sdkContext: sdk ? { ...sdk, ...(packages ? { packageHeaders: packages } : {}) } : undefined, signal: job.signal,
        });
        if (job.signal.aborted) return;
        finishedLivePawnLint = { path, source, settings, stock, headers, packages };
        livePawnLintFindings.value = result.findings.filter(item => item.path === path).slice(0, pawnLintResultLimit);
      } catch {
        // A missing offline runtime must not interrupt typing. Manual lint
        // still displays the exact error and offers a way to retry.
      }
    }, livePawnLintDelay);
    onCleanup(() => { clearTimeout(timer); job.abort(); });
  },
);

function pawnLintRange(state: EditorState, finding: PawnToolFinding) {
  const { start, end } = finding;
  if (start.line < 1 || start.line > state.doc.lines) return;
  const line = state.doc.line(start.line);
  const toLine = state.doc.line(Math.min(state.doc.lines, Math.max(start.line, end.line)));
  const from = line.from + pawnToolColumn(line.text, start.column);
  const to = Math.max(from, toLine.from + pawnToolColumn(toLine.text, end.column));
  return { from, to };
}

function jumpToPawnLint(finding: PawnToolFinding) {
  editFile(finding.path);
  if (!view || active.value !== finding.path) return;
  const range = pawnLintRange(view.state, finding);
  if (!range) return;
  view.dispatch({ selection: { anchor: range.from, head: range.to }, effects: EditorView.scrollIntoView(range.from, { y: 'center' }) });
  view.focus();
  if (narrowWorkspace.value && !expanded.value) void nextTick(() => host.value?.scrollIntoView({ block: 'nearest' }));
}

const filePositions = new Map<string, { top: number; left: number }>();
const coreIncludes = ['amxmodx', 'amxmisc', 'cstrike', 'engine', 'fakemeta', 'fun', 'hamsandwich', 'sqlx', 'xs'];
const pawnWords = ['public', 'new', 'static', 'stock', 'const', 'enum', 'native', 'forward', 'if', 'else', 'switch', 'case', 'default', 'for', 'while', 'return', 'continue', 'break'];
const pawnDirectiveOptions = [
  'assert', 'define', 'else', 'elseif', 'emit', 'endif', 'endinput', 'endscript', 'error',
  'file', 'if', 'include', 'line', 'pragma', 'tryinclude', 'undef',
].map(name => ({
  label: '#' + name, type: 'keyword', detail: 'Pawn directive',
  apply: ['else', 'endif', 'endinput', 'endscript'].includes(name) ? '#' + name : '#' + name + ' ',
}));
const amxxWords = ['plugin_init', 'plugin_precache', 'register_plugin', 'register_concmd', 'register_clcmd', 'register_event', 'get_user_name', 'server_print', 'client_print', 'set_task'];
const editorStates = new Map<string, EditorState>();
let disposed = false;
let view: EditorView | undefined;
type EditorPane = 0 | 1;
const splitHost = ref<HTMLElement>();
const editorGroup = ref<HTMLElement>();
const splitOpen = ref(false);
const splitWidth = ref(playgroundLayoutDefaults.splitPercent);
let splitDrag: { pointerId: number; x: number; width: number; percent: number; direction: 1 | -1 } | undefined;
const panePaths = ref<[string, string]>(['', '']);
const paneViews: [EditorView?, EditorView?] = [];
let focusedPane: EditorPane = 0;
const canFocusOtherEditor = computed(() => splitOpen.value && !narrowWorkspace.value &&
  Boolean(panePaths.value[0] && panePaths.value[1]));

function focusOtherEditor() {
  if (!canFocusOtherEditor.value) return;
  paneViews[focusedPane === 0 ? 1 : 0]?.focus();
}

function focusPane(pane: EditorPane) {
  const editor = paneViews[pane];
  if (!editor) return;
  focusedPane = pane;
  active.value = panePaths.value[pane];
  view = editor;
  updateCursor(editor.state);
}

function focusEditor(editor: EditorView) {
  const pane = paneViews.indexOf(editor);
  if (pane === 0 || pane === 1) focusPane(pane);
}

function parkPane(pane: EditorPane) {
  const editor = paneViews[pane];
  const path = panePaths.value[pane];
  if (editor && files.value.some(file => file.name === path)) {
    editorStates.set(path, editor.state);
    filePositions.set(path, { top: editor.scrollDOM.scrollTop, left: editor.scrollDOM.scrollLeft });
  }
  editor?.destroy();
  if (view === editor) view = undefined;
  paneViews[pane] = undefined;
  panePaths.value[pane] = '';
}

function resetPanes() {
  parkPane(0);
  parkPane(1);
  splitOpen.value = false;
  focusedPane = 0;
}

function canOpenToSide(path: string) {
  return ready.value && !narrowWorkspace.value && path !== active.value && files.value.some(file => file.name === path);
}

async function openFileToSide(path: string) {
  if (!canOpenToSide(path)) return false;
  const original = view;
  const originalPane = focusedPane;
  if (!original) return false;
  const openingSplit = !splitOpen.value;
  if (openingSplit) {
    splitOpen.value = true;
    await nextTick();
    if (!splitOpen.value || !splitHost.value || disposed) return false;
    if (view !== original || !canOpenToSide(path)) {
      if (!paneViews[1]) joinEditors();
      return false;
    }
  }
  expandPath(path);
  selectedFolder.value = parentPath(path);
  showFile(path, originalPane === 0 ? 1 : 0);
  view?.focus();
  return active.value === path;
}

async function toggleSplit() {
  if (splitOpen.value) { joinEditors(true); return; }
  const path = [...recentFiles.value, ...openTabs.value, ...files.value.map(file => file.name)]
    .find(canOpenToSide);
  if (path) await openFileToSide(path);
}

function joinEditors(restoreFocus = false) {
  if (!splitOpen.value) return;
  splitDrag = undefined;
  const file = active.value;
  parkPane(1);
  splitOpen.value = false;
  focusedPane = 0;
  if (paneViews[0] && panePaths.value[0] === file) focusPane(0);
  else showFile(file, 0);
  if (restoreFocus) view?.focus();
}

function setSplitWidth(percent: number) {
  splitWidth.value = clampPaneSize(percent, playgroundSplitLimits.min, playgroundSplitLimits.max);
}

function beginSplitResize(event: PointerEvent) {
  if (event.button !== 0 || !event.isPrimary) return;
  const handle = event.currentTarget as HTMLElement;
  const bounds = editorGroup.value?.getBoundingClientRect();
  if (!bounds?.width) return;
  splitDrag = { pointerId: event.pointerId, x: event.clientX, width: bounds.width, percent: splitWidth.value,
    direction: getComputedStyle(handle).direction === 'rtl' ? -1 : 1 };
  handle.setPointerCapture(event.pointerId);
  handle.focus({ preventScroll: true });
  event.preventDefault();
}

function moveSplitResize(event: PointerEvent) {
  const drag = splitDrag;
  if (drag?.pointerId !== event.pointerId) return;
  setSplitWidth(drag.percent + 100 * drag.direction * (event.clientX - drag.x) / drag.width);
}

function endSplitResize(event: PointerEvent) {
  if (splitDrag?.pointerId === event.pointerId) splitDrag = undefined;
}

function resizeSplitWithKeys(event: KeyboardEvent) {
  const direction = getComputedStyle(event.currentTarget as HTMLElement).direction === 'rtl' ? -1 : 1;
  const step = (event.shiftKey ? 10 : 5) * direction;
  const targets: Record<string, number> = {
    ArrowLeft: splitWidth.value - step, ArrowRight: splitWidth.value + step,
    Home: playgroundSplitLimits.min, End: playgroundSplitLimits.max,
  };
  if (!Object.hasOwn(targets, event.key)) return;
  event.preventDefault();
  setSplitWidth(targets[event.key]);
}

watch(narrowWorkspace, narrow => {
  if (narrow) joinEditors(Boolean(editorGroup.value?.contains(document.activeElement)));
});
let highlighting: Extension = [];
let finishJob: ((result?: CompileReply & { error?: string }) => void) | undefined;
let run = 0;
let sequence = 0;

const charBytes = (value: string) => new TextEncoder().encode(value).length;
const commandTokens = computed(() => {
  const name = 'amxxpc';
  const flag = (text: string, help: string) => ({ text, help, kind: 'flag' as const });
  return [
    { text: name, kind: 'program' as const, help: 'The compiler executable selected above.' },
    { text: entryFile.value === main ? main : '../extra/' + entryFile.value, kind: 'file' as const, help: 'The .sma entry selected in Explorer.' },
    ...projectIncludeRoots(files.value.map(file => file.name), entryFile.value).map(root =>
      flag('-i' + root, root === '/include' ? 'Search the compiler’s bundled SDK headers.' : 'Search this imported project directory for includes.')),
    flag('-oplugin', 'Set the output basename to plugin. The Playground downloads plugin.amxx.'),
    flag(`-d${debug.value}`, ['No runtime checks or debug symbols.', 'Enable runtime checks.', 'Enable runtime checks and debug symbols.', 'Enable debug symbols and turn off optimization.'][debug.value]),
    flag(`-t${tabSize.value}`, `Read tabs as ${tabSize.value} columns when checking indentation.`),
    flag(`-v${verbosity.value}`, ['Use quiet output.', 'Use normal output.', 'Use verbose output.'][verbosity.value]),
    flag(`-S${stackCells.value}`, `Reserve ${stackCells.value} cells for the shared stack and heap.`),
    ...(supportsWarningsAsErrors.value && warningsAsErrors.value ? [flag('-E', 'Treat compiler warnings as errors; do not produce a plugin when a warning occurs.')] : []),
    ...effectiveOverrides.value.split(',').filter(Boolean).map(setting =>
      flag(`-w${setting}`, `${setting.endsWith('-') ? 'Disable' : 'Enable'} warning ${setting.slice(0, -1)}.`)),
    ...(usingNova.value && novaTokenize.value ? novaTokenize.value(nova.value).map(token =>
      flag(/[^a-zA-Z0-9+_-]/.test(token.text) ? `'${token.text}'` : token.text, token.help)) : []),
    ...definePreview.value.args.map(argument => flag(argument, 'Define a numeric compile-time constant. Use #if !defined NAME for a source fallback.')),
  ];
});

function pawnCompletion(context: CompletionContext) {
  const match = context.matchBefore(/#(?:try)?include[ \t]+[<"][a-z0-9_./-]*/i);
  if (match) {
    const from = match.from + Math.max(match.text.lastIndexOf('<'), match.text.lastIndexOf('"')) + 1;
    const standard = coreIncludes.map(label => ({ label, type: 'namespace', detail: 'AMX Mod X include' }));
    const project = auxiliaryFiles.value.map(file => ({
      label: file.name.endsWith('.inc') ? file.name.slice(0, -4) : file.name, type: 'namespace', detail: 'Project file',
    }));
    const packages = includePins.value.flatMap(pin => (includeHeaderCache.get(packageKey(pin)) ?? []).map(file => ({
      label: file.name.replace(/\.inc$/i, ''), type: 'namespace', detail: 'Enabled include package',
    })));
    const seen = new Set<string>();
    const options = [...project, ...packages, ...standard].filter(item => {
      const key = item.label.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    return { from, options, validFor: /^[a-z0-9_./-]*$/i };
  }
  const line = context.state.doc.lineAt(context.pos);
  const directive = /^([ \t]*)#[a-z_]*$/i.exec(context.state.sliceDoc(line.from, context.pos));
  const token = syntaxTree(context.state).resolveInner(context.pos, -1).name;
  if (token === 'blockComment' || token === 'lineComment' || token === 'string' || token === 'formatSpecifier') return null;
  if (directive) {
    return { from: line.from + directive[1].length, options: pawnDirectiveOptions, validFor: /^#[a-z_]*$/i };
  }
  const word = context.matchBefore(/\w+/);
  if (!word && !context.explicit) return null;
  return { from: word?.from ?? context.pos, options: [
    ...pawnWords.map(label => ({ label, type: 'keyword' })),
    ...amxxWords.map(label => ({ label, type: 'function', detail: 'AMX Mod X' })),
  ], validFor: /^\w*$/ };
}

async function setExpanded(value: boolean) {
  const dialog = expandedDialog.value;
  if (!dialog || value === expanded.value || disposed) return;
  closeContextMenu();
  const scroll = paneViews.map(editor => editor && { editor, top: editor.scrollDOM.scrollTop, left: editor.scrollDOM.scrollLeft });
  if (value) {
    try { dialog.showModal(); }
    catch { return; }
  } else dialog.close();
  expanded.value = value;
  await nextTick();
  if (disposed || expanded.value !== value) return;
  paneViews.forEach(editor => editor?.requestMeasure());
  scroll.forEach(position => {
    if (position && paneViews.includes(position.editor)) position.editor.scrollDOM.scrollTo(position.left, position.top);
  });
  expandButton.value?.focus({ preventScroll: true });
}

function togglePanel() {
  panelVisible.value = !panelVisible.value;
}

async function togglePanelFromControl() {
  togglePanel();
  await nextTick();
  (panelVisible.value ? consoleTabs.value?.querySelector<HTMLButtonElement>('[aria-selected="true"]') : showPanelButton.value)
    ?.focus({ preventScroll: true });
}

function openBottomTab(tab: BottomTab) {
  panelVisible.value = true;
  bottomTab.value = tab;
}

function navigateBottomTabs(event: KeyboardEvent) {
  const key = event.key;
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(key)) return;
  event.preventDefault();
  const next = key === 'Home' ? 'output' : key === 'End' ? 'lint' : bottomTab.value === 'output' ? 'lint' : 'output';
  bottomTab.value = next;
  void nextTick(() => consoleTabs.value?.querySelector<HTMLButtonElement>('[aria-selected="true"]')?.focus());
}

function applyLayout(settings: ReturnType<typeof readPlaygroundLayout>) {
  preferredExplorerWidth.value = settings.explorerWidth;
  preferredExplorerHeight.value = settings.explorerHeight;
  preferredIncludeLibraryHeight.value = settings.includeLibraryHeight;
  preferredPanelHeight.value = settings.outputHeight;
  setSplitWidth(settings.splitPercent);
  explorerVisible.value = settings.explorerVisible;
  panelVisible.value = settings.outputVisible;
}

function resetLayout() {
  applyLayout(playgroundLayoutDefaults);
  narrowExplorerOverride.value = undefined;
}

function setExplorerOpen(open: boolean) {
  if (narrowWorkspace.value) narrowExplorerOverride.value = open;
  else explorerVisible.value = open;
}

function toggleExplorer() { setExplorerOpen(!explorerOpen.value); }

function updateNarrowWorkspace() { narrowWorkspace.value = narrowQuery?.matches ?? false; }
function updateExplorerSize(size: number) {
  const preference = narrowWorkspace.value ? preferredExplorerHeight : preferredExplorerWidth;
  preference.value = clampPaneSize(size, explorerMinimum.value, explorerMaximum.value);
}

function beginExplorerResize(event: PointerEvent, focusHandle = true) {
  if (event.button !== 0 || !event.isPrimary || !explorer.value) return;
  const handle = event.currentTarget as HTMLElement;
  const rect = explorer.value.getBoundingClientRect();
  const horizontal = narrowWorkspace.value;
  const direction = !horizontal && getComputedStyle(handle).direction === 'rtl' ? -1 : 1;
  explorerDrag = { pointerId: event.pointerId, coordinate: horizontal ? event.clientY : event.clientX,
    size: horizontal ? rect.height : rect.width, horizontal, direction };
  handle.setPointerCapture(event.pointerId);
  if (focusHandle) handle.focus({ preventScroll: true });
  event.preventDefault();
}

function resizeExplorer(event: PointerEvent) {
  const drag = explorerDrag;
  if (drag?.pointerId !== event.pointerId || drag.horizontal !== narrowWorkspace.value) return;
  const coordinate = drag.horizontal ? event.clientY : event.clientX;
  const requested = drag.size + (coordinate - drag.coordinate) * drag.direction;
  if (!drag.horizontal && junctionPointer.value === undefined && requested < explorerMinimum.value - 12) {
    // Restore the width from before this drag when the sidebar is reopened.
    preferredExplorerWidth.value = clampPaneSize(drag.size, explorerMinimum.value, explorerMaximum.value);
    explorerDrag = undefined;
    setExplorerOpen(false);
    const returnFocus = searchingWorkspace.value ? searchActivityButton : explorerActivityButton;
    returnFocus.value?.focus({ preventScroll: true });
    return;
  }
  updateExplorerSize(requested);
}

function endExplorerResize(event: PointerEvent) {
  if (explorerDrag?.pointerId === event.pointerId) explorerDrag = undefined;
}

function resizeExplorerWithKeys(event: KeyboardEvent) {
  const horizontal = narrowWorkspace.value;
  const direction = !horizontal && getComputedStyle(event.currentTarget as HTMLElement).direction === 'rtl' ? -1 : 1;
  const step = (event.shiftKey ? 48 : 16) * direction;
  const sizes: Record<string, number> = {
    [horizontal ? 'ArrowUp' : 'ArrowLeft']: currentExplorerSize.value - step,
    [horizontal ? 'ArrowDown' : 'ArrowRight']: currentExplorerSize.value + step,
    Home: explorerMinimum.value, End: explorerMaximum.value,
  };
  if (!Object.hasOwn(sizes, event.key)) return;
  event.preventDefault();
  updateExplorerSize(sizes[event.key]);
}

function beginPanelResize(event: PointerEvent, focusHandle = true) {
  if (event.button !== 0 || !event.isPrimary || !panel.value) return;
  const handle = event.currentTarget as HTMLElement;
  panelDrag = { pointerId: event.pointerId, y: event.clientY, height: panel.value.getBoundingClientRect().height };
  handle.setPointerCapture(event.pointerId);
  if (focusHandle) handle.focus({ preventScroll: true });
  event.preventDefault();
}

function resizePanel(event: PointerEvent) {
  if (panelDrag?.pointerId !== event.pointerId) return;
  const requested = Math.round(panelDrag.height + panelDrag.y - event.clientY);
  preferredPanelHeight.value = Math.min(panelMaximum.value, Math.max(panelMinimum.value, requested));
}

function endPanelResize(event: PointerEvent) {
  if (panelDrag?.pointerId === event.pointerId) panelDrag = undefined;
}

function beginJunctionResize(event: PointerEvent) {
  if (event.button !== 0 || !event.isPrimary || narrowWorkspace.value || !explorer.value || !panel.value) return;
  beginExplorerResize(event, false);
  beginPanelResize(event, false);
  junctionPointer.value = event.pointerId;
}

function resizeJunction(event: PointerEvent) {
  if (junctionPointer.value !== event.pointerId || narrowWorkspace.value) return;
  resizeExplorer(event);
  resizePanel(event);
}

function endJunctionResize(event: PointerEvent) {
  if (junctionPointer.value !== event.pointerId) return;
  endExplorerResize(event);
  endPanelResize(event);
  junctionPointer.value = undefined;
}

function resizePanelWithKeys(event: KeyboardEvent) {
  const step = event.shiftKey ? 48 : 16;
  const heights: Record<string, number> = {
    ArrowUp: panelHeight.value + step, ArrowDown: panelHeight.value - step,
    Home: panelMinimum.value, End: panelMaximum.value,
  };
  if (!Object.hasOwn(heights, event.key)) return;
  event.preventDefault();
  preferredPanelHeight.value = Math.min(panelMaximum.value, Math.max(panelMinimum.value, heights[event.key]));
}

function cancelExpanded(event: Event) {
  event.preventDefault();
  void setExpanded(false);
}

function updateWhitespace() {
  paneViews.forEach(editor => editor?.dispatch({ effects: whitespaceExtension.reconfigure(showWhitespace.value ? highlightWhitespace() : []) }));
}
watch(showWhitespace, updateWhitespace);

function wordWrapExtensions() {
  return wordWrap.value ? EditorView.lineWrapping : [];
}

function updateWordWrap() {
  paneViews.forEach(editor => editor?.dispatch({ effects: wordWrapExtension.reconfigure(wordWrapExtensions()) }));
}

function toggleWordWrap() {
  wordWrap.value = !wordWrap.value;
  return true;
}

watch(wordWrap, () => {
  updateWordWrap();
  try { localStorage.setItem(wordWrapKey, wordWrap.value ? 'on' : 'off'); } catch { /* Word wrap still works without storage. */ }
});

function updateEditorDiagnostics() {
  paneViews.forEach((current, pane) => {
    if (!current) return;
    const markers: EditorDiagnostic[] = [];
    for (const item of diagnostics.value) {
      if (item.line < 1 || item.line > current.state.doc.lines || diagnosticFile(item)?.name !== panePaths.value[pane]) continue;
      const line = current.state.doc.line(item.line);
      const offset = line.text.search(/\S/);
      const start = offset < 0 ? line.from : line.from + offset;
      markers.push({ from: start, to: line.to, severity: item.severity === 'warning' ? 'warning' : 'error',
        message: item.message, source: [item.severity, item.code].filter(Boolean).join(' ') });
    }
    for (const finding of pawnLintFindings.value) {
      if (finding.path !== panePaths.value[pane]) continue;
      const range = pawnLintRange(current.state, finding);
      if (range) markers.push({ ...range, severity: finding.severity, source: finding.rule, message: finding.message });
    }
    current.dispatch(setDiagnostics(current.state, markers));
  });
}
watch([diagnostics, pawnLintFindings], updateEditorDiagnostics, { flush: 'post' });

watch([() => files.value.map(file => file.name).join(':'), entryFile], () => paneViews.forEach(editor => refreshIncludeNavigation(editor)));

function showFile(name: string, preferredPane = focusedPane) {
  const file = files.value.find(entry => entry.name === name);
  const existing = panePaths.value.indexOf(name);
  const pane = (existing === -1 ? preferredPane : existing) as EditorPane;
  const targetHost = pane === 0 ? host.value : splitHost.value;
  if (!file || !targetHost) return;
  recentFiles.value = [name, ...recentFiles.value.filter(path => path !== name)].slice(0, MAX_WORKSPACE_FILES);
  if (!openTabs.value.includes(name)) openTabs.value.push(name);
  if (closedTabs.value.includes(name)) closedTabs.value = closedTabs.value.filter(path => path !== name);
  void nextTick(() => {
    const strip = tabBar.value;
    const tab = strip?.querySelector('[aria-selected="true"]');
    if (!strip || !tab) return;
    const x = tab.getBoundingClientRect();
    const area = strip.getBoundingClientRect();
    if (x.right > area.right) strip.scrollLeft += x.right - area.right;
    else if (x.left < area.left) strip.scrollLeft += x.left - area.left;
  });
  if (existing !== -1) { focusPane(pane); return; }
  pendingRemoval.value = undefined;
  parkPane(pane);
  panePaths.value[pane] = name;
  const editor = createCodeViewer(targetHost, file.source, `Edit ${file.name}`, [
    highlighting,
    playgroundIncludeNavigation(() => files.value, props.includeSources, openInclude,
      () => ({ active: file.name, entry: entryFile.value })),
    playgroundLintDocs(props.base),
    EditorView.domEventHandlers({
      focus(_event, editor) { focusEditor(editor); return false; },
      contextmenu(event, editor) {
        if (!(event.target instanceof Element) || !event.target.closest('.cm-content')) return false;
        focusEditor(editor);
        return openEditorMenu(event, editor);
      },
      keydown(event, editor) {
        if (!(event.target instanceof Node) || !editor.contentDOM.contains(event.target)) return false;
        // macOS Option+Shift can turn the logical key into a printable letter
        // (e.g. Ï). Match the physical key so CodeMirror prevents insertion.
        const formatKey = event.code === 'KeyF'
          || ((!event.code || event.code === 'Unidentified') && event.key.toLowerCase() === 'f');
        if (formatKey && event.altKey && event.shiftKey && !event.ctrlKey && !event.metaKey
          && !event.isComposing && !event.getModifierState('AltGraph')) {
          if (!event.repeat) {
            focusEditor(editor);
            void formatDocument();
          }
          return true;
        }
        return isContextKey(event) ? openEditorMenu(event, editor) : false;
      },
    }),
    keymap.of([
      { key: 'Mod-m', mac: 'Ctrl-Shift-m', run: toggleTabFocus },
      { key: 'Mod-p', run: () => { void openQuickFiles(); return true; } },
      { key: 'Ctrl-g', run: () => { void openQuickFiles(':'); return true; } },
      { key: 'Mod-Shift-p', run: openCommandPalette },
      { key: 'Mod-Shift-f', run: () => { void openWorkspaceSearch(true); return true; } },
      { key: 'F1', run: openCommandPalette },
      { key: 'F8', run: () => navigateIssue(1) },
      { key: 'Shift-F8', run: () => navigateIssue(-1) },
      { key: 'Alt-z', run: toggleWordWrap },
      { mac: 'Alt-Ω', run: toggleWordWrap },
      { key: 'Alt-ArrowUp', run: moveLineUp },
      { key: 'Alt-ArrowDown', run: moveLineDown },
      { key: 'Shift-Alt-ArrowUp', run: copyLineUp },
      { key: 'Shift-Alt-ArrowDown', run: copyLineDown },
      { key: 'Enter', run: insertNewlineAndIndent },
      { key: 'Mod-Enter', run: () => { compile(); return true; } },
      { key: 'Mod-/', run: toggleLineComment },
      ...closeBracketsKeymap, ...lintKeymap,
    ]),
    EditorState.languageData.of(() => [{ commentTokens: { line: '//', block: { open: '/*', close: '*/' } } }]),
    autocompletion({ override: [pawnCompletion], defaultKeymap: true }),
    closeBrackets(), bracketMatching(),
    indentService.of((context, position) => {
      const line = context.state.doc.lineAt(position);
      const before = line.text.slice(0, position - line.from);
      if (!/\{[ \t]*$/.test(before)) return null;
      return context.lineIndent(line.from) + context.unit;
    }),
    highlightActiveLine(), highlightActiveLineGutter(),
    highlightSelectionMatches(), lintGutter(),
    whitespaceExtension.of(showWhitespace.value ? highlightWhitespace() : []),
    wordWrapExtension.of(wordWrapExtensions()),
    widthExtension.of(indentationExtensions()),
    fileLabel.of([]),
    EditorView.updateListener.of(update => {
      if (view === update.view && (update.selectionSet || update.docChanged)) updateCursor(update.state);
    }),
    EditorView.contentAttributes.of({ spellcheck: 'false', autocapitalize: 'off', translate: 'no' }),
  ], lineNumbers(), {
    editable: true,
    onChange: source => { file.source = source; invalidateBuild(); },
  });
  const state = editorStates.get(file.name);
  if (state) editor.setState(state);
  paneViews[pane] = editor;
  focusPane(pane);
  updateTabSize();
  updateWhitespace();
  updateWordWrap();
  updateEditorDiagnostics();
  editor.dispatch({ effects: fileLabel.reconfigure(EditorView.contentAttributes.of({ 'aria-label': `Edit ${file.name}` })) });
  const scroll = filePositions.get(file.name);
  if (scroll) editor.scrollDOM.scrollTo(scroll.left, scroll.top);
}

function indentationExtensions(): Extension {
  const width = Number.isInteger(tabSize.value) && tabSize.value >= 2 && tabSize.value <= 16 ? tabSize.value : 4;
  return [EditorState.tabSize.of(width), indentUnit.of(useTabs.value ? '\t' : ' '.repeat(width)),
    ...(tabFocus.value ? [] : [keymap.of([{ key: 'Tab', run: insertIndent, shift: indentLess }])])];
}

function insertIndent(editor: EditorView) {
  if (acceptCompletion(editor)) return true;
  const { state } = editor;
  if (state.selection.ranges.some(range => !range.empty)) return indentMore(editor);
  const changes = state.changeByRange(range => {
    const line = state.doc.lineAt(range.head);
    const column = countColumn(line.text.slice(0, range.head - line.from), state.tabSize);
    const insert = useTabs.value ? '\t' : ' '.repeat(state.tabSize - column % state.tabSize);
    return { changes: { from: range.head, insert }, range: EditorSelection.cursor(range.head + insert.length) };
  });
  editor.dispatch(changes, { scrollIntoView: true, userEvent: 'input' });
  return true;
}

function updateTabSize() {
  paneViews.forEach(editor => editor?.dispatch({ effects: widthExtension.reconfigure(indentationExtensions()) }));
}
watch([tabSize, tabFocus, useTabs], updateTabSize, { flush: 'sync' });

function toggleTabFocus() {
  tabFocus.value = !tabFocus.value;
  return true;
}

function updateCursor(state: EditorState) {
  const position = state.selection.main.head;
  const line = state.doc.lineAt(position);
  cursor.value = { line: line.number, column: position - line.from + 1 };
}

function fileKind(name: string) {
  return /\.(inc|h|i)$/i.test(name) ? 'inc' : /\.sma$/i.test(name) ? 'sma' : 'text';
}

function editFile(name: string) {
  expandPath(name);
  selectedFolder.value = parentPath(name);
  showFile(name);
  view?.focus();
}

function openTreeFile(name: string) {
  if (narrowWorkspace.value) setExplorerOpen(false);
  editFile(name);
  if (narrowWorkspace.value && !expanded.value) {
    void nextTick(() => host.value?.scrollIntoView({ block: 'nearest' }));
  }
}

function expandPath(path: string) {
  expandedFolders.value = [...new Set([...expandedFolders.value, ...ancestors(path)])];
}

function revealInExplorer(path: string, folder = false) {
  setExplorerOpen(true);
  searchingWorkspace.value = false;
  expandPath(path);
  if (folder) toggleFolder(path, true);
  else selectedFolder.value = parentPath(path);
  focusFileRow(path);
}

function toggleFolder(path: string, open = !expandedFolders.value.includes(path)) {
  selectedFolder.value = path;
  if (open) expandedFolders.value = [...new Set([...expandedFolders.value, path])];
  else expandedFolders.value = expandedFolders.value.filter(folder => folder !== path);
}

function setEntry(path: string, focus = true) {
  if (!isPawnEntry(path) || !files.value.some(file => file.name === path) || busy.value) return;
  if (entryFile.value !== path) {
    entryFile.value = path;
    invalidateBuild();
  }
  if (focus) editFile(path);
  status.value = `Entry: ${path}. Select Compile to build it.`;
}

async function startNaming(name = '', folder = selectedFolder.value, kind: 'file' | 'folder' = 'file') {
  if (!ready.value || name === main) return;
  explorerSelection.value = [];
  explorerAnchor = '';
  pendingRemoval.value = undefined;
  fileNotice.value = '';
  renameFrom.value = name;
  nameKind.value = kind;
  fileName.value = name || (folder ? folder + '/' : '');
  naming.value = true;
  await nextTick();
  nameInput.value?.focus();
  if (name) {
    const start = name.lastIndexOf('/') + 1;
    const end = name.lastIndexOf('.');
    nameInput.value?.setSelectionRange(start, kind === 'file' && end > start ? end : name.length);
  }
}

function cancelNaming() {
  const name = renameFrom.value;
  naming.value = false;
  renameFrom.value = '';
  fileName.value = '';
  fileNotice.value = '';
  if (name) focusFileRow(name);
  else newFileButton.value?.focus();
}

function focusFileRow(path: string, fallback?: string) {
  void nextTick(() => {
    const rows = [...fileList.value?.querySelectorAll<HTMLButtonElement>('.pg-tree-file') ?? []];
    (rows.find(row => row.dataset.path === path) ?? rows.find(row => row.dataset.path === fallback))?.focus();
  });
}

function closeContextMenu(restore = false) {
  if (!contextMenu.value) return;
  const anchor = contextAnchor;
  const target = contextMenu.value.target;
  contextMenu.value = undefined;
  contextAnchor = undefined;
  if (restore) {
    if (target.kind === 'editor') view?.focus();
    else if (anchor?.isConnected) anchor.focus({ preventScroll: true });
    else if (target.kind === 'tree') focusFileRow(target.path);
    else focusTab();
  }
}

function dismissContextMenu(event: Event) {
  if (contextMenu.value && event.target instanceof Node && !menuRoot.value?.contains(event.target)) closeContextMenu();
}

function isContextKey(event: KeyboardEvent) {
  return event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10');
}

function openContextMenu(event: MouseEvent | KeyboardEvent, target: ContextTarget, anchor: HTMLElement, caret?: { left: number; bottom: number } | null) {
  event.preventDefault();
  event.stopPropagation();
  const bounds = caret ?? anchor.getBoundingClientRect();
  const mouse = 'clientX' in event && Boolean(event.clientX || event.clientY);
  const x = mouse ? event.clientX : bounds.left + 12;
  const y = mouse ? event.clientY : bounds.bottom;
  contextAnchor = anchor;
  const menu = { target, left: x, top: y };
  contextMenu.value = menu;
  const opened = contextMenu.value;
  void nextTick(() => {
    const element = menuRoot.value;
    if (!element || contextMenu.value !== opened) return;
    const rect = element.getBoundingClientRect();
    const viewport = window.visualViewport;
    const left = viewport?.offsetLeft ?? 0;
    const top = viewport?.offsetTop ?? 0;
    contextMenu.value.left = Math.max(left + 4, Math.min(x, left + (viewport?.width ?? innerWidth) - rect.width - 4));
    contextMenu.value.top = Math.max(top + 4, Math.min(y, top + (viewport?.height ?? innerHeight) - rect.height - 4));
    element.querySelector<HTMLElement>('button:not(:disabled)')?.focus({ preventScroll: true });
  });
}

function openTreeMenu(event: MouseEvent | KeyboardEvent, path: string, folder: boolean) {
  if (!ready.value) return;
  openContextMenu(event, { kind: 'tree', path, folder }, event.currentTarget as HTMLElement);
}

function openTabMenu(event: MouseEvent | KeyboardEvent, path: string) {
  if (!ready.value) return;
  const origin = event.currentTarget as HTMLElement;
  const anchor = origin.matches('[role="tab"]') ? origin : origin.querySelector<HTMLElement>('[role="tab"]') ?? origin;
  openContextMenu(event, { kind: 'tab', path }, anchor);
}

function openEditorMenu(event: MouseEvent | KeyboardEvent, editor: EditorView) {
  if (!ready.value) return false;
  const selection = editor.state.selection;
  const clicked = 'clientX' in event && (event.clientX || event.clientY)
    ? editor.posAtCoords({ x: event.clientX, y: event.clientY }, false) : null;
  const position = clicked ?? selection.main.head;
  // A click inside selected text must not replace the selection being copied.
  if (clicked !== null && !selection.ranges.some(range => clicked >= range.from && clicked <= range.to)) {
    editor.dispatch({ selection: { anchor: clicked } });
  }
  openContextMenu(event, { kind: 'editor', path: active.value, position }, editor.contentDOM, editor.coordsAtPos(position));
  return true;
}

function openInclude(destination: PlaygroundIncludeDestination) {
  if (destination.kind === 'local') editFile(destination.name);
  else window.open(destination.href, '_blank', 'noopener');
}

function keyboardContextMenu(event: KeyboardEvent) {
  if (event.key === 'Escape' || event.key === 'Tab') {
    event.preventDefault();
    event.stopPropagation();
    closeContextMenu(true);
    return;
  }
  const enabled = Array.from(menuRoot.value?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? []);
  const current = enabled.indexOf(document.activeElement as HTMLButtonElement);
  const length = enabled.length;
  if (!length) return;
  let index: number;
  switch (event.key) {
    case 'ArrowDown': index = (current + 1) % length; break;
    case 'ArrowUp': index = (current - 1 + length) % length; break;
    case 'Home': index = 0; break;
    case 'End': index = length - 1; break;
    default: return;
  }
  event.preventDefault();
  enabled[index]?.focus();
}

async function editorClipboard(editor: EditorView, action: 'cut' | 'copy' | 'paste') {
  const start = editor.state;
  const sameSelection = () => editor === view && start.doc === editor.state.doc && start.selection.eq(editor.state.selection);
  try {
    if (action === 'paste') {
      const text = await navigator.clipboard.readText();
      if (!sameSelection()) { menuNotice.value = 'Paste canceled because the editor changed.'; return; }
      if (text) editor.dispatch({ ...start.replaceSelection(text), scrollIntoView: true, userEvent: 'input.paste' });
    } else {
      const text = start.selection.ranges.filter(range => !range.empty)
        .map(range => start.sliceDoc(range.from, range.to)).join(start.lineBreak);
      if (!text) return;
      await navigator.clipboard.writeText(text);
      if (action === 'cut') {
        if (!sameSelection()) { menuNotice.value = 'Copied, but nothing was removed because the editor changed.'; return; }
        editor.dispatch({ ...start.replaceSelection(''), userEvent: 'delete.cut' });
      }
    }
    menuNotice.value = action === 'paste' ? 'Pasted from clipboard.' : action === 'cut' ? 'Cut to clipboard.' : 'Copied to clipboard.';
  } catch {
    const shortcut = action === 'cut' ? 'X' : action === 'copy' ? 'C' : 'V';
    menuNotice.value = `Clipboard access is unavailable. Use Ctrl / ⌘ + ${shortcut} in the editor.`;
  }
}

async function copyRelativePath(path: string) {
  try {
    await navigator.clipboard.writeText(path);
    menuNotice.value = 'Relative path copied.';
  } catch {
    menuNotice.value = `Clipboard unavailable. Relative path: ${path}`;
  }
}

function closeTabsMatching(keep: string, match: (name: string, index: number) => boolean) {
  const remaining = openTabs.value.filter((name, index) => name === main || name === keep || !match(name, index));
  if (panePaths.value.some(path => path && !remaining.includes(path))) joinEditors();
  rememberClosedTabs(openTabs.value.filter(name => !remaining.includes(name)));
  openTabs.value = remaining;
  if (!remaining.includes(active.value)) showFile(keep);
  focusTab();
}

const contextActions = computed<ContextAction[]>(() => {
  const target = contextMenu.value?.target;
  if (!target) return [];
  const { path } = target;
  if (target.kind === 'editor') {
    const editor = view;
    if (!editor || active.value !== path) return [];
    const state = editor.state;
    const selection = state.selection.ranges.some(range => !range.empty);
    const line = state.doc.lineAt(target.position);
    const targetInclude = playgroundIncludeTarget(state, line.number, files.value, props.includeSources, path, entryFile.value);
    return [
      ...(targetInclude ? [{ label: 'Go to Include', shortcut: 'F12', run: () => openInclude(targetInclude.destination) }] : []),
      { label: 'Format Document', shortcut: 'Alt / ⌥ ⇧ F', disabled: !canFormatPawn.value, run: () => { void formatDocument(); } },
      { label: 'Preview Format Changes', disabled: !canFormatPawn.value, run: () => { void previewFormatChanges(); } },
      { label: 'Undo', shortcut: 'Ctrl / ⌘ Z', disabled: !undoDepth(state), group: Boolean(targetInclude), run: () => { undo(editor); } },
      { label: 'Redo', shortcut: 'Ctrl / ⌘ ⇧ Z', disabled: !redoDepth(state), run: () => { redo(editor); } },
      { label: 'Cut', shortcut: 'Ctrl / ⌘ X', disabled: !selection, group: true, run: () => { void editorClipboard(editor, 'cut'); } },
      { label: 'Copy', shortcut: 'Ctrl / ⌘ C', disabled: !selection, run: () => { void editorClipboard(editor, 'copy'); } },
      { label: 'Paste', shortcut: 'Ctrl / ⌘ V', run: () => { void editorClipboard(editor, 'paste'); } },
      { label: 'Select All', shortcut: 'Ctrl / ⌘ A', run: () => { selectAll(editor); } },
      { label: 'Find in Current File', shortcut: 'Ctrl / ⌘ F', group: true, run: () => { openSearchPanel(editor); } },
      { label: 'Indent Lines', run: () => { indentMore(editor); } },
      { label: 'Outdent Lines', run: () => { indentLess(editor); } },
      { label: 'Toggle Line Comment', shortcut: 'Ctrl / ⌘ /', run: () => { toggleLineComment(editor); } },
    ];
  }
  const openToSideAction: ContextAction[] = (!(target.kind === 'tree' && target.folder) && canOpenToSide(path))
    ? [{ label: 'Open to the Side', run: () => { void openFileToSide(path); } }] : [];
  const common: ContextAction[] = [
    ...(isPawnEntry(path) && !(target.kind === 'tree' && target.folder) && path !== entryFile.value ? [{ label: 'Set as Build Entry', disabled: busy.value, run: () => setEntry(path) }] : []),
    ...(path ? [{ label: 'Copy Relative Path', run: () => { void copyRelativePath(path); } }] : []),
  ];
  if (target.kind === 'tab') {
    const position = tabIndex(path);
    return [
      { label: 'Close', disabled: path === main, run: () => closeTab(path, true) },
      ...(closedTabs.value.length ? [{ label: 'Reopen Closed Editor', run: reopenClosedEditor }] : []),
      { label: 'Close Others', disabled: !openTabs.value.some(name => name !== main && name !== path),
        run: () => closeTabsMatching(path, () => true) },
      { label: 'Close to the Right', disabled: openTabs.value.length <= position + 1,
        run: () => closeTabsMatching(path, (_, index) => index > position) },
      ...[...openToSideAction, ...common].map((action, index) => index ? action : { ...action, group: true }),
      { label: 'Reveal in Explorer', run: () => revealInExplorer(path) },
      ...(path === main ? [] : [{ label: 'Rename / Move…', shortcut: 'F2', run: () => { void startNaming(path, '', 'file'); } }]),
    ];
  }
  const { folder } = target;
  return [
    ...(folder ? [
      { label: 'New File…', run: () => { void startNaming('', path, 'file'); } },
      { label: 'New Folder…', run: () => { void startNaming('', path, 'folder'); } },
      ...(path ? [{ label: 'Find in Folder…', run: () => { void openWorkspaceSearch(false, path); } }] : []),
    ] : []),
    ...openToSideAction, ...common,
    ...(!path || path === main ? [] : [
      { label: 'Rename / Move…', shortcut: 'F2', group: true, run: () => { void startNaming(path, '', folder ? 'folder' : 'file'); } },
      { label: 'Delete', shortcut: 'Del', run: () => requestFileRemoval(path) },
    ]),
  ];
});

function runContextAction(action: ContextAction) {
  if (action.disabled) return;
  closeContextMenu(true);
  menuNotice.value = '';
  action.run();
}

function navigateFiles(event: KeyboardEvent, path: string, folder: boolean) {
  if (!folder && event.key === 'Enter' && (event.ctrlKey || event.metaKey) && canOpenToSide(path)) {
    event.preventDefault();
    void openFileToSide(path);
    return;
  }
  const list = explorerRows.value;
  const index = list.findIndex(row => row.path === path);
  let next: string | undefined;
  switch (event.key) {
    case 'ArrowDown': next = list[index + 1]?.path; break;
    case 'ArrowUp': next = list[index - 1]?.path; break;
    case 'ArrowRight':
      if (folder && !expandedFolders.value.includes(path)) toggleFolder(path, true);
      else if (folder && parentPath(list[index + 1]?.path ?? '') === path) next = list[index + 1]?.path;
      break;
    case 'ArrowLeft':
      if (folder && expandedFolders.value.includes(path)) toggleFolder(path, false);
      else next = parentPath(path);
      break;
    case 'Home': next = list[0]?.path; break;
    case 'End': next = list.at(-1)?.path; break;
    case 'F2': if (path !== main) void startNaming(path, '', folder ? 'folder' : 'file'); break;
    case 'Delete': requestFileRemoval(path); break;
    case 'Escape':
      if (!explorerSelection.value.length) return;
      explorerSelection.value = [];
      explorerAnchor = '';
      break;
    case ' ':
      if (!event.ctrlKey && !event.metaKey && !event.shiftKey) return;
      selectExplorerRow(path, event.shiftKey, event.ctrlKey || event.metaKey);
      break;
    case 'ContextMenu': openTreeMenu(event, path, folder); break;
    case 'F10': if (event.shiftKey) { openTreeMenu(event, path, folder); break; } return;
    default: return;
  }
  event.preventDefault();
  if (next) {
    if (event.shiftKey && ['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
      if (!explorerAnchor) explorerAnchor = path;
      selectExplorerRow(next, true, event.ctrlKey || event.metaKey);
    }
    focusFileRow(next);
  }
}

function selectExplorerRow(path: string, range = false, toggle = false) {
  const visible = explorerRows.value.map(row => row.path);
  const selected = selectedVisibleRows.value;
  const start = visible.indexOf(explorerAnchor);
  const end = visible.indexOf(path);
  if (end < 0) return;
  if (range && start >= 0) {
    const paths = visible.slice(Math.min(start, end), Math.max(start, end) + 1);
    explorerSelection.value = toggle ? [...new Set([...selected, ...paths])] : paths;
  } else {
    explorerSelection.value = toggle
      ? selected.has(path) ? [...selected].filter(item => item !== path) : [...selected, path]
      : [path];
    explorerAnchor = path;
  }
}

function activateExplorerRow(event: MouseEvent, path: string, folder: boolean) {
  const toggle = event.ctrlKey || event.metaKey;
  selectExplorerRow(path, event.shiftKey, toggle);
  if (toggle || event.shiftKey) {
    (event.currentTarget as HTMLButtonElement)?.focus({ preventScroll: true });
    return;
  }
  if (folder) toggleFolder(path);
  else if (event.altKey && canOpenToSide(path)) void openFileToSide(path);
  else openTreeFile(path);
}

function requestFileRemoval(name: string) {
  const visible = explorerRows.value.map(row => row.path);
  if (!visible.includes(name)) return;
  const selected = selectedVisibleRows.value;
  const requested = selected.has(name) ? visible.filter(path => selected.has(path)) : [name];
  const removable = requested.filter(path => path !== main);
  const paths = removable.filter(path => !removable.some(parent => path.startsWith(parent + '/')));
  if (!paths.length) return;
  const removes = (path: string) => paths.some(parent => path === parent || path.startsWith(parent + '/'));
  const index = visible.indexOf(name);
  const next = [...visible.slice(index), ...visible.slice(0, index).reverse()].find(path => !removes(path)) ?? main;
  naming.value = false;
  pendingRemoval.value = { paths, origin: name, next };
  void nextTick(() => fileList.value?.parentElement?.querySelector<HTMLButtonElement>('.pg-keep-file')?.focus());
}

async function openQuickFiles(initial = '') {
  if (!ready.value) return;
  const focused = document.activeElement;
  if (!findFiles.value && focused instanceof HTMLElement) quickAnchor = focused;
  closeContextMenu();
  findFiles.value = true;
  fileQuery.value = initial;
  quickIndex.value = 0;
  await nextTick();
  fileSearch.value?.focus();
}

function closeQuickFiles(restoreFocus = true) {
  findFiles.value = false;
  const anchor = quickAnchor;
  quickAnchor = undefined;
  if (restoreFocus) {
    if (anchor?.isConnected) anchor.focus({ preventScroll: true });
    else view?.focus();
  }
}

function dismissQuickFiles(event: FocusEvent) {
  const form = event.currentTarget as HTMLElement;
  if (!(event.relatedTarget instanceof Node) || !form.contains(event.relatedTarget)) closeQuickFiles(false);
}

function chooseQuickFile(name: string) {
  const { position } = quickNavigation.value;
  closeQuickFiles(false);
  editFile(name);
  if (position) gotoEditorPosition(position.line, position.column);
}

function openCommandPalette() {
  void openQuickFiles('>');
  return true;
}

function applyQuickItem(item: QuickItem) {
  if (quickCommands.value) closeQuickFiles();
  item.run();
}

function submitQuickItem() {
  const item = quickItems.value[quickIndex.value];
  if (item) applyQuickItem(item);
}

function toggleExplorerActivity() {
  if (explorerOpen.value && !searchingWorkspace.value) {
    setExplorerOpen(false);
    return;
  }
  setExplorerOpen(true);
  searchingWorkspace.value = false;
}

function toggleSearchActivity() {
  if (explorerOpen.value && searchingWorkspace.value) {
    setExplorerOpen(false);
    return;
  }
  void openWorkspaceSearch(false, workspaceSearchFolder.value);
}

async function openWorkspaceSearch(useSelection = false, folder = '') {
  if (!ready.value) return;
  workspaceSearchFolder.value = folder;
  workspaceSearchOriginFolder = folder;
  if (useSelection && view) {
    const { from, to } = view.state.selection.main;
    const selection = to - from <= workspaceSearchQueryLimit ? view.state.sliceDoc(from, to) : '';
    if (selection.trim() && !/[\r\n]/.test(selection)) workspaceQuery.value = selection;
  }
  closeContextMenu();
  setExplorerOpen(true);
  searchingWorkspace.value = true;
  await nextTick();
  workspaceSearchInput.value?.focus({ preventScroll: true });
  workspaceSearchInput.value?.select();
}

async function clearWorkspaceSearchFolder() {
  workspaceSearchFolder.value = '';
  await nextTick();
  workspaceSearchInput.value?.focus({ preventScroll: true });
}

async function closeWorkspaceSearch() {
  searchingWorkspace.value = false;
  const folder = workspaceSearchOriginFolder;
  workspaceSearchOriginFolder = '';
  await nextTick();
  const row = folder && Array.from(fileList.value?.querySelectorAll<HTMLButtonElement>('.pg-tree-file') ?? [])
    .find(button => button.dataset.path === folder);
  if (row) row.focus({ preventScroll: true });
  else explorerActivityButton.value?.focus({ preventScroll: true });
}

function activateWorkspaceMatch(file: string, match: { line: number; column: number; text: string }) {
  // On narrow layouts put the editor back within reach after following a match.
  if (narrowWorkspace.value) searchingWorkspace.value = false;
  editFile(file);
  gotoEditorPosition(match.line, match.column, match.text.length);
  if (narrowWorkspace.value && !expanded.value) void nextTick(() => host.value?.scrollIntoView({ block: 'nearest' }));
}

function firstWorkspaceMatch() {
  const group = workspaceMatches.value.groups[0];
  const match = group?.matches[0];
  if (group && match) activateWorkspaceMatch(group.file, match);
}

function navigateWorkspaceMatches(event: KeyboardEvent) {
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
  const buttons = [...(workspaceSearchList.value?.querySelectorAll<HTMLButtonElement>('.pg-workspace-match') ?? [])];
  if (!buttons.length) return;
  const current = buttons.findIndex(button => button === event.target);
  event.preventDefault();
  if (current === 0 && event.key === 'ArrowUp') workspaceSearchInput.value?.focus();
  else if (current < 0) buttons[event.key === 'ArrowDown' ? 0 : buttons.length - 1]?.focus();
  else buttons[Math.min(buttons.length - 1, current + (event.key === 'ArrowDown' ? 1 : -1))]?.focus();
}

function workspaceNavigationShortcut(event: KeyboardEvent) {
  if (!ready.value || event.defaultPrevented || event.isComposing || event.altKey
    || !(event.target instanceof Element) || event.target.closest('.cm-content, dialog:not(.pg-expanded-dialog), .pg-context-menu')) return;
  const key = event.key.toLowerCase();
  if (key === 'f' && event.shiftKey && (event.ctrlKey || event.metaKey)) {
    event.preventDefault();
    void openWorkspaceSearch();
  } else if ((key === 'p' && event.shiftKey && (event.ctrlKey || event.metaKey))
      || (key === 'f1' && !event.shiftKey && !event.ctrlKey && !event.metaKey)) {
    event.preventDefault();
    openCommandPalette();
  } else if (event.shiftKey) {
    return;
  } else if (key === 'g' && event.ctrlKey && !event.metaKey) {
    event.preventDefault();
    void openQuickFiles(':');
  } else if (key === 'p' && (event.ctrlKey || event.metaKey)) {
    event.preventDefault();
    if (findFiles.value && !quickCommands.value && quickItems.value.length) {
      quickIndex.value = (quickIndex.value + 1) % quickItems.value.length;
      scrollToQuickSelection();
    } else void openQuickFiles();
  }
}

async function openQuickFileToSide(path: string) {
  const { position } = quickNavigation.value;
  closeQuickFiles(false);
  if (await openFileToSide(path) && position) gotoEditorPosition(position.line, position.column);
}

function navigateQuickFiles(event: KeyboardEvent) {
  const file = quickItems.value[quickIndex.value]?.file;
  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && file && canOpenToSide(file)) {
    event.preventDefault();
    void openQuickFileToSide(file);
    return;
  }
  const length = quickItems.value.length;
  if (event.key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();
    closeQuickFiles();
  } else if (length && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
    event.preventDefault();
    quickIndex.value = (quickIndex.value + (event.key === 'ArrowDown' ? 1 : length - 1)) % length;
    scrollToQuickSelection();
  }
}

function scrollToQuickSelection() {
  void nextTick(() => fileSearch.value?.parentElement?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }));
}

function tabIndex(name: string) {
  return openTabs.value.indexOf(name);
}

function focusTab() {
  requestAnimationFrame(() => tabBar.value?.querySelector<HTMLButtonElement>('[role="tab"][aria-selected="true"]')?.focus());
}

function rememberClosedTabs(paths: string[]) {
  // Closing a tab is not deleting a file. Keep only a small, local history
  // and leave contents, selection and undo state in the existing editor cache.
  if (!paths.length) return;
  const eligible = paths.filter(path => files.value.some(file => file.name === path));
  if (eligible.length) closedTabs.value = [...closedTabs.value.filter(path => !eligible.includes(path)), ...eligible].slice(-20);
}

function reopenClosedEditor() {
  const name = closedTabs.value.at(-1);
  if (name) editFile(name);
}

function closeTab(name: string, focus = false) {
  if (name === main) return;
  const index = tabIndex(name);
  if (index < 0) return;
  if (panePaths.value.includes(name)) joinEditors();
  rememberClosedTabs([name]);
  openTabs.value.splice(index, 1);
  if (active.value === name) {
    const neighbor = [...openTabs.value.slice(index), ...openTabs.value.slice(0, index).reverse()]
      .find(path => files.value.some(file => file.name === path));
    showFile(neighbor ?? main);
  }
  if (focus) focusTab();
}

function navigateTabs(event: KeyboardEvent, name: string) {
  const count = openTabs.value.length;
  const current = tabIndex(name);
  if (isContextKey(event)) { openTabMenu(event, name); return; }
  let index: number;
  switch (event.key) {
    case 'ArrowLeft': index = (current + count - 1) % count; break;
    case 'ArrowRight': index = (current + 1) % count; break;
    case 'Home': index = 0; break;
    case 'End': index = count - 1; break;
    case 'Delete': if (name !== main) { event.preventDefault(); closeTab(name, true); } return;
    default: return;
  }
  event.preventDefault();
  showFile(openTabs.value[index]);
  focusTab();
}

function workspacePaths(except = '') {
  const index = createWorkspacePaths();
  for (const folder of explicitFolders.value) if (folder !== except) index.addFolder(folder);
  for (const file of files.value) if (file.name !== except) index.addFile(file.name);
  return index;
}

function validFileName(candidate: string, except = '') {
  const issue = workspacePaths(except).addFile(candidate);
  if (!issue && !builtInNames.value.has(candidate.toLowerCase())) return true;
  fileNotice.value = `Cannot use ${candidate}: ${issue || 'the name is reserved for a bundled header'}. Use relative paths, such as include/helpers.inc.`;
  return false;
}

function addFile(name: string, source: string) {
  const candidate = name.trim();
  if (!validFileName(candidate)) return false;
  if (files.value.length >= MAX_WORKSPACE_FILES) {
    fileNotice.value = `The workspace supports up to ${MAX_WORKSPACE_FILES} files.`;
  } else if (charBytes(source) > MAX_FILE_BYTES || source.includes('\0')) {
    fileNotice.value = `${candidate} must be a text file no larger than 1 MiB.`;
  } else if (files.value.reduce((sum, file) => sum + charBytes(file.source), charBytes(source)) > MAX_WORKSPACE_BYTES) {
    fileNotice.value = 'Workspace files must total no more than 8 MiB.';
  } else {
    files.value.push({ name: candidate, source });
    editFile(candidate);
    invalidateBuild();
    return true;
  }
  return false;
}

async function toggleLibraryPackage(pin: PackagePin, title: string, enabled: boolean) {
  if (busy.value || !ready.value || uploadLock.value || includePackageBusy.value) return;
  packageNotice.value = '';
  const next = includePins.value.filter(item => item.id !== pin.id);
  if (!enabled) {
    includePins.value = next;
    packageNotice.value = `${title} disabled. Existing #include directives were not changed.`;
    invalidateBuild();
    return;
  }
  includePackageBusy.value = true;
  const revision = includeWorkspaceRevision;
  try {
    const headers = await loadPackage(pin);
    const remaining = await Promise.all(next.map(loadPackage));
    if (disposed || revision !== includeWorkspaceRevision || busy.value || uploadLock.value) return;
    // Old releases copied headers into the project. Only move exact, untouched copies.
    const originals = new Map(headers.map(file => [file.name, file.source]));
    const moved = new Set(files.value.filter(file => originals.get(file.name) === file.source).map(file => file.name));
    const project = files.value.filter(file => !moved.has(file.name));
    combineIncludeHeaders(project, explicitFolders.value, [...remaining, headers], builtInNames.value);
    if (moved.size) {
      if (panePaths.value.some(path => moved.has(path))) joinEditors();
      files.value = project;
      for (const name of moved) {
        closeTab(name);
        editorStates.delete(name);
        filePositions.delete(name);
      }
      closedTabs.value = closedTabs.value.filter(name => !moved.has(name));
      recentFiles.value = recentFiles.value.filter(name => !moved.has(name));
    }
    includePins.value = [...next, pin];
    packageNotice.value = `${title} enabled. Add #include in your build entry to use it.`;
    invalidateBuild();
  } catch (error) {
    if (!disposed && revision === includeWorkspaceRevision) packageNotice.value = error instanceof Error ? error.message : `Could not enable ${title}.`;
  } finally { includePackageBusy.value = false; }
}

function insertLibraryInclude(name: string) {
  if (!ready.value || busy.value || !includePins.value.some(pin => includeHeaderCache.get(packageKey(pin))?.some(file => file.name === name))) return;
  const header = name.replace(/\.inc$/i, '');
  const script = files.value.find(file => file.name === entryFile.value);
  if (!script) return;
  const source = script.source;
  const existing = [...source.matchAll(/^\s*#(?:try)?include[ \t]+[<"]([^>"]+)[>"]/gm)]
    .some(match => match[1].replace(/\.inc$/i, '') === header);
  if (existing) { fileNotice.value = `#include <${header}> is already in ${script.name}.`; return; }
  // Put third-party includes after the AMXX definitions if they already exist.
  const amxx = /^[ \t]*#include[ \t]+[<"]amxmodx(?:\.inc)?[>"][^\n]*(?:\n|$)/m.exec(source);
  const position = amxx ? amxx.index + amxx[0].length : 0;
  editFile(script.name);
  if (!view) return;
  const prefix = position && source[position - 1] !== '\n' ? '\n' : '';
  view.dispatch({ changes: { from: position, insert: `${prefix}#include <${header}>\n` } });
  fileNotice.value = `Inserted #include <${header}> in ${script.name}.`;
}

function renameFolder(from: string, to: string) {
  if (from === to) return true;
  if (to.startsWith(from + '/')) {
    fileNotice.value = 'A folder cannot be moved inside itself.';
    return false;
  }
  const inFolder = (path: string) => path === from || path.startsWith(from + '/');
  const existingFolders = [...explicitFolders.value, ...files.value.flatMap(file => ancestors(file.name)),
    ...explicitFolders.value.flatMap(ancestors)];
  if (existingFolders.some(path => !inFolder(path) && path.toLowerCase() === to.toLowerCase())) {
    fileNotice.value = `Folder ${to} already exists.`; return false;
  }
  const moved = (path: string) => inFolder(path) ? to + path.slice(from.length) : path;
  const index = createWorkspacePaths();
  const folders = [...new Set([...explicitFolders.value.map(moved), to])];
  const issue = folders.map(path => index.addFolder(path)).find(Boolean)
    || files.value.map(file => index.addFile(moved(file.name))).find(Boolean);
  if (issue) { fileNotice.value = `Cannot rename ${from}: ${issue}.`; return false; }
  if (panePaths.value.some(path => path && inFolder(path))) joinEditors();
  const current = moved(active.value);
  if (current !== active.value && view) {
    editorStates.set(active.value, view.state);
    filePositions.set(active.value, { top: view.scrollDOM.scrollTop, left: view.scrollDOM.scrollLeft });
    parkPane(0);
  }
  for (const file of files.value) {
    const old = file.name;
    const path = moved(old);
    if (path === old) continue;
    if (editorStates.has(old)) editorStates.set(path, editorStates.get(old)!);
    if (filePositions.has(old)) filePositions.set(path, filePositions.get(old)!);
    editorStates.delete(old);
    filePositions.delete(old);
    file.name = path;
  }
  explicitFolders.value = folders;
  expandedFolders.value = expandedFolders.value.map(moved);
  openTabs.value = openTabs.value.map(moved);
  closedTabs.value = closedTabs.value.map(moved);
  entryFile.value = moved(entryFile.value);
  selectedFolder.value = to;
  expandPath(to);
  showFile(current);
  invalidateBuild();
  fileNotice.value = `Renamed ${from} to ${to}. Update affected #include paths.`;
  return true;
}

function addNamedFile() {
  const name = fileName.value.trim();
  if (!name) return;
  const previous = renameFrom.value;
  if (nameKind.value === 'folder') {
    if (previous) { if (!renameFolder(previous, name)) return; }
    else {
      if (explicitFolders.value.some(folder => folder === name || folder.startsWith(name + '/'))
        || files.value.some(file => file.name.startsWith(name + '/'))) {
        fileNotice.value = `Folder ${name} already exists.`; return;
      }
      const issue = workspacePaths().addFolder(name);
      if (issue) { fileNotice.value = `Cannot create folder ${name}: ${issue}.`; return; }
      explicitFolders.value = [...explicitFolders.value, name];
      expandPath(name);
      toggleFolder(name, true);
      fileNotice.value = `Created folder ${name}.`;
    }
    focusFileRow(name);
  } else {
    const leaf = baseName(name);
    const candidate = !previous && leaf && !leaf.includes('.') ? `${name}.inc` : name;
    if (previous) {
      const file = files.value.find(entry => entry.name === previous);
      if (!file || previous === main || !validFileName(candidate, previous)) return;
      if (candidate !== previous) {
        if (panePaths.value.includes(previous)) joinEditors();
        const wasActive = active.value === previous;
        const state = wasActive ? view?.state : editorStates.get(previous);
        const position = wasActive && view ? { top: view.scrollDOM.scrollTop, left: view.scrollDOM.scrollLeft } : filePositions.get(previous);
        if (state) editorStates.set(candidate, state);
        if (position) filePositions.set(candidate, position);
        if (wasActive) parkPane(0);
        editorStates.delete(previous);
        filePositions.delete(previous);
        file.name = candidate;
        if (entryFile.value === previous) entryFile.value = isPawnEntry(candidate) ? candidate : main;
        const i = openTabs.value.indexOf(previous);
        if (i !== -1) openTabs.value[i] = candidate;
        invalidateBuild();
        editFile(candidate);
        fileNotice.value = `Renamed ${previous} to ${candidate}. Update any #include that refers to the old name.`;
      }
    } else {
      if (!addFile(candidate, '')) return;
      fileNotice.value = `Created ${candidate}.`;
    }
    view?.focus();
  }
  naming.value = false;
  renameFrom.value = '';
  fileName.value = '';
}

async function importFiles(event: Event) {
  const input = event.target as HTMLInputElement;
  const selected = pickedWorkspaceFiles(Array.from(input.files ?? []));
  input.value = '';
  await importBatch(async () => ({ files: selected, folders: [], skipped: [] }));
}

async function importBatch(getEntries: () => Promise<Awaited<ReturnType<typeof droppedWorkspaceFiles>>>) {
  if (!ready.value || busy.value || uploadLock.value) return;
  uploadLock.value = true;
  try {
    const incoming = await getEntries();
    const untouched = files.value.length === 1 && files.value[0].source === starter;
    const { added, skipped } = await readWorkspaceFiles(incoming.files, files.value, explicitFolders.value, builtInNames.value);
    if (disposed) return;
    files.value.push(...added);
    const paths = workspacePaths();
    for (const folder of incoming.folders) {
      const issue = paths.addFolder(folder);
      if (!issue && !explicitFolders.value.includes(folder)) explicitFolders.value.push(folder);
      else if (issue) skipped.push(`${folder}: ${issue}.`);
    }
    const script = added.filter(file => isPawnEntry(file.name)).sort((a, b) =>
      a.name.split('/').length - b.name.split('/').length || a.name.localeCompare(b.name))[0];
    const first = script || added[0];
    if (first) {
      invalidateBuild();
      if (untouched && script) setEntry(script.name);
      else editFile(first.name);
    }
    const problems = [...incoming.skipped, ...skipped];
    const head = `Imported ${added.length} text file${added.length === 1 ? '' : 's'}.`;
    fileNotice.value = [head, ...problems.slice(0, 3), problems.length > 3 ? `Skipped ${problems.length} files or folders in total.` : ''].filter(Boolean).join(' ');
  } catch {
    fileNotice.value = 'Could not open this folder. Try Open Folder in the Explorer toolbar.';
  } finally { uploadLock.value = false; }
}

function fileDrag(event: DragEvent) {
  return event.dataTransfer?.types.includes('Files') ?? false;
}
function enterDropZone(event: DragEvent) {
  if (!fileDrag(event)) return;
  event.preventDefault();
  dragDepth.value++;
}
function leaveDropZone(event: DragEvent) {
  if (fileDrag(event)) dragDepth.value = Math.max(0, dragDepth.value - 1);
}
function allowDrop(event: DragEvent) {
  if (!fileDrag(event)) return;
  event.preventDefault();
  if (event.dataTransfer) event.dataTransfer.dropEffect = ready.value && !uploadLock.value ? 'copy' : 'none';
}
async function dropFiles(event: DragEvent) {
  if (!fileDrag(event)) return;
  event.preventDefault();
  dragDepth.value = 0;
  await importBatch(() => droppedWorkspaceFiles(event.dataTransfer));
}

function cancelFileRemoval() {
  const origin = pendingRemoval.value?.origin;
  pendingRemoval.value = undefined;
  if (origin) focusFileRow(origin);
}

function removeFiles() {
  const pending = pendingRemoval.value;
  if (!pending) return;
  const { paths, next } = pending;
  const removes = (path: string) => path !== main && paths.some(parent => path === parent || path.startsWith(parent + '/'));
  const removed = files.value.map(file => file.name).filter(removes);
  if (panePaths.value.some(path => removes(path))) joinEditors();
  files.value = files.value.filter(file => !removes(file.name));
  closedTabs.value = closedTabs.value.filter(path => !removes(path));
  explicitFolders.value = explicitFolders.value.filter(folder => !removes(folder));
  expandedFolders.value = expandedFolders.value.filter(folder => !removes(folder));
  while (removes(selectedFolder.value)) selectedFolder.value = parentPath(selectedFolder.value);
  explorerSelection.value = [];
  explorerAnchor = '';
  recentFiles.value = recentFiles.value.filter(path => !removes(path));
  if (removes(entryFile.value)) entryFile.value = main;
  for (const path of removed) {
    closeTab(path);
    editorStates.delete(path);
    filePositions.delete(path);
  }
  pendingRemoval.value = undefined;
  fileNotice.value = `Removed ${removalLabelText(paths)}.`;
  invalidateBuild();
  focusFileRow(next, main);
}

function diagnosticFile(diagnostic: Diagnostic) {
  const path = diagnostic.file.replaceAll('\\', '/').replace(/^\.\//, '');
  const exact = files.value.find(file => file.name === path);
  if (exact) return exact;
  const matches = files.value.filter(file => baseName(file.name) === baseName(path));
  return matches.length === 1 ? matches[0] : undefined;
}

function diagnosticTarget(diagnostic: Diagnostic) {
  const file = diagnosticFile(diagnostic);
  if (!file || diagnostic.line < 1) return;
  return { file: file.name, line: diagnostic.line };
}
function jumpTo(diagnostic: Diagnostic, markers: Diagnostic[] = diagnostics.value) {
  const target = diagnosticTarget(diagnostic);
  if (!target) return;
  diagnostics.value = markers;
  editFile(target.file);
  gotoEditorPosition(target.line);
}

type IssueLocation = { file: string; line: number; column: number; jump: () => void };
const navigableIssues = computed<IssueLocation[]>(() => {
  const order = new Map(files.value.map((file, index) => [file.name, index]));
  const locations: IssueLocation[] = bottomTab.value === 'lint'
    ? shownPawnLintFindings.value.filter(item => order.has(item.path)).map(item => ({
      file: item.path, line: item.start.line, column: item.start.column, jump: () => jumpToPawnLint(item),
    }))
    : diagnostics.value.flatMap(item => {
      const target = diagnosticTarget(item);
      return target ? [{ ...target, column: 1, jump: () => jumpTo(item) }] : [];
    });
  const sortByLocation = (a: IssueLocation, b: IssueLocation) =>
    (order.get(a.file) ?? -1) - (order.get(b.file) ?? -1) || a.line - b.line || a.column - b.column;
  locations.sort(sortByLocation);
  return locations.filter((item, index) => index === 0 || sortByLocation(item, locations[index - 1]) !== 0);
});

function navigateIssue(direction: 1 | -1) {
  const editor = view;
  const items = navigableIssues.value;
  if (!editor || !items.length) return false;
  const order = new Map(files.value.map((file, index) => [file.name, index]));
  const currentFile = order.get(active.value) ?? -1;
  const position = editor.state.selection.main.from;
  const line = editor.state.doc.lineAt(position);
  const column = charBytes(line.text.slice(0, position - line.from)) + 1;
  const compare = (item: IssueLocation) =>
    (order.get(item.file) ?? -1) - currentFile || item.line - line.number || item.column - column;
  const item = direction === 1 ? items.find(entry => compare(entry) > 0) ?? items[0] :
    items.findLast(entry => compare(entry) < 0) ?? items[items.length - 1];
  item.jump();
  return true;
}

function gotoEditorPosition(lineNumber: number, column = 1, matchLength = 0) {
  if (!view) return;
  const line = view.state.doc.line(Math.min(view.state.doc.lines, Math.max(1, lineNumber)));
  const position = line.from + Math.min(column - 1, line.length);
  view.dispatch({ selection: { anchor: position, head: Math.min(position + matchLength, line.to) }, effects: EditorView.scrollIntoView(position, { y: 'center' }) });
  view.focus();
}

function clearArtifact() {
  if (downloadUrl.value) URL.revokeObjectURL(downloadUrl.value);
  downloadUrl.value = '';
  if (comparison.value?.download) URL.revokeObjectURL(comparison.value.download);
  primaryResult.value = undefined;
  comparison.value = undefined;
  copiedComparison.value = '';
}
function invalidateBuild() {
  if (busy.value) stop('Source or settings changed. Compile again to use the current workspace.');
  else if (downloadUrl.value || output.value.length) status.value = 'Changes are ready to compile.';
  clearArtifact();
  output.value = [];
  diagnostics.value = [];
}
watch(compilerId, id => { if (id === compareId.value) compareId.value = ''; }, { flush: 'sync' });
watch([compilerId, compareId, debug, tabSize, stackCells, verbosity, warningsAsErrors, warningOverrides, nova, defines], invalidateBuild, { flush: 'sync', deep: true });

function buildOptions(target = compiler.value) {
  return {
    debug: debug.value, warningsAsErrors: target?.supportsWarningsAsErrors !== false && warningsAsErrors.value,
    warningOverrides: target?.supportsWarningOverrides === false ? '' : warningOverrides.value.trim().replace(/\s+/g, ''),
    defines: defines.value, tabSize: tabSize.value, verbosity: verbosity.value, stackCells: stackCells.value,
    ...(target?.id === 'nova' ? { nova: { ...nova.value } } : {}),
  };
}

async function downloadWorkspaceZip() {
  if (!ready.value || uploadLock.value) return;
  try {
    const folders = [...explicitFolders.value];
    const inputs = await filesWithPackages([...files.value], folders, [...includePins.value]);
    const bytes = createWorkspaceZip(inputs, folders);
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/zip' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `${baseName(entryFile.value).replace(/\.sma$/i, '') || 'pawn'}-workspace.zip`;
    link.className = 'ym-disable-tracklink';
    link.hidden = true;
    try {
      document.body.append(link);
      link.click();
    } finally {
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    fileNotice.value = 'Workspace ZIP download started.';
  } catch (error) {
    fileNotice.value = `Could not export ZIP: ${error instanceof Error ? error.message : 'Archive creation failed.'}`;
  }
}

function openExamples() {
  const dialog = examplesDialog.value;
  if (!dialog || dialog.open || !ready.value || busy.value || uploadLock.value) return;
  examplesOrigin = document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
  examplePending.value = false;
  dialog.returnValue = '';
  dialog.showModal();
}

function restoreExamplesFocus(event: Event) {
  const dialog = event.currentTarget as HTMLDialogElement;
  if (dialog.returnValue === 'loaded') view?.focus();
  else if (examplesOrigin?.isConnected) examplesOrigin.focus({ preventScroll: true });
  examplesOrigin = undefined;
  examplePending.value = false;
}

function loadExample(confirm = false) {
  const item = example.value;
  if (!item || !ready.value || busy.value || uploadLock.value) return;
  if (!confirm && (files.value.length > 1 || includePins.value.length || files.value[0].source !== starter || primaryResult.value || compareId.value
    || compilerId.value !== compilers.value[0].id || debug.value !== 1 || tabSize.value !== 4 || verbosity.value !== 1
    || stackCells.value !== 4096 || warningsAsErrors.value || warningOverrides.value || defines.value
    || Object.entries(defaultNova).some(([name, value]) => nova.value[name as keyof NovaOptions] !== value))) {
    examplePending.value = true;
    return;
  }
  examplePending.value = false;
  exampleToolShowcase.value = item.showcase;
  invalidateBuild();
  resetPanes();
  editorStates.clear();
  filePositions.clear();
  compilerId.value = item.compiler && compilers.value.some(c => c.id === item.compiler) ? item.compiler : compilers.value[0].id;
  compareId.value = item.compare ?? '';
  debug.value = 1;
  tabSize.value = 4;
  stackCells.value = 4096;
  verbosity.value = 1;
  warningsAsErrors.value = false;
  warningOverrides.value = '';
  nova.value = { ...defaultNova };
  defines.value = item.defines ?? '';
  entryFile.value = main;
  explicitFolders.value = [];
  expandedFolders.value = [];
  selectedFolder.value = '';
  includeWorkspaceRevision++;
  includePins.value = [];
  packageNotice.value = '';
  files.value = [{ name: main, source: item.source }, ...(item.files ?? []).map(file => ({ ...file }))];
  recentFiles.value = [];
  closedTabs.value = [];
  openTabs.value = [main, ...files.value.slice(1).map(file => file.name)];
  explorerSelection.value = [];
  explorerAnchor = '';
  pendingRemoval.value = undefined;
  naming.value = false;
  renameFrom.value = '';
  fileName.value = '';
  fileNotice.value = '';
  shareNotice.value = '';
  fallbackLink.value = '';
  showFile(main);
  examplesDialog.value?.close('loaded');
  status.value = item.showcase === 'strict-format' ? 'Example loaded. Select Format to try the strict preset.'
    : item.showcase === 'all-lint' ? 'Example loaded. Select Lint to try all rules.'
    : compareId.value ? 'Example loaded. Select Compare builds to build it.' : 'Example loaded. Select Compile to build it.';
}

function snapshotWorkspace(): SharedWorkspace {
  return {
    files: files.value.map(file => ({ ...file })), compiler: compilerId.value,
    options: { ...buildOptions(), ...(compareId.value ? { compareCompiler: compareId.value } : {}),
      ...(compareId.value === 'nova' ? { nova: { ...nova.value } } : {}),
      ...(includePins.value.length ? { includePackages: includePins.value.map(pin => ({ ...pin })) } : {}) },
    active: active.value, tabs: [...openTabs.value],
    ...(entryFile.value !== main ? { entry: entryFile.value } : {}),
    ...(explicitFolders.value.length ? { folders: [...explicitFolders.value] } : {}),
  };
}

function readRecovery(initial = false) {
  try { recovery.value = readWorkspaceRecovery(localStorage); }
  catch { recovery.value = { state: 'unavailable', raw: null, draft: null, valid: false }; }
  if (initial) recoveryPending.value = Boolean(recovery.value.draft);
}

function clearRecoveryTimer() {
  if (recoveryTimer !== undefined) window.clearTimeout(recoveryTimer);
  recoveryTimer = undefined;
}

function mutateRecovery(action: 'save' | 'clear' | 'disable', workspace?: SharedWorkspace) {
  let result: ReturnType<typeof writeWorkspaceRecovery>;
  try { result = writeWorkspaceRecovery(localStorage, recovery.value.raw, action, workspace); }
  catch { result = 'unavailable'; }
  if (result === 'saved') {
    readRecovery();
    recoveryPending.value = false;
    recoveryNotice.value = action === 'disable' ? 'Workspace recovery is off.'
      : action === 'clear' ? 'Saved copy discarded. Current edits are unchanged.'
      : workspace ? 'Workspace saved on this browser.' : 'Workspace recovery is on.';
    return true;
  }
  if (result === 'changed') {
    readRecovery(true);
    recoveryNotice.value = 'Recovery changed in another tab. This tab did not overwrite it.';
  } else recoveryNotice.value = result === 'too-large' ? 'Workspace exceeds the recovery size limit. An existing copy was not overwritten.'
    : result === 'invalid' ? 'This workspace could not be saved for recovery.'
    : 'Browser storage is disabled or full. Keep a separate copy of your source.';
  return false;
}

function syncRecoveryUrl() {
  recoveryOnSharedUrl.value = recoveryBlockedByLink(window.location.hash);
  if (recoveryOnSharedUrl.value) {
    clearRecoveryTimer();
    recoveryConfirm.value = false;
  }
}

function handleRecoveryStorage(event: StorageEvent) {
  if (event.key !== workspaceRecoveryKey && event.key !== null) return;
  clearRecoveryTimer();
  recoveryConfirm.value = false;
  readRecovery(true);
  recoveryNotice.value = 'Recovery changed in another tab. Current edits are unchanged.';
}

function setWorkspaceRecovery(event: Event) {
  clearRecoveryTimer();
  recoveryConfirm.value = false;
  const checkbox = event.target as HTMLInputElement;
  if (!checkbox.checked) mutateRecovery('disable');
  else if (mutateRecovery('save') && !recoveryBlockedByLink(window.location.hash)) scheduleWorkspaceRecovery();
  checkbox.checked = recovery.value.state === 'on';
}

function discardWorkspaceRecovery() {
  clearRecoveryTimer();
  recoveryConfirm.value = false;
  mutateRecovery(recovery.value.state === 'invalid' ? 'disable' : 'clear');
}

function flushWorkspaceRecovery() {
  if (recoveryTimer === undefined) return;
  clearRecoveryTimer();
  if (!ready.value || recovery.value.state !== 'on' || recoveryPending.value || recoveryBlockedByLink(window.location.hash)) return;
  mutateRecovery('save', snapshotWorkspace());
}

function scheduleWorkspaceRecovery() {
  if (!ready.value || recovery.value.state !== 'on' || recoveryPending.value || recoveryBlockedByLink(window.location.hash)) return;
  clearRecoveryTimer();
  recoveryTimer = window.setTimeout(flushWorkspaceRecovery, 550);
}

function restoreWorkspaceRecovery() {
  if (!recoveryConfirm.value || !ready.value || busy.value || uploadLock.value || recoveryBlockedByLink(window.location.hash)) return;
  // Do not restore a different snapshot than the one the confirmation described.
  const expected = recovery.value.raw;
  readRecovery();
  recoveryConfirm.value = false;
  if (recovery.value.raw !== expected || !recovery.value.draft) {
    recoveryPending.value = Boolean(recovery.value.draft);
    recoveryNotice.value = 'The saved copy changed. Review it before restoring.';
    return;
  }
  clearRecoveryTimer();
  try {
    restoreWorkspace(recovery.value.draft.workspace);
    recoveryPending.value = false;
    recoveryNotice.value = 'Workspace restored. Nothing was uploaded.';
    status.value = 'Workspace restored. Select Compile to build it.';
  } catch (error) {
    recoveryNotice.value = error instanceof Error ? error.message : 'The saved copy could not be restored.';
  }
}

watch([files, includePins, explicitFolders, openTabs, active, entryFile, compilerId, compareId, debug, tabSize, stackCells,
  verbosity, warningsAsErrors, warningOverrides, nova, defines], scheduleWorkspaceRecovery, { deep: true });

async function copyWorkspace() {
  sharing.value = true;
  shareNotice.value = '';
  fallbackLink.value = '';
  try {
    const fragment = await encodeWorkspace(snapshotWorkspace());
    const url = new URL(window.location.pathname, window.location.origin);
    url.hash = fragment;
    try {
      await navigator.clipboard.writeText(url.href);
      shareNotice.value = 'Workspace link copied.';
    } catch {
      shareNotice.value = 'Clipboard unavailable. Select and copy the link below.';
      fallbackLink.value = url.href;
    }
  } catch (error) {
    shareNotice.value = error instanceof Error ? error.message : 'Could not create a workspace link.';
  } finally {
    sharing.value = false;
  }
}
const fallbackLink = ref('');
function restoreWorkspace(saved: SharedWorkspace) {
  exampleToolShowcase.value = undefined;
  if (!compilers.value.some(item => item.id === saved.compiler)) throw new Error('The saved compiler is not available.');
  const options = saved.options;
  const range = (value: unknown, min: number, max: number): value is number =>
    typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
  const grammar = (value: unknown): NovaOptions['semicolons'] =>
    value === 'required' || value === 'optional' ? value : 'default';
  invalidateBuild();
  resetPanes();
  editorStates.clear();
  filePositions.clear();
  recentFiles.value = [];
  closedTabs.value = [];
  expandedFolders.value = [];
  selectedFolder.value = '';
  explorerSelection.value = [];
  explorerAnchor = '';
  pendingRemoval.value = undefined;
  examplePending.value = false;
  naming.value = false;
  renameFrom.value = '';
  fileName.value = '';
  fileNotice.value = '';
  shareNotice.value = '';
  fallbackLink.value = '';
  compareId.value = '';
  debug.value = 1;
  tabSize.value = 4;
  stackCells.value = 4096;
  verbosity.value = 1;
  warningOverrides.value = '';
  nova.value = { ...defaultNova };
  defines.value = '';
  compilerId.value = saved.compiler;
  if (typeof options.compareCompiler === 'string' && options.compareCompiler !== saved.compiler
    && compilers.value.some(item => item.id === options.compareCompiler)) compareId.value = options.compareCompiler;
  files.value = saved.files.map(file => ({ ...file }));
  includeWorkspaceRevision++;
  includePins.value = includePackagePins(options.includePackages);
  packageNotice.value = '';
  // Prime pinned headers for navigation and the optional Insert #include action.
  void Promise.allSettled(includePins.value.map(loadPackage));
  entryFile.value = saved.entry ?? main;
  explicitFolders.value = [...(saved.folders ?? [])];
  expandPath(entryFile.value);
  if (saved.active) expandPath(saved.active);
  openTabs.value = saved.tabs ? [...saved.tabs] : (saved.active && saved.active !== main ? [main, saved.active] : [main]);
  if (range(options.debug, 0, 3)) debug.value = options.debug as 0 | 1 | 2 | 3;
  if (range(options.verbosity, 0, 2)) verbosity.value = options.verbosity as 0 | 1 | 2;
  if (range(options.tabSize, 2, 16)) tabSize.value = options.tabSize;
  if (range(options.stackCells, 256, 65536)) stackCells.value = options.stackCells;
  warningsAsErrors.value = options.warningsAsErrors === true;
  if (typeof options.defines === 'string' && options.defines.length <= 2048) defines.value = options.defines;
  if (typeof options.warningOverrides === 'string' && options.warningOverrides.length <= 160)
    warningOverrides.value = options.warningOverrides;
  const settings = options.nova;
  if (settings && typeof settings === 'object' && !Array.isArray(settings)) {
    nova.value = {
      traceIncludes: settings.traceIncludes === true, estimateStack: settings.estimateStack === true,
      compactEncoding: settings.compactEncoding === 'enabled' || settings.compactEncoding === 'disabled'
        ? settings.compactEncoding : 'default',
      semicolons: grammar(settings.semicolons), parentheses: grammar(settings.parentheses),
    };
  }
  showFile(saved.active ?? main);
}


async function copyComparisonOutput(result: BuildResult) {
  try {
    await navigator.clipboard.writeText(result.log.join('\n'));
    if (comparison.value) copiedComparison.value = `Copied output for ${result.compiler.label}.`;
  } catch {
    if (comparison.value) copiedComparison.value = 'Could not copy. Expand and select the output manually.';
  }
}

async function copyCompilerOutput() {
  const lines = output.value;
  if (!lines.length) return;
  try {
    await navigator.clipboard.writeText(lines.join('\n'));
    if (output.value === lines) outputCopyNotice.value = 'Compiler output copied.';
  } catch {
    if (output.value === lines) outputCopyNotice.value = 'Could not copy. Select and copy the output below.';
  }
}
watch(output, () => { outputCopyNotice.value = ''; }, { flush: 'sync' });

function stop(message: string) {
  run++;
  finishJob?.();
  busy.value = false;
  status.value = message;
}
function buildSnapshot(target: Compiler, entry: string, source: string, includes: WorkspaceFile[], options: ReturnType<typeof buildOptions>) {
  return new Promise<(CompileReply & { error?: string }) | undefined>(resolve => {
    const id = ++sequence;
    const failure = (error: string) => ({ id, ok: false, log: [], diagnostics: [], artifact: null, error });
    let worker: Worker | undefined;
    let timer: number | undefined;
    const finish = (reply?: CompileReply & { error?: string }) => {
      if (finishJob !== finish) return;
      worker?.terminate();
      if (timer !== undefined) window.clearTimeout(timer);
      finishJob = undefined;
      resolve(reply);
    };
    finishJob = finish;
    try {
      worker = new Worker(`${props.base}/playground-runtime/compile-worker.mjs`, { type: 'module' });
      timer = window.setTimeout(() => finish(failure('Compilation timed out.')), deadline);
      worker.onmessage = ({ data }: MessageEvent<CompileReply>) => { if (data.id === id) finish(data); };
      worker.onerror = () => finish(failure('The compiler could not load.'));
      worker.onmessageerror = () => finish(failure('The compiler returned an unreadable response.'));
      worker.postMessage({ id, compiler: target.id, entry, source, includes, options });
    } catch { finish(failure('The compiler could not start in this browser.')); }
  });
}
function toBuildResult(compiler: Compiler, reply: CompileReply & { error?: string }): BuildResult {
  const artifact = reply.ok && reply.artifact instanceof ArrayBuffer && reply.artifact.byteLength ? reply.artifact : null;
  return { compiler, log: reply.log, diagnostics: reply.diagnostics,
    download: artifact ? URL.createObjectURL(new Blob([artifact], { type: 'application/octet-stream' })) : '',
    size: artifact?.byteLength ?? 0, error: reply.error ?? (reply.ok && !artifact ? 'No .amxx was produced.' : '') };
}
function buildSummary(result: BuildResult) {
  if (result.error) return result.error;
  const counts = result.diagnostics.reduce((n, d) => n + (d.severity === 'warning' ? 1 : 0), 0);
  return `${result.size ? `Built .amxx · ${result.size.toLocaleString()} bytes` : 'Build failed'} · ${counts} ${counts === 1 ? 'warning' : 'warnings'}`;
}

async function compile() {
  if (!ready.value || !compiler.value || busy.value || uploadLock.value || includePackageBusy.value || pawnToolBusy.value) return;
  openBottomTab('output');
  if (definePreview.value.error || invalidOverrides.value) {
    status.value = 'Check the values in Compiler settings.';
    return;
  }
  if (!Number.isInteger(tabSize.value) || tabSize.value < 2 || tabSize.value > 16) {
    status.value = 'Tab width must be a whole number from 2 to 16.';
    return;
  }
  if (!Number.isInteger(stackCells.value) || stackCells.value < 256 || stackCells.value > 65536) {
    status.value = 'Stack/heap size must be a whole number from 256 to 65536 cells.';
    return;
  }
  const script = files.value.find(file => file.name === entryFile.value);
  if (!script?.source.trim()) { status.value = 'Enter some Pawn code in the selected .sma entry file first.'; return; }
  if (files.value.reduce((sum, file) => sum + charBytes(file.source), 0) > MAX_WORKSPACE_BYTES) {
    status.value = 'Workspace files must total no more than 8 MiB.';
    return;
  }
  if (files.value.some(file => file.source.includes('\0'))) { status.value = 'Source files must not contain NUL bytes.'; return; }
  clearArtifact();
  output.value = [];
  diagnostics.value = [];
  const target = compiler.value;
  const alternate = compareCompiler.value;
  const { name: entry, source } = script;
  const project = files.value.map(({ name, source }) => ({ name, source }));
  const folders = [...explicitFolders.value];
  const pins = [...includePins.value];
  const primaryOptions = buildOptions(target);
  const alternateOptions = alternate ? buildOptions(alternate) : null;
  status.value = `Compiling with ${target.label}…`;
  busy.value = true;
  const revision = ++run;
  let includes: WorkspaceFile[];
  try { includes = (await filesWithPackages(project, folders, pins)).filter(file => file.name !== entry); }
  catch (error) {
    if (revision === run && !disposed) stop(error instanceof Error ? error.message : 'Could not load include package headers.');
    return;
  }
  if (revision !== run || disposed) return;
  const first = await buildSnapshot(target, entry, source, includes, primaryOptions);
  if (!first || revision !== run || disposed) return;
  primaryResult.value = toBuildResult(target, first);
  output.value = first.log;
  diagnostics.value = first.diagnostics;
  downloadUrl.value = primaryResult.value.download;
  if (alternate && alternateOptions) {
    status.value = `Compiling with ${alternate.label}…`;
    const second = await buildSnapshot(alternate, entry, source, includes, alternateOptions);
    if (!second || revision !== run || disposed) return;
    comparison.value = toBuildResult(alternate, second);
    stop('Comparison complete. Both results use the same source.');
  } else {
    stop(first.error || (downloadUrl.value ? 'Build succeeded. Your .amxx file is ready.' : 'Build failed. See compiler output below.'));
  }
}

onMounted(async () => {
  try { wordWrap.value = localStorage.getItem(wordWrapKey) === 'on'; } catch { /* Default to no wrapping. */ }
  try { pawnToolSettings.value = loadPawnToolSettings(JSON.parse(localStorage.getItem(pawnToolSettingsKey) ?? 'null'), pawnLintRules); }
  catch { /* Use defaults if settings are missing or browser storage is blocked. */ }
  syncRecoveryUrl();
  window.addEventListener('hashchange', syncRecoveryUrl);
  window.addEventListener('storage', handleRecoveryStorage);
  window.addEventListener('pagehide', flushWorkspaceRecovery);
  narrowQuery = window.matchMedia('(max-width: 46rem)');
  updateNarrowWorkspace();
  narrowQuery.addEventListener('change', updateNarrowWorkspace);
  try { applyLayout(readPlaygroundLayout(localStorage.getItem(playgroundLayoutKey))); } catch { /* Storage may be disabled. */ }
  watch([preferredExplorerWidth, preferredExplorerHeight, preferredIncludeLibraryHeight, preferredPanelHeight, splitWidth, explorerVisible, panelVisible], () => {
    try {
      localStorage.setItem(playgroundLayoutKey, JSON.stringify({
        explorerWidth: preferredExplorerWidth.value, explorerHeight: preferredExplorerHeight.value,
        includeLibraryHeight: preferredIncludeLibraryHeight.value,
        outputHeight: preferredPanelHeight.value, splitPercent: splitWidth.value, explorerVisible: explorerVisible.value, outputVisible: panelVisible.value,
      }));
    } catch { /* The active layout still works without storage. */ }
  });
  if (workspaceRoot.value) {
    workspaceResizeObserver = new ResizeObserver(([entry]) => {
      workspaceSize.value = { width: entry.contentRect.width, height: entry.contentRect.height };
    });
    workspaceResizeObserver.observe(workspaceRoot.value);
  }
  document.addEventListener('pointerdown', dismissContextMenu, true);
  document.addEventListener('scroll', dismissContextMenu, true);
  window.addEventListener('resize', closeMenuOnResize);
  if (mainPane.value) {
    panelResizeObserver = new ResizeObserver(([entry]) => { mainHeight.value = entry.contentRect.height; });
    panelResizeObserver.observe(mainPane.value);
  }
  try {
    const registryUrl = new URL(`${props.base}/playground-runtime/registry.mjs`, window.location.origin).href;
    const novaUrl = new URL('./nova-options.mjs', registryUrl).href;
    const definesUrl = new URL('./compiler-defines.mjs', registryUrl).href;
    const [registry, language, novaModule, definesModule] = await Promise.all([
      import(/* @vite-ignore */ registryUrl), codeHighlighting('pawn'),
      import(/* @vite-ignore */ novaUrl), import(/* @vite-ignore */ definesUrl),
    ]);
    if (disposed) return;
    if (!Array.isArray(registry.COMPILERS) || !registry.COMPILERS.length) throw new Error('Empty compiler registry');
    compilers.value = registry.COMPILERS;
    compilerId.value = compilers.value[0].id;
    const reserved = registry.BUILTIN_INCLUDES;
    if (Array.isArray(reserved)) builtInNames.value = new Set(reserved.map(name => String(name).toLowerCase()));
    highlighting = language;
    novaTokenize.value = novaModule.novaOptionTokens;
    defineParser.value = definesModule.parseCompilerDefines;
    try {
      const saved = await decodeWorkspace(window.location.hash);
      if (disposed) return;
      if (saved) {
        restoreWorkspace(saved);
        status.value = 'Shared workspace loaded. Select Compile to build it.';
      } else {
        showFile(main);
        status.value = 'Ready to compile.';
      }
    } catch (error) {
      if (disposed) return;
      showFile(main);
      status.value = error instanceof Error ? error.message : 'Could not open the shared workspace.';
    }
    readRecovery(true);
    ready.value = true;
  } catch {
    if (!disposed) status.value = 'The Playground could not load. Reload the page to try again.';
  }
});
function closeMenuOnResize() { closeContextMenu(); }
onBeforeUnmount(() => {
  pawnToolJob?.abort();
  flushWorkspaceRecovery();
  window.removeEventListener('hashchange', syncRecoveryUrl);
  window.removeEventListener('storage', handleRecoveryStorage);
  window.removeEventListener('pagehide', flushWorkspaceRecovery);
  document.removeEventListener('pointerdown', dismissContextMenu, true);
  document.removeEventListener('scroll', dismissContextMenu, true);
  window.removeEventListener('resize', closeMenuOnResize);
  disposed = true;
  panelResizeObserver?.disconnect();
  workspaceResizeObserver?.disconnect();
  narrowQuery?.removeEventListener('change', updateNarrowWorkspace);
  stop('');
  clearArtifact();
  resetPanes();
});
</script>

<template>
  <div class="pawn-playground not-content ym-hide-content ym-disable-keys ym-disable-clickmap">
    <dialog ref="expandedDialog" class="pg-expanded-dialog" aria-label="Expanded Pawn Playground" @cancel="cancelExpanded">
      <div id="pg-expanded-workspace"></div>
    </dialog>
    <Teleport defer to="#pg-expanded-workspace" :disabled="!expanded">
    <div ref="workspaceRoot" class="pg-workspace" :data-explorer="explorerOpen" :data-expanded="expanded" :data-junction-dragging="junctionPointer !== undefined"
      :style="{ '--pg-explorer-size': currentExplorerSize + 'px' }" :data-dragging="canDrop" @dragenter="enterDropZone" @dragleave="leaveDropZone" @dragover="allowDrop" @drop="dropFiles" @keydown="workspaceNavigationShortcut">
      <div v-if="contextMenu" ref="menuRoot" class="pg-context-menu" role="menu"
        :aria-label="contextMenu.target.kind === 'editor' ? 'Editor actions' : 'Actions for ' + (contextMenu.target.path || 'Pawn project')"
        :style="{ left: contextMenu.left + 'px', top: contextMenu.top + 'px' }" @keydown="keyboardContextMenu" @contextmenu.prevent>
        <button v-for="action in contextActions" :key="action.label" type="button" role="menuitem" tabindex="-1"
          :class="{ 'pg-menu-group': action.group }" :disabled="action.disabled" @click="runContextAction(action)">
          {{ action.label }}<kbd v-if="action.shortcut">{{ action.shortcut }}</kbd>
        </button>
      </div>
      <div v-if="canDrop" class="pg-drop-indicator" aria-hidden="true">Drop project files or folders to open them</div>
      <div class="pg-activity" role="group" aria-label="Workspace activities">
        <button ref="explorerActivityButton" type="button" class="pg-activity-button" :disabled="!ready"
          aria-label="Explorer view" aria-controls="pg-explorer" :aria-pressed="explorerOpen && !searchingWorkspace"
          title="Explorer" @click="toggleExplorerActivity">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M7 3h8l5 5v10H7zM4 6v15h13M15 3v6h5"/></svg>
        </button>
        <button ref="searchActivityButton" type="button" class="pg-activity-button" :disabled="!ready" aria-label="Search view"
          aria-controls="pg-explorer" :aria-pressed="explorerOpen && searchingWorkspace"
          title="Find in Files (Ctrl / ⌘ + Shift + F)" @click="toggleSearchActivity">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 5 5"/></svg>
        </button>
        <button type="button" class="pg-activity-button" :disabled="!ready" aria-label="Go to file"
          title="Go to file (Ctrl / ⌘ + P)" @click="openQuickFiles()">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M6 3h8l5 5v13H6V3Zm8 0v6h5M9 14h7m-3-3 3 3-3 3"/></svg>
        </button>
        <button ref="editorSettingsButton" type="button" class="pg-activity-button pg-activity-settings"
          aria-haspopup="dialog" aria-controls="pg-editor-settings" aria-label="Editor settings"
          title="Editor settings" @click="editorSettings?.showModal()">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="m9.3 3-.8 2.4-2 .9-2.3-.9-1.5 2.6 1.8 1.8-.2 2.2-1.8 1.8L4 16.4l2.5-.5 1.8 1.3.5 2.5h3l.7-2.4 2.1-.9 2.3.9 1.5-2.6-1.7-1.8.1-2.2 1.8-1.8-1.5-2.6-2.5.5-1.8-1.3L12.3 3z" transform="translate(1.3 1)"/>
            <circle cx="12" cy="12" r="3"/>
          </svg>
        </button>
      </div>
      <aside v-show="explorerOpen" id="pg-explorer" ref="explorer" class="pg-explorer" aria-labelledby="pg-explorer-title">
        <section v-if="searchingWorkspace" class="pg-workspace-search" aria-labelledby="pg-explorer-title"
          @keydown.esc.stop.prevent="closeWorkspaceSearch">
          <div class="pg-explorer-header">
            <h2 id="pg-explorer-title">Find in Files</h2>
            <button type="button" class="pg-icon-button" aria-label="Back to Explorer" title="Back to Explorer (Esc)" @click="closeWorkspaceSearch">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="m15 6-6 6 6 6M9 12h12"/></svg>
            </button>
          </div>
          <form class="pg-workspace-search-form" role="search" aria-label="Find text in workspace" @submit.prevent="firstWorkspaceMatch">
            <input ref="workspaceSearchInput" v-model="workspaceQuery" type="search" aria-label="Search text in workspace"
              :maxlength="workspaceSearchQueryLimit" placeholder="Search text…" autocomplete="off" spellcheck="false" @keydown="navigateWorkspaceMatches">
            <button type="button" class="pg-icon-button pg-search-toggle" :aria-pressed="workspaceMatchCase"
              aria-label="Match case" title="Match case" @click="workspaceMatchCase = !workspaceMatchCase">Aa</button>
            <button type="button" class="pg-icon-button pg-search-toggle" :aria-pressed="workspaceWholeWord"
              aria-label="Match whole word" title="Match whole word" @click="workspaceWholeWord = !workspaceWholeWord"><span class="pg-whole-word-icon" aria-hidden="true">ab</span></button>
          </form>
          <div v-if="workspaceSearchFolder" class="pg-workspace-search-scope">
            <code :title="workspaceSearchFolder + '/'">{{ workspaceSearchFolder }}/</code>
            <button type="button" class="pg-action" @click="clearWorkspaceSearchFolder">Search all files</button>
          </div>
          <p class="pg-workspace-search-status" role="status">{{ !workspaceQuery.trim() ? workspaceSearchFolder ? 'Search open and closed files in this folder.' : 'Search open and closed workspace files.' :
            workspaceMatches.truncated ? `Showing first ${workspaceMatches.count} matches` :
            `${workspaceMatches.count} ${workspaceMatches.count === 1 ? 'match' : 'matches'} in ${workspaceMatches.groups.length} ${workspaceMatches.groups.length === 1 ? 'file' : 'files'}` }}</p>
          <ul v-if="workspaceMatches.groups.length" ref="workspaceSearchList" class="pg-workspace-search-list" aria-label="Workspace search results" @keydown="navigateWorkspaceMatches">
            <li v-for="group in workspaceMatches.groups" :key="group.file">
              <p class="pg-workspace-search-file" :title="group.file">{{ group.file }}</p>
              <ul>
                <li v-for="match in group.matches" :key="`${match.line}:${match.column}`">
                  <button type="button" class="pg-workspace-match" :title="`${group.file}:${match.line}:${match.column}`"
                    @click="activateWorkspaceMatch(group.file, match)">
                    <span class="pg-workspace-match-line" aria-hidden="true">{{ match.line }}</span>
                    <span class="pg-sr">{{ group.file }}, line {{ match.line }}, column {{ match.column }}: </span>
                    <span class="pg-workspace-match-snippet"><span>{{ match.before }}</span><mark>{{ match.text }}</mark><span>{{ match.after }}</span></span>
                  </button>
                </li>
              </ul>
            </li>
          </ul>
        </section>
        <div v-show="!searchingWorkspace" class="pg-explorer-docked">
        <div class="pg-explorer-files">
        <div class="pg-explorer-header">
          <div class="pg-explorer-titlebar">
            <h2 id="pg-explorer-title" @contextmenu.prevent="openTreeMenu($event, '', true)">Explorer</h2>
            <div class="pg-row-actions">
              <button type="button" class="pg-icon-button pg-examples-trigger" title="Browse example workspaces"
                aria-haspopup="dialog" aria-controls="pg-examples-dialog" :disabled="!ready || busy || uploadLock" @click="openExamples">Examples</button>
              <button type="button" class="pg-icon-button" aria-label="Copy link" title="Copy a shareable link containing this workspace's source and files" :disabled="!ready || sharing" @click="copyWorkspace">
                <PlaygroundIcon name="link" />
              </button>
            </div>
          </div>
          <div role="group" aria-label="Explorer actions" class="pg-explorer-buttons">
            <button ref="newFileButton" type="button" class="pg-icon-button" :disabled="!ready" aria-label="New file" title="New file" @click="startNaming()"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M5 3h8l5 5v4M5 3v17h6m2-17v6h5m0 4v8m-4-4h8"/></svg></button>
            <button type="button" class="pg-icon-button" :disabled="!ready" aria-label="New folder" title="New folder" @click="startNaming('', selectedFolder, 'folder')"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M3 19V5h7l2 3h9v4M3 19h8m7-6v8m-4-4h8"/></svg></button>
            <button type="button" class="pg-icon-button" :disabled="!ready || uploadLock" aria-label="Open folder…" title="Open a folder from your device (or drop it here)" @click="uploadFolder?.click()"><PlaygroundIcon name="open" /></button>
            <button type="button" class="pg-icon-button" :disabled="!ready || uploadLock" aria-label="Open files…" title="Open individual files from your device" @click="upload?.click()"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M8 3h8l5 5v12H8zM3 6v16h13M15 3v6h6"/></svg></button>
            <button type="button" class="pg-icon-button" :disabled="!ready || uploadLock || !files.length"
              aria-label="Download workspace ZIP" title="Download workspace ZIP" @click="downloadWorkspaceZip">
              <PlaygroundIcon name="download" /><span aria-hidden="true">ZIP</span>
            </button>
            <button type="button" class="pg-icon-button" :disabled="!expandedFolders.length" aria-label="Collapse folders" title="Collapse folders" @click="expandedFolders = []; selectedFolder = ''"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M8 3h13v13M3 8h13v13H3zm3 6h7"/></svg></button>
          </div>
          <input ref="upload" type="file" multiple hidden @change="importFiles">
          <input ref="uploadFolder" type="file" multiple webkitdirectory hidden @change="importFiles">
        </div>
        <div class="pg-project" @contextmenu.self.prevent="openTreeMenu($event, '', true)">
          <span id="pg-explorer-selected" class="pg-sr">Selected for Explorer actions</span>
          <ul ref="fileList" class="pg-tree" aria-label="Workspace files and folders">
            <li v-for="row in explorerRows" :key="row.path" class="pg-tree-row" :data-active="row.folder ? selectedFolder === row.path : active === row.path" :data-selected="selectedVisibleRows.has(row.path)" :style="{ '--pg-depth': row.depth }">
              <button type="button" class="pg-tree-file" :aria-describedby="selectedVisibleRows.has(row.path) ? 'pg-explorer-selected' : undefined" :data-path="row.path" :data-file="row.folder ? undefined : row.path"
                :aria-current="!row.folder && active === row.path ? 'true' : undefined"
                :aria-expanded="row.folder ? expandedFolders.includes(row.path) : undefined"
                :title="row.path" :disabled="!ready"
                @click="activateExplorerRow($event, row.path, row.folder)"
                @keydown="navigateFiles($event, row.path, row.folder)" @contextmenu.prevent="openTreeMenu($event, row.path, row.folder)">
                <span v-if="row.folder" class="pg-tree-chevron" :data-open="expandedFolders.includes(row.path)" aria-hidden="true">›</span>
                <span v-else class="pg-tree-chevron" aria-hidden="true"></span>
                <svg v-if="row.folder" class="pg-tree-folder" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M3 19V5h7l2 3h9v11z"/></svg>
                <span v-else class="pg-file-kind" :data-kind="fileKind(row.path)" aria-hidden="true">{{ fileKind(row.path) === 'inc' ? 'I' : fileKind(row.path) === 'sma' ? 'P' : '·' }}</span>
                <span class="pg-tree-name">{{ baseName(row.path) }}</span>
                <small v-if="row.path === entryFile">Entry</small>
              </button>
              <div v-if="(row.path !== main || entryFile !== main)" class="pg-row-actions">
                <button type="button" class="pg-icon-button" :aria-label="'Actions for ' + row.path" title="More actions" @click="openTreeMenu($event, row.path, row.folder)">⋯</button>
              </div>
            </li>
          </ul>
          <form v-if="naming" class="pg-new-file" @submit.prevent="addNamedFile" @keydown.esc.stop.prevent="cancelNaming">
            <label for="pg-file-name" class="pg-sr">{{ renameFrom ? 'Rename ' + nameKind : 'New ' + nameKind + ' name' }}</label>
            <input id="pg-file-name" ref="nameInput" v-model="fileName" type="text" :placeholder="nameKind === 'folder' ? 'folder/subfolder' : 'include/helper.inc'" maxlength="240" spellcheck="false">
            <button type="submit" :disabled="!fileName.trim()">{{ renameFrom ? 'Rename' : 'Create' }}</button>
            <button type="button" class="pg-icon-button" aria-label="Cancel name" title="Cancel (Esc)" @click="cancelNaming">×</button>
          </form>
          <div v-if="pendingRemoval" class="pg-remove-confirm" role="group" :aria-label="'Remove ' + removalLabel" @keydown.esc.stop.prevent="cancelFileRemoval">
            <p>Remove {{ removalLabel }} (including any contents of selected folders) from the workspace?</p>
            <button type="button" class="pg-remove" @click="removeFiles">Delete</button>
            <button type="button" class="pg-keep-file" @click="cancelFileRemoval">Cancel</button>
          </div>
        </div>
        <small v-if="fileNotice" class="pg-file-notice" role="status">{{ fileNotice }}</small>
        </div>
        <PlaygroundIncludeLibrary v-model:height="preferredIncludeLibraryHeight" :available-height="narrowWorkspace ? currentExplorerSize : workspaceSize.height"
          :base="base" :disabled="!ready || busy || includePackageBusy" :pins="includePins" :notice="packageNotice" @toggle="toggleLibraryPackage" @insert="insertLibraryInclude" />
        </div>
      </aside>
      <div v-if="explorerOpen" class="pg-explorer-splitter" role="separator" aria-label="Resize Explorer"
        :aria-orientation="narrowWorkspace ? 'horizontal' : 'vertical'" aria-controls="pg-explorer" tabindex="0"
        :aria-valuemin="explorerMinimum" :aria-valuemax="explorerMaximum" :aria-valuenow="currentExplorerSize"
        :aria-valuetext="`${currentExplorerSize} pixels`" :title="narrowWorkspace ? 'Drag to resize · Arrow keys · Double-click to reset' : 'Drag past minimum to hide · Arrow keys · Double-click to reset'"
        @pointerdown="beginExplorerResize($event)" @pointermove="resizeExplorer" @pointerup="endExplorerResize"
        @pointercancel="endExplorerResize" @lostpointercapture="endExplorerResize" @keydown="resizeExplorerWithKeys"
        @dblclick="narrowWorkspace ? preferredExplorerHeight = playgroundLayoutDefaults.explorerHeight : preferredExplorerWidth = playgroundLayoutDefaults.explorerWidth"></div>

      <div ref="mainPane" class="pg-main">
        <dialog id="pg-examples-dialog" ref="examplesDialog" class="pg-compiler-settings pg-examples-dialog"
          aria-labelledby="pg-examples-title" @cancel.stop @close="restoreExamplesFocus">
          <div class="pg-settings-header">
            <h2 id="pg-examples-title">Examples</h2>
            <button type="button" @click="examplesDialog?.close()">Close</button>
          </div>
          <div class="pg-settings-body pg-examples">
            <label for="pg-example">Example
              <select id="pg-example" autofocus v-model="selectedExample" :disabled="!ready || busy || uploadLock" @change="examplePending = false">
                <option :value="-1" disabled>Choose an example…</option>
                <option v-for="(sample, index) in examples" :key="sample.title" :value="index">{{ sample.title }}</option>
              </select>
            </label>
            <div v-if="example" class="pg-example-summary">
              <small>{{ example.description }}</small>
              <a :href="`${base}/${example.docs}`">Read the guide</a>
            </div>
            <button v-if="!examplePending" type="button" class="pg-action" :disabled="!example || busy || uploadLock" @click="loadExample()">Load example</button>
            <div v-else class="pg-example-review" role="group" aria-label="Replace workspace">
              <small>This replaces current files and compiler settings.</small>
              <button type="button" :disabled="busy || uploadLock" @click="loadExample(true)">Replace workspace</button>
              <button type="button" @click="examplesDialog?.close()">Keep editing</button>
            </div>
          </div>
        </dialog>
        <dialog id="pg-compiler-settings" ref="compilerSettings" class="pg-compiler-settings pg-movable-settings" aria-labelledby="pg-compiler-settings-title"
          aria-describedby="pg-compiler-settings-description" @cancel.stop @close="resetSettingsPosition($event); restoreCompilerSettingsFocus()">
          <div class="pg-settings-header pg-settings-titlebar" @pointerdown="beginSettingsDrag" @pointermove="moveSettingsDialog"
            @pointerup="endSettingsDrag" @pointercancel="endSettingsDrag" @lostpointercapture="endSettingsDrag">
            <h2 id="pg-compiler-settings-title">Compiler settings</h2>
            <button type="button" class="pg-settings-close" aria-label="Close settings" title="Close (Esc)" autofocus @click="closeCompilerSettings">
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.25" aria-hidden="true"><path d="m3.5 3.5 9 9m0-9-9 9"/></svg>
            </button>
          </div>
          <div class="pg-settings-body">
            <p id="pg-compiler-settings-description">Changes apply to the next build. The command at the bottom reflects the primary compiler.</p>
            <fieldset class="pg-settings-group">
              <legend>Compiler and comparison</legend>
              <div class="pg-settings">
                <label for="pg-settings-compiler">Primary compiler
                  <select id="pg-settings-compiler" v-model="compilerId" :disabled="!ready || busy" aria-describedby="pg-compiler-help">
                    <option v-for="entry in compilers" :key="entry.id" :value="entry.id">{{ entry.label }}</option>
                  </select>
                  <small id="pg-compiler-help">Selects the compiler version and its bundled standard includes. Match the version you use to build locally; project files are shared across compiler versions.</small>
                </label>
                <label for="pg-compare">Compare with
                  <select id="pg-compare" v-model="compareId" :disabled="!ready || busy" aria-describedby="pg-compare-help">
                    <option value="">Off</option>
                    <option v-for="entry in compilers.filter(c => c.id !== compilerId)" :key="entry.id" :value="entry.id">{{ entry.label }}</option>
                  </select>
                  <small id="pg-compare-help">Builds the same project with a second compiler and shows both results. Common flags are shared, but each compiler keeps its own standard includes and only uses the options it supports.</small>
                </label>
              </div>
            </fieldset>

            <fieldset class="pg-settings-group">
              <legend>Build options</legend>
              <div class="pg-settings">
                <label for="pg-debug">Debug and optimization <code>-d</code>
                  <select id="pg-debug" v-model.number="debug" aria-describedby="pg-debug-help">
                    <option :value="0">0 · No checks or debug symbols</option>
                    <option :value="1">1 · Runtime checks</option>
                    <option :value="2">2 · Runtime checks and symbols</option>
                    <option :value="3">3 · Debug, no optimization</option>
                  </select>
                  <small id="pg-debug-help">Level 0 turns off runtime checks and debug symbols. Level 1 enables checks such as array bounds. Level 2 also preserves debug symbols and source positions. Level 3 disables optimization for debugging.</small>
                </label>
                <label for="pg-verbosity">Output verbosity <code>-v</code>
                  <select id="pg-verbosity" v-model.number="verbosity" aria-describedby="pg-verbosity-help">
                    <option :value="0">0 · Quiet</option><option :value="1">1 · Normal</option><option :value="2">2 · Verbose</option>
                  </select>
                  <small id="pg-verbosity-help">Changes the amount of information printed by the compiler, not the plugin's behavior. Use Normal for everyday builds and Verbose when investigating a build.</small>
                </label>
                <label for="pg-tab">Tab width <code>-t</code>
                  <input id="pg-tab" v-model.number="tabSize" type="number" min="2" max="16" step="1" aria-describedby="pg-tab-help">
                  <small id="pg-tab-help">Sets how many columns a tab spans in the editor and compiler indentation checks. This does not rewrite existing tabs or change plugin behavior.</small>
                </label>
                <label for="pg-stack">Stack / heap size <code>-S</code>
                  <input id="pg-stack" v-model.number="stackCells" type="number" min="256" max="65536" step="1" aria-describedby="pg-stack-help">
                  <small id="pg-stack-help">Reserves shared runtime space in Pawn cells for the stack and heap. A cell is 4 bytes in AMXX; the 4096-cell default is 16 KiB. Large local arrays and deep calls can need more space.</small>
                </label>
              </div>
            </fieldset>

            <fieldset class="pg-settings-group">
              <legend>Warnings and constants</legend>
              <div class="pg-settings">
                <div v-if="supportsWarningsAsErrors" class="pg-setting-with-help">
                  <label class="pg-check"><input v-model="warningsAsErrors" type="checkbox" aria-describedby="pg-warnings-as-errors-help"> Treat warnings as errors <code>-E</code></label>
                  <small id="pg-warnings-as-errors-help">Any compiler warning that remains enabled fails the build instead of producing a downloadable plugin.</small>
                </div>
                <small v-else>This compiler does not support <code>-E</code> (treat warnings as errors).</small>
                <label v-if="supportsWarningOverrides" for="pg-warning">Warning overrides <code>-w</code>
                  <input id="pg-warning" v-model="warningOverrides" type="text" spellcheck="false" maxlength="160" placeholder="203-,204+" aria-describedby="pg-warning-help" :aria-invalid="invalidOverrides">
                  <small id="pg-warning-help">{{ invalidOverrides ? 'Use distinct warning numbers with + or -, separated by commas.' : 'Use a comma-separated list of warning numbers. A minus disables the warning and a plus enables it: 203-,204+. This does not suppress errors.' }}</small>
                </label>
                <small v-else>This compiler does not support individual warning overrides through <code>-w</code>.</small>
              </div>
              <p v-if="compiler?.warningPragmas" class="pg-pragma-note">This compiler also supports <code>#pragma warning</code> in Pawn source.</p>
              <label class="pg-defines" for="pg-defines">Build-time constants
                <textarea id="pg-defines" v-model="defines" rows="2" maxlength="2048" placeholder="LIMIT=32" spellcheck="false" aria-describedby="pg-defines-help" :aria-invalid="Boolean(definePreview.error)"></textarea>
                <small id="pg-defines-help">{{ definePreview.error || 'Pass one NAME=decimal value per line to set constants without editing the source. Use #if !defined NAME before a source fallback; this does not replace an unconditional #define.' }}</small>
              </label>
            </fieldset>

            <fieldset v-if="usingNova || compareId === 'nova'" class="pg-settings-group pg-nova-options">
              <legend>Nova-only options</legend>
              <div class="pg-settings">
                <div class="pg-setting-with-help">
                  <label class="pg-check"><input v-model="nova.traceIncludes" type="checkbox" aria-describedby="pg-trace-includes-help"> Trace include files</label>
                  <small id="pg-trace-includes-help">Lists files included during preprocessing. Use it to see which include was resolved and follow nested includes.</small>
                </div>
                <div class="pg-setting-with-help">
                  <label class="pg-check"><input v-model="nova.estimateStack" type="checkbox" aria-describedby="pg-estimate-stack-help"> Estimate stack usage</label>
                  <small id="pg-estimate-stack-help">Reports the compiler's stack estimate. It is not a measurement of runtime memory usage. Use verbose output or debug level 2 or 3 to show it.</small>
                </div>
                <label for="pg-compact">Compact bytecode
                  <select id="pg-compact" v-model="nova.compactEncoding" aria-describedby="pg-compact-help"><option value="default">Compiler default</option><option value="enabled">Enabled</option><option value="disabled">Disabled</option></select>
                  <small id="pg-compact-help">Packs the emitted AMX bytecode cells more tightly without changing the instructions they represent. Leave this at the compiler default unless testing a different encoding.</small>
                </label>
                <label for="pg-semicolons">Semicolons
                  <select id="pg-semicolons" v-model="nova.semicolons" aria-describedby="pg-semicolons-help"><option value="default">Compiler default</option><option value="required">Required</option><option value="optional">Optional</option></select>
                  <small id="pg-semicolons-help">Controls whether source statements must end with a semicolon. Requiring them can catch omitted separators; optional permits Pawn's newline-terminated style where valid.</small>
                </label>
                <label for="pg-parentheses">Function call parentheses
                  <select id="pg-parentheses" v-model="nova.parentheses" aria-describedby="pg-parentheses-help"><option value="default">Compiler default</option><option value="required">Required</option><option value="optional">Optional</option></select>
                  <small id="pg-parentheses-help">Controls whether calls must use parentheses. Optional accepts Pawn's shorthand in contexts where the grammar permits it; it does not change call behavior.</small>
                </label>
              </div>
            </fieldset>

            <PlaygroundCommand :tokens="commandTokens" />
          </div>
        </dialog>
        <dialog id="pg-editor-settings" ref="editorSettings" class="pg-compiler-settings pg-movable-settings pg-editor-settings-dialog"
          aria-labelledby="pg-editor-settings-title" @cancel.stop @close="resetSettingsPosition($event); recoveryConfirm = false; editorSettingsButton?.focus({ preventScroll: true })">
          <div class="pg-settings-header pg-settings-titlebar" @pointerdown="beginSettingsDrag" @pointermove="moveSettingsDialog"
            @pointerup="endSettingsDrag" @pointercancel="endSettingsDrag" @lostpointercapture="endSettingsDrag">
            <h2 id="pg-editor-settings-title">Editor settings</h2>
            <button type="button" class="pg-settings-close" aria-label="Close settings" title="Close (Esc)" autofocus @click="editorSettings?.close()">
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.25" aria-hidden="true"><path d="m3.5 3.5 9 9m0-9-9 9"/></svg>
            </button>
          </div>
          <div class="pg-settings-body">
            <label class="pg-check"><input v-model="showWhitespace" type="checkbox" aria-describedby="pg-whitespace-help"> Show whitespace</label>
            <p id="pg-whitespace-help">Draw visible markers for spaces and tabs without changing the source.</p>
            <label class="pg-check"><input v-model="wordWrap" type="checkbox" aria-describedby="pg-word-wrap-help"> Word wrap</label>
            <p id="pg-word-wrap-help">Fit long lines to the editor width (Alt / ⌥ + Z) without adding line breaks to your file.</p>
            <label class="pg-check"><input v-model="useTabs" type="checkbox" aria-describedby="pg-editor-tabs-help"> Insert tabs instead of spaces</label>
            <p id="pg-editor-tabs-help">Use tab characters for new indents. This does not rewrite existing indentation.</p>
            <label class="pg-check"><input v-model="tabFocus" type="checkbox" aria-describedby="pg-editor-focus-help"> Tab moves focus</label>
            <p id="pg-editor-focus-help">Use Tab to leave the editor instead of indenting. You can also press Esc then Tab to leave it once.</p>
            <p class="pg-editor-shortcut">Ctrl / ⌘ + Enter compiles.</p>
            <button type="button" class="pg-action" @click="resetLayout">Reset panel layout</button>
            <fieldset class="pg-recovery">
              <legend>Workspace recovery</legend>
              <label class="pg-check"><input type="checkbox" :checked="recovery.state === 'on'"
                :disabled="!ready || recovery.state === 'unavailable' || recovery.state === 'invalid'"
                aria-describedby="pg-recovery-help" @change="setWorkspaceRecovery"> Keep a recovery copy on this browser</label>
              <p id="pg-recovery-help">Off by default. When on, changes are saved in this browser profile only,
                up to 512 KiB of source. Turning recovery off deletes the saved copy. Avoid saving secrets on a shared device.</p>
              <p v-if="recoveryOnSharedUrl">Recovery is paused for shared links. Open Playground without the workspace link to recover a local copy.</p>
              <p v-if="recovery.state === 'unavailable'">Browser storage is not available.</p>
              <template v-if="recovery.draft">
                <p><strong>Saved {{ recoveryTimestamp }}</strong> · {{ recoverySummary }}</p>
                <p v-if="recoveryPending">Your current workspace remains open until you choose to restore the saved copy.</p>
                <div class="pg-recovery-actions">
                  <button type="button" :disabled="recoveryOnSharedUrl || busy || uploadLock" @click="recoveryConfirm = true">Restore saved workspace</button>
                  <button type="button" @click="discardWorkspaceRecovery">Discard saved copy</button>
                </div>
                <div v-if="recoveryConfirm" class="pg-recovery-confirm" role="group" aria-label="Confirm restoring workspace">
                  <p>Restoring replaces the files and compiler settings currently open in this tab.</p>
                  <div class="pg-recovery-actions">
                    <button type="button" :disabled="recoveryOnSharedUrl || busy || uploadLock" @click="restoreWorkspaceRecovery">Replace with saved copy</button>
                    <button type="button" @click="recoveryConfirm = false">Keep editing</button>
                  </div>
                </div>
              </template>
              <template v-if="recovery.state === 'invalid'">
                <p>The local recovery copy is invalid or too large to open.</p>
                <button type="button" @click="discardWorkspaceRecovery">Clear invalid copy</button>
              </template>
              <p v-if="recoveryNotice" role="status">{{ recoveryNotice }}</p>
            </fieldset>
          </div>
        </dialog>
        <dialog id="pg-pawn-tool-settings" ref="pawnToolDialog" class="pg-compiler-settings pg-movable-settings"
          aria-labelledby="pg-pawn-tool-title" @cancel.stop @close="resetSettingsPosition($event); restorePawnToolSettingsFocus()">
          <div class="pg-settings-header pg-settings-titlebar" @pointerdown="beginSettingsDrag" @pointermove="moveSettingsDialog"
            @pointerup="endSettingsDrag" @pointercancel="endSettingsDrag" @lostpointercapture="endSettingsDrag">
            <h2 id="pg-pawn-tool-title">{{ pawnToolSettingsTitle }}</h2>
            <button type="button" class="pg-settings-close" aria-label="Close settings" title="Close (Esc)" autofocus @click="pawnToolDialog?.close()">
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.25" aria-hidden="true"><path d="m3.5 3.5 9 9m0-9-9 9"/></svg>
            </button>
          </div>
          <div class="pg-settings-body pg-pawn-tool-settings">
            <template v-if="pawnToolSection === 'format'">
              <div v-if="exampleToolShowcase === 'strict-format'" class="pg-format-preset-demo">
                <strong>This example runs Strict AMXX without changing your preset.</strong>
                <button type="button" class="pg-action" @click="saveStrictDemoPreset">Set Strict AMXX as my preset</button>
              </div>
              <p v-if="exampleToolShowcase === 'strict-format' || pawnToolSettings.style === 'strict'" id="pg-strict-preset-help">
                Strict AMXX uses four spaces per level, opening braces on separate lines, consistent spacing and explicit semicolons where safe.
                It preserves uncertain macro and include-dependent code.
              </p>
              <label>Formatting preset
                <select id="pg-format-preset" v-model="pawnToolSettings.style" aria-describedby="pg-format-preset-help"><option value="default">Default (spaces)</option><option value="stock-tabs">AMX Mod X stock style (tabs)</option><option value="strict">Strict AMXX (spaces, semicolons)</option></select>
              </label>
              <p id="pg-format-preset-help">Your preset is saved in this browser and used for other files. Default fixes safe indentation and spacing. Stock style uses tabs and keeps existing punctuation.</p>
              <label>Indent characters
                <select v-model="pawnToolSettings.indent" :disabled="pawnToolSettings.style === 'strict'"><option value="">From preset</option><option value="spaces">Spaces</option><option value="tabs">Tabs</option></select>
              </label>
              <label>Indent width
                <select v-model="pawnToolSettings.width" :disabled="pawnToolSettings.style === 'strict'"><option value="">From preset</option><option v-for="width in 16" :key="width" :value="String(width)">{{ width }}</option></select>
              </label>
              <label>Space before an inline opening brace
                <select v-model="pawnToolSettings.braces" :disabled="pawnToolSettings.style === 'strict'"><option value="preserve">Preserve</option><option value="space">Insert one space</option></select>
              </label>
              <p>Format document changes only the active file. Formatting never runs automatically.</p>
            </template>
            <template v-else>
              <label class="pg-live-lint-option"><input type="checkbox" v-model="pawnToolSettings.liveLint" aria-describedby="pg-live-lint-help" /> Lint while typing</label>
              <p id="pg-live-lint-help">Checks every enabled rule in the active Pawn file (up to 64 KiB) after a short pause. Strict defaults enable all rules. Use Lint to check the selected scope on demand.</p>
              <label>Lint scope
                <select v-model="pawnToolSettings.scope" aria-describedby="pg-lint-scope-help"><option value="file">Active file</option><option value="workspace">All Pawn workspace files</option></select>
              </label>
              <p id="pg-lint-scope-help">Controls what the Lint button checks. Active file checks just the editor tab; workspace checks all Pawn sources and includes, including closed files.</p>
              <p id="pg-lint-severity-help">Off skips a rule. Info, Warning and Error change how findings are shown in the editor and Lint panel. Even Error does not stop Compile.</p>
              <fieldset v-for="group in pawnLintRuleGroups" :key="group.title" class="pg-pawn-lint-rules">
                <legend>{{ group.title }}</legend>
                <div v-for="rule in group.rules" :key="rule.id" class="pg-pawn-lint-rule">
                  <label>
                    {{ rule.title }} <code>{{ rule.id }}</code>
                    <select v-model="pawnToolSettings.rules[rule.id]" :aria-describedby="'pg-lint-rule-help-' + rule.id">
                      <option value="off">Off</option><option value="info">Info</option><option value="warning">Warning</option><option value="error">Error</option>
                    </select>
                  </label>
                  <small :id="'pg-lint-rule-help-' + rule.id">{{ pawnLintRuleHelp[rule.id] }}</small>
                  <template v-if="rule.id === 'flow.cyclomatic-complexity'">
                    <label>Maximum complexity
                      <input v-model.number="pawnToolSettings.complexityMax" type="number" min="0" max="2147483647" step="1"
                        :disabled="pawnToolSettings.rules[rule.id] === 'off'" aria-describedby="pg-complexity-max-help" />
                    </label>
                    <small id="pg-complexity-max-help">A function is reported only if its score exceeds this limit. The default is 20. An empty or invalid value uses the default.</small>
                    <label>Switch scoring
                      <select v-model="pawnToolSettings.complexityVariant" :disabled="pawnToolSettings.rules[rule.id] === 'off'" aria-describedby="pg-complexity-switch-help">
                        <option value="classic">Classic: count each case arm</option><option value="modified">Modified: count each switch once</option>
                      </select>
                    </label>
                    <small id="pg-complexity-switch-help">Classic counts each non-default case arm once, including grouped labels. Modified adds one per switch.</small>
                  </template>
                </div>
              </fieldset>
              <p>The browser checks SDK rules in the build entry against the bundled AMX Mod X 1.10.0.5490 headers when it can verify <code>&lt;amxmodx&gt;</code> and its include chain. It does not guess across unresolved includes, macros, or indirect handle uses. Lint never changes code. Invalid lint suppressions always produce warnings.</p>
            </template>
            <button type="button" class="pg-action" @click="resetPawnToolSection">Reset {{ pawnToolSettingsTitle.toLowerCase() }}</button>
          </div>
        </dialog>
        <section class="pg-edit" aria-label="Source editor">
          <div class="pg-editor-header">
            <div ref="tabBar" class="pg-file-tabs" role="tablist" aria-label="Open files">
              <div v-for="name in openTabs" :key="name" role="presentation" class="pg-tab" :data-active="active === name" @contextmenu="openTabMenu($event, name)">
                <button :id="'pg-tab-' + name" type="button" role="tab" aria-controls="pg-editor-panel" :aria-selected="active === name" :title="name" :tabindex="active === name ? 0 : -1" :disabled="!ready" @click="showFile(name)" @keydown="navigateTabs($event, name)">
                  <span class="pg-file-kind" :data-kind="fileKind(name)" aria-hidden="true">{{ fileKind(name) === 'inc' ? 'I' : fileKind(name) === 'sma' ? 'P' : '·' }}</span>{{ baseName(name) }}
                </button>
                <button v-if="name !== main" class="pg-close-tab" type="button" tabindex="-1" :aria-label="'Close ' + name" :title="'Close ' + name" @click="closeTab(name, true)">×</button>
              </div>
            </div>
            <div class="pg-editor-actions" role="group" aria-label="Editor actions">
              <div class="pg-tool-split pg-tool-split-compact" role="group" aria-label="Format actions">
                <button type="button" class="pg-chrome-button pg-tool-run" aria-label="Format" title="Format document (Alt / ⌥ + Shift + F)"
                  :disabled="!canFormatPawn" @click="formatDocument"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M4 5h16M8 10h12M8 14h12M4 19h16"/></svg><span>Format</span></button>
                <button type="button" class="pg-tool-options" ref="formatSettingsButton" aria-label="Format settings" title="Format settings"
                  aria-haspopup="dialog" aria-controls="pg-pawn-tool-settings" @click="openPawnToolSettings('format')"><PlaygroundIcon name="settings" /></button>
              </div>
              <button v-if="!narrowWorkspace" type="button" class="pg-chrome-button"
                :disabled="!ready || files.length < 2" :aria-pressed="splitOpen"
                :aria-label="splitOpen ? 'Join editors' : 'Split editor'" :title="splitOpen ? 'Join editors' : 'Split editor'"
                @click="toggleSplit"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="4" y="5" width="16" height="14" rx="1"/><path d="M12 5v14"/></svg></button>
              <button type="button" class="pg-chrome-button" :disabled="!ready" aria-label="Command Palette"
                title="Command Palette (Ctrl / ⌘ + Shift + P or F1)" @click="openCommandPalette">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="m7 7 5 5-5 5m7 0h4"/><rect x="3" y="4" width="18" height="16" rx="2"/></svg>
              </button>
              <button ref="expandButton" type="button" class="pg-chrome-button" :aria-label="expanded ? 'Exit fullscreen' : 'Fullscreen'" @click="setExpanded(!expanded)" :title="expanded ? 'Exit fullscreen (Esc)' : 'Open Playground fullscreen'">
                <svg v-if="expanded" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 10h6V4m10 6h-6V4M4 14h6v6m10-6h-6v6"/></svg>
                <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"/></svg>
              </button>
            </div>
          </div>
          <form v-if="findFiles" class="pg-quick-file" role="search" :aria-label="quickCommands ? 'Command Palette' : 'Go to file'" @submit.prevent="submitQuickItem" @focusout="dismissQuickFiles">
            <input ref="fileSearch" v-model="fileQuery" role="combobox" :aria-label="quickCommands ? 'Search Playground commands' : 'Search workspace files'" aria-controls="pg-quick-results" aria-expanded="true" :aria-activedescendant="quickItems[quickIndex] ? 'pg-quick-' + quickIndex : undefined" aria-describedby="pg-quick-help" :placeholder="quickCommands ? 'Type a command…' : 'Go to file… (name:line:column)'" @input="quickIndex = 0" @keydown="navigateQuickFiles">
            <ul id="pg-quick-results" role="listbox" :aria-label="quickCommands ? 'Matching commands' : 'Matching workspace files'">
              <li v-for="(item, index) in quickItems" :id="'pg-quick-' + index" :key="item.key" role="option" :aria-selected="quickIndex === index" @pointerdown.prevent @click="applyQuickItem(item)"><strong>{{ item.name }}</strong><small v-if="item.detail">{{ item.detail }}</small></li>
            </ul>
            <small v-if="!quickItems.length" role="status">{{ quickCommands ? 'No matching commands.' : 'No matching files.' }}</small>
            <small id="pg-quick-help">↑ ↓ Select · Enter {{ quickCommands ? 'Run' : 'Open' }} · Esc Close <span v-if="!quickCommands">· <code>name:line:column</code> · <code>&gt;</code> Commands <template v-if="!narrowWorkspace">· Ctrl / ⌘ + Enter Open to the Side</template></span></small>
          </form>
          <div class="pg-share-feedback" v-show="shareNotice || fallbackLink">
            <small role="status">{{ shareNotice }}</small>
            <input v-if="fallbackLink" v-model="fallbackLink" type="url" aria-label="Workspace link" readonly @focus="($event.target as HTMLInputElement).select()">
          </div>
          <div v-if="exampleToolShowcase" class="pg-pawn-tool-notice">
            <span>{{ exampleToolShowcase === 'strict-format' ? 'Demo: Format uses the Strict AMXX preset.' : 'Demo: Lint runs all available rules across this workspace.' }}</span>
            <button v-if="exampleToolShowcase === 'strict-format'" type="button" class="pg-action" aria-haspopup="dialog"
              aria-controls="pg-pawn-tool-settings" @click="openPawnToolSettings('format')">View preset settings</button>
            <button type="button" class="pg-action" @click="exampleToolShowcase = undefined; clearPawnTools()">Use my settings</button>
          </div>
          <nav v-if="fileBreadcrumbs.length" class="pg-breadcrumbs" aria-label="Active file path">
            <ol>
              <li v-for="(crumb, index) in fileBreadcrumbs" :key="crumb.path">
                <span v-if="index" aria-hidden="true">›</span>
                <button type="button" :title="crumb.path" :aria-label="'Reveal ' + crumb.path + ' in Explorer'"
                  :aria-current="crumb.folder ? undefined : 'location'" @click="revealInExplorer(crumb.path, crumb.folder)">{{ crumb.label }}</button>
              </li>
            </ol>
          </nav>
          <div id="pg-editor-panel" ref="editorGroup" class="pg-editor-group" role="tabpanel"
            :aria-labelledby="'pg-tab-' + active" :style="{ '--pg-split-share': splitWidth + '%' }">
            <section id="pg-editor-first-pane" class="pg-editor-pane" :data-active="panePaths[0] === active">
              <small v-if="splitOpen" class="pg-split-label" :title="panePaths[0]">{{ panePaths[0] }}</small>
              <div ref="host" class="pg-editor"></div>
            </section>
            <div v-if="splitOpen" class="pg-split-handle" role="separator" aria-label="Resize split editors"
              aria-orientation="vertical" aria-controls="pg-editor-first-pane" :aria-valuemin="playgroundSplitLimits.min" :aria-valuemax="playgroundSplitLimits.max"
              :aria-valuenow="splitWidth" :aria-valuetext="`First editor: ${splitWidth}%`" tabindex="0"
              title="Drag to resize · Arrow keys · Double-click to reset"
              @pointerdown="beginSplitResize" @pointermove="moveSplitResize"
              @pointerup="endSplitResize" @pointercancel="endSplitResize" @lostpointercapture="endSplitResize"
              @keydown="resizeSplitWithKeys" @dblclick="setSplitWidth(playgroundLayoutDefaults.splitPercent)"></div>
            <section v-if="splitOpen" class="pg-editor-pane" :data-active="panePaths[1] === active">
              <small class="pg-split-label" :title="panePaths[1]">{{ panePaths[1] }}</small>
              <div ref="splitHost" class="pg-editor"></div>
            </section>
          </div>
          <div class="pg-editor-status">
            <div v-if="recoveryPending && !recoveryOnSharedUrl" class="pg-editor-preferences" role="group" aria-label="Editor preferences">
                <button type="button" class="pg-action"
                  aria-haspopup="dialog" aria-controls="pg-editor-settings" @click="editorSettings?.showModal()">Workspace recovery</button>
            </div>
            <div class="pg-tool-feedback">
              <span role="status" :title="pawnToolNotice">{{ pawnToolNotice }}</span>
              <button v-if="pawnToolBusy" type="button" class="pg-feedback-cancel" title="Cancel Pawn tools"
                aria-label="Cancel Pawn tools" @click="clearPawnTools('Pawn tools canceled.')">×</button>
            </div>
            <span v-if="menuNotice" class="pg-menu-notice" role="status">{{ menuNotice }}</span>
            <button type="button" :disabled="!ready" title="Go to line (Ctrl + G)" @click="openQuickFiles(':')">Ln {{ cursor.line }}, Col {{ cursor.column }}</button>
            <button type="button" :aria-pressed="useTabs" title="Toggle spaces or tabs" @click="useTabs = !useTabs">{{ useTabs ? 'Tabs' : 'Spaces' }}: {{ tabSize }}</button>
            <span>UTF-8</span>
            <span v-if="tabFocus">Tab moves focus</span>
            <span title="Place the caret on an include line and press F12, or Ctrl/⌘+click its filename.">Includes: Ctrl/⌘+click or F12</span>
            <span v-if="navigableIssues.length" title="Navigate findings from the selected bottom-panel tab.">Problems: F8 / Shift+F8</span>
          </div>
        </section>

        <div v-if="!panelVisible" class="pg-panel-restore">
          <button ref="showPanelButton" type="button" class="pg-panel-toggle" :aria-expanded="panelVisible" aria-controls="pg-console"
            title="Show bottom panel" @click="togglePanelFromControl"><PlaygroundIcon name="terminal" />Show panel</button>
        </div>
        <div v-if="panelVisible" class="pg-panel-splitter" role="separator" aria-label="Resize bottom panel"
          aria-orientation="horizontal" aria-controls="pg-console" tabindex="0"
          :aria-valuemin="panelMinimum" :aria-valuemax="panelMaximum" :aria-valuenow="panelHeight"
          :aria-valuetext="`${panelHeight} pixels`" title="Drag to resize · Up/Down keys"
          @pointerdown="beginPanelResize($event)" @pointermove="resizePanel" @pointerup="endPanelResize"
          @pointercancel="endPanelResize" @lostpointercapture="endPanelResize" @keydown="resizePanelWithKeys"
          @dblclick="preferredPanelHeight = playgroundLayoutDefaults.outputHeight">
          <div v-if="explorerOpen && !narrowWorkspace" class="pg-resize-junction" aria-hidden="true"
            title="Resize Explorer and bottom panel together"
            @pointerdown.stop="beginJunctionResize" @pointermove.stop="resizeJunction"
            @pointerup.stop="endJunctionResize" @pointercancel.stop="endJunctionResize"
            @lostpointercapture.stop="endJunctionResize" @dblclick.stop></div>
        </div>
        <section v-show="panelVisible" id="pg-console" ref="panel" class="pg-console" aria-label="Build and analysis"
          :style="{ blockSize: `${panelHeight}px` }">
          <div class="pg-console-header">
            <div class="pg-console-nav">
              <div ref="consoleTabs" class="pg-console-tabs" role="tablist" aria-label="Bottom panel views" @keydown="navigateBottomTabs">
                <button v-for="tab in bottomTabs" :id="'pg-console-tab-' + tab" :key="tab" type="button" role="tab"
                  :aria-selected="bottomTab === tab" :tabindex="bottomTab === tab ? 0 : -1"
                  :aria-controls="'pg-console-view-' + tab" @click="bottomTab = tab">
                  {{ tab === 'output' ? 'Compiler output' : 'Pawn lint' }}
                  <span v-if="tab === 'lint' && pawnLintFindings.length" class="pg-lint-count">{{ pawnLintFindings.length }}</span>
                </button>
              </div>
              <div class="pg-tool-split pg-tool-split-compact" role="group" aria-label="Lint actions">
                <button type="button" class="pg-chrome-button pg-tool-run" aria-label="Lint" title="Run Pawn lint"
                  :disabled="!canUsePawnTools" @click="lintWorkspace"><PlaygroundIcon name="lint" /><span>Lint</span></button>
                <button type="button" class="pg-tool-options" aria-label="Lint settings" title="Lint settings"
                  aria-haspopup="dialog" aria-controls="pg-pawn-tool-settings" @click="openPawnToolSettings('lint')"><PlaygroundIcon name="settings" /></button>
              </div>
            </div>
            <div class="pg-controls">
              <label class="pg-compiler" for="pg-compiler"><span class="pg-sr">Compiler</span>
                <select id="pg-compiler" v-model="compilerId" :disabled="!ready || busy">
                  <option v-if="!compilers.length" value="" disabled>Loading compilers…</option>
                  <option v-for="entry in compilers" :key="entry.id" :value="entry.id">{{ entry.label }}</option>
                </select>
              </label>
              <div class="pg-tool-split pg-tool-split-primary" role="group" aria-label="Compile actions">
                <button type="button" class="pg-primary pg-action pg-build-action"
                  :title="busy ? undefined : 'Compile (Ctrl/⌘ + Enter in editor)'" :aria-busy="busy"
                  :aria-label="busy ? (compareId ? 'Comparing builds…' : 'Compiling…') : undefined"
                  :disabled="!ready || busy || Boolean(pawnToolBusy)" @click="compile">
                  <span class="pg-build-label"><PlaygroundIcon name="play" />{{ compareId ? 'Compare builds' : 'Compile' }}</span>
                  <span v-if="busy" class="pg-build-spinner" aria-hidden="true"></span>
                </button>
                <button type="button" class="pg-tool-options" aria-label="Compiler settings" title="Compiler settings"
                  aria-haspopup="dialog" aria-controls="pg-compiler-settings" :disabled="!ready || busy"
                  @click="openCompilerSettings"><PlaygroundIcon name="settings" /></button>
              </div>
              <a v-if="downloadUrl && !compareId" :href="downloadUrl" download="plugin.amxx" class="pg-download pg-action ym-disable-tracklink"><PlaygroundIcon name="download" />Download .amxx</a>
              <button type="button" class="pg-chrome-button pg-panel-hide" aria-label="Hide panel" :aria-expanded="panelVisible" aria-controls="pg-console"
                title="Hide bottom panel" @click="togglePanelFromControl">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="m6 8 6 6 6-6M5 19h14"/></svg>
              </button>
            </div>
          </div>
          <div v-show="bottomTab === 'lint'" id="pg-console-view-lint" role="tabpanel"
            aria-labelledby="pg-console-tab-lint" class="pg-console-view" tabindex="0">
            <p class="pg-lint-reference">
              <a :href="pawnLintDocsHref(base)" target="_blank" rel="noopener noreferrer">Pawn lint rules</a>
              <span aria-hidden="true"> · </span>
              <a :href="pawnLintDocsHref(base, 'suppressions')" target="_blank" rel="noopener noreferrer">Suppression examples</a>
              <small>Hover a suppression comment or press F12 on its line for help.</small>
            </p>
            <div v-if="pawnLintFindings.length" class="pg-pawn-lint">
              <div class="pg-lint-filter">
                <label for="pg-lint-filter" class="pg-sr">Filter lint findings</label>
                <input id="pg-lint-filter" ref="pawnLintFilterInput" v-model="pawnLintFilter" maxlength="128"
                  type="search" placeholder="Filter by file, severity, rule, or message" aria-controls="pg-lint-findings"
                  spellcheck="false" autocomplete="off" class="ym-disable-keys">
                <button v-if="pawnLintFilter" type="button" class="pg-action" @click="clearPawnLintFilter">Clear filter</button>
                <button type="button" class="pg-action" :disabled="!shownPawnLintFindings.length"
                  title="Copy only the lint findings shown here" @click="copyPawnLintFindings"><PlaygroundIcon name="copy" />Copy findings</button>
                <small v-if="pawnLintFilter.trim()" role="status">{{ shownPawnLintFindings.length }} of {{ pawnLintFindings.length }} shown</small>
                <small v-if="pawnLintCopyNotice" role="status">{{ pawnLintCopyNotice }}</small>
              </div>
              <p v-if="!shownPawnLintFindings.length" class="pg-status">No lint findings match this filter.</p>
              <ul v-show="shownPawnLintFindings.length" id="pg-lint-findings" aria-label="Pawn lint findings">
                <li v-for="finding in shownPawnLintFindings" :key="finding.path + ':' + finding.start.offset + ':' + finding.rule + ':' + finding.message">
                  <button type="button" @click="jumpToPawnLint(finding)">
                    <code>{{ finding.path }}:{{ finding.start.line }}:{{ finding.start.column }}</code>
                    <span :data-severity="finding.severity">{{ finding.severity }} · {{ finding.rule }}</span>
                    <span>{{ finding.message }}</span>
                  </button>
                  <a class="pg-lint-rule-link" :href="pawnLintDocsHref(base, finding.rule)" target="_blank" rel="noopener noreferrer"
                    :aria-label="`Documentation for ${finding.rule} (opens in a new tab)`" :title="`About ${finding.rule}`">
                    <PlaygroundIcon name="link" />
                  </a>
                </li>
              </ul>
            </div>
            <p v-else class="pg-status">{{ pawnToolBusy === 'lint' ? 'Checking Pawn source…'
              : pawnToolNotice.startsWith('Lint found no issues') ? 'No lint findings with the current rules.'
              : pawnToolSettings.liveLint ? 'Live lint checks enabled rules in the active Pawn file. Run Lint to check the selected scope on demand.'
              : 'Run Lint to check the active Pawn file or the whole workspace.' }}</p>
          </div>
          <div v-show="bottomTab === 'output'" id="pg-console-view-output" role="tabpanel"
            aria-labelledby="pg-console-tab-output" class="pg-console-view" tabindex="0">
            <p class="pg-status" role="status">{{ status }}</p>
            <div v-if="comparison && primaryResult" class="pg-comparison" aria-label="Build comparison">
              <section v-for="result in [primaryResult, comparison]" :key="result.compiler.id" class="pg-comparison-card">
                <h3>{{ result.compiler.label }}</h3>
                <p :data-ok="Boolean(result.download)">{{ buildSummary(result) }}</p>
                <a v-if="result.download" :href="result.download" :download="`plugin-${result.compiler.id}.amxx`" class="ym-disable-tracklink">Download {{ result.compiler.version }} .amxx</a>
                <details v-if="result.log.length" open>
                  <summary>Full compiler output</summary>
                  <button class="pg-action" type="button" @click="copyComparisonOutput(result)"><PlaygroundIcon name="copy" />Copy output</button>
                  <PlaygroundCompilerLog :lines="result.log" :diagnostics="result.diagnostics" :source-target="diagnosticTarget"
                    :label="`${result.compiler.label} compiler output`" @jump="item => jumpTo(item, result.diagnostics)" />
                </details>
              </section>
            </div>
            <p v-if="copiedComparison" class="pg-status" role="status">{{ copiedComparison }}</p>
            <div v-if="output.length && !comparison" class="pg-log-block">
              <div class="pg-log-actions">
                <small v-if="outputCopyNotice" role="status">{{ outputCopyNotice }}</small>
                <button class="pg-action" type="button" @click="copyCompilerOutput"><PlaygroundIcon name="copy" />Copy output</button>
              </div>
              <PlaygroundCompilerLog :lines="output" :diagnostics="diagnostics" :source-target="diagnosticTarget" @jump="jumpTo" />
            </div>
          </div>
        </section>
        <dialog ref="formatPreviewDialog" class="pg-compiler-settings pg-format-preview"
          aria-labelledby="pg-format-preview-title" aria-describedby="pg-format-preview-description"
          @cancel.stop @close="dismissFormatPreview">
          <div class="pg-settings-header">
            <h2 id="pg-format-preview-title">{{ formatPreview?.kind === 'fix' ? 'Preview Safe Lint Fixes' : 'Preview Format Changes' }}</h2>
            <button type="button" autofocus @click="formatPreviewDialog?.close()">Cancel</button>
          </div>
          <div v-if="formatPreview" class="pg-settings-body">
            <p id="pg-format-preview-description"><code>{{ formatPreview.path }}</code> · Changed region starts at line {{ formatPreview.firstLine }}. No changes applied yet.</p>
            <div class="pg-format-comparison">
              <div><h3 id="pg-format-before">Before</h3><pre tabindex="0" aria-labelledby="pg-format-before">{{ formatPreview.before || '(empty)' }}</pre></div>
              <div><h3 id="pg-format-after">After</h3><pre tabindex="0" aria-labelledby="pg-format-after">{{ formatPreview.after || '(empty)' }}</pre></div>
            </div>
          </div>
          <div class="pg-format-preview-footer">
            <button type="button" class="pg-primary" @click="applyFormatPreview">{{ formatPreview?.kind === 'fix' ? 'Apply lint fixes' : 'Apply formatting' }}</button>
          </div>
        </dialog>
      </div>
    </div>
    </Teleport>
  </div>
</template>

<style scoped>
.pawn-playground { min-width: 0; --pg-border: var(--sl-color-gray-5); --pg-panel: var(--sl-color-bg-nav); --pg-pane-radius: .45rem; --pg-pane-gap: 4px; --pg-resize-hit-slop: 3px; --pg-tab-radius: .45rem;
  --pg-tab-surface: var(--sl-color-bg);
  --pg-tab-bar: color-mix(in srgb, var(--sl-color-bg) 84%, var(--pg-border));
  --pg-seam: color-mix(in srgb, var(--sl-color-bg) 84%, var(--pg-border)); }
.pg-workspace { --pg-activity-size: 2.45rem; position: relative; display: grid;
  grid-template-columns: var(--pg-activity-size) minmax(0, var(--pg-explorer-size)) var(--pg-pane-gap) minmax(0, 1fr); min-width: 0; border: 1px solid var(--pg-border); background: var(--pg-seam); }
.pg-workspace[data-explorer="false"] { grid-template-columns: var(--pg-activity-size) minmax(0, 1fr); }
.pg-activity { display: flex; flex-direction: column; align-items: stretch; background: var(--pg-panel); border-inline-end: 1px solid var(--pg-border); }
.pg-activity-button { position: relative; display: grid; place-items: center; flex: 0 0 auto; min-block-size: var(--pg-activity-size); padding: 0;
  color: color-mix(in srgb, var(--sl-color-text) 60%, var(--pg-panel)); background: transparent; border: 0; border-radius: 0; }
.pg-activity-settings { margin-block-start: auto; }
.pg-activity-button svg { inline-size: 1.15rem; block-size: 1.15rem; }
.pg-activity-button[aria-pressed="false"]:hover, .pg-activity-button:not([aria-pressed]):hover { color: var(--sl-color-text); }
.pg-activity-button[aria-pressed="true"] { color: var(--sl-color-text-accent); background: var(--sl-color-accent-low); }
.pg-activity-button[aria-pressed="true"]::before { content: ''; position: absolute; inset-block: .2rem; inset-inline-start: 0;
  inline-size: 2px; background: var(--sl-color-text-accent); }
@media (forced-colors: active) {
  .pg-activity-button[aria-pressed="true"]::before { background: Highlight; forced-color-adjust: none; }
}
.pg-explorer-splitter { position: relative; cursor: col-resize; touch-action: none; user-select: none; }
.pg-drop-indicator { position: absolute; z-index: 3; inset: .2rem; display: grid; place-items: center; padding: 1rem; text-align: center; border: 2px dashed var(--sl-color-text-accent); border-radius: .45rem; color: var(--sl-color-white); background: color-mix(in srgb, var(--sl-color-bg) 91%, transparent); pointer-events: none; font-weight: 700; }
.pg-explorer h2, .pg-console h2 { display: flex; align-items: center; gap: .45rem; margin: 0; font-size: .9rem; }
.pg-explorer { min-width: 0; }
.pg-explorer-header { display: flex; align-items: center; flex-wrap: wrap; gap: .25rem; justify-content: space-between; padding: .38rem .55rem; }
.pg-workspace-search-form { display: flex; padding: 0 .45rem; gap: .22rem; }
.pg-workspace-search-form input { width: 100%; min-width: 0; min-height: 2rem; }
.pg-workspace-search-form .pg-search-toggle[aria-pressed="true"] { border-color: var(--sl-color-text-accent); color: var(--sl-color-text-accent); }
.pg-workspace-search-form .pg-search-toggle { flex: 0 0 auto; }
.pg-whole-word-icon { text-decoration: underline; text-underline-offset: .15em; }
.pg-workspace-search-scope { display: flex; flex-wrap: wrap; align-items: center; gap: .25rem .4rem; margin: .25rem .45rem 0; }
.pg-workspace-search-scope code { max-inline-size: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: .73rem; }
.pg-workspace-search-scope button { min-block-size: 1.65rem; padding: .1rem .35rem; font-size: .73rem; }
.pg-workspace-search-status, .pg-workspace-search-file { margin: 0; padding: .3rem .48rem; font-size: .73rem; }
.pg-workspace-search-status { color: var(--sl-color-gray-3); }
.pg-workspace-search-file { overflow-wrap: anywhere; font-weight: 650; color: var(--sl-color-text); background: color-mix(in srgb, var(--sl-color-gray-4) 12%, var(--pg-panel)); }
.pg-workspace-search-list, .pg-workspace-search-list ul { margin: 0; padding: 0; list-style: none; }
.pg-workspace-search-list { max-height: 25rem; overflow: auto; }
.pg-workspace-match { display: flex; align-items: baseline; gap: .35rem; padding: .26rem .46rem; width: 100%; min-width: 0; border: 0; border-radius: 0; background: transparent; text-align: start; font: .76rem var(--__sl-font-mono); }
.pg-workspace-match:hover, .pg-workspace-match:focus-visible { background: var(--sl-color-accent-low); color: var(--sl-color-accent-high); }
.pg-workspace-match-line { flex: 0 0 auto; color: var(--sl-color-gray-3); }
.pg-workspace-match-snippet { display: flex; min-width: 0; overflow: hidden; white-space: pre; }
.pg-workspace-match-snippet > span { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.pg-workspace-match-snippet > span:first-child { max-width: 45%; }
.pg-workspace-match-snippet > mark { flex: 0 0 auto; max-width: 100%; overflow: hidden; text-overflow: ellipsis; }
.pg-workspace-match mark { background-color: var(--sl-color-accent-low); color: var(--sl-color-accent-high); font-weight: 650; }
.pg-explorer-titlebar { display: flex; flex: 1 1 100%; justify-content: space-between; align-items: center; min-inline-size: 0; }
.pg-explorer-header h2 { font-size: .73rem; font-weight: 650; letter-spacing: .07em; text-transform: uppercase; }
.pg-explorer-buttons, .pg-row-actions { display: flex; align-items: center; gap: .12rem; }
.pg-explorer-buttons { min-inline-size: 0; flex-wrap: wrap; }
.pg-workspace .pg-icon-button { display: inline-flex; align-items: center; justify-content: center; gap: .24rem; min-width: 1.65rem; min-height: 1.75rem; padding: .14rem .26rem; border-color: transparent; background: transparent; color: var(--sl-color-gray-2); font-size: .75rem; }
.pg-icon-button svg { width: .9rem; height: .9rem; }
.pg-tree { list-style: none; margin: 0; padding: .2rem 0; max-height: 17rem; overflow: auto; }
.pg-tree-row { --pg-indent: .82rem; display: flex; min-width: 0; border-inline-start: 2px solid transparent; }
.pg-tree-row :is(.pg-tree-file,.pg-row-actions button) { min-height: 1.65rem; }
.pg-tree-row .pg-tree-file { padding-inline-start: calc(.26rem + var(--pg-depth) * var(--pg-indent)); }
.pg-tree-row .pg-tree-file::before { content: ''; pointer-events: none; position: absolute; inset-block: 0;
  inset-inline-start: .45rem; inline-size: calc(var(--pg-depth) * var(--pg-indent));
  background: repeating-linear-gradient(to right, color-mix(in srgb, var(--sl-color-gray-3) 34%, transparent) 0 1px,
    transparent 1px var(--pg-indent)); }
.pg-tree-row .pg-tree-file { position: relative; }
.pg-tree-chevron { display: inline-grid; place-items: center; flex: 0 0 .68rem; min-width: 0; font-size: 1.05rem; line-height: 1; }
.pg-tree-chevron[data-open="true"] { transform: rotate(90deg); }
.pg-tree-folder { flex: 0 0 1.05rem; height: 1.05rem; color: var(--sl-color-text-accent); }
.pg-context-menu { z-index: 20; position: fixed; box-sizing: border-box; inline-size: min(17rem, calc(100vw - 8px));
  max-block-size: min(23rem, calc(100dvh - 8px)); overflow: auto; display: grid; padding: .23rem;
  background: var(--pg-panel); border: 1px solid var(--sl-color-gray-4); border-radius: .35rem; box-shadow: 0 .45rem 1.4rem #0005; }
.pg-context-menu button { display: flex; justify-content: space-between; align-items: baseline; gap: .8rem; text-align: start;
  border-color: transparent; padding: .15rem .5rem; min-height: 1.76rem; font-size: .79rem; white-space: normal; }
.pg-context-menu button.pg-menu-group { border-block-start: 1px solid var(--pg-border); border-start-start-radius: 0; border-start-end-radius: 0; }
.pg-context-menu button:enabled:is(:hover, :focus-visible) { color: var(--sl-color-accent-high); background: var(--sl-color-accent-low); border-color: transparent; }
.pg-context-menu kbd { color: var(--sl-color-gray-2); font: inherit; white-space: nowrap; }
.pg-menu-notice { margin-inline-end: auto; overflow-wrap: anywhere; }
.pg-tree-row[data-selected="true"] { background: color-mix(in srgb, var(--sl-color-text-accent) 15%, transparent); }
.pg-tree-row[data-active="true"] { border-inline-start-color: var(--sl-color-text-accent); background: var(--sl-color-accent-low); }
.pg-row-actions { flex: 0 0 auto; padding-inline-end: .2rem; }
@media (hover: hover) and (pointer: fine) {
  .pg-tree-row:not(:hover):not(:focus-within):not([data-active="true"]) .pg-row-actions { opacity: 0; }
}
label:not(.pg-check) { display: grid; align-content: start; gap: .25rem; font-size: .86rem; font-weight: 600; min-width: 0; }
button, .pg-download, select, input:not([type="checkbox"]) { font: inherit; border: 1px solid var(--sl-color-gray-4); border-radius: .35rem; min-height: 2.45rem; padding: .3rem .6rem; color: var(--sl-color-white); background: var(--pg-panel); }
select, input:not([type="checkbox"]) { box-sizing: border-box; width: 100%; }
button, summary, select { cursor: pointer; }
button:disabled, select:disabled { opacity: .58; cursor: not-allowed; }
button:focus-visible, .pg-download:focus-visible, summary:focus-visible, input:focus-visible, select:focus-visible { outline: 2px solid var(--sl-color-text-accent); outline-offset: -2px; }
button:not(:disabled):hover, .pg-download:hover { border-color: var(--sl-color-text-accent); }
.pg-tree-file { width: 100%; min-width: 0; min-height: 1.8rem; display: flex; align-items: center; gap: .45rem; text-align: start; font: .81rem var(--__sl-font-mono); border-color: transparent; border-radius: 0; background: transparent; padding: .2rem .55rem .2rem 1rem; }
.pg-tree-file .pg-tree-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pg-tree-file small { margin-inline-start: auto; font: 650 .67rem var(--sl-font-system); color: var(--sl-color-gray-3); }
.pg-tree-file[aria-current] { background: var(--sl-color-accent-low); color: var(--sl-color-accent-high); }
.pg-file-kind { flex: 0 0 1.1rem; display: inline-grid; place-items: center; inline-size: 1.1rem; block-size: 1.1rem; border-radius: .25rem; font: 700 .68rem var(--__sl-font-mono); }
.pg-file-kind[data-kind="sma"] { background: light-dark(#e1ebdf, #294334); color: light-dark(#285037, #a4d5ad); }
.pg-file-kind[data-kind="inc"] { background: light-dark(#e9e2f5, #483354); color: light-dark(#61368b, #d9bce9); }
.pg-new-file { display: flex; align-items: center; gap: .2rem; padding: .3rem .42rem .45rem .8rem; }
.pg-workspace .pg-new-file input, .pg-new-file button { min-width: 0; min-height: 1.9rem; padding: .15rem .35rem; font-size: .78rem; }
.pg-new-file button { flex-shrink: 0; }
.pg-file-notice { display: block; padding: .3rem .65rem; font-size: .78rem; color: var(--sl-color-gray-2); overflow-wrap: anywhere; }
.pg-remove, .pg-remove-confirm p { color: var(--sl-color-red-high, var(--sl-color-text)); }
.pg-remove-confirm p { font-size: .8rem; margin: 0; overflow-wrap: anywhere; }
.pg-remove-confirm { display: flex; flex-wrap: wrap; gap: .3rem; padding: .4rem .65rem; }
.pg-remove-confirm button { min-height: 1.9rem; font-size: .78rem; }
.pg-edit { position: relative; }
.pg-quick-file { position: absolute; z-index: 5; inset-block-start: 2.4rem; inset-inline: .5rem; inline-size: min(36rem, calc(100% - 1rem)); margin-inline: auto; padding: .45rem; border: 1px solid var(--pg-border); border-radius: .4rem; background: var(--pg-panel); box-shadow: 0 .45rem 1.4rem rgb(0 0 0 / 25%); }
.pg-quick-file input { width: 100%; }
.pg-quick-file > small { display: block; padding: .2rem .4rem; color: var(--sl-color-gray-2); }
.pg-quick-file ul { margin: .2rem 0 0; padding: 0; list-style: none; max-height: 11rem; overflow: auto; }
.pg-quick-file li { display: flex; align-items: baseline; gap: .55rem; padding: .3rem .4rem; cursor: pointer; font: .82rem var(--__sl-font-mono); }
.pg-quick-file li strong { flex: 0 0 auto; max-width: 62%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pg-quick-file li small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; opacity: .8; }
.pg-quick-file li:hover, .pg-quick-file li[aria-selected="true"] { color: var(--sl-color-accent-high); background: var(--sl-color-accent-low); }
.pg-pawn-tool-notice { margin: 0; padding: .2rem .55rem; font-size: .79rem; border-block-end: 1px solid var(--pg-border); display: flex; flex-wrap: wrap; align-items: center; gap: .35rem; }
.pg-format-preset-demo { display: flex; flex-wrap: wrap; align-items: center; gap: .45rem .7rem;
  margin-block-end: .6rem; padding: .5rem .65rem; background: var(--pg-panel); border-inline-start: 2px solid var(--sl-color-text-accent); font-size: .83rem; }
.pg-pawn-tool-settings label { display: grid; gap: .2rem; }
.pg-pawn-tool-settings .pg-live-lint-option { display: flex; align-items: center; gap: .45rem; }
.pg-pawn-lint-rules { min-inline-size: 0; border: 1px solid var(--pg-border); }
.pg-pawn-lint-rule + .pg-pawn-lint-rule { margin-block-start: .75rem; }
.pg-pawn-lint-rule small { display: block; margin-block-start: .23rem; color: var(--sl-color-gray-2); line-height: 1.4; }
.pg-pawn-tool-settings select { min-inline-size: 0; }
.pg-pawn-lint { padding-block: .35rem; }
.pg-lint-filter { display: flex; flex-wrap: wrap; align-items: center; gap: .25rem .4rem; margin-block-end: .3rem; padding-inline: .2rem; }
.pg-lint-filter input { flex: 1 1 12rem; min-inline-size: 0; min-block-size: 2rem; font-size: .79rem; }
.pg-pawn-lint .pg-lint-filter button { width: auto; min-block-size: 2rem; }
.pg-lint-filter small { color: var(--sl-color-gray-2); font-variant-numeric: tabular-nums; }
.pg-pawn-lint ul { display: grid; gap: .1rem; padding: 0; margin: .2rem 0; list-style: none; }
.pg-pawn-lint button { display: flex; flex-wrap: wrap; gap: .25rem .55rem; text-align: start; width: 100%; padding: .2rem .4rem; overflow-wrap: anywhere; }
.pg-pawn-lint li { display: flex; align-items: stretch; gap: .2rem; }
.pg-pawn-lint li > button { flex: 1 1 auto; min-inline-size: 0; }
.pg-lint-rule-link { flex: 0 0 2rem; display: grid; place-items: center; min-block-size: 2rem; border-radius: .2rem; color: var(--sl-color-text-accent); }
.pg-lint-rule-link:hover { background: var(--sl-color-accent-low); }
.pg-lint-reference { margin: .25rem 0 0; font-size: .85em; }
.pg-lint-reference small { display: block; color: var(--sl-color-gray-3); }
.pg-pawn-lint button [data-severity] { font-weight: 600; }
.pg-compiler-settings.pg-editor-settings-dialog { inline-size: min(27rem, calc(100% - 1.5rem)); }
.pg-recovery { margin-block-start: 1rem; border: 1px solid var(--pg-border); border-radius: .4rem; padding: .55rem; }
.pg-editor-settings-dialog .pg-settings-body .pg-recovery p { margin: .25rem 0; }
.pg-recovery-actions { display: flex; flex-wrap: wrap; gap: .35rem; margin-block: .35rem; }
.pg-recovery-confirm { border-inline-start: 2px solid var(--sl-color-text-accent); padding-inline-start: .5rem; }
.pg-editor-settings-dialog .pg-settings-body p { margin-inline-start: 1.65rem; color: var(--sl-color-gray-2); }
.pg-editor-settings-dialog .pg-settings-body .pg-editor-shortcut { margin: .85rem 0 0; border-top: 1px solid var(--pg-border); padding-top: .55rem; }
.pg-editor-status { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: .25rem .65rem; padding: .1rem .55rem; border-top: 1px solid var(--pg-border); background: var(--pg-panel); color: var(--sl-color-gray-2); font-size: .72rem; }
.pg-editor-status button { min-height: 1.55rem; padding: .05rem .3rem; font-size: inherit; border-color: transparent; }
.pg-remove-confirm p { flex: 1 1 100%; }
.pg-main, .pg-edit, .pg-editor, .pg-console { min-width: 0; }
.pg-editor-header { display: flex; align-items: stretch; min-inline-size: 0; background: var(--pg-tab-bar);
  box-shadow: inset 0 -1px var(--pg-border); }
.pg-file-tabs { display: flex; flex: 1 1 0; min-inline-size: 0; overflow-x: auto; scrollbar-width: thin;
  gap: .15rem; padding: .18rem var(--pg-tab-radius) 0; }
.pg-editor-actions { display: flex; align-items: center; flex: 0 0 auto; padding-inline: .15rem; border-inline-start: 1px solid var(--pg-border); }
.pg-chrome-button { display: inline-flex; align-items: center; justify-content: center; flex: 0 0 auto; gap: .3rem;
  padding: .2rem .4rem; inline-size: 2rem; min-block-size: 2rem; border-color: transparent; background: transparent; font-size: .79rem; white-space: nowrap; }
.pg-chrome-button svg { flex: 0 0 auto; inline-size: 1.05rem; block-size: 1.05rem; }
.pg-tool-split { display: inline-flex; align-items: stretch; flex: 0 0 auto; border: 1px solid var(--sl-color-gray-4); border-radius: .35rem; background: var(--pg-panel); white-space: nowrap; }
.pg-tool-split > button { border: 0; border-radius: 0; min-block-size: 1.95rem; }
.pg-tool-split > button:first-child { border-start-start-radius: .29rem; border-end-start-radius: .29rem; }
.pg-tool-split > .pg-tool-options { border-inline-start: 1px solid var(--sl-color-gray-4); border-start-end-radius: .29rem; border-end-end-radius: .29rem; }
.pg-tool-split > button:enabled:hover { background: var(--sl-color-accent-low); color: var(--sl-color-white); }
.pg-tool-options { display: inline-grid; place-items: center; inline-size: 1.85rem; padding: 0; font-size: .85rem; }
.pg-tool-split-compact > button { min-block-size: 1.65rem; }
.pg-tool-split-compact > .pg-tool-options { inline-size: 1.55rem; }
.pg-tool-split-compact > .pg-tool-run { inline-size: auto; min-inline-size: 1.7rem; gap: .22rem; padding: 0 .32rem; font-size: .73rem; }
.pg-tool-run svg { inline-size: .9rem; block-size: .9rem; flex: 0 0 .9rem; }
.pg-tool-feedback { display: flex; flex: 1 1 5rem; min-inline-size: 0; align-items: center; block-size: 1.55rem; gap: .15rem; }
.pg-tool-feedback > span { flex: 1 1 0; min-inline-size: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.pg-tool-feedback > .pg-feedback-cancel { flex: 0 0 auto; line-height: 1; }
.pg-tool-split-primary { border-color: var(--sl-color-accent-high); }
.pg-tool-split-primary > button { min-block-size: 2.35rem; }
.pg-tool-split-primary > .pg-tool-options { inline-size: 2rem; background: var(--sl-color-accent-low); border-inline-start-color: var(--sl-color-accent-high); }
@media (pointer: coarse) {
  .pg-tool-split > button { min-block-size: 2.75rem; }
  .pg-tool-split > .pg-tool-options, .pg-tool-split-compact > .pg-tool-run { min-inline-size: 2.75rem; }
}
.pg-editor-preferences { display: flex; align-items: center; margin-inline-end: auto; }
.pg-editor-preferences > button { display: inline-flex; align-items: center; justify-content: center; }
.pg-panel-restore { display: flex; justify-content: flex-end; border-block-start: 1px solid var(--pg-border); background: var(--pg-panel); }
@media (max-width: 64rem) {
  .pg-tool-run span { display: none; }
}
@media (max-width: 46rem) {
  .pg-tool-feedback { flex-basis: 100%; }
}
@media (pointer: coarse) {
  .pg-chrome-button { min-inline-size: 2.75rem; min-block-size: 2.75rem; }
  .pg-editor-preferences > button { min-block-size: 2.75rem; }
}
.pg-tab { flex-shrink: 0; display: flex; align-items: stretch; position: relative; }
.pg-tab button { display: inline-flex; gap: .4rem; white-space: nowrap; align-items: center; border: 0; border-radius: .3rem;
  background: transparent; color: var(--sl-color-gray-2); font: .82rem var(--__sl-font-mono); }
.pg-tab:not([data-active="true"]):hover { background: color-mix(in srgb, var(--pg-tab-surface) 55%, transparent); border-radius: var(--pg-tab-radius) var(--pg-tab-radius) 0 0; }
.pg-tab[data-active="true"] > [role="tab"] { color: var(--sl-color-text); font-weight: 650; }
.pg-tab .pg-close-tab { min-width: 2rem; padding-inline: .4rem; color: var(--sl-color-gray-2); font-size: 1rem; }
.pg-share-feedback { display: grid; gap: .25rem; padding: .3rem .6rem; border-bottom: 1px solid var(--pg-border); color: var(--sl-color-gray-2); overflow-wrap: anywhere; }
.pg-share-feedback input { min-width: 0; font-size: .78rem; }
:global(html:has(.pg-expanded-dialog[open])) { overflow: hidden; overscroll-behavior: none; }
.pg-expanded-dialog { position: fixed; inset: 0; box-sizing: border-box; inline-size: 100%; block-size: 100%;
  block-size: 100dvh; max-inline-size: none; max-block-size: none; margin: 0; padding: 0; border: 0;
  overflow: hidden; overscroll-behavior: none; color: var(--sl-color-text); background: var(--sl-color-bg); }
.pg-expanded-dialog::backdrop { background: var(--sl-color-bg); }
#pg-expanded-workspace { block-size: 100%; min-block-size: 0; }
.pg-workspace[data-expanded="true"] { block-size: 100%; min-block-size: 0; box-sizing: border-box; overflow: hidden;
  border: 0; border-radius: 0; grid-template-rows: minmax(0, 1fr);
  padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left); }
/* Allocate a stable editor/console area before measuring the splitter's limits. */
.pg-workspace[data-expanded="false"] { --pg-inline-height: clamp(32rem, 72dvh, 46rem);
  box-sizing: border-box; block-size: var(--pg-inline-height); grid-template-rows: minmax(0, 1fr); }
.pg-explorer { min-block-size: 0; overflow: hidden; }
.pg-explorer-docked { display: grid; grid-template-rows: minmax(0, 1fr) auto; block-size: 100%; }
.pg-explorer-files, .pg-workspace-search { min-block-size: 0; max-block-size: 100%; overflow: auto; overscroll-behavior: contain; }
.pg-explorer, .pg-edit, .pg-console {
  box-sizing: border-box; border: 1px solid var(--pg-border); border-radius: var(--pg-pane-radius);
}
/* Only the four corners that touch the workspace perimeter are square. */
.pg-explorer { background: var(--pg-panel); border-start-start-radius: 0; border-end-start-radius: 0; }
.pg-edit { border-start-end-radius: 0; }
.pg-workspace[data-explorer="false"] .pg-edit { border-start-start-radius: 0; }
.pg-console, .pg-main:not(:has(> .pg-panel-splitter)) .pg-edit { border-end-end-radius: 0; }
.pg-workspace[data-explorer="false"] :is(.pg-console, .pg-main:not(:has(> .pg-panel-splitter)) .pg-edit) { border-end-start-radius: 0; }
.pg-explorer-files .pg-tree { max-block-size: none; overflow: visible; }
.pg-main, .pg-edit { display: flex; flex-direction: column; min-block-size: 0; }
.pg-edit { overflow: hidden; background: var(--sl-color-bg); }
.pg-edit, .pg-editor { flex: 1 1 0; min-block-size: 0; }
.pg-edit > :not(.pg-editor-group) { flex-shrink: 0; }
.pg-editor :deep(.cm-editor) { block-size: 100%; }
.pg-editor :deep(.cm-scroller) { min-block-size: 0; overflow: auto; overscroll-behavior: contain; }
.pg-panel-toggle { display: inline-flex; align-items: center; gap: .3rem; min-height: 2rem; padding: .18rem .4rem; border-color: transparent; font-size: .77rem; white-space: nowrap; }
.pg-panel-toggle svg { width: .95rem; height: .95rem; }
.pg-panel-splitter { position: relative; z-index: 1; flex: 0 0 var(--pg-pane-gap); block-size: var(--pg-pane-gap); cursor: row-resize; touch-action: none; user-select: none; }
.pg-resize-junction { --pg-junction-size: 14px; position: absolute; z-index: 2; inset-block-start: 50%;
  inset-inline-start: calc((var(--pg-pane-gap) + var(--pg-junction-size)) * -.5);
  inline-size: var(--pg-junction-size); block-size: var(--pg-junction-size); translate: 0 -50%;
  cursor: move; touch-action: none; }
.pg-workspace[data-junction-dragging="true"], .pg-workspace[data-junction-dragging="true"] * { cursor: move !important; }
@media (pointer: coarse) {
  .pawn-playground { --pg-resize-hit-slop: 8px; }
  .pg-panel-toggle { min-height: 2.75rem; }
  .pg-resize-junction { --pg-junction-size: 1.75rem; }
}
.pg-breadcrumbs { border-block-end: 1px solid var(--pg-border); min-inline-size: 0; overflow-x: auto; }
.pg-breadcrumbs ol { display: flex; align-items: center; gap: .15rem; list-style: none; margin: 0; padding: 0 .45rem; }
.pg-breadcrumbs li { display: inline-flex; align-items: center; gap: .15rem; flex-shrink: 0; max-inline-size: min(16rem, 75vw); }
.pg-breadcrumbs span { color: var(--sl-color-gray-3); }
.pg-breadcrumbs button { display: block; min-inline-size: 0; min-block-size: 1.65rem; padding: .1rem .27rem;
  border-color: transparent; background: transparent; color: var(--sl-color-gray-2); overflow: hidden; white-space: nowrap;
  text-overflow: ellipsis; font: .75rem var(--__sl-font-mono); }
.pg-breadcrumbs button[aria-current] { color: var(--sl-color-text); }
.pg-breadcrumbs button:hover { color: var(--sl-color-text-accent); }
@media (pointer: coarse) { .pg-breadcrumbs button { min-block-size: 2rem; } }
.pg-editor-group { display: flex; min-inline-size: 0; min-block-size: 0; }
.pg-editor-pane { display: flex; flex-direction: column; flex: 1 1 0; min-inline-size: 0; min-block-size: 0; overflow: hidden; }
.pg-editor-pane:has(+ .pg-split-handle) { flex: 0 0 calc(var(--pg-split-share) - var(--pg-pane-gap) / 2); }
.pg-split-label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding-inline: .5rem; border-block-end: 1px solid var(--pg-border); }
.pg-editor-pane[data-active="true"] > .pg-split-label { color: var(--sl-color-text-accent); background: var(--sl-color-accent-low); }
.pg-split-handle { position: relative; cursor: col-resize; touch-action: none; user-select: none;
  flex: 0 0 var(--pg-pane-gap); }
.pg-editor-group { flex: 1 1 0; }
.pg-editor-group:has(.pg-split-handle) { background: var(--pg-seam); }
.pg-editor-group:has(.pg-split-handle) > .pg-editor-pane { border-radius: var(--pg-pane-radius); background: var(--sl-color-bg); }
.pg-editor :deep(.cm-tooltip) { background: var(--sl-color-bg-nav); color: var(--sl-color-text); border-color: var(--pg-border); }
.pg-editor :deep(.cm-tooltip-autocomplete ul li[aria-selected="true"]) { background: var(--sl-color-accent-low); color: var(--sl-color-accent-high); }
.pg-editor :deep(.cm-activeLine), .pg-editor :deep(.cm-activeLineGutter) { background: color-mix(in srgb, var(--sl-color-text-accent) 9%, transparent); }
.pg-editor :deep(.cm-editor) { border: 0; border-radius: 0; }
.pg-editor :deep(.cm-editor.cm-focused) { outline-offset: -2px; }
.pg-editor :deep(.cm-panel.cm-search) { padding-inline-end: 1.8rem; }
.pg-editor :deep(.cm-search .cm-textfield) { max-inline-size: 100%; }
.pg-console { box-sizing: border-box; flex: 0 0 auto; display: flex; flex-direction: column; min-block-size: 0; overflow: auto; overscroll-behavior: contain;
  padding: .45rem .65rem .55rem; background: var(--sl-color-bg); }
.pg-console-header, .pg-controls, .pg-console-tabs, .pg-console-nav { display: flex; flex-wrap: wrap; align-items: center; gap: .45rem; }
.pg-console-header { flex: 0 0 auto; justify-content: space-between; align-items: flex-end;
  margin: -.45rem -.65rem 0; padding: .22rem .65rem 0;
  background: var(--pg-tab-bar); box-shadow: inset 0 -1px var(--pg-border); }
.pg-console-nav { gap: .18rem; min-inline-size: 0; }
.pg-controls { justify-content: flex-end; min-inline-size: 0; }
.pg-console-tabs { gap: .2rem; padding-inline: var(--pg-tab-radius); }
.pg-console-tabs button { border: 0; border-radius: var(--pg-tab-radius) var(--pg-tab-radius) 0 0; background: transparent;
  color: var(--sl-color-gray-2); font-size: .79rem; min-block-size: 2rem; }
.pg-console-tabs button[aria-selected="false"]:hover { background: color-mix(in srgb, var(--pg-tab-surface) 55%, transparent); }
.pg-console-tabs button[aria-selected="true"] { color: var(--sl-color-text); font-weight: 650; }
.pg-console-nav > .pg-tool-split, .pg-console-header > .pg-controls { margin-block-end: .25rem; }
/* Connected active tabs: round the crown and blend the feet into the pane. */
:is(.pg-tab[data-active="true"], .pg-console-tabs button[aria-selected="true"]) {
  position: relative;
  z-index: 1;
  background: var(--pg-tab-surface);
  border-radius: var(--pg-tab-radius) var(--pg-tab-radius) 0 0;
}
:is(.pg-tab[data-active="true"], .pg-console-tabs button[aria-selected="true"])::before,
:is(.pg-tab[data-active="true"], .pg-console-tabs button[aria-selected="true"])::after {
  content: '';
  position: absolute;
  block-size: var(--pg-tab-radius);
  inline-size: var(--pg-tab-radius);
  inset-block-end: 0;
  pointer-events: none;
  background: radial-gradient(circle at var(--pg-tab-foot-x) 0, transparent calc(var(--pg-tab-radius) - .55px),
    var(--pg-tab-surface) var(--pg-tab-radius));
}
:is(.pg-tab[data-active="true"], .pg-console-tabs button[aria-selected="true"])::before {
  inset-inline-end: 100%; --pg-tab-foot-x: 0%;
}
:is(.pg-tab[data-active="true"], .pg-console-tabs button[aria-selected="true"])::after {
  inset-inline-start: 100%; --pg-tab-foot-x: 100%;
}
:is(.pg-tab[data-active="true"], .pg-console-tabs button[aria-selected="true"]):dir(rtl)::before { --pg-tab-foot-x: 100%; }
:is(.pg-tab[data-active="true"], .pg-console-tabs button[aria-selected="true"]):dir(rtl)::after { --pg-tab-foot-x: 0%; }
@media (forced-colors: active) {
  :is(.pg-tab[data-active="true"], .pg-console-tabs button[aria-selected="true"]) { outline: 1px solid Highlight; outline-offset: -1px; }
}
.pg-lint-count { display: inline-block; padding: 0 .35em; margin-inline-start: .2em; border-radius: .6em; background: var(--sl-color-accent-low); color: var(--sl-color-accent-high); }
.pg-console-view { min-block-size: 2.15rem; overflow: auto; overscroll-behavior: contain; }
.pg-console-view:focus-visible { outline: 2px solid var(--sl-color-text-accent); outline-offset: -2px; }
.pg-compiler { flex: 1 1 13.5rem; min-width: 0; }
.pg-compiler select { inline-size: 100%; }
.pg-primary { background: var(--sl-color-accent-high); color: var(--sl-color-accent-low); border-color: transparent; font-weight: 700; }
.pg-action, .pg-download { display: inline-flex; align-items: center; gap: .35rem; }
.pg-build-action { position: relative; }
.pg-build-label { display: inline-flex; align-items: center; gap: inherit; }
/* Keep the idle label's width when the spinner takes over. */
.pg-build-action[aria-busy="true"] { opacity: 1; cursor: progress; }
.pg-build-action[aria-busy="true"] .pg-build-label { visibility: hidden; }
.pg-build-spinner { position: absolute; inset: 0; margin: auto; box-sizing: border-box;
  inline-size: 1rem; block-size: 1rem; border: 2px solid currentColor; border-inline-end-color: transparent;
  border-radius: 50%; pointer-events: none; animation: pg-build-turn .7s linear infinite; }
@keyframes pg-build-turn { to { transform: rotate(1turn); } }
@media (prefers-reduced-motion: reduce) { .pg-build-spinner { animation: none; } }
.pg-download { text-decoration: none; }
.pg-log-block { min-width: 0; border: 1px solid var(--pg-border); border-radius: .35rem; }
.pg-log-actions { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: .3rem; padding: .2rem .35rem; }
.pg-log-actions button { min-height: 1.95rem; font-size: .78rem; }
.pg-log-actions small { color: var(--sl-color-gray-2); }
.pg-status { margin-block: .45rem; font-size: .86rem; color: var(--sl-color-gray-2); }

.pg-compiler-settings { position: fixed; inset: 0; margin: auto; block-size: fit-content; box-sizing: border-box; inline-size: min(44rem, calc(100% - 1.5rem)); max-block-size: min(45rem, calc(100dvh - 1.5rem)); padding: 0; border: 1px solid var(--pg-border); border-radius: .65rem; background: var(--sl-color-bg); color: var(--sl-color-text); overflow: hidden; overscroll-behavior: contain; }
.pg-compiler-settings[open] { display: flex; flex-direction: column; }
.pg-compiler-settings::backdrop { background: rgb(8 14 29 / 62%); }
.pg-settings-header { display: flex; align-items: center; justify-content: space-between; gap: .75rem; padding: .65rem 1rem; border-bottom: 1px solid var(--pg-border); background: var(--pg-panel); }
.pg-settings-header h2 { margin: 0; font-size: 1.08rem; }
.pg-movable-settings {
  /* Percentages in translate resolve against this dialog, not the viewport. */
  --pg-settings-limit-x: max(0px, calc((100dvw - 100%) / 2 - .5rem));
  --pg-settings-limit-y: max(0px, calc((100dvh - 100%) / 2 - .5rem));
  translate: clamp(calc(-1 * var(--pg-settings-limit-x)), var(--pg-settings-x, 0px), var(--pg-settings-limit-x))
    clamp(calc(-1 * var(--pg-settings-limit-y)), var(--pg-settings-y, 0px), var(--pg-settings-limit-y));
}
.pg-settings-titlebar { cursor: move; touch-action: none; user-select: none; padding-block: 0; padding-inline-end: 0; }
.pg-settings-close {
  display: grid; place-items: center; flex: 0 0 2.8rem; align-self: stretch;
  min-block-size: 2.45rem; border: 0; border-radius: 0; padding: 0; background: transparent;
}
.pg-settings-close:hover { color: white; background: #c42b1c; }
.pg-settings-close svg { inline-size: .95rem; block-size: .95rem; }
.pg-settings-body { min-block-size: 0; overflow: auto; overscroll-behavior: contain; padding: .75rem 1rem 1rem; }
.pg-settings-body p { margin: 0 0 .7rem; font-size: .85rem; }
.pg-settings-group { min-inline-size: 0; margin: 0 0 .8rem; padding: 0 .65rem .55rem; border: 1px solid var(--pg-border); border-radius: .4rem; }
.pg-settings-group legend { padding-inline: .3rem; font-size: .88rem; font-weight: 650; color: var(--sl-color-text-accent); }
.pg-settings-group label > code, .pg-settings-group .pg-check code { font-size: .76rem; color: var(--sl-color-text-accent); }
.pg-settings-group label:not(.pg-check) { display: block; }
.pg-settings-group label > :is(select, input, textarea) { display: block; margin-block: .2rem; }
.pg-settings-group label > small, .pg-setting-with-help small { display: block; margin-block-start: .2rem; }
.pg-settings-group small { color: var(--sl-color-gray-2); font-weight: 400; line-height: 1.45; }
.pg-settings { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 12rem), 1fr)); gap: .65rem; padding-block: .7rem; }
.pg-pragma-note { margin: 0 0 .45rem; font-size: .85rem; }
.pg-settings small { font-weight: 400; }
.pg-defines { margin: 0 0 .65rem; }
.pg-defines textarea { width: 100%; margin: 0; box-sizing: border-box; resize: vertical; font: .83rem/1.5 var(--__sl-font-mono); color: var(--sl-color-white); background: var(--pg-panel); border: 1px solid var(--sl-color-gray-4); border-radius: .35rem; padding: .35rem .5rem; }
.pg-defines textarea:focus-visible { outline: 2px solid var(--sl-color-text-accent); outline-offset: -2px; }
.pg-defines small { font-weight: normal; }
.pg-check { display: flex; gap: .5rem; align-items: center; min-height: 2.45rem; align-self: end; }
.pg-check input { accent-color: var(--sl-color-accent); width: 1.15rem; height: 1.15rem; }
.pg-sr { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
@media (max-width: 46rem) {
  .pg-workspace, .pg-workspace[data-explorer="false"] { grid-template-columns: minmax(0, 1fr); }
  .pg-workspace { grid-template-rows: var(--pg-activity-size) var(--pg-explorer-size) var(--pg-pane-gap) auto; }
  .pg-activity { flex-direction: row; border-inline-end: 0; border-block-end: 1px solid var(--pg-border); }
  .pg-activity-button { min-inline-size: var(--pg-activity-size); min-block-size: 0; }
  .pg-activity-settings { margin-block-start: 0; margin-inline-start: auto; }
  .pg-activity-button[aria-pressed="true"]::before { inset: auto .2rem 0; inline-size: auto; block-size: 2px; }
  .pg-workspace[data-explorer="false"] { grid-template-rows: var(--pg-activity-size) auto; }
  .pg-workspace[data-expanded="false"] { block-size: auto; grid-template-rows: var(--pg-activity-size) var(--pg-explorer-size) var(--pg-pane-gap) var(--pg-inline-height); }
  .pg-workspace[data-expanded="false"][data-explorer="false"] { grid-template-rows: var(--pg-activity-size) var(--pg-inline-height); }
  .pg-explorer-splitter { cursor: row-resize; }
  .pg-drop-indicator { position: absolute; z-index: 3; inset: .2rem; display: grid; place-items: center; padding: 1rem; text-align: center; border: 2px dashed var(--sl-color-text-accent); border-radius: .45rem; color: var(--sl-color-white); background: color-mix(in srgb, var(--sl-color-bg) 91%, transparent); pointer-events: none; font-weight: 700; }
  .pg-explorer { border-start-end-radius: 0; border-end-start-radius: var(--pg-pane-radius); }
  .pg-workspace[data-explorer="true"] .pg-edit { border-start-end-radius: var(--pg-pane-radius); }
  .pg-console, .pg-main:not(:has(> .pg-panel-splitter)) .pg-edit { border-end-start-radius: 0; }
  .pg-workspace[data-expanded="true"] { grid-template-rows: var(--pg-activity-size) var(--pg-explorer-size) var(--pg-pane-gap) minmax(0, 1fr); }
  .pg-workspace[data-expanded="true"][data-explorer="false"] { grid-template-rows: var(--pg-activity-size) minmax(0, 1fr); }
  .pg-tree { max-height: 9.5rem; }
  .pg-workspace .pg-icon-button, .pg-tree-file { min-height: 2.2rem; }
}
.pg-examples-dialog { inline-size: min(28rem, calc(100% - 1.5rem)); }
.pg-examples { display: grid; min-width: 0; gap: .65rem; }
.pg-examples label > select { display: block; width: 100%; margin-top: .25rem; }
@media (pointer: coarse) { .pg-workspace .pg-examples-trigger { min-block-size: 2.75rem; } }
.pg-examples label { font-size: .83rem; }
.pg-examples select, .pg-examples button { font-size: .81rem; }
.pg-example-summary, .pg-example-review { display: grid; gap: .35rem; font-size: .79rem; }
.pg-example-review { color: var(--sl-color-gray-2); }
.pg-comparison { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 16rem), 1fr)); gap: .55rem; margin-block: .55rem; }
.pg-comparison-card { min-width: 0; border: 1px solid var(--pg-border); border-radius: .4rem; padding: .55rem; font-size: .83rem; }
.pg-comparison-card h3, .pg-comparison-card p { margin: 0 0 .35rem; }
.pg-comparison-card p { font-weight: 650; color: var(--sl-color-red-high, var(--sl-color-text)); }
.pg-comparison-card p[data-ok="true"] { color: var(--sl-color-green-high, var(--sl-color-text)); }
.pg-format-preview { position: fixed; inset: 0; margin: auto; block-size: fit-content; inline-size: min(60rem, calc(100% - 1.5rem)); }
.pg-format-comparison { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 19rem), 1fr)); gap: .75rem; }
.pg-format-comparison > div { min-inline-size: 0; }
.pg-format-comparison h3 { margin: 0 0 .35rem; font-size: .85rem; }
.pg-format-comparison pre { margin: 0; padding: .5rem; border: 1px solid var(--pg-border); border-radius: .35rem; background: var(--pg-panel); overflow: auto; max-block-size: 16rem; }
.pg-format-preview-footer { display: flex; justify-content: flex-end; padding: .65rem 1rem; border-top: 1px solid var(--pg-border); }
</style>

<style>
/* Thin visible seams and wider input targets are independent. */
.pawn-playground :is(.pg-explorer-splitter, .pg-split-handle, .pg-panel-splitter, .pg-library-splitter) { z-index: 1; }
.pawn-playground :is(.pg-explorer-splitter, .pg-split-handle, .pg-panel-splitter, .pg-library-splitter)::before {
  content: '';
  position: absolute;
  inset: calc(0px - var(--pg-resize-hit-slop)) 0;
}
.pawn-playground :is(.pg-explorer-splitter, .pg-split-handle)[aria-orientation="vertical"]::before {
  inset: 0 calc(0px - var(--pg-resize-hit-slop));
}
/* The compact grip only appears on interaction. */
.pawn-playground :is(.pg-explorer-splitter, .pg-split-handle, .pg-panel-splitter, .pg-library-splitter):focus-visible {
  outline: none;
}
.pawn-playground :is(.pg-explorer-splitter, .pg-split-handle, .pg-panel-splitter, .pg-library-splitter)::after {
  content: '';
  position: absolute;
  inset: 0;
  margin: auto;
  width: 12px;
  height: 4px;
  pointer-events: none;
  opacity: 0;
  background: radial-gradient(circle, var(--sl-color-text-accent) .8px, transparent 1.5px) repeat 0 0 / 4px 4px;
}
.pawn-playground :is(.pg-explorer-splitter, .pg-split-handle)[aria-orientation="vertical"]::after {
  width: 4px;
  height: 12px;
}
.pawn-playground :is(.pg-explorer-splitter, .pg-split-handle, .pg-panel-splitter, .pg-library-splitter):is(:hover, :focus-visible, :active)::after {
  opacity: 1;
}
.pawn-playground :is(.pg-explorer-splitter, .pg-split-handle, .pg-panel-splitter, .pg-library-splitter):focus-visible::after {
  border-radius: 2px;
  outline: 1px solid var(--sl-color-text-accent);
  outline-offset: 1px;
}
@media (forced-colors: active) {
  .pawn-playground :is(.pg-explorer-splitter, .pg-split-handle, .pg-panel-splitter, .pg-library-splitter)::after {
    forced-color-adjust: none;
    outline-color: Highlight;
    background-image: radial-gradient(circle, Highlight .8px, transparent 1.5px);
  }
}
</style>
