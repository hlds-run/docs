---
title: Choose cvars or a separate configuration file
description: Use AMX Mod X auto-generated configs for ordinary settings, and keep structured data in a separate file when it needs one.
---

Prefer **[ConVars](../amxx-glossary/#cvar) (console variables) with an automatically generated plugin CFG** for ordinary operator settings: a switch, a limit, a timeout, or a short value. The administrator can inspect or change them in the server console and put persistent values in a familiar file. You avoid writing a parser and inventing a reload command for a few settings. Use a separate INI or JSON file when the configuration has real structure that cvars would obscure.

## Start with the built-in configuration

1. In [`plugin_init`](../../reference/amxx/amxmodx/plugin_init/), register uniquely named cvars with [`create_cvar`](../../reference/amxx/cvars/create_cvar/). Supply a short description, a default, and sensible bounds where relevant.
2. Still in initialization, call [`AutoExecConfig`](../../reference/amxx/amxmodx/AutoExecConfig/) to schedule the plugin's CFG. With automatic creation enabled, AMX Mod X creates it under `addons/amxmodx/configs/plugins/` if it is missing, then schedules it at map startup. The generated comments include registered descriptions, defaults, and any bounds. It does **not** rewrite an existing file or add new settings to it automatically.
3. For startup work that needs the configured value, wait for [`OnConfigsExecuted`](../../reference/amxx/amxmodx/OnConfigsExecuted/). It runs after startup configs have had a chance to execute, not as proof that any individual file succeeded. See [the working startup recipe](../../guides/amxx-read-cvars-after-configs/).

For example, the recipe's generated CFG includes the setting in this form:

~~~cfg
// Example delay in seconds
// Default: "10"
docs_start_delay "10"
~~~

The operator can change the value in the server console and see it immediately when the plugin reads it on demand or uses a [binding](../amxx-cvar-reading-and-binding/). To keep the change across configured map starts, edit the CFG too. A console change does not rewrite it. Don't put real credentials in source defaults: automatic generation writes those defaults into a file.

:::note[Advanced: where this became available]
The [original automatic-config PR](https://github.com/alliedmodders/amxmodx/pull/266) already shows output from a 1.8.3 development build. The [1.9 release notes](https://wiki.alliedmods.net/AMX_Mod_X_1.9_Release_Notes) list the public API change. This is not a feature to assume on 1.8.2. The [pinned CFG writer](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/CoreConfig.cpp#L139-L225) shows when AMX Mod X writes the file and what it includes.
:::

## Decide when a change takes effect

| What the setting controls | Suitable behavior |
| --- | --- |
| A limit checked each time a command runs | Read the cvar when you need it, or bind it if you read it frequently. A console change then affects the next command. |
| A timeout for outgoing Easy HTTP requests | Read the cvar when creating the **next** set of request options and pass it to [`ezhttp_option_set_timeout`](../../reference/amxxeasyhttp/easy_http/ezhttp_option_set_timeout/). A change does not retroactively alter requests already dispatched. |
| A service or module initialized once from settings | Existing work is unaffected unless that component documents reconfiguration. If the component can be reloaded safely, document that exact operation. Otherwise say whether a map change or restart is required. |

A [`hook_cvar_change`](../../reference/amxx/cvars/hook_cvar_change/) callback is useful when you actually need to react to a change. It is not required just to read the current value. Re-executing a CFG applies its console commands again; it does not rerun your initialization or reconfigure an independent native module by itself.

## Use a separate file for structured data

An INI or JSON file is a good fit for a variable-length map list, a set of named presets, or nested records with several values per item. For example, [Mapchooser4](https://forums.alliedmods.net/printthread.php?t=46104) uses cvars for voting settings and to choose its map-list source; the list remains data. [AMXX Custom Weather's JSON](https://github.com/YoshiokaHaruki/AMXX-Custom-Weather/blob/main/extra/addons/amxmodx/configs/zc_weather.json#L1-L31) holds arrays of per-map rules with nested effect fields. Those are two different kinds of configuration, not rival ways to store a single timeout.

Use a documented schema or example file. Say when it is loaded and whether changes require a reload. If you add live reload, parse and validate the new file before replacing the current settings; on failure, keep the last valid configuration and log an actionable message. Don't run an INI or JSON data file as a list of console commands.

## See how other plugins handle it

- [AlliedModders: cvar descriptions and bounds](https://forums.alliedmods.net/showthread.php?t=276364) shows real generated output and why metadata on the cvar is useful. [A separate timing discussion](https://forums.alliedmods.net/showthread.php?t=332973) shows the mistake of trying to register automatic configuration from its completion forward.
- [AMXX.pl: choosing a format when cvars no longer fit](https://amxx.pl/topic/128938-zlecenie-zab%C3%B3jstwa/) discusses INI records for variable-length data. It is an example of a need for structure, not a reason to put every simple setting in an INI.

For how execution fits into the map lifecycle, see [Map startup and config timing](../amxx-map-config-lifecycle/).
