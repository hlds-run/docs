import { getCollection } from 'astro:content';
import { defineRouteMiddleware, type StarlightRouteData } from '@astrojs/starlight/route-data';
import { symbolKinds } from '../scripts/symbol-kinds.mjs';
import { getDocsSection } from './lib/docs-sections.mjs';

type SidebarEntry = StarlightRouteData['sidebar'][number];
type SidebarGroup = Extract<SidebarEntry, { type: 'group' }>;

const articleGroups: Record<string, Record<string, [slug: string, label: string][]>> = {
  tutorials: {
    'Block Wallhack case study': [
      ['block-wallhack-lab', 'Block Wallhack: test the decision before touching the engine'],
      ['block-wallhack-visibility-grid', 'Block Wallhack: test partial visibility with a sample grid'],
      ['block-wallhack-slot-cache', 'Block Wallhack: invalidate a cache when a player slot is reused'],
      ['block-wallhack-debug-trace', 'Block Wallhack: use logs to locate the failing stage'],
      ['block-wallhack-sound-lab', 'Block Wallhack: test sound delivery separately from visibility'],
    ],
    'First AMX Mod X plugin': [
      ['amxx-scripting-course', 'AMX Mod X scripting course'],
      ['amxx-pawn-language-basics', 'Learn Pawn language basics'],
      ['amxx-before-your-first-plugin', 'Get ready'],
      ['amxx-first-plugin', 'Build your first plugin'],
      ['amxx-first-map-plugin', 'Run on one map'],
    ],
    'GoldSrc coordinates': [
      ['amxx-first-view-vectors', 'Build your first view vectors'],
    ],
    'AMX Mod X practice': [
      ['amxx-command-arguments', 'Handle command arguments'],
      ['amxx-vscode-workflow', 'Build in VS Code'],
      ['amxxpack-first-build', 'Build one plugin with AMXXPack'],
      ['amxx-count-death-messages', 'Count game events'],
      ['amxx-first-round-log-event', 'Observe round-start logs'],
      ['amxx-course-rounds-file', 'Save the round counter to a file'],
      ['amxx-course-rounds-http', 'Check the round counter over HTTP'],
      ['amxx-course-rounds-udp', 'Exchange the round count over UDP'],
      ['amxx-first-engine-and-game-dll-calls', 'Call GoldSrc APIs from Pawn'],
      ['amxx-first-fakemeta-forward', 'Observe client entry with Fakemeta'],
      ['amxx-first-ham-spawn-hook', 'Observe a player spawn with Ham'],
      ['amxx-watch-a-setting', 'Watch a ConVar'],
    ],
    'Metamod C++': [
      ['metamod-cpp-setup', 'Set up the lab'],
      ['metamod-first-plugin', 'Build a Metamod plugin'],
      ['metamod-observe-first-map-callback', 'Observe a map callback'],
    ],
  },
  guides: {
    'Block Wallhack case study': [
      ['block-wallhack-staging', 'Stage a Block Wallhack deployment'],
      ['block-wallhack-config-rollout', 'Roll out visibility settings one channel at a time'],
      ['block-wallhack-compatibility', 'Build a compatibility matrix for a GoldSrc filter'],
      ['block-wallhack-latency-test', 'Measure the cost of a visibility filter'],
      ['block-wallhack-incident-report', 'Triage a GoldSrc plugin incident by phase'],
      ['block-wallhack-version-notifier', 'Design a non-blocking plugin version notifier'],
    ],
    'Data': [
      ["amxx-audit-trie-keys", "Audit keys in a Trie"],
    ],
    'Players & entities': [
      ['amxx-player-session-state', 'Track a player session'],
      ['amxx-player-task-ids', 'Separate player timers'],
      ['amxx-detect-button-press', 'Detect one button press'],
      ['amxx-find-entity-under-crosshair', 'Find the aimed entity'],
      ['rehlds-edit-map-entities', 'Edit map entities with ReHLDS'],
      ['goldsrc-compare-hud-text', 'Compare HUD text in game'],
    ],
    'Engine and Game DLL': [
      ['amxx-fakemeta-ham-returns', 'Read native and hook results'],
      ['amxx-replace-pdata-offsets', 'Replace hardcoded pdata offsets'],
      ['goldsrc-trace-fakemeta-ham-calls', 'Trace a Fakemeta or Ham call'],
    ],
    'Vectors & angles': [
      ['amxx-shortest-yaw-turn', 'Turn by the shortest yaw'],
      ['amxx-pick-or-place-at-crosshair', 'Pick or place at the crosshair'],
      ['amxx-check-hull-clearance', 'Check hull clearance'],
      ['amxx-slide-along-hit-surface', 'Slide a prop along a surface'],
      ['amxx-choose-entity-base-class', 'Choose an entity base class'],
      ['amxx-local-offsets-and-view-cones', 'Use offsets & view cones'],
      ['goldsrc-choose-vector-angle-apis', 'Choose a vector conversion API'],
    ],
    'Server performance': [
      ['amxx-drain-a-bounded-work-queue', 'Drain a bounded work queue'],
      ['amxx-cache-hot-hook-inputs', 'Cache hot-hook inputs'],
      ['amxx-optimize-add-to-full-pack', 'Keep AddToFullPack cheap'],
      ['amxx-flush-round-stats', 'Write round statistics'],
      ['goldsrc-measure-server-frame-stability', 'Measure frame stability'],
      ['goldsrc-compare-client-traffic', 'Compare client traffic'],
    ],
    'Server diagnostics': [
      ['rehlds-check-steam-server-visibility', 'Check Steam server visibility'],
    ],
    HTTP: [
      ['amxx-check-http-response', 'Check an HTTP response'],
      ['amxx-easy-http-post-to-player', 'POST and handle the reply'],
    ],
    'Settings & access': [
      ["amxx-validate-map-choices", "Validate a map list"],
      ['amxx-read-cvars-after-configs', 'Read ConVars after config'],
      ['amxx-parse-quoted-settings', 'Parse quoted settings'],
      ['amxx-read-server-environment', 'Read a server launch setting'],
      ['amxx-restrict-admin-commands', 'Restrict admin commands'],
      ['amxx-pawn-bit-flags', 'Combine Pawn bit flags'],
    ],
    Data: [
      ['amxx-sqlite-round-counter-crud', 'Store a round counter in SQLite'],
      ['amxx-sqlx-password-from-environment', 'Read a database password from the environment'],
    ],
    'Resource cleanup': [
      ["amxx-format-with-overlapping-buffers", "Format into an overlapping buffer"],
      ['amxx-reuse-compiled-regex', 'Reuse a compiled regex'],
      ['amxx-close-file-handles', 'Close file handles'],
      ['amxx-menu-handle-lifetime', 'Destroy menu handles'],
      ['amxx-module-resource-cleanup', 'Release module resources'],
    ],
    'Editors & debugging': [
      ["amxx-inspect-loaded-plugin-metadata", "Inspect loaded plugin metadata"],
      ['amxx-vscode-extensions', 'Choose a VS Code extension'],
      ['amxx-mrcatoff-extension', 'Set up MrCatOff’s extension'],
      ['amxx-use-compiler-options', 'Use AMX Mod X compiler options'],
      ['amxxpack-guide', 'Build with amxxpack'],
      ['amxxpack-release-output', 'Stage an AMXXPack release'],
      ['amxx-spider-online-compiler', 'Try Pawn in Spider'],
      ['amxx-debugger-guide', 'Debug Pawn plugins'],
      ['goldsrc-monitor-plugin-debugging', 'Inspect GoldSrc client state'],
    ],
    'Migration & loading': [
      ['amxx-migrate-182-to-110', 'Migrate from AMXX 1.8.2'],
      ['amxx-plugin-wont-load', 'Fix AMXX load errors'],
      ['metamod-plugin-wont-load', 'Fix Metamod load errors'],
    ],
  },
  concepts: {
    'Block Wallhack case study': [
      ['block-wallhack', 'Start the Block Wallhack series'],
      ['block-wallhack-history', 'Block Wallhack: From the first post to version 8'],
      ['block-wallhack-contributors', 'The people behind Block Wallhack'],
      ['block-wallhack-architecture', 'Block Wallhack as a replication filter'],
      ['block-wallhack-evolution', 'What changed across Block Wallhack versions'],
      ['block-wallhack-versions', 'Block Wallhack version and dependency index'],
      ['block-wallhack-components', 'Block Wallhack v8 component index'],
      ['block-wallhack-test-matrix', 'Visibility filter regression matrix'],
      ['block-wallhack-diagnostics', 'Visibility filter state and diagnostic fields'],
      ['block-wallhack-evidence', 'Block Wallhack evidence and attribution index'],
    ],
    'Lifecycles': [
      ["amxx-menu-item-identity", "AMXX menu item identity"],
    ],
    'Start here': [
      ['goldsrc-server-plugin-layers', 'GoldSrc server layers'],
      ['goldsrc-server-scripting-history', 'History of GoldSrc scripting'],
      ['goldsrc-engine-updater-history', 'Why Engine Updater existed'],
      ['amxx-glossary', 'AMX Mod X glossary'],
      ['amxx-pawn-declarations-and-tags', 'Pawn declarations & tags'],
      ['amxx-pawn-reference-vs-copy', 'Values, references and copies in Pawn'],
      ['pawn-string-returns', 'Returning a string from Pawn'],
      ['pawn-packed-and-unpacked-strings', 'Packed and unpacked strings'],
      ['amxx-pawn-format-strings', 'Pawn format strings'],
      ['pawn-enum-steps', 'Custom Pawn enum steps'],
      ['metamod-sdk-and-module-choices', 'Metamod SDKs & modules'],
    ],
    'Engine & hooks': [
      ['goldsrc-vectors-and-angle-units', 'Vectors, angles & radians'],
      ['goldsrc-air-acceleration', 'How air acceleration works'],
      ['amxx-grab-depth-and-movement', 'How Grab plugins move entities'],
      ['amxx-third-person-camera-collision', 'How third-person cameras avoid walls'],
      ['regamedll-entity-classes', 'ReGameDLL_CS entity classes'],
      ['regamedll-entity-factory-index', 'Entity factory index'],
      ['amxx-entity-creation-failure', 'When entity creation can return zero'],
      ['amxx-fakemeta-entity-gamedata', 'Entity fields and gamedata'],
      ['goldsrc-call-path-into-pawn', 'From GoldSrc to Pawn'],
      ['goldsrc-addtofullpack-per-viewer', 'Per-viewer entity snapshots'],
      ['amxx-render-effects-and-state', 'Rendering fields and effects'],
      ['goldsrc-map-resource-lists', 'Map resource lists and FastDL'],
      ['goldsrc-client-file-consistency', 'Client file consistency checks'],
      ['goldsrc-server-frame-budget', 'What blocks a frame?'],
      ['amxx-pawn-and-native-performance', 'Pawn or native code?'],
      ['pawn-bit-operations-performance', 'When bit tricks are worth it'],
      ['amxx-events-and-message-hooks', 'Events vs. message hooks'],
      ['amxx-voice-routing-chatadditions', 'ChatAdditions voice routing'],
      ['amxx-map-manager-vote-pipeline', 'Map Manager voting pipeline'],
      ['amxx-map-manager-time-window-lists', 'Map Manager time-window lists'],
      ['amxx-map-manager-online-checker', 'Map Manager population checks'],
      ['amxx-mapbalance-round-layouts', 'MapBalance round layouts'],
      ['redeathmatch-tickets-hud-layout', 'ReDeathmatch ticket HUD'],
    ],
    'Next21Team case studies': [
      ['next21-kart-racing-checkpoint-state', 'Kart Racing checkpoints and laps'],
      ['next21-kart-racing-physics', 'Kart Racing driving physics'],
      ['next21-kart-racing-sprite-ui', 'Kart Racing camera and interface'],
      ['next21-lifebar-per-viewer-sprites', 'Lifebar per-viewer sprites'],
    ],
    'Mistrick case studies': [
      ["amxx-map-manager-recent-map-blocklist", "Map Manager recent-map rules"],
      ["amxx-map-manager-rtv-threshold", "Map Manager RTV thresholds"],
      ['amxx-map-manager-graphical-vote', 'Map Manager graphical vote'],
      ['amxx-client-signals-and-moderation', 'Client signals and moderation'],
    ],
    'In-game map editors': [
      ['amxx-blockmaker-necro', 'How classic Blockmaker works'],
      ['amxx-modern-blockmaker-editors', 'Compare newer Blockmaker editors'],
      ['amxx-box-with-boxes-world-space-editor', 'Box With Boxes world editor'],
    ],
    'Custom weapons and HUD': [
      ['goldsrc-custom-weapon-evolution', 'Evolution of custom weapons'],
      ['goldsrc-weaponlist-inventory-hud', 'WeaponList, inventory and HUD'],
      ['amxx-snowball-weapon-identity', 'How Snowball reuses a knife'],
    ],
    'Hedgehog Fog case studies': [
      ["hedgehog-fog-custom-event-dispatch", "Modding Kit typed events"],
      ["hedgehog-fog-modding-kit-state-scope", "Modding Kit state instances"],
      ["hedgehog-fog-player-effect-lifetime", "Modding Kit timed player effects"],
      ['hedgehog-fog-modding-kit-entity-lifecycle', 'Modding Kit entity lifecycle'],
      ['hedgehog-fog-particle-effect-lifecycle', 'Modding Kit particle effects'],
      ['hedgehog-fog-zombie-panic-infection-events', 'Zombie Panic infection events'],
      ['hedgehog-fog-zombie-panic-sprite-crosshair', 'Zombie Panic sprite crosshairs'],
      ['hedgehog-fog-zombie-panic-objective-markers', 'Zombie Panic objective markers'],
    ],
    Lifecycles: [
      ['amxx-forward-lifecycle', 'Plugin & player lifecycle'],
      ['amxx-client-identity', 'Client identity'],
      ['goldsrc-callbacks-and-deferred-work', 'Deferred callbacks'],
      ['amxx-hltv-autorecord', 'How HLTV AutoRecord works'],
      ['amxx-nvault-key-value', 'What to store in nVault'],
      ['amxx-resource-ownership', 'Resource ownership'],
      ['amxx-native-providers', 'Pawn native providers'],
      ['amxx-xvars', 'Share a scalar with xvars'],
    ],
    Configuration: [
      ['amxx-cvars-or-config-files', 'ConVars vs. config files'],
      ['amxx-map-config-lifecycle', 'When configs run'],
      ['amxx-cvar-reading-and-binding', 'Read or bind ConVars'],
      ['amxx-cvar-pointer-handles', 'Opaque ConVar handles'],
    ],
    'Compilers & tools': [
      ['amxxpack-build-and-runtime', 'How AMXXPack fits'],
      ['amxx-compilation-pipeline', 'How Pawn compiles'],
      ['amxx-how-pawn-playground-works', 'How Pawn Playground works'],
      ['amxx-version-comparison', 'Compare AMXX versions'],
      ['amxx-nova-pawn-compiler', 'AMXX Nova Pawn Compiler'],
      ['amxx-tooling-survey', 'Compare Pawn tools'],
      ['amxx-tooling-history', 'History of Pawn tools'],
      ['amxx-ai-assisted-workflow', 'AI-assisted development'],
      ['goldsrc-alternative-plugin-languages', 'Other plugin languages'],
    ],
  },
};

