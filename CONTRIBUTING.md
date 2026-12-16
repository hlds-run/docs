# Contributing to HLDS.run Docs

Start with the [Contributing guide on HLDS.run Docs](https://hlds-run.github.io/docs/contributing/) to report a problem, suggest an improvement, or send a fix.

The [same guide is available in this repository](src/content/docs/contributing.md). Edit that file to update the website and the GitHub guide together.

### Pawn Playground

The Vue workbench, workspace codec, and WebAssembly runtime are versioned in
[hlds-run/pawn-playground](https://github.com/hlds-run/pawn-playground). Initialize
the pinned `vendor/pawn-playground` submodule before running an Astro build.
Develop workbench changes in that repository and update the submodule pointer in
a Docs pull request after validating both sites. The Docs page, include library,
and article links continue to live here. The runtime sync deliberately retains
the `playground-runtime/` public path so Essentials still includes the toolchain.
