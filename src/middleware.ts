import { defineMiddleware } from 'astro:middleware';
import { decodeHTML } from 'entities';
import { topicSlug, topicUrl } from './lib/article-topics.mjs';
import { enhanceArticleReading } from './lib/article-reading.mjs';

const deaconScript = '<script src="https://heydeacon.com/widget/v1/loader.js" data-key="pk_7YAU4mtSsawIePURdyhARgPnnHg4RA5xbKcuMrVY" async></script>';

export const onRequest = defineMiddleware(async ({ url }, next) => {
  const response = await next();
  if (!response.body || !response.headers.get('content-type')?.startsWith('text/html')) {
    return response;
  }

  let html = await response.text();
  const base = import.meta.env.BASE_URL.replace(/\/$/, '');
  const blogPath = `${base}/blog`;
  if (url.pathname === blogPath || url.pathname.startsWith(`${blogPath}/`)) {
    // The blog plugin renders these text-only anchors on both cards and full posts.
    // Keep its native tag routes available for links shared before topics existed.
    html = html.replace(/<a\b([^<>]*)>([^<>]*)<\/a>/gi, (anchor, attrs: string, label: string) => {
      const classes = /\sclass="([^"]*)"/.exec(attrs)?.[1]?.split(/\s+/);
      const href = /\shref="([^"]*)"/.exec(attrs)?.[1];
      if (!classes?.includes('sl-blog-tag') || !href?.startsWith(`${blogPath}/tags/`)) return anchor;
      const topic = topicSlug(decodeHTML(label.trim()));
      if (!topic) return anchor;
      return `<a${attrs.replace(/\shref="[^"]*"/, ` href="${topicUrl(base, topic)}"`)}>${label}</a>`;
    });
  }
  html = enhanceArticleReading(html, url.pathname.slice(base.length));
  const headers = new Headers(response.headers);
  headers.delete('content-length');

  // Do not execute third-party widgets alongside local plugin source.
  const privateTool = url.pathname.replace(/\/$/, '') === `${base}/tools/pawn-dictionary`;
  const body = privateTool ? html : html.replace(/<\/body>(?=\s*<\/html>\s*$)/i, `${deaconScript}$&`);
  return new Response(body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
});