function groupArticlesFromSection(entries: SidebarEntry[], section: string, base: string): SidebarEntry[] {
  const groups = articleGroups[section];
  if (!groups) return entries;

  const prefix = base.replace(/[/]$/, '') + '/' + section;
  const overview: SidebarEntry[] = [];
  const articles = new Map<string, Extract<SidebarEntry, { type: 'link' }>>();
  const other: SidebarEntry[] = [];
  for (const entry of entries) {
    const href = entry.type === 'link' ? entry.href.replace(/[/]$/, '') : '';
    if (entry.type === 'link' && href === prefix) {
      overview.push({ ...entry, attrs: { ...entry.attrs, 'data-article-overview': '' } });
    } else if (entry.type === 'link' && href.startsWith(prefix + '/')) {
      articles.set(href.slice(prefix.length + 1), entry);
    } else other.push(entry);
  }

  const isCurrent = (entry: SidebarEntry): boolean =>
    entry.type === 'link' ? entry.isCurrent : entry.entries.some(isCurrent);
  const group = (label: string, entries: SidebarEntry[], open = false): SidebarGroup => ({
    type: 'group', label, entries, collapsed: !(open || entries.some(isCurrent)), badge: undefined,
  });

  const grouped = Object.entries(groups).flatMap(([label, slugs], index) => {
    const matches = slugs.flatMap(([slug, label]) => {
      const article = articles.get(slug);
      articles.delete(slug);
      return article ? [{ ...article, label }] : [];
    });
    return matches.length ? [group(label, matches, index === 0 && overview.some(isCurrent))] : [];
  });

  // Preserve visibility of newly published articles until they are categorized.
  const ungrouped = [...articles.values(), ...other];
  return [...overview, ...grouped, ...(ungrouped.length ? [group('More articles', ungrouped)] : [])];
}

