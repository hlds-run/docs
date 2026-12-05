import type { APIRoute } from 'astro';
import { catalog, playgroundIncludeJson, readPlaygroundIncludeBundle } from '../../lib/playground-include-endpoints';

export function getStaticPaths() {
  return catalog.map(item => ({ params: { package: item.manifest.id }, props: { item } }));
}

export const GET: APIRoute = async ({ props }) =>
  playgroundIncludeJson(await readPlaygroundIncludeBundle(props.item));
