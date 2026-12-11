import type { APIRoute } from 'astro';
import { toolCatalog, toolsDescription } from '../lib/tool-catalog.mjs';

export const GET: APIRoute = ({ site }) => {
  const base = import.meta.env.BASE_URL.replace(/\/$/, '');
  const link = (path: string) => new URL(`${base}/${path}`, site).href;
  const lines = [
    '# HLDS.run Docs: browser tools and learning paths',
    '', '> ' + toolsDescription,
    '', '## Browser tools',
    ...Object.entries(toolCatalog).map(([slug, [name, description]]) => `- [${name}](${link('tools/' + slug + '/')}): ${description}`),
    '', '## Learning paths',
    `- [All topics](${link('topics/')}): Browse by subject or difficulty.`,
    `- [Beginner](${link('topics/beginner/')}): First plugins, Pawn basics, and the development setup.`,
    `- [Intermediate](${link('topics/intermediate/')}): Practical Pawn and AMX Mod X workflows.`,
    `- [Advanced](${link('topics/advanced/')}): Engine internals, performance, and advanced plugin design.`,
    '', '## Documentation',
    `- [Documentation index](${link('llms.txt')}): Articles with downloadable Markdown and SDK API reference.`, '',
  ];
  return new Response(lines.join('\n'), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
