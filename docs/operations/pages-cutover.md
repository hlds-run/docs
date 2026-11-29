# GitHub Pages publication and domain cutover

The current site is published by the [GitHub Pages workflow](https://github.com/hlds-run/docs/actions/workflows/deploy.yml) at [hlds-run.github.io/docs](https://hlds-run.github.io/docs/). GitHub Pages uses workflow deployment and enforces HTTPS. The [legacy AMX Mod X reference](https://docs.hlds.run/) also serves public traffic.

## Preserve legacy links

The legacy homepage lists module routes such as `/amxmodx` and symbol routes such as `/amxmodx/client_print`. A baseline scan of the homepage found 1,852 distinct same-host paths. Use the legacy sitemap, navigation crawl and access logs to create a full inventory. Include file and search endpoints, inbound links, and alternate path spellings observed in logs.

Map routes to equivalents only where SDK version and behavior agree:

| Legacy path | Candidate route in the new build |
| --- | --- |
| `/amxmodx/client_print` | `/reference/amxx/1.9.0.5303/plugins/include/amxmodx.inc/client_print/` |
| `/amxmodx/plugin_init` | `/reference/amxx/1.9.0.5303/plugins/include/amxmodx.inc/plugin_init/` |
| `/amxmisc/is_user_admin` | `/reference/amxx/1.9.0.5303/plugins/include/amxmisc.inc/is_user_admin/` |

Most existing declarations have no equivalent in the initial reference. Preserve their content at a verified legacy origin before changing traffic. Plan one-hop redirects for matched paths and reachable legacy URLs for everything else. A staging pass should check destinations, assets, search, query strings and fragments where used. If the static hosting setup cannot preserve URL behavior, keep serving the legacy host until a redirect layer is ready.

## Stage the release

1. Build a candidate with `site: 'https://docs.hlds.run'` and `base: '/'` in `astro.config.mjs`. Build the production branch with the project Pages settings until cutover approval.
2. Verify the branch build in a browser under the proposed origin and root base. Load the home and version indexes, search for `client_print`, follow the result and open its source line. Check the canonical and Open Graph URLs, favicon, styles and the OG PNG.
3. Save the existing DNS records, TTL, Pages settings and last known good deployment. Record who can restore the old origin and how to validate it. Keep the old origin and backups accessible during rollout.
4. Verify the domain in the organization account. After approval, set the custom domain in Pages settings, point the `docs` CNAME to `hlds-run.github.io` and deploy the root-base build in the coordinated window. Check DNS propagation and the certificate, then enforce HTTPS. See the [GitHub Pages custom-domain procedure](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site).

## Decide and verify

The project Pages deployment can publish the documentation MVP. A build using the proposed origin and root base has also been checked locally. Treat the custom-domain cutover as a separate release decision.

- [ ] The legacy inventory and redirects have been checked against the candidate and the preserved legacy origin.
- [ ] The root-base artifact, domain verification, DNS changes and rollback are ready.
- [ ] The owner approves the rollout window.
- [ ] After switching traffic, the public host passes HTTPS, legacy URL, Pagefind, source viewer and OG checks. Check the old project Pages URL for redirect loops.

If any public check fails, restore DNS to the previous origin, restore the previous Pages settings and redeploy the last known good project-base artifact. Verify both legacy and project Pages URLs and account for DNS caches before retrying.
