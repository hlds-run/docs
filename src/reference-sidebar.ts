import { defineRouteMiddleware, type StarlightRouteData } from '@astrojs/starlight/route-data';
import { symbolKinds } from '../scripts/symbol-kinds.mjs';
import { getDocsSection } from './lib/docs-sections.mjs';

type SidebarEntry = StarlightRouteData['sidebar'][number];
type SidebarGroup = Extract<SidebarEntry, { type: 'group' }>;

const articleGroups: Record<string, Record<string, string[]>> = {
  tutorials: {
    'AMX Mod X: first plugin': [
      'amxx-before-your-first-plugin', 'amxx-first-plugin',
    ],
    'AMX Mod X: practice': [
      'amxx-command-arguments', 'amxx-vscode-workflow',
      'amxx-count-death-messages', 'amxx-watch-a-setting',
    ],
    'Metamod: C++': [
      'metamod-cpp-setup', 'metamod-first-plugin',
    ],
  },
  guides: {
    'Players and entities': [
      'amxx-player-session-state', 'amxx-find-entity-under-crosshair',
    ],
    'HTTP requests': [
      'amxx-check-http-response', 'amxx-easy-http-post-to-player',
    ],
    'Settings and permissions': [
      'amxx-read-cvars-after-configs', 'amxx-restrict-admin-commands',
    ],
    'Resource cleanup': [
      'amxx-close-file-handles', 'amxx-menu-handle-lifetime', 'amxx-module-resource-cleanup',
    ],
    'Editors, builds and debugging': [
      'amxx-vscode-extensions', 'amxx-mrcatoff-extension', 'amxxpack-guide',
      'amxx-spider-online-compiler', 'amxx-debugger-guide',
    ],
    'Migration and loading': [
      'amxx-migrate-182-to-110', 'metamod-plugin-wont-load',
    ],
  },
  concepts: {
    'Start here': [
      'goldsrc-server-plugin-layers', 'amxx-glossary', 'metamod-sdk-and-module-choices',
    ],
    'Engine calls and hooks': [
      'goldsrc-call-path-into-pawn', 'amxx-events-and-message-hooks',
    ],
    'Lifecycles and ownership': [
      'amxx-forward-lifecycle', 'amxx-client-identity',
      'goldsrc-callbacks-and-deferred-work', 'amxx-resource-ownership',
    ],
    'Configuration and ConVars': [
      'amxx-cvars-or-config-files', 'amxx-map-config-lifecycle', 'amxx-cvar-reading-and-binding',
    ],
    'Compilation and tooling': [
      'amxx-compilation-pipeline', 'amxx-tooling-survey', 'amxx-tooling-history',
      'amxx-ai-assisted-workflow', 'goldsrc-alternative-plugin-languages',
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
    if (href === prefix) overview.push(entry);
    else if (entry.type === 'link' && href.startsWith(prefix + '/')) {
      articles.set(href.slice(prefix.length + 1), entry);
    } else other.push(entry);
  }

  const isCurrent = (entry: SidebarEntry): boolean =>
    entry.type === 'link' ? entry.isCurrent : entry.entries.some(isCurrent);
  const group = (label: string, entries: SidebarEntry[], open = false): SidebarGroup => ({
    type: 'group', label, entries, collapsed: !(open || entries.some(isCurrent)), badge: undefined,
  });

  const grouped = Object.entries(groups).flatMap(([label, slugs], index) => {
    const matches = slugs.flatMap(slug => {
      const article = articles.get(slug);
      articles.delete(slug);
      return article ? [article] : [];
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
  const pawn = group('AMX Mod X plugins · Pawn', ['AMX Mod X', 'ReAPI', 'AmxxEasyHttp'], false);
  const native = group('Native plugins and SDKs · C/C++', ['Metamod', 'Valve Half-Life SDK', 'ReHLDS', 'ReGameDLL_CS'], true);
  const grouped = new Set([...pawn.entries, ...native.entries]);
  return [...projects.filter(project => !grouped.has(project)), pawn, native];
}

function showCurrentInclude(entries: SidebarEntry[], pathname: string): SidebarEntry[] {
  let currentInclude: SidebarGroup | undefined;

  function catalog(entries: SidebarEntry[]): SidebarEntry[] {
    return entries.flatMap((entry): SidebarEntry[] => {
      if (entry.type === 'link') return [entry];

      const overview = entry.entries.find(child =>
        child.type === 'link' && child.attrs['data-file-catalog'] === 'true');
      if (overview?.type !== 'link') {
        const previousInclude = currentInclude;
        const entries = catalog(entry.entries);
        // The current include is rendered above the catalog. Keep its parent groups open.
        return [{ ...entry, entries, collapsed: entry.collapsed && currentInclude === previousInclude }];
      }

      const route = overview.href.replace(/\/$/, '');
      if (pathname !== route && !pathname.startsWith(route + '/')) return [overview];

      // Large C++ headers list every declaration in the file catalog. Keep
      // nearby declarations in the sidebar without repeating hundreds of links on each page.
      const current = entry.entries.findIndex(child => child.type === 'link' && child.isCurrent && child !== overview);
      const largeHeader = !overview.label.endsWith('.inc') && entry.entries.length > 100;
      const visible = largeHeader
        ? [overview, ...(current < 0 ? [] : entry.entries.slice(Math.max(0, current - 12), current + 13).filter(child => child !== overview))]
        : entry.entries;
      const entriesByKind = Object.groupBy(visible, child => child.type === 'link'
        ? String(child.attrs['data-symbol-kind'] ?? '') : '');
      const sections = Object.entries(symbolKinds).flatMap(([kind, { heading }]): SidebarGroup[] => {
        const entries = entriesByKind[kind];
        return entries?.length ? [{ type: 'group', label: heading, entries, collapsed: !entries.some(child => child.type === 'link' && child.isCurrent), badge: undefined }] : [];
      });
      if (sections.length && !entry.entries.some(child => child.type === 'link' && child.isCurrent && child !== overview)) {
        sections[0].collapsed = false;
      }

      // Surface the current include above the catalog so its symbols have only two levels of nesting.
      const fileOverview = { ...overview, label: 'File overview', attrs: { ...overview.attrs, 'data-file-overview': '' } };
      const otherLinks = (entriesByKind[''] ?? []).filter(child => child !== overview);
      currentInclude = { ...entry, label: overview.label, collapsed: false, entries: [fileOverview, ...otherLinks, ...sections] };
      // Keep the overview available when browsing other includes in the catalog.
      return [{ ...overview, isCurrent: false }];
    });
  }

  const navigation = catalog(entries);
  if (!currentInclude) return navigation;
  return [currentInclude, { type: 'group', label: 'API Reference', collapsed: true, entries: navigation.map(entry =>
    entry.type === 'link' && /\/reference\/?$/.test(entry.href) ? { ...entry, label: 'All SDKs' } : entry), badge: undefined }];
}

export const onRequest = defineRouteMiddleware(({ locals, url }) => {
  const route = locals.starlightRoute;
  const base = import.meta.env.BASE_URL;
  const section = getDocsSection(url.pathname, base);
  const sectionGroup = route.sidebar.find((entry): entry is SidebarGroup =>
    entry.type === 'group' && entry.label === section?.label);
  const entries = sectionGroup?.entries ?? [];
  const isReference = section?.slug === 'reference';
  const pathname = url.pathname.replace('/source/', '/reference/').replace(/\/$/, '');
  route.sidebar = isReference
    ? showCurrentInclude(groupReferenceProjects(entries), pathname)
    : groupArticlesFromSection(entries, section?.slug ?? '', base);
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