function groupReferenceProjects(entries: SidebarEntry[]): SidebarEntry[] {
  const projects = entries.flatMap(entry =>
    entry.type === 'group' && entry.label === 'Third-party AMX Mod X extensions' ? entry.entries : [entry]);
  const group = (label: string, names: string[], collapsed: boolean): SidebarGroup => ({
    type: 'group',
    label,
    entries: names.flatMap(name => projects.filter(project => project.type === 'group' && project.label === name)),
    collapsed,
    badge: undefined,
  });
  const pawn = group('AMX Mod X plugins · Pawn', ['AMX Mod X', 'ReAPI', 'AmxxEasyHttp', 'Half-Life WeaponMod', 'Half-Life Stocks', 'AddToFullPack Manager', 'EnvironmentVariables'], false);
  const native = group('Native plugins and SDKs · C/C++', ['Metamod', 'Valve Half-Life SDK', 'ReHLDS', 'ReGameDLL_CS'], true);
  const grouped = new Set([...pawn.entries, ...native.entries]);
  return [...projects.filter(project => !grouped.has(project)), pawn, native];
}

type SidebarLink = Extract<SidebarEntry, { type: 'link' }>;
type ReferenceIndex = {
  files: Map<string, SidebarLink[]>;
  neighbors?: Map<string, { prev?: SidebarLink; next?: SidebarLink }>;
};

