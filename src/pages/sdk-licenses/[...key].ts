import type { APIRoute } from 'astro';
import { notices } from '../../lib/generated-provenance.mjs';

export function getStaticPaths() {
  return Object.keys(notices).map(key => ({ params: { key: key.replace(/^([^/]+)\/[^/]+\//, '$1/') }, props: { key } }));
}

export const GET: APIRoute = async ({ props }) => {
  const text = await (notices as Record<string, () => Promise<string>>)[props.key]();
  return new Response(text, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
