---
title: Choose the native or scripting layer
description: Compare GoldSrc Metamod variants, the Half-Life SDK and Metamod headers, and AMX Mod X C++ modules versus Pawn plugins.
---

A C++ Metamod plugin, a C++ AMX Mod X module, and a Pawn plugin can all react to what happens on a GoldSrc server. The practical difference is **who loads them and which interface they speak**. You normally do not write an ordinary AMX Mod X plugin in C++; you write Pawn and compile it to bytecode, or write a native C++ module that adds features Pawn can call.

## Follow one call through the server

~~~mermaid
flowchart TD
  accTitle: Who loads each GoldSrc add-on
  E["GoldSrc server engine"] --> M["Metamod runtime"]
  M --> G["Real game DLL"]
  M --> P["Independent C++ Metamod plugin"]
  M --> A["AMX Mod X core"]
  A --> X["C++ AMX Mod X module"]
  A --> S["Pawn .amxx plugin"]
  X -. Provides natives .-> S
~~~

When GoldSrc calls the game DLL's frame callback, the call can go through Metamod, then to the real game DLL. Metamod can dispatch plugin callbacks before and after the call. A post hook runs after that particular callback slot; it does not mean the whole server frame is over. See the [server call trace](../goldsrc-call-path-into-pawn/) and the [pinned Meta interface](../../reference/metamod/meta_api/).

## The SDK headers and the loader are not the same thing

| What you need | What it describes |
| --- | --- |
| [Half-Life SDK](../../reference/hlsdk/) | Types and function tables shared by the engine and the Game DLL, such as [the callback and service tables](../../reference/hlsdk/eiface/). These headers tell C++ how a GoldSrc call looks, not how Metamod discovers your library. |
| [Metamod plugin API](../../reference/metamod/) | The interface between the loader and a plugin. [`Meta_Query`](../../reference/metamod/meta_api/Meta_Query/) reports metadata and compatibility information; [`Meta_Attach`](../../reference/metamod/meta_api/Meta_Attach/) provides hooks and receives loader state; [`Meta_Detach`](../../reference/metamod/meta_api/Meta_Detach/) is the unload counterpart. [`GetEntityAPI2`](../../reference/metamod/dllapi/GetEntityAPI2/) is one way to provide the Game DLL callback table. |
| [AMX Mod X module SDK](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/public/sdk/amxxmodule.cpp) | Entry points such as `AMXX_Query` and `AMXX_Attach`, and AMX Mod X services for registering functions that Pawn code can call. |

A native shared library can load only if its architecture and binary interface match the server process. A successful compile alone does not prove that the DLL or shared object can load, or that its hook behaves the same with a different engine or Game DLL.

## Metamod variants are runtimes, not source languages

| Loader | What it is | How to use it in this course |
| --- | --- | --- |
| Original Metamod and AlliedModders' Metamod HL1 | Will Day's GoldSrc project is the common ancestor. AlliedModders maintains a fork with the classic plugin interface and a stub. | Use the [pinned AlliedModders snapshot](https://github.com/alliedmodders/metamod-hl1/tree/18a10db686702e8ae9e0fcb5b5febf8881dc9c2d) for the beginner labs. |
| Metamod-P | A classic variant with changes including dynamic entity linking and game DLL detection. | Consult the [project documentation](https://github.com/Bots-United/metamod-p/tree/7ec9b014f8c0a947a724644aebe34eb33706e44b) and test your exact engine and game combination before switching. |
| Metamod-r | A separate variant that incorporates some Metamod-P changes. | Follow [the installation instructions for ReHLDS](https://rehlds.dev/docs/metamod-r/install/) and test in a separate lab. Do not assume stock HLDS compatibility from a shared plugin API. |

**Metamod:Source** targets a different engine family and is not interchangeable with these GoldSrc loaders. Keep your engine, Game DLL, Metamod build and plugin version together when reporting a result.

## Start at the highest layer that solves the task

- **Game rules or admin commands using existing AMX Mod X APIs:** start with a [Pawn plugin](../../tutorials/amxx-first-plugin/). AMX Mod X loads the `.amxx` and invokes [`plugin_init`](../../reference/amxx/amxmodx/plugin_init/) and other forwards.
- **Expose a native library or new primitive to Pawn:** write an AMX Mod X module. Some modules have Metamod hooks as well. Compare the [JSON module's configuration](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/modules/json/moduleconfig.h) with [Fakemeta's](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/modules/fakemeta/moduleconfig.h). A Pawn plugin that calls [Fakemeta](../../reference/amxx/fakemeta/) is still a Pawn plugin.
- **Observe or handle a native engine/Game DLL callback without requiring AMX Mod X:** write a [C++ Metamod plugin](../../tutorials/metamod-cpp-setup/). Start by observing a single callback on a private server rather than changing the result.