const pathnameFor = (href: string) => encodeURI(href).replace(/\/$/, '');
const buildIndex = async (): Promise<ReferenceIndex> => {
  const files = new Map<string, SidebarLink[]>();
  const entries = await getCollection('docs', ({ id, data }) =>
    id.startsWith('reference/') && !data.draft && Boolean(data.sidebar.attrs['data-symbol-kind']));
  const base = import.meta.env.BASE_URL.replace(/\/$/, '');
  const collator = new Intl.Collator('en');
  // Match Starlight's ordering: explicit weight, then the entry slug.
  entries.sort((a, b) => (a.data.sidebar.order ?? Number.MAX_VALUE) -
    (b.data.sidebar.order ?? Number.MAX_VALUE) || collator.compare(a.id, b.id));
  for (const { id, data } of entries) {
    const href = `${base}/${id}/`;
    const parent = pathnameFor(href.slice(0, href.lastIndexOf('/', href.length - 2)));
    const symbols = files.get(parent) ?? [];
    const badge = data.sidebar.badge;
    symbols.push({
      type: 'link', href, label: data.sidebar.label ?? data.title, isCurrent: false, attrs: data.sidebar.attrs,
      badge: typeof badge === 'string' ? { text: badge, variant: 'default' } : badge,
    });
    files.set(parent, symbols);
  }
  return { files };
};

