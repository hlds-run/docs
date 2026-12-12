# HLDS.run Docs

[![Deploy to GitHub Pages](https://github.com/hlds-run/docs/actions/workflows/deploy.yml/badge.svg?branch=main)](https://github.com/hlds-run/docs/actions/workflows/deploy.yml)
[![Pull request checks](https://github.com/hlds-run/docs/actions/workflows/validate.yml/badge.svg?event=pull_request)](https://github.com/hlds-run/docs/actions/workflows/validate.yml)
[![Node.js 24](https://img.shields.io/badge/Node.js-24-5FA04E?logo=nodedotjs&logoColor=white)](#run-locally)
[![Built with Starlight](https://astro.badg.es/v2/built-with-starlight/tiny.svg)](https://starlight.astro.build/)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Community documentation for GoldSrc and Half-Life dedicated servers, including Half-Life and Counter-Strike 1.6. Learn to write AMX Mod X plugins in Pawn or native Metamod plugins, solve a problem on your server, or look up a declaration in a pinned SDK.

**[Open the documentation](https://hlds-run.github.io/docs/)** · [Search](https://hlds-run.github.io/docs/search/) · [Report a problem](https://github.com/hlds-run/docs/issues/new/choose)

This repository publishes the current documentation on GitHub Pages. It is separate from the legacy API browsers and can be built without the HLDS.run forum or a PHP backend.

## Find what you need

The docs follow [Diátaxis](https://hlds-run.github.io/docs/blog/diataxis-and-ai-friendly-goldsrc-docs/): start with what you want to do, not with everything the engine exposes.

| If you want to… | Start here |
| --- | --- |
| Learn by building | [Tutorials](https://hlds-run.github.io/docs/tutorials/): [your first AMX Mod X plugin](https://hlds-run.github.io/docs/tutorials/amxx-first-plugin/) or [your first Metamod plugin](https://hlds-run.github.io/docs/tutorials/metamod-first-plugin/). |
| Solve a specific problem | [Guides](https://hlds-run.github.io/docs/guides/): for example, [trigger an action once per button press](https://hlds-run.github.io/docs/guides/amxx-detect-button-press/). |
| Understand how something works | [Concepts](https://hlds-run.github.io/docs/concepts/): see [how ReDeathmatch falls back to a normal spawn](https://hlds-run.github.io/docs/concepts/redeathmatch-spawn-fallback/). |
| Check a signature, return value, or constant | [API Reference](https://hlds-run.github.io/docs/reference/): browse a file or symbol, then follow it to the pinned source. |

The reference covers AMX Mod X, Valve's Half-Life SDK, Metamod, ReHLDS, and ReGameDLL_CS, plus Pawn extensions including ReAPI, AmxxEasyHttp, Half-Life Stocks, Half-Life WeaponMod, AddToFullPack Manager, and EnvironmentVariables. Coverage and versions are listed on the SDK pages. Where available, the [Source Viewer](https://hlds-run.github.io/docs/source/amxx/amxmisc/#L26) opens at the exact declaration and lets you share a line range; the upstream link stays tied to the selected revision.

The [HUD / DHUD Generator](https://hlds-run.github.io/docs/tools/cs16-hud-generator/) previews a message layout, lets you tune its effects and timing, and exports Pawn code.

## How it works

- **Astro + Starlight** render a static site. Selected tools use Vue islands, including the HUD editor and the CodeMirror source viewer.
- **Starlight extensions:** Blog and RSS, reading time, view modes, and LLM Actions for Markdown exports. Search uses Pagefind plus a separate source index; diagrams use Mermaid. See [the site configuration](astro.config.mjs) for the complete list.
- **Reference generation:** each build regenerates the API from pinned SDK inputs and editorial metadata. GitHub Actions checks that generated pages match the repository and deploys changes from `main` to GitHub Pages. SDK versions change when their pins are updated; a build does not silently fetch the newest versions. See [how SDKs are tracked](sdk/README.md).

## Fork, preserve, or self-host

See the [independent mirror guide](docs/SELF-HOSTING.md) to keep a copy, add articles or SDK includes, enable the PDF book, and deploy under your own account or domain.

## Run locally

Use Git and **Node.js 24**, matching CI.

```sh
git clone https://github.com/hlds-run/docs.git
cd docs
git submodule update --init --depth 1 --jobs 6
npm ci
npm run dev
```

Open [localhost:4321/docs/](http://localhost:4321/docs/). Re-run the submodule command after changing branches if their SDK pins differ. Run `npm run build` for the production build and link checks, and `node --test scripts/*.test.mjs` after changing parsers, SDK manifests, or build scripts.

## Contribute

- Use **Edit page** where available, or open a pull request. Read [CONTRIBUTING.md](CONTRIBUTING.md) for examples, illustrations, and validation rules.
- For an incorrect API entry, include the page URL and SDK version or upstream source if known. Don't hand-edit generated files: correct the parser, pin, or editorial input and regenerate.
- Check the [project roadmap](https://github.com/hlds-run/docs/issues/3) and [open issues](https://github.com/hlds-run/docs/issues) before starting larger changes.

Handwritten articles live under `src/content/docs/`; [SDK manifests](sdk/README.md), `metadata/`, and `examples/` feed the generated reference. See the [repository instructions](AGENTS.md) for workflow and the [Diátaxis writing skill](.agents/skills/diataxis-docs/SKILL.md) for how to choose an article type.

The site's own code and documentation are [MIT-licensed](LICENSE). Upstream SDKs and third-party material retain their own licenses or notices.
