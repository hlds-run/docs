// Expects a pathname without Astro's deployment base. Keep this in sync with
// the exclusion in the standalone public/docs-analytics.mjs module.
export function isAssetStudioPath(pathname) {
  return /^\/(?:[a-z]{2,3}(?:-[a-z0-9]{2,8})*\/)?tools\/goldsrc-asset-studio(?:\/|$)/i.test(pathname);
}
