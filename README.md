# HLDS.run Docs

[![Deploy to GitHub Pages](https://github.com/hlds-run/docs/actions/workflows/deploy.yml/badge.svg?branch=main)](https://github.com/hlds-run/docs/actions/workflows/deploy.yml)
[![Built with Starlight](https://astro.badg.es/v2/built-with-starlight/tiny.svg)](https://starlight.astro.build/)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

> [!NOTE]
> HLDS.run Docs is under active development. Follow the [project roadmap](https://github.com/hlds-run/docs/issues/3) for the current status, milestones, and implementation tasks.

HLDS.run Docs is an open-source documentation project for GoldSrc and Half-Life dedicated server development. It brings versioned API references and practical guides together for plugin authors, extension developers, and server maintainers. The goal is to make it easy to find a declaration, verify it against the SDK version you use, and see how it works in a real example.

## What's available

The [GitHub Pages site](https://hlds-run.github.io/docs/) publishes the AMX Mod X
1.10.0.5490 prerelease reference, the AlliedModders Metamod reference, and public
API references for Valve HLSDK, ReHLDS, and ReGameDLL_CS. ReAPI and AmxxEasyHttp are grouped
under third-party AMX Mod X extensions. The Source Viewer opens declaration
lines and supports sharing line ranges.

## How the docs are built

The static site uses Astro and Starlight. A build-time generator derives signatures and source locations from pinned SDK revisions. Contributors maintain guides, examples, and editorial metadata separately so regeneration can safely replace generated pages.

```mermaid
flowchart LR
    SDK["Pinned upstream SDK sources"] --> Generate["Build-time API generator"]
    Metadata["Manual metadata and examples"] --> Generate
    Generate --> Reference["Generated API reference"]
    Reference --> Site["Static Astro + Starlight site"]
    Guides["Handwritten guides"] --> Site
```

See the [roadmap's architecture section](https://github.com/hlds-run/docs/issues/3#technology-and-architectural-principles) for the full design and planned tooling.

## Get started

Clone the repository, fetch the pinned SDK snapshots, and start the local site.

```sh
git clone https://github.com/hlds-run/docs.git
cd docs
git submodule update --init --depth 1 --jobs 6
npm ci
npm run dev
```

Run `npm run build` to check the production build.

- [Project roadmap](https://github.com/hlds-run/docs/issues/3) — check progress and pick a task.
- [SDK snapshots](sdk/README.md) — source selection, adding and updating releases, and mirror recovery.
- [Contributing guide](src/content/docs/contributing.md) — development commands and contribution conventions.
- [Agent instructions](AGENTS.md) — repository workflow and Astro documentation links.
