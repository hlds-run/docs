import { defineRouteMiddleware, type StarlightRouteData } from '@astrojs/starlight/route-data';
import { symbolKinds } from '../scripts/symbol-kinds.mjs';

type SidebarEntry = StarlightRouteData['sidebar'][number];
type SidebarGroup = Extract<SidebarEntry, { type: 'group' }>;

function groupReferenceProjects(entries: SidebarEntry[]): SidebarEntry[] {
  return entries.map(entry => {
    if (entry.type !== 'group' || entry.label !== 'API Reference') return entry;

    const projects = entry.entries.flatMap(child =>
      child.type === 'group' && child.label === 'Third-party AMX Mod X extensions' ? child.entries : [child]);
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
    return { ...entry, entries: [...projects.filter(project => !grouped.has(project)), pawn, native] };
  });
}

function showCurrentInclude(entries: SidebarEntry[], pathname: string): SidebarEntry[] {
  let currentInclude: SidebarGroup | undefined;

  function catalog(entries: SidebarEntry[]): SidebarEntry[] {
    return entries.flatMap((entry): SidebarEntry[] => {
      if (entry.type === 'link') return [entry];

      const overview = entry.entries.find(child =>
        child.type === 'link' && /\/reference\/[^/]+\/[^/]+\/.+\.(?:inc|h|hh|hpp|hxx|c|cc|cpp|cxx)\/?$/.test(child.href));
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
      const largeHeader = !route.endsWith('.inc') && entry.entries.length > 100;
      const visible = largeHeader
        ? [overview, ...(current < 0 ? [] : entry.entries.slice(Math.max(0, current - 12), current + 13).filter(child => child !== overview))]
        : entry.entries;
      const entriesByKind = Object.groupBy(visible, child => child.type === 'link'
        ? String(child.attrs['data-symbol-kind'] ?? '') : '');
      const sections = Object.entries(symbolKinds).flatMap(([kind, { heading }]): SidebarGroup[] => {
        const entries = entriesByKind[kind];
        return entries?.length ? [{ type: 'group', label: heading, entries, collapsed: true, badge: undefined }] : [];
      });
      if (sections.length && !entry.entries.some(child => child.type === 'link' && child.isCurrent && child !== overview)) {
        sections[0].collapsed = false;
      }

      // Surface the current include above the catalog so its symbols have only two levels of nesting.
      currentInclude = { ...entry, label: overview.label, collapsed: false, entries: [...(entriesByKind[''] ?? []), ...sections] };
      // Keep the overview available when browsing other includes in the catalog.
      return [{ ...overview, isCurrent: false }];
    });
  }

  const navigation = catalog(entries);
  return currentInclude ? [currentInclude, ...navigation] : navigation;
}

export const onRequest = defineRouteMiddleware(({ locals, url }) => {
  const pathname = url.pathname.replace('/source/', '/reference/').replace(/\/$/, '');
  const isReference = /\/reference(?:\/|$)/.test(pathname);
  const { sidebar } = locals.starlightRoute;
  // Group only the rendered reference sidebar, preserving Starlight's pagination order.
  locals.starlightRoute.sidebar = showCurrentInclude(isReference ? groupReferenceProjects(sidebar) : sidebar, pathname);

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
