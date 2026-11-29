import { defineRouteMiddleware, type StarlightRouteData } from '@astrojs/starlight/route-data';

type SidebarEntry = StarlightRouteData['sidebar'][number];

function showCurrentInclude(entries: SidebarEntry[], pathname: string): SidebarEntry[] {
  return entries.map(entry => {
    if (entry.type === 'link') return entry;
    const overview = entry.entries.find(child =>
      child.type === 'link' && /\/reference\/amxx\/[^/]+\/plugins\/include\/[^/]+\.inc\/?$/.test(child.href));
    if (overview?.type === 'link') {
      const route = overview.href.replace(/\/$/, '');
      // The complete symbol list belongs to the include being browsed.
      return pathname === route || pathname.startsWith(route + '/') ? entry : overview;
    }
    return { ...entry, entries: showCurrentInclude(entry.entries, pathname) };
  });
}

export const onRequest = defineRouteMiddleware(({ locals, url }) => {
  const pathname = url.pathname.replace('/source/amxx/', '/reference/amxx/');
  locals.starlightRoute.sidebar = showCurrentInclude(locals.starlightRoute.sidebar, pathname);
});
