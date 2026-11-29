import { defineRouteMiddleware, type StarlightRouteData } from '@astrojs/starlight/route-data';
import { symbolKinds } from '../scripts/symbol-kinds.mjs';

type SidebarEntry = StarlightRouteData['sidebar'][number];

function showCurrentInclude(entries: SidebarEntry[], pathname: string): SidebarEntry[] {
  return entries.map(entry => {
    if (entry.type === 'link') return entry;
    const overview = entry.entries.find(child =>
      child.type === 'link' && /\/reference\/amxx\/[^/]+\/plugins\/include\/[^/]+\.inc\/?$/.test(child.href));
    if (overview?.type === 'link') {
      const route = overview.href.replace(/\/$/, '');
      // The complete symbol list belongs to the include being browsed.
      if (pathname !== route && !pathname.startsWith(route + '/')) return overview;
      const entriesByKind = Object.groupBy(entry.entries, child => child.type === 'link'
        ? String(child.attrs['data-symbol-kind'] ?? '') : '');
      const sections = Object.entries(symbolKinds).flatMap(([kind, { heading }]) => {
        const entries = entriesByKind[kind];
        return entries?.length ? [{ type: 'group' as const, label: heading, entries, collapsed: true, badge: undefined }] : [];
      });
      if (sections.length && !entry.entries.some(child => child.type === 'link' && child.isCurrent && child !== overview)) {
        sections[0].collapsed = false;
      }
      return { ...entry, collapsed: false, entries: [...(entriesByKind[''] ?? []), ...sections] };
    }
    return { ...entry, entries: showCurrentInclude(entry.entries, pathname) };
  });
}

export const onRequest = defineRouteMiddleware(({ locals, url }) => {
  const pathname = url.pathname.replace('/source/amxx/', '/reference/amxx/');
  locals.starlightRoute.sidebar = showCurrentInclude(locals.starlightRoute.sidebar, pathname);
});
