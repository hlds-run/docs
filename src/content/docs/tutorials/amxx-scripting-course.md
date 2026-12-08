---
title: AMX Mod X scripting course
description: Work through the entire original AMX Mod X Scripting Tutorial with modern learning paths, runnable Pawn examples, and checks for a private server.
---

Learn to build, install, and troubleshoot a Pawn plugin using AMX Mod X **1.10.0.5490**. Start at the first chapter if you are new. If you are updating an old plugin, use the advanced topic table to find the modern workflow for the API you already know.

This course follows all six chapters of the [original AMX Mod X Scripting Tutorial](https://www.amxmodx.org/doc/helpcontents.html), using new examples and explanations. The original chapters are linked for historical context, not as instructions to follow on a current server.

~~~mermaid
flowchart LR
    A["Write one small Pawn plugin"] --> B["Compile and check the diagnostics"]
    B --> C["Load on a private server"]
    C --> D["Trigger the behavior and inspect the result"]
    D -->|Change one thing| A
~~~

## 1. Set up a private test loop

[Get the tools ready](../amxx-before-your-first-plugin/) and [build your first plugin](../amxx-first-plugin/). Make one visible change, compile it again, and confirm the new version is the one running. Keep a test server separate from your public server. A successful compile does not prove the plugin was installed or that its callback ran.

Original: [Introduction](https://www.amxmodx.org/doc/source/scripting/intro.htm).

## 2. Learn the Pawn you will use in plugins

[Work through Pawn language basics](../amxx-pawn-language-basics/): variables and scope, arrays and strings, functions, operators, control flow, two-dimensional arrays, and compiler directives. Start with fixed examples whose output you can predict before running them.

Original: [Pawn Language Basics](https://www.amxmodx.org/doc/source/scripting/primer.htm).

## 3. Build basic plugins

1. [Read the plugin lifecycle](../../concepts/amxx-forward-lifecycle/). A helper you call, a public callback the host can call, a forward the host declares, and a native supplied by the core or a module are different roles.
2. [Read a command argument](../amxx-command-arguments/), then [restrict a console command](../../guides/amxx-restrict-admin-commands/). Test once with the required flag and once without it. A minimum argument count does not validate the argument's value; separately reject unknown targets and invalid numbers before changing player state.
3. [Watch a ConVar](../amxx-watch-a-setting/) and [read the configured value at the right time](../../guides/amxx-read-cvars-after-configs/). Decide whether a config file or a live server setting should own the value. Confirm that a non-default setting in your config is actually used.
4. Look up unfamiliar declarations in the [AMX Mod X API reference](../../reference/amxx/). Follow the include name to see which module provides the native and use the exact overload for your SDK.

Original: [Basic Plugins](https://www.amxmodx.org/doc/source/scripting/scripts.htm).

## 4. Add one advanced feature at a time

| Topic in the original course | Start here | Check on a private server |
| --- | --- | --- |
| Tasks and timers | [Keep player timers separate](../../guides/amxx-player-task-ids/) and [protect against a reused client slot](../../guides/amxx-player-session-state/). For map-relative timing see the [task contract](../../reference/amxx/amxmodx/set_task/). | Trigger a timer, disconnect before it fires, and reconnect. The old action must not run against the new session. |
| Menus | [Use and release a dynamic menu](../../guides/amxx-menu-handle-lifetime/). For existing legacy menus, compare [key masks](../../guides/amxx-pawn-bit-flags/) and [legacy menu registration](../../reference/amxx/amxmodx/register_menucmd/). | Test a selection, cancellation, reopening, and disconnect. Each created handle must have one owner. |
| Events and messages | [Count a game event](../amxx-count-death-messages/) and [compare event observation with message hooks](../../concepts/amxx-events-and-message-hooks/). | Trigger one real death and compare the log with the event arguments. A displayed message is not itself a change in game state. |
| Log events | [Observe a CS 1.6 round start in the server log](../amxx-first-round-log-event/). | Play an ordinary round and check the dedicated server console without changing money, equipment, or the round. |
| Localization | [Load a plugin dictionary](../../guides/amxx-localized-dictionary/) and use `%L` with the correct recipient. | Try two configured languages; check that placeholders and argument order are preserved. |
| SQL | [Guard threaded SQL writes](../../guides/amxx-guard-threaded-sql-snapshot-writes/). Use [SQLX](../../reference/amxx/sqlx/), not the legacy DBI calls, for a new plugin. Start with a separate test database and a read-only query. | Check the callback on success and on a deliberately unavailable test database. A submitted query is not a successful write. |
| Regular expressions | [Compile and reuse one expression](../../guides/amxx-reuse-compiled-regex/). | Try a match, a non-match, and a bad pattern; release the compiled handle. |
| Entities | [Choose an actual entity base class](../../guides/amxx-choose-entity-base-class/) and [find an entity with a trace](../../guides/amxx-find-entity-under-crosshair/). | Try aiming at a prop, a wall, and empty space; keep those outcomes distinct. |
| Fakemeta | [Observe client entry](../amxx-first-fakemeta-forward/) and [trace the call to its implementation](../../guides/goldsrc-trace-fakemeta-ham-calls/). To observe a player spawning, use the separate [HamSandwich lesson](../amxx-first-ham-spawn-hook/). | Confirm the callback and its timing before replacing a value or blocking a call. |

Original: [Advanced Topics](https://www.amxmodx.org/doc/source/scripting/advanced.htm).

## 5. Compile and install deliberately

Build the example in [Pawn Playground](../../tools/pawn-playground/) or [use the stock compiler's options](../../guides/amxx-use-compiler-options/) for repeatable local builds. Know which includes you provided and which modules your server must supply. Copy the resulting `.amxx` to `addons/amxmodx/plugins/`, list it in `addons/amxmodx/configs/plugins.ini`, change maps on the test server, and check `amxx plugins`. If it fails to load, [read the loader error](../../guides/amxx-plugin-wont-load/) before editing the source.

Original: [Compiling Plugins](https://www.amxmodx.org/doc/source/plugins/plugins.htm).

## 6. Debug the behavior, not only the build

[Read a compiler diagnostic](../../guides/amxx-read-compiler-diagnostics/) if there is no usable build. For an error after load, use the [Pawn debugger workflow](../../guides/amxx-debugger-guide/): add `debug` to this plugin's entry on the test server, repeat the smallest action that causes the error, and follow the trace from the failing callback or native. Check the actual array bounds, entity state, or handle ownership before increasing `#pragma dynamic`. Remove unnecessary debug logging and the test plugin when you finish.

Original: [Debugging](https://www.amxmodx.org/doc/source/scripting/debug.htm).
