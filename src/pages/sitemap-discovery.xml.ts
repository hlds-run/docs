import { getCollection } from 'astro:content';
import type { APIRoute } from 'astro';
import { escapeText } from 'entities';
import { collectTopics } from '../lib/article-topics.mjs';
import { toolCatalog } from '../lib/tool-catalog.mjs';

// A small, separately measurable submission for reader entry points. The
// standard sitemap index still covers the full set of canonical site pages.
export const GET: APIRoute = async ({ site }) => {
  const base = import.meta.env.BASE_URL.replace(/\/$/, '');
  const topics = collectTopics(await getCollection('docs', ({ data }) => !data.draft));
  const routes = ['', 'tutorials', 'guides', 'concepts', 'reference', 'tools', 'topics',
    ...Object.keys(toolCatalog).map(key => 'tools/' + key),
    ...topics.map(({ slug }) => 'topics/' + slug),
  ];
  const entries = [...new Set(routes)].sort().map(route =>
    `  <url><loc>${escapeText(new URL(`${base}/${route ? route + '/' : ''}`, site).href)}</loc></url>`);
  return new Response(['<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">', ...entries, '</urlset>', '',
  ].join('\n'), { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
};