// Dev content can change without restarting the server. Cache only in builds.
let referenceIndex: Promise<ReferenceIndex> | undefined;
function getReferenceIndex() {
  return import.meta.env.DEV ? buildIndex() : (referenceIndex ??= buildIndex());
}

function referenceNeighbors(index: ReferenceIndex, entries: SidebarEntry[]) {
  if (index.neighbors) return index.neighbors;
  const links: SidebarLink[] = [];
  function visit(entries: SidebarEntry[]) {
    for (const entry of entries) {
      if (entry.type === 'group') visit(entry.entries);
      else {
        links.push({ ...entry, isCurrent: false });
        if (entry.attrs['data-file-catalog'] === 'true') links.push(...index.files.get(pathnameFor(entry.href)) ?? []);
      }
    }
  }
  visit(entries);
  return index.neighbors = new Map(links.map((link, i) => [pathnameFor(link.href), { prev: links[i - 1], next: links[i + 1] }]));
}

function showCurrentInclude(entries: SidebarEntry[], symbols: Map<string, SidebarLink[]>, pathname: string, activePath: string): SidebarEntry[] {
  let currentInclude: SidebarGroup | undefined;

  function catalog(entries: SidebarEntry[]): SidebarEntry[] {
    return entries.map((entry): SidebarEntry => {
      if (entry.type === 'group') {
        const [only] = entry.entries;
        if (entry.entries.length === 1 && only?.type === 'link' && only.attrs['data-file-catalog'] === 'true') {
          return catalog([only])[0];
        }
        const previousInclude = currentInclude;
        const entries = catalog(entry.entries);
        return { ...entry, entries, collapsed: entry.collapsed && previousInclude === currentInclude };
      }
      if (entry.attrs['data-file-catalog'] !== 'true') return entry;
      const path = pathnameFor(entry.href);
      if (pathname !== path && !pathname.startsWith(path + '/')) return entry;
      const members = symbols.get(path) ?? [];
      if (!members.length) return entry;
      const current = members.findIndex(child => pathnameFor(child.href) === activePath);
      // Large C++ headers still have their full declaration list on the file overview.
      const large = !entry.label.endsWith('.inc') && members.length >= 100;
      const visible = large ? (current < 0 ? [] : members.slice(Math.max(0, current - 12), current + 13)) : members;
      const entriesByKind = Object.groupBy(visible, child => String(child.attrs['data-symbol-kind'] ?? ''));
      const sections = Object.entries(symbolKinds).flatMap(([kind, { heading }]): SidebarGroup[] => {
        const entries = entriesByKind[kind]?.map(child => ({ ...child, isCurrent: pathnameFor(child.href) === activePath }));
        return entries?.length ? [{ type: 'group', label: heading, entries, collapsed: !entries.some(child => child.isCurrent), badge: undefined }] : [];
      });
      if (sections.length && current === -1) sections[0].collapsed = false;
      const fileOverview = { ...entry, label: 'File overview', attrs: { ...entry.attrs, 'data-file-overview': '' } };
      currentInclude = { type: 'group', label: entry.label, badge: undefined, collapsed: false, entries: [fileOverview, ...sections] };
      return { ...entry, isCurrent: false };
    });
  }

  const navigation = catalog(entries);
  if (!currentInclude) return navigation;
  return [currentInclude, { type: 'group', label: 'API Reference', collapsed: true, entries: navigation.map(entry =>
    entry.type === 'link' && /\/reference\/?$/.test(entry.href) ? { ...entry, label: 'All SDKs' } : entry), badge: undefined }];
}

