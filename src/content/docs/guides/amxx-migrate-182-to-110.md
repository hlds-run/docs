---
title: Port an AMX Mod X 1.8.2 plugin to 1.10
description: Rebuild a legacy Pawn plugin, test it on a matching server, and modernize APIs without changing behavior by accident.
---

Use this guide if you have the plugin's `.sma` source and want to run it on [AMX Mod X 1.10.0.5490](../../reference/amxx/). First make the existing behavior work on the target server. Then adopt newer APIs in separate changes. If you only have the `.amxx` binary, you can test whether it still works, but you cannot follow the source-porting steps.

## Record a working baseline

Keep copies of the old source, binary, plugin list, configs, and any plugin data you might need to restore. Record the game mod, platform, AMX Mod X version, module list, and third-party include versions. Write down what success looks like: who can execute a command, what the plugin prints, and what it saves.

Prepare a separate test server with the [matching 1.10 build](https://github.com/alliedmodders/amxmodx/releases/tag/1.10.0.5490). Match the game mod and required native modules. For a server upgrade, consult the [upstream upgrade notes](https://wiki.alliedmods.net/AMX_Mod_X_1.9_Release_Notes#Upgrading); merge existing settings into the target configuration instead of replacing all new defaults with old files.

:::caution[Do not test persistent writes against live data]
Point the test server at copied or disposable data before loading the plugin. Restoring the old binary won't undo writes to a database or vault.
:::

## Rebuild before changing the design

Compile the untouched source with the 1.10 compiler and standard includes. Add required third-party includes but don't let copies of old standard includes shadow the new ones. See [Your first AMX Mod X plugin](../../tutorials/amxx-first-plugin/) for the build and load workflow. Fix the first meaningful compiler error before editing unrelated code. Check parameter tags, callback signatures, and which include defined each missing symbol. Don't silence a tag warning with a cast unless the conversion is intentional.

Load the rebuilt `.amxx` on the test server. Check `amxx plugins`, `amxx modules`, and the AMX Mod X logs. A missing native at load time is different from a missing include at compile time: the compiler can see an API declaration even if the server doesn't provide its implementation.

~~~mermaid
flowchart TD
    accTitle: Establish compatibility before modernizing
    A["Record the 1.8.2 baseline"] --> B["Build unchanged for 1.10"]
    B --> C{"Does the baseline still work?"}
    C -->|No| D["Fix and retest compatibility"]
    D --> B
    C -->|Yes| E["Modernize in small changes"]
~~~

## Modernize only the parts that need it

| If the old plugin does this | What to check on 1.10 |
| --- | --- |
| Clears state in [`client_disconnect`](../../reference/amxx/amxmodx/client_disconnect/). | Consider [`client_disconnected`](../../reference/amxx/amxmodx/client_disconnected/), which covers interrupted connections as well. Update the signature and keep cleanup safe when setup didn't finish. Don't run the same cleanup in both handlers. |
| Uses a client slot as the key for player data. | Use an account ID for persistent data and a connection ID for delayed results. Test reconnects and slot reuse with the [player-session guide](../amxx-player-session-state/). |
| Loads Steam-ID-based data when the player joins. | Check both [`client_authorized`](../../reference/amxx/amxmodx/client_authorized/) and [`client_putinserver`](../../reference/amxx/amxmodx/client_putinserver/). If the plugin needs both conditions, track them separately; decide explicitly what to do with bots. |
| Reads a cvar immediately and expects the config value. | Where appropriate, move config-dependent work to [`OnConfigsExecuted`](../../reference/amxx/amxmodx/OnConfigsExecuted/) and follow the [startup cvar guide](../amxx-read-cvars-after-configs/). Use [binding](../../concepts/amxx-cvar-reading-and-binding/) for frequent live reads. |
| Uses flag strings in event registration. | [`register_event_ex`](../../reference/amxx/amxmodx/register_event_ex/) gives the flags names. Preserve delivery and field filters; changing the subscription can change when or how often callbacks run. See [Events and message hooks](../../concepts/amxx-events-and-message-hooks/). |

For more changes, see the [upstream 1.9 API notes](https://wiki.alliedmods.net/AMX_Mod_X_1.9_API_Changes) and the pinned 1.10 declaration before editing. The [community porting article](https://counter-strike-boost.com/tutorials/port-plugin-182-to-110) offers additional migration topics; verify exact API contracts upstream.

## Check what you plan to ship

Repeat the old-server checks on the target: load without native or runtime errors, run normal and denied command paths, change maps, and check configured values again. For stateful plugins, disconnect and reconnect, and check one save/load cycle against test data. After each API change, rerun the case it can affect.

Release the rebuilt binary with its required runtime and module versions. If you also support 1.8.2, keep a separate compatibility build and test it on 1.8.2. A clean run on 1.10 doesn't establish that newer natives or callbacks are available on the older server.
