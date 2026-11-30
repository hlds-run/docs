import { defineMiddleware } from 'astro:middleware';

const deaconScript = '<script src="https://heydeacon.com/widget/v1/loader.js" data-key="pk_7YAU4mtSsawIePURdyhARgPnnHg4RA5xbKcuMrVY" async></script>';

export const onRequest = defineMiddleware(async (_context, next) => {
  const response = await next();
  if (!response.body || !response.headers.get('content-type')?.startsWith('text/html')) {
    return response;
  }

  const html = await response.text();
  const headers = new Headers(response.headers);
  headers.delete('content-length');

  return new Response(html.replace(/<\/body>(?=\s*<\/html>\s*$)/i, `${deaconScript}$&`), {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
});
