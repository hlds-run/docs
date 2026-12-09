---
title: How AMXXPack connects source, compiler, and server
description: Tell the npm tool, the Pawn compiler, the generated mod tree, and the live AMX Mod X runtime apart.
---

[AMXXPack by Hedgehog Fog](https://github.com/Hedgefog/node-amxxpack/tree/f066fc69b0feadadbf9ca4052a3a3b7b40c871af) is a build orchestrator. It does not interpret Pawn itself or run in the game. It turns a project layout, a compiler, and declared dependencies into artifacts that you still have to install on a server. This explanation follows [the released 1.5.3 package](https://registry.npmjs.org/amxxpack/1.5.3).

~~~mermaid
flowchart TD
    A["Node.js, npm lockfile and AMXXPack"] --> B["Read project configuration"]
    B --> C["Select native compiler and SDK includes"]
    B --> D["Select project scripts and assets"]
    B --> E["Fetch declared third-party inputs if requested"]
    C --> F["Run amxxpc with include paths"]
    D --> F
    E -->|Only when configured as an input| F
    D --> G["Assemble output tree"]
    F --> G
    G -->|Install selected artifacts| H["AMX Mod X on the game server"]
    I["Server modules and plugin list"] --> H
~~~

## There are three separate contracts

| Contract | What it controls | What it does not prove |
| --- | --- | --- |
| **Tool checkout** | Your source tree, Node version and npm lockfile determine the JavaScript CLI and its packages. | They do not pin archive bytes fetched by the CLI. |
| **Pawn build** | Your `.amxxpack.json` selects compiler/SDK, project paths, additional include paths, and what is written to the output tree. | Successful compilation proves the compiler could resolve declarations, not that those natives are provided on a server. |
| **Server installation** | GoldSrc and AMX Mod X load the chosen `.amxx` from the plugin list and required runtime modules from the installation. | The server does not read the npm lockfile or know which artifacts your builder intended to deploy. |

The distinction is visible in the source. [Project config resolves paths for each target](https://github.com/Hedgefog/node-amxxpack/blob/f066fc69b0feadadbf9ca4052a3a3b7b40c871af/src/project-config/index.ts#L109-L143). The builder chooses a native executable and assembles the SDK, extra, and project include directories. The [compiler wrapper spawns that executable](https://github.com/Hedgefog/node-amxxpack/blob/f066fc69b0feadadbf9ca4052a3a3b7b40c871af/src/compiler/compiler.ts#L113-L125), relays diagnostics, and waits for the compiler process. It's still `amxxpc` that translates `.sma` into `.amxx`.

## Includes and modules answer different questions

Suppose your source contains `#include <reapi>`. A local copy of the header lets the compiler see declarations. That fact is not evidence that the ReAPI module is installed, compatible with the target server, or able to load. Similarly, [the third-party downloader](https://github.com/Hedgefog/node-amxxpack/blob/f066fc69b0feadadbf9ca4052a3a3b7b40c871af/src/downloader/thirdparty/index.ts#L16-L56) places a downloaded file or extracted archive under a dependency directory. Extraction alone does not grant it an include path, turn it into a build target, or install a matching module on the server.

This separation is a useful diagnostic tool:

- Missing include during compilation: inspect which SDK and include paths were used.
- Missing plugin in a release archive: inspect which targets ran and which output tree was staged.
- `bad load` or missing native after deployment: inspect the server's plugin and module status. Use [the loader troubleshooting guide](../../guides/amxx-plugin-wont-load/).

One practical feature is [rebuilding dependent scripts when a watched include changes](https://github.com/Hedgefog/node-amxxpack/blob/f066fc69b0feadadbf9ca4052a3a3b7b40c871af/src/builder/services/builder.service.ts#L90-L98). It removes a manual step from local development. It doesn't reload existing Pawn bytecode in a running server or confirm that replacement is safe.

Try [one generated project](../../tutorials/amxxpack-first-build/), then use [a separate release tree](../../guides/amxxpack-release-output/) once you have multiple artifacts.
