---
title: Build an AMX Mod X project with AMXXPack
description: Configure one build for your Pawn sources, includes, and compiled plugins.
---

Use [AMXXPack](https://github.com/hedgefog/node-amxxpack) when one compiler invocation no longer describes your project, for example when multiple `.sma` files share includes or ship with game assets. A one-file plugin can still use the compiler directly, as in [Your first AMX Mod X plugin](../../tutorials/amxx-first-plugin/). AMXXPack runs separately from your editor and game server.

## Set up the project

In a new directory in a POSIX shell with a supported Node.js LTS (for example 22 or 24) and npm, install [AMXXPack 1.5.3](https://registry.npmjs.org/amxxpack/1.5.3) as a project dependency rather than a global command:

~~~sh
npm init -y
npm install --save-dev --save-exact amxxpack@1.5.3
npm exec -- amxxpack config --type amxmodx
mkdir -p src/scripts src/include assets
~~~

The configuration command writes `.amxxpack.json`. Use it in an empty project rather than overwriting a configuration you need. The [AMX Mod X preset](https://github.com/hedgefog/node-amxxpack/blob/master/resources/project-types/amxmodx.json) defaults to `1.9`. For the same AMX Mod X series as the tutorials, set `compiler.version` to `"1.10"`. This selects the 1.10 series, not an exact build. Put your Pawn sources in `src/scripts` and project includes in `src/include`. See the [upstream configuration examples](https://github.com/hedgefog/node-amxxpack#configuration-examples) for a different layout.

## Build and check the artifact

~~~sh
npm exec -- amxxpack install
npm exec -- amxxpack build
~~~

The first command sets up the compiler and any configured third-party dependencies. The second assembles the configured output, including `.amxx` files. With the default layout, look in `dist/addons/amxmodx/plugins/`. Copy and load the result on a test server using the [first plugin tutorial](../../tutorials/amxx-first-plugin/). The output directory is not a running server.

Use `npm exec -- amxxpack build --watch` to rebuild when files change. This does not reload the plugin in a running GoldSrc server. For CI, commit the npm lockfile and `.amxxpack.json`, then run `npm ci` before the install and build steps. If exact compiler reproducibility matters, verify the chosen binary as well as the npm lockfile. [Hedgefog's ReAPI template](https://github.com/hedgefog/github-amxxpack-reapi-template) shows a project with separate include paths, dependency archives, and output directories.

:::caution[Includes are not server modules]
An include can be present at compile time even when its native module is missing on the server. Install required runtime modules separately, from a source you trust, and test that the server actually loads the compiled plugin.
:::

For a guided first success, [build one plugin with a shared include](../../tutorials/amxxpack-first-build/). When packaging a release, [stage only the expected artifacts](../amxxpack-release-output/). See [how AMXXPack fits between Pawn and the server](../../concepts/amxxpack-build-and-runtime/) if you need to diagnose a missing dependency.
