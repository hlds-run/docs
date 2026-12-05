import type { APIRoute } from 'astro';
import { catalog, playgroundIncludeJson } from '../../lib/playground-include-endpoints';

export const GET: APIRoute = () => playgroundIncludeJson({
  packages: catalog.map(({ manifest }) => manifest),
});
