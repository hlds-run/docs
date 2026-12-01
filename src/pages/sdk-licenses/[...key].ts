import type { APIRoute } from 'astro';
import { notices } from '../../lib/generated-provenance.mjs';

export function getStaticPaths() {
  return Object.keys(notices).map(key => ({ params: { key } }));
}

export const GET: APIRoute = async ({ params }) => {
  const text = await (notices as Record<string, () => Promise<string>>)[params.key!]();
  return new Response(text, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
