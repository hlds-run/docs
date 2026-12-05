import { notices } from './generated-provenance.mjs';
import { sources } from './generated-source.mjs';
import { buildPlaygroundIncludeBundle, createPlaygroundIncludeCatalog } from './playground-include-catalog.mjs';

type Manifest = Parameters<typeof createPlaygroundIncludeCatalog>[0][number];
// Only metadata is read eagerly. Each header keeps the existing pinned,
// lazy Source Viewer loader; the catalog response has no source text.
const manifests = import.meta.glob<Manifest>('/sdk/*/*/manifest.json', { eager: true, import: 'default' });
const loaders = sources as Record<string, () => Promise<string>>;
export const catalog = createPlaygroundIncludeCatalog(Object.values(manifests), Object.keys(loaders), Object.keys(notices));

export function readPlaygroundIncludeBundle(sdk: (typeof catalog)[number]) {
  return buildPlaygroundIncludeBundle(sdk, key => loaders[key]());
}

export function playgroundIncludeJson(data: unknown) {
  return new Response(JSON.stringify(data), { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
}
