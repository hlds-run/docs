# Keep your own copy of HLDS.run Docs

You do not need an account in the HLDS.run organization, a paid server, or a database. The site builds into static files. You can preserve the original site, maintain a fork with new articles and includes, or publish an independent continuation. Keep the upstream credits and license notices even if you change the branding and hosting.

There are three different things you can preserve:

| What you want to keep | What to save |
| --- | --- |
| A site that can be served immediately | The complete built `dist/` directory, including search indexes, WASM, fonts, downloads and static assets. |
| A site you can keep updating | The Git repository **with history**, its pinned SDK submodules, the Node lockfile and the public source dependencies needed to rebuild the browser tools. |
| A standalone document for reading offline | The optional PDF book. It contains documentation, not the live search, compiler, simulator, or discussions. |

## 1. Make a copy you control

**If you want an easy GitHub fork:** open [hlds-run/docs](https://github.com/hlds-run/docs), select **Fork**, choose your personal account or organization, and keep the repository name **`docs`** for the quickest Pages setup. Clone your fork, not GitHub's generated ZIP:

```sh
git clone https://github.com/YOUR-OWNER/docs.git
cd docs
git submodule update --init --depth 1 --jobs 6
```

**If you want an independent repository without the GitHub fork relationship:** first create an empty repository in your own account or organization, without an initial README. Then run:

```sh
git clone https://github.com/hlds-run/docs.git docs
cd docs
git remote rename origin upstream
git remote add origin https://github.com/YOUR-OWNER/docs.git
git push -u origin main
git push origin --tags
git submodule update --init --depth 1 --jobs 6
```

This preserves the history reachable from `main` and the pushed tags; it does not copy every upstream branch, issue, discussion, star or Actions setting. Do not copy upstream credentials. A source ZIP does not carry the Git history or the initialized submodule trees. If you need a point-in-time preservation copy, record `git rev-parse HEAD` and `git submodule status` alongside your archive.

## 2. Run and build the same site

Use **Git**, **Node.js 24** and the repository's `package-lock.json`. To reproduce the browser Go compiler and Pawn tools as shipped by the Pages workflow, also use the **Go version selected in [deploy.yml](../.github/workflows/deploy.yml)** (1.26.11 at the time of writing) and **Bash**. On Windows, WSL or another Bash environment is useful for the build scripts. A first build needs internet access to fetch the public SDKs, dependencies and compiler sources.

```sh
git submodule update --init --depth 1 --jobs 6
npm ci
bash scripts/build-playground-go-wasi.sh
bash scripts/build-playground-pawn-tools.sh
npm run dev
```

Open `http://localhost:4321/docs/` with the original base path. To publish, stop the dev server if desired and run:

```sh
npm run build
npm run preview
```

`npm run build` generates the API from the selected SDK files, builds Astro, and checks links. The result is **`dist/`**. Preview the URL Astro prints, including your configured base path. There is no Node server to run in production. A normal build does not require the HLDS.run organization token. GitHub Actions supplies its own workflow token on Pages; local contributor lookups can fall back to Git history without that token.

If the build is killed on a memory-constrained machine, try setting `experimental.parallelPrerender: false` in `astro.config.mjs` for the local build, or use a larger runner. This changes build scheduling, not where you host the output.

If you only call Astro directly, you can miss the generator, build-time WASM steps or post-build checks. If you just need a static mirror for readers and are not editing yet, serving an already verified site artifact is the quickest path. Static export runs on a web server; opening an arbitrary `index.html` with `file://` is not an equivalent test for search, Web Workers, or offline downloads.

## 3. Change the address before deploying

Edit **both** `site` and `base` in [astro.config.mjs](../astro.config.mjs). Also point Starlight's `editLink.baseUrl` at your repository and its publishing branch. Astro's `site` is the public origin; `base` is the directory prefix, not a second copy of the origin.

| Target URL | `site` | `const base` |
| --- | --- | --- |
| `https://alice.github.io/docs/` | `https://alice.github.io` | `'/docs'` |
| `https://my-org.github.io/goldsrc-docs/` | `https://my-org.github.io` | `'/goldsrc-docs'` |
| `https://example.net/docs/` | `https://example.net` | `'/docs'` |
| `https://docs.example.net/` or the root of `OWNER.github.io` | the matching HTTPS origin | `''` for this repository's base variable |

For the first independent build, keeping `/docs` is the least work. With a different prefix or at the root, run the full build and inspect the resulting pages for hard-coded URLs, including canonical URLs, search, WASM and offline downloads. Do not replace every occurrence of an upstream URL: historical references, links to SDK sources and attribution are supposed to remain upstream.

For a **self-contained continuation**, do this once:

- Check [Footer.astro](../src/components/Footer.astro), [PageDiscussion.astro](../src/components/PageDiscussion.astro), [page-contributors.mjs](../scripts/page-contributors.mjs), and `editLink` for links or lookups pointing to the original repository. Decide whether to retain links as attribution or point editable links at your copy. Do not rewrite original contributors as your own.
- **Discussions are optional.** Either omit or comment out the `PageDiscussion` invocation in the footer, or enable Discussions in your repository, install [giscus](https://giscus.app/), and use the repository name, repository ID, category name, category ID, and fallback URL from your configuration. Keep existing term mapping if migrating topic names; old discussions will not magically appear in a different repository.
- **Analytics are optional.** The current analytics script checks the original origin and path. Do not reuse the original Yandex or Google counters. You can remove the analytics script and stylesheet entries from `astro.config.mjs`, or configure your own IDs, consent flow and allowed URL paths. Remove the original site's Google verification and IndexNow ownership files from `public/` if you do not own those tokens. Add your own only if you intend to verify the new property.
- Review the public name, logo, favicon, manifest, links and ownership text. Retain the [project license](../LICENSE) and SDK and asset notices. Make an independently maintained copy recognizable as a mirror or continuation. The site's MIT license does not relicense third-party SDK or media files.

## 4. Publish using GitHub Pages or your own host

### GitHub Pages under your account or organization

1. Push your copy and any config changes to its `main` branch. [The existing Pages workflow](../.github/workflows/deploy.yml) also supports manual runs.
2. On forks, enable workflows in **Actions** if GitHub disabled them by default. In **Settings → Pages**, choose **GitHub Actions** as the source. Your organization needs to allow GitHub Pages and the Actions used in the workflow.
3. In **Actions → Deploy to GitHub Pages**, choose **Run workflow** on `main`. Wait for both the build and deploy jobs. The workflow initializes submodules, builds the browser assets and uploads `dist/`. Do not select the repository's `docs/` folder as a publishing source: it is not the compiled site.
4. Open the deployment URL. For a standard project site, expect `https://OWNER.github.io/REPOSITORY/`. For a user/organization site at the root, the repository must be named `OWNER.github.io`. Do not overwrite an existing Pages root site to make a copy; a project repository works alongside it.

If your organization already uses an organization Pages custom domain, check [how GitHub inherits that domain for project sites](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/about-custom-domains-and-github-pages) and build for the effective URL. For a separate, custom domain, set it in **Settings → Pages**, follow [GitHub's DNS and HTTPS instructions](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site), and rebuild with the actual domain and path. A `CNAME` file in the repo is not the configuration mechanism for this Actions-based deployment.

### Your own static website

Publish **the contents of `dist/`** to the directory corresponding to the configured path. For example, with `site: 'https://example.net'` and `base: '/docs'`, copy the contents of `dist/` to the server's web-root `docs/` directory. For `https://docs.example.net/` and an empty base, copy the contents directly to that document root. This works with a static web server or equivalent static hosting service.

Serve directory indexes as `index.html`, keep assets and filenames intact, and use HTTPS in production. Do not rewrite every path to the homepage: this site contains real prerendered pages, redirects and 404s. Serve `.wasm` as `application/wasm` and JS modules with a JavaScript content type. If you own the hostname, make sure the crawler-facing **root** `/robots.txt` points to your actual sitemap, e.g. `https://example.net/docs/sitemap-index.xml`. A project hosted below `/docs/` cannot overwrite the hostname root merely by building its own project. Submit the real sitemap URL to your own search-console property if you maintain one.

## 5. Add an article

1. Put a short, descriptive `.md` or `.mdx` filename in `src/content/docs/tutorials/`, `guides/`, or `concepts/` according to [the contribution guide](../src/content/docs/contributing.md). Use a title and description:

   ```md
   ---
   title: Read a plugin's settings after startup
   description: Find the right AMX Mod X callback for reading a plugin's configuration.
   ---

   Explain the problem, then show what to do and how to verify the result.
   ```

2. Link it from the section's index, add it where readers expect it in [reference-sidebar.ts](../src/reference-sidebar.ts), and give it relevant topics and exactly one difficulty in [article-topics.mjs](../src/lib/article-topics.mjs).
3. For a complete standalone Pawn example, use a named fence such as `pawn playground title="demo.sma"` to get an **Open in Playground** action where appropriate. A fragment that needs surrounding code should not pretend to be a complete plugin. Test your example on the minimum SDK and compiler you claim to support.
4. Run `node --test scripts/article-topics.test.mjs` and `npm run build`. Open the new route in preview and follow the sidebar link. Articles in the narrative sections are picked up by the book exporter from the built site. Check the generated PDF if you publish one.

## 6. Add a Pawn include to the generated API

Do not start by editing a generated page. Put the **public, versioned source** into a snapshot, then let the generator produce the pages. If the include is already in one of the pinned SDKs, update that SDK's `files` or `globs` selection if it is not picked up automatically. For a separate library, add its own snapshot following [sdk/README.md](../sdk/README.md). Work with the author's committed release or the commit pinned by a release, not a moving branch.

Example using illustrative owner, library and SHA values:

```sh
SDK_PATH=sdk/my-library/1.2.3/upstream
REV=0123456789abcdef0123456789abcdef01234567
git submodule add --depth 1 https://github.com/OWNER/MY-LIBRARY.git "$SDK_PATH"
git -C "$SDK_PATH" fetch --no-tags --depth 1 origin "$REV"
git -C "$SDK_PATH" checkout --detach "$REV"
git add .gitmodules "$SDK_PATH"
```

Then add `sdk/my-library/1.2.3/manifest.json` using [an existing Pawn SDK manifest](../sdk/amxxeasyhttp/1.5.0/manifest.json) as a template. Set `sdk`, `version`, `repository`, the full `revision`, license and notice paths, `language: "pawn"`, `parser: "pawn"`, and the actual public include path in `files` or matching `globs`. Use `category: "third-party"` for an extension and `catalog: true` if you want the file catalog. The manifest's `revision`, the selected submodule commit and the top-level gitlink must match. If redistribution is not permitted, do not vendor the header; consult the SDK guidance and select the supported upstream-only option where applicable.

For editorial notes and runnable samples, use [metadata](../metadata/) and [examples](../examples/). For example:

```yaml
reference/my-library/1.2.3/include/my_library.inc/my_library_open:
  description: Describe the intended use and ownership of the handle.
  example: my_library_demo.sma
```

Use the **real source-relative include path and symbol name** in the key; store the example in `examples/my_library_demo.sma`. Run `node scripts/generate.mjs` and review the new output under `src/content/docs/reference/` and `scripts/generated-pages.json`. Run the repository tests and a production build, then commit the gitlink, manifest, notes, samples, and changed generated pages together. The CI parity step can fail if you commit editorial metadata but omit the regenerated Markdown.

Publishing an include in the API reference does not automatically make it a selectable **compiler package**. If you also want a library available to users compiling in Playground, register the SDK and its entry file in [playground-include-catalog.mjs](../src/lib/playground-include-catalog.mjs), then rebuild and check the package JSON and a real Playground compilation. A reference-only or upstream-only SDK does not get a locally shipped include package. Ensure the real runtime module is installed on the game server when the plugin needs it.

## 7. Enable the optional PDF book

**Locally:** prepare the SDKs and tools as above, then:

```sh
npx playwright install chromium
npm run build:book
```

On Linux the runner may also need Chromium system libraries. The workflow uses `npx playwright install --with-deps chromium`. The command runs one Astro build with the download flag enabled, exports **`dist/downloads/hlds-run-docs.pdf`**, and checks links. Then preview or publish **that same** `dist/`. Running the standard build afterwards is not a way to publish the PDF; it switches back to the standard site build.

**On GitHub Pages:** open **Settings → Secrets and variables → Actions → Variables** and add a repository **variable** (not a secret) named `PUBLISH_DOCS_BOOK` with the exact string `true`. Run **Deploy to GitHub Pages** again. Open a Guide and check that the sidebar’s **Download book** link is visible and the PDF opens. Remove the variable or set it to `false` and redeploy to omit it. The PDF covers the narrative sections and generated API reference; live tools and interactive behavior are not part of the book. Bundled illustrations are included; remotely hosted images are described in the PDF and remain available from the online chapter.

The site's [offline downloads](https://hlds-run.github.io/docs/offline/) are different from the PDF. In a supported browser, a reader downloads the desired packs **first**, while online. Test those packs under your deployed URL rather than assuming a copy of the PWA icon contains the pages and tools.

## 8. Verify and preserve the handover

- [ ] The landing page opens at the intended URL, internal links stay under the correct base, and the canonical URL points to your copy.
- [ ] Open a Guide and an API symbol. Verify the source viewer and license notice. Search for a known function using the built search index.
- [ ] Try a fresh Pawn compile, plus the formatter/linter and Go Lab when shipped. Check that WASM and workers load from your address. The PDF alone cannot verify these.
- [ ] Open the sitemap and offline page at your own address. If you enabled the book, open its actual PDF and check its contents. Confirm optional discussions and analytics are disabled or point only where you intended.
- [ ] Save an independent backup of the repository **and** the pinned SDK commits. Save a tested copy of `dist/` and the PDF if enabled. Keep the site source and built site recoverable without the original organization.

For preservation beyond a normal fork, archive repository history with a Git bundle, clone or mirror the SDK repositories that contain the selected commits, and record their exact pinned revisions. Verify that every preserved Git repository can actually resolve its selected SHA and that your backup is not merely an uninitialized top-level Git checkout. Save the pinned browser toolchain source revisions and publicly redistributable assets and notices too. The dependency registry, original SDK hosts and compiler repositories can disappear independently of the docs maintainers; an archived static build is a valuable recovery path while you restore those inputs.

If an upstream disappears, see [Mirror recovery](../sdk/README.md#mirror-recovery). Use a trusted mirror that still contains the original object ID, changing the fetch URL rather than substituting a different commit while keeping the old provenance. Verify the restore by building from the copy, not by inspecting the existence of the backup alone.
