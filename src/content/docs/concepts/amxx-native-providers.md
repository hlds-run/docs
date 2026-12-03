---
title: What supplies a Pawn native at runtime?
description: Why an AMX Mod X plugin can compile successfully yet fail with an unknown native after deployment.
---

A Pawn **native** is a function that a plugin calls but does not implement itself. It may come from AMX Mod X core, a compiled AMXX module, or another Pawn plugin. The name describes how the caller sees the function, not necessarily what language implements it.

`#include` can make a declaration available to the compiler. If the include declares a native, a successful build does **not** mean the server has the code that implements it. During loading, AMX Mod X must find a provider for the native referenced by the compiled plugin. That's different from a Pawn `stock` function whose implementation is compiled into the consumer when used. See [What AMX Mod X compilation produces](../amxx-compilation-pipeline/) for the path from source to `.amxx`.

~~~mermaid
flowchart TD
    accTitle: How AMX Mod X resolves a Pawn native
    A["Build: include declares the native"] --> B["Compiled .amxx refers to the native by name"]
    B --> C{"Load: who provides that native?"}
    D["AMXX core or a loaded module"] --> C
    E["Another Pawn plugin that registered it"] --> C
    C -->|Found| F["Consumer can call the implementation"]
    C -->|Missing and required| G["Consumer does not load"]
~~~

## Why one missing provider can break many plugins

Imagine a points plugin that stores a balance and exports a native. A shop and a ranking add-on use that native. All three can compile separately; if the points plugin is absent on a particular map, the shop and rankings have no implementation to call. The same can happen if the points plugin is present but is too old to provide the new function.

A Pawn provider commonly exports a named library with [`register_library`](../../reference/amxx/amxmodx/register_library/) and its functions with [`register_native`](../../reference/amxx/amxmodx/register_native/) in [`plugin_natives`](../../reference/amxx/amxmodx/plugin_natives/). The library name advertises that a collection of functions is available; an individual native is still registered by its own name. A library being present is not a guarantee that its installed version provides every function a newer caller expects.

[`plugin_init`](../../reference/amxx/amxmodx/plugin_init/) is later and is not the registration boundary to use for these exports. On the pinned build the loader [runs the registration forward](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/modules.cpp#L536-L558) during load, then [finalizes the plugins after loading the lists](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/meta_api.cpp#L511-L524).

:::tip[Keep providers and consumers together]
When a provider is optional on some maps, its consumers must either stay off those maps too or be designed to handle its absence. Editing an include or shuffling lines isn't a substitute for installing the dependency. For a required dependency, fail clearly instead of silently turning off the check.
:::

:::note[Advanced: Truly optional dependencies]
[`LibraryExists`](../../reference/amxx/amxmodx/LibraryExists/) can tell you whether AMX Mod X knows a named library or class. It does not by itself make missing native calls safe or bypass a declared load requirement. AMX Mod X has separate filters for [required libraries](../../reference/amxx/amxmodx/set_module_filter/) and [unresolved natives](../../reference/amxx/amxmodx/set_native_filter/). If you're designing an optional integration, make sure absence is handled **before** any call to that dependency and test both startup paths. If the integration is required, don't filter the error.
:::

For an original community example of a Pawn provider and consumer, see [Dynamic / Fake Natives on AlliedModders](https://forums.alliedmods.net/showthread.php?t=41251). Some examples in that historical post use old syntax; use this site's versioned API reference for current declarations. If you're fixing a server rather than designing a plugin API, start with [Diagnose a plugin with bad load](../../guides/amxx-plugin-wont-load/).
