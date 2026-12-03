---
title: Diagnose an AMX Mod X plugin with bad load
description: Use the server console and the first load error to distinguish a missing .amxx file from a missing native or module.
---

Use this guide when an AMX Mod X **Pawn** plugin is absent from `amxx plugins` or appears as `bad load`. Examples use the default paths under the active mod directory, such as `cstrike/`, on AMX Mod X 1.10.0.5490. For native Metamod plugins instead, see [Diagnose a Metamod plugin that does not load](../metamod-plugin-wont-load/).

## Find the first error for that file

On a test server or during a maintenance window, start the relevant map with the same server configuration. In the **server** console, run:

~~~text
meta list
amxx version
amxx plugins
amxx modules
~~~

Search the startup console output and `addons/amxmodx/logs/` for the first message that names your plugin, and note the map and build. `bad load` is a status, not a cause. Later errors from other plugins may be consequences. If `amxx version` is unknown there, check that AMX Mod X itself is running in `meta list` and that you're operating the intended server.

Apply the fix that matches what you see:

| What you see | First thing to check |
| --- | --- |
| No row for the file | Check the active `configs/plugins.ini`, extra `configs/plugins-*.ini` lists and applicable [map lists](../../tutorials/amxx-first-map-plugin/). Look for a commented line or a `disabled` veto. Change the map after editing the lists. |
| `Plugin file open error` | Check that the configured file name exactly matches the deployed file under `addons/amxmodx/plugins/`. Check Linux case, mistaken double extensions, and the server account's access. |
| `Invalid Plugin`, or a read or format error | Redeploy the actual compiler output, not the `.sma` renamed to `.amxx`, a download error page, or a stale build. Rebuild with the target AMX Mod X package and compatible includes. |
| `Module/Library "X" required` | Use the plugin's install notes to identify what provides `X`. For a compiled AMXX module, check the correct OS and architecture build and whether its row in `amxx modules` is running. For a Pawn provider, check `amxx plugins` instead. |
| `Plugin uses an unknown function (name "X")` | Look up the **exact** native name. Check whether the installed version of the core, module or companion Pawn plugin actually implements it. This isn't always a `modules.ini` problem, despite the hint. |

The pinned implementation reports [file-reader failures](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/modules.cpp#L138-L162), [required-library failures](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/modules.cpp#L444-L492), and [unresolved natives](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/CPlugin.cpp#L400-L435) separately.

## Check the provider before changing the consumer

Suppose a shop add-on starts failing only after you update it. Its error names an unknown native. Check the release notes and the add-on's `#include` lines: the latest include may declare a native the older server-side provider doesn't export. Inspect the provider's row and fix its own startup error first. Then install a matching version pair, or rebuild the consumer against an API the installed provider supports.

Don't comment out a required library or blindly enable every module just to get a green row. Neither makes a missing native available. See [What supplies a Pawn native at runtime?](../../concepts/amxx-native-providers/) for the difference between an include file and a working provider.

If the plugin is already `running` and fails **only when you use a feature**, troubleshoot it as a runtime error instead. The [VIP Modular report on HLDS.run](https://hlds.run/threads/527/) shows how a configuration message can precede a chain of native errors. Keep that first message and use the owning plugin's configuration and logs to narrow it down. Add `debug` temporarily to the affected plugin entry on a test server when you need an AMXX runtime trace; it won't fix missing dependencies.

## Verify the fix

Load the same map again. Confirm the provider and consumer are present and running, the startup error is gone, and the specific feature works for a test player. If asking for help, include the exact first error, the map, the output of the four commands, and the installed provider and consumer versions. Remove passwords, tokens and private connection strings from logs and configs.

Compare the original [AlliedModders CSDM console report](https://forums.alliedmods.net/showthread.php?t=86677) with the [AMXX.pl report that shows both a file-open failure and an unresolved native](https://amxx.pl/topic/163847-nie-dzia%C5%82aj%C4%85ce-pluginy-problem/). The same status can point to two different fixes.
