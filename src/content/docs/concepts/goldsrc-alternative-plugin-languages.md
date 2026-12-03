---
title: GoldSrc plugin languages beyond Pawn
description: See where Python, JavaScript, and TypeScript run in GoldSrc, and what changing the runtime means for a server.
---

An editor extension changes how you write code. A server runtime changes what can run on the server. Installing a VS Code extension cannot make AMX Mod X load Python or TypeScript by itself. See [GoldSrc server plugin layers](../goldsrc-server-plugin-layers/) for the distinction.

## Compare the server-side layers

| Project | What you write | What runs it | Relationship to Pawn |
| --- | --- | --- | --- |
| [amxpy](https://kotyarakryt.github.io/amxpy/) | Python | An AMX Mod X module that embeds CPython. Its [VS Code extension](https://marketplace.visualstudio.com/items?itemName=amxpy.amxpy) helps author and deploy Python plugins; it is not the module. | A Python plugin can use AMX Mod X and ReAPI through the [documented native bridge](https://kotyarakryt.github.io/amxpy/pawn/amxx-call/). That is interoperability, not automatic translation of existing Pawn plugins. |
| [NodeMod](https://nodemod.org/) | JavaScript or TypeScript | A [separate Metamod plugin](https://github.com/nodemod/nodemod-goldsrc) that embeds Node.js and provides its own API. | The [NodeMod admin package](https://github.com/nodemod/admin-goldsrc) ports familiar AMX Mod X features. Ported behavior and familiar configuration do not imply that NodeMod loads Pawn binaries. |
| [amxts](https://amxts.github.io/ru/) | TypeScript | Compiles through WebAssembly to ahead-of-time compiled artifacts that run in an AMX Mod X module. It is not a Node.js server runtime. | Its documented model is to run TypeScript plugins alongside Pawn plugins. Check [amxts releases](https://github.com/amxts/amxts/releases) for matching runtime and plugin versions. |

Lua isn't new to this space. The [LuaMod announcement](https://www.hlfx.ru/forum/showthread.php?threadid=5425) documents an earlier effort to run Lua plugins on GoldSrc and Xash3D. It is historical context, not a recommendation for any current server build.

## Why try something else?

AMX Mod X has [a development history stretching back more than two decades](https://wiki.alliedmods.net/AMX_Mod_X_Changelog), with a large body of plugins and known server workflows. That doesn't mean every plugin or host combination is tested. For someone already working in Python or TypeScript, familiar types, tooling, libraries, or test frameworks may make writing a new plugin easier. A language they know can also lower the barrier to a first contribution; that isn't evidence that the whole community is moving away from Pawn.

For a working Pawn plugin, start with the actual problem: better editing feedback doesn't require a new runtime. To evaluate another runtime, try one small behavior on an isolated server: register a command, trigger a game event, then change map and verify it still works. Check module dependencies, deployment, and rollback before adopting it more broadly. A release or working example is evidence that you can evaluate a project, not proof it can replace your current setup.