export const onRequest = defineRouteMiddleware(async ({ locals, url }) => {
  const route = locals.starlightRoute;
  // Blog navigation is managed by starlight-blog.
  if (/^blog(?:[/]|$)/.test(route.id)) return;
  const base = import.meta.env.BASE_URL;
  const section = getDocsSection(url.pathname, base);
  const sectionGroup = route.sidebar.find((entry): entry is SidebarGroup =>
    entry.type === 'group' && entry.label === section?.label);
  const entries = sectionGroup?.entries ?? [];
  const isReference = section?.slug === 'reference';
  const pathname = url.pathname.replace('/source/', '/reference/').replace(/\/$/, '');
  if (isReference) {
    const index = await getReferenceIndex();
    const activePath = url.pathname.replace(/\/$/, '');
    route.sidebar = showCurrentInclude(groupReferenceProjects(entries), index.files, pathname, activePath);
    // Keep prev/next in the same section and order as the full Starlight tree,
    // including the declaration pages that are no longer in its global sidebar.
    const pagination = referenceNeighbors(index, entries).get(activePath);
    if (pagination) {
      if (route.entry.data.prev === undefined) route.pagination.prev = pagination.prev;
      if (route.entry.data.next === undefined) route.pagination.next = pagination.next;
    }
  } else route.sidebar = groupArticlesFromSection(entries, section?.slug ?? '', base);
  route.hasSidebar &&= entries.length > 0;

  // Keep the original page order within each section.
  const { prev, next } = route.pagination;
  const crossesSection = (href: string) => {
    const target = new URL(href, url);
    const targetSection = target.origin === url.origin && getDocsSection(target.pathname, base);
    return section && targetSection && targetSection !== section;
  };
  route.pagination = {
    prev: prev && crossesSection(prev.href) ? undefined : prev,
    next: next && crossesSection(next.href) ? undefined : next,
  };

  // Reference pages are excluded from the view modes, but the plugin still offers
  // switcher links based on the page id. Drop them so they never point to a
  // route that was not generated.
  if (isReference) {
    locals.starlightViewModes = {
      ...locals.starlightViewModes,
      modes: locals.starlightViewModes.modes.filter(mode => mode.name === 'default'),
    };
  }
});
