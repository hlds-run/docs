---
title: Build your first Pawn plugin with AMXXPack
description: Generate one Pawn file with a project-local CLI, add an include, and find the compiled plugin without touching a game server.
---

Use [Hedgehog Fog's AMXXPack 1.5.3](https://registry.npmjs.org/amxxpack/1.5.3) to make a repeatable first project. The goal is one `hello_pack.amxx` whose greeting comes from a project include, rather than a message hardcoded in the main file. Use Node.js 24 LTS, npm, a POSIX shell and a host that can execute the selected native AMX Mod X compiler. Node running on your machine does not by itself prove a 32-bit compiler can run there.

If you have not compiled or loaded Pawn before, start with [Your first AMX Mod X plugin](../amxx-first-plugin/). This exercise writes only to a new local project, not to an installed server.

~~~mermaid
flowchart LR
    A["Local CLI creates the Pawn source"] --> B["Add a shared include"]
    B --> C["Compile using the configured SDK"]
    C --> D["Look for hello_pack.amxx under dist"]
~~~

## 1. Start with a pinned local project

~~~sh
mkdir hello-amxxpack
cd hello-amxxpack
npm init -y
npm install --save-dev --save-exact --ignore-scripts amxxpack@1.5.3
npm exec -- amxxpack --version
mkdir -p src/scripts src/include assets
~~~

Expect version `1.5.3`. Install the compiler as a separate, visible step instead of letting an npm lifecycle script fetch it during dependency installation. Create **`.amxxpack.json` in the same directory as `package.json`**:

~~~json title=".amxxpack.json"
{
  "type": "amxmodx",
  "compiler": {
    "version": "1.10.0-git5490",
    "dev": true
  }
}
~~~

An exact dev-build identifier picks an archive by name; the [AMX Mod X preset](https://github.com/Hedgefog/node-amxxpack/blob/f066fc69b0feadadbf9ca4052a3a3b7b40c871af/resources/project-types/amxmodx.json) otherwise defaults to a release series. The [built-in defaults](https://github.com/Hedgefog/node-amxxpack/blob/f066fc69b0feadadbf9ca4052a3a3b7b40c871af/src/project-config/index.ts#L20-L43) fill in the omitted paths.

~~~sh
npm exec -- amxxpack install --compiler
npm exec -- amxxpack generate script hello_pack --title "Hello AMXXPack" --author "Course demo"
test -s src/scripts/hello_pack.sma
~~~

The compiler installer fetches the official build for the current host platform. Use the generated script version for this exercise. In 1.5.3, passing `--version` to `generate script` can print the CLI version instead of generating the file; change the plugin version in its Pawn source instead. If the download or native executable fails, fix that step before editing Pawn: compare the archive URL and check [compiler platform and dependency requirements](../../guides/amxx-use-compiler-options/). Do not substitute an unverified compiler from the internet.

## 2. Give the plugin one local include

Save this as `src/include/pack_message.inc`:

~~~pawn title="pack_message.inc"
#if defined _pack_message_included
    #endinput
#endif
#define _pack_message_included

stock const PACK_MESSAGE[] = "[pack] Hello from the included file";
~~~

Replace the generated `src/scripts/hello_pack.sma` with:

~~~pawn title="AMXXPack entry file"
#include <amxmodx>
#include <pack_message>

public stock const PluginName[] = "Hello AMXXPack";
public stock const PluginVersion[] = "1.0.0";
public stock const PluginAuthor[] = "Course demo";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/tutorials/amxxpack-first-build/";
public stock const PluginDescription[] = "Prints a greeting supplied by a project-local include.";

public plugin_init()
{
    server_print("%s", PACK_MESSAGE);
}
~~~

The [builder passes the compiler its SDK include directory and project include paths](https://github.com/Hedgefog/node-amxxpack/blob/f066fc69b0feadadbf9ca4052a3a3b7b40c871af/src/builder/services/builder.service.ts#L223-L243). If the compiler cannot find `pack_message`, check the filename and put it back under `src/include/`; don't copy the include into the SDK.

## 3. Check one deliverable

~~~sh
npm exec -- amxxpack build
test -s dist/addons/amxmodx/plugins/hello_pack.amxx
~~~

Change only the greeting in `pack_message.inc`, then deliberately recompile one script:

~~~sh
npm exec -- amxxpack compile 'hello_pack.sma' --no-cache
~~~

The pathname in the first check is a build product, not a loaded plugin. For runtime verification, put only that `.amxx` on a private compatible server, [enable it in the server's plugin list](../amxx-first-plugin/), reload a map and expect the greeting from the include in the server console.

Next: [prepare a clean release output](../../guides/amxxpack-release-output/) or [understand the build/runtime boundary](../../concepts/amxxpack-build-and-runtime/).
