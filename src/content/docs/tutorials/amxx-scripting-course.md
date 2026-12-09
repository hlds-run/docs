---
title: AMX Mod X scripting course
description: Work through the entire original AMX Mod X Scripting Tutorial with modern learning paths, runnable Pawn examples, and checks for a private server.
---

Learn to build, install, and troubleshoot a Pawn plugin using AMX Mod X **1.10.0.5490**. Start at the first chapter if you are new. If you are updating an old plugin, use the advanced topic table to find the API recommended for new code.

This course follows all six chapters of the [original AMX Mod X Scripting Tutorial](https://www.amxmodx.org/doc/helpcontents.html), using new examples and explanations. The original chapters are linked for historical context, not as instructions to follow on a current server.

~~~mermaid
flowchart LR
    A["Write one small Pawn plugin"] --> B["Compile and check the diagnostics"]
    B --> C["Load on a private server"]
    C --> D["Trigger the behavior and inspect the result"]
    D -->|Change one thing| A
~~~

## Follow one project from the first print to a database

Use one private **Counter-Strike 1.6** server for the whole path. Each step adds one capability and gives you an observable checkpoint. Start with the first step you cannot yet verify; the numbered chapters below are the original course syllabus, not extra prerequisites.

| Step | Build or change one thing | Ready to move on when |
| --- | --- | --- |
| 1. Compile Hello World and load a plugin | [Compile the default Hello Pawn example](../../tools/pawn-playground/), then [build and load your first server plugin](../amxx-first-plugin/). | Playground produces an `.amxx`. On the test server, `amxx plugins` lists **Ready announcement**, and typing `/ready` in chat shows **You are ready.** |
| 2. Add inputs and state | [Learn Pawn basics](../amxx-pawn-language-basics/), [build a console command](../amxx-command-arguments/), then [observe one CS 1.6 round start](../amxx-first-round-log-event/). | The game callback increases the in-memory total and the console command prints it. |
| 3. Remember a value | [Save the round counter to a file](../amxx-course-rounds-file/). | `course_rounds` shows the same total after a map change. |
| 4. Ask a local service | [Send the counter in an async HTTP request](../amxx-course-rounds-http/). | The fixture echoes your count and you recognize a stopped-service failure. |
| 5. Own a socket | [Exchange the same count in one UDP datagram](../amxx-course-rounds-udp/). | You can explain who closes the socket and demonstrate a bounded failure. |
| 6. Put state in a table | [Store the counter in SQLite and practice CRUD](../../guides/amxx-sqlite-round-counter-crud/). | The confirmed count survives reload, and you can insert, read, update and delete an isolated row. |

Install **only one** counter version at a time: they intentionally reuse the same command. HTTP and UDP exchange test data and start with fresh counts. SQLite is the next way to persist state, not a feature layered on top of UDP. You can take the networking steps separately from storage. If each value has a known key and you do not need queries, [consider nVault instead](../../concepts/amxx-nvault-key-value/). If you later need a shared database, see the optional [server environment credential guide](../../guides/amxx-sqlx-password-from-environment/); no credential or external database is needed for SQLite. If you already have a saved count from step 3, [move it to SQLite without resetting it](../../guides/amxx-migrate-round-counter-to-sqlite/).

The approach follows [Django's first project tutorial](https://docs.djangoproject.com/en/6.0/intro/tutorial01/) and the [Rust Book's I/O project](https://doc.rust-lang.org/book/ch12-00-an-io-project.html): keep one familiar project and verify each new behavior before moving on.

## 1. Set up a private test loop

[Get the tools ready](../amxx-before-your-first-plugin/) and [build your first plugin](../amxx-first-plugin/). Make one visible change, compile it again, and confirm the new version is the one running. Keep a test server separate from your public server. A successful compile does not prove the plugin was installed or that its callback ran.

Original: [Introduction](https://www.amxmodx.org/doc/source/scripting/intro.htm).

## 2. Learn the Pawn you will use in plugins

[Work through Pawn language basics](../amxx-pawn-language-basics/): variables and scope, arrays and strings, functions, operators, control flow, two-dimensional arrays, and compiler directives. Start with fixed examples whose output you can predict before running them.

Original: [Pawn Language Basics](https://www.amxmodx.org/doc/source/scripting/primer.htm).

## 3. Build basic plugins

1. [Read the plugin lifecycle](../../concepts/amxx-forward-lifecycle/). A helper you call, a public callback the host can call, a forward the host declares, and a native supplied by the core or a module are different roles.
2. [Read a command argument](../amxx-command-arguments/), then [restrict a console command](../../guides/amxx-restrict-admin-commands/). Test once with the required flag and once without it. A minimum argument count does not validate the argument's value; separately reject unknown targets and invalid numbers before changing player state.
3. [Watch a ConVar](../amxx-watch-a-setting/) with [`create_cvar`](../../reference/amxx/cvars/create_cvar/) and [`bind_pcvar_num`](../../reference/amxx/cvars/bind_pcvar_num/), then [read the configured value at the right time](../../guides/amxx-read-cvars-after-configs/). Decide whether a config file or a live server setting should own the value. Confirm that a non-default setting in your config is actually used.
4. Look up unfamiliar declarations in the [AMX Mod X API reference](../../reference/amxx/). Follow the include name to see which module provides the native and use the exact overload for your SDK.

Original: [Basic Plugins](https://www.amxmodx.org/doc/source/scripting/scripts.htm).

## 4. Add one advanced feature at a time

| Topic in the original course | Start here | Check on a private server |
| --- | --- | --- |
| Tasks and timers | Schedule with [`set_task_ex`](../../reference/amxx/amxmisc/set_task_ex/) from `<amxmisc>`. [Keep player timers separate](../../guides/amxx-player-task-ids/) and [protect against a reused client slot](../../guides/amxx-player-session-state/). | Trigger a timer, disconnect before it fires, and reconnect. The old action must not run against the new session. |
| Menus | [Create, display, and destroy a dynamic menu](../../guides/amxx-menu-handle-lifetime/) using the [`<newmenus>` API](../../reference/amxx/newmenus/). | Test a selection, cancellation, reopening, and disconnect. Each created handle must have one owner. |
| Events and messages | [Count a game event](../amxx-count-death-messages/) with [`register_event_ex`](../../reference/amxx/amxmodx/register_event_ex/) and [compare event observation with message hooks](../../concepts/amxx-events-and-message-hooks/). | Trigger one real death and compare the log with the event arguments. A displayed message is not itself a change in game state. |
| Log events | [Observe a CS 1.6 round start in the server log](../amxx-first-round-log-event/). | Play an ordinary round and check the dedicated server console without changing money, equipment, or the round. |
| Localization | [Load a plugin dictionary](../../guides/amxx-localized-dictionary/) and use `%L` with the correct recipient. | Try two configured languages; check that placeholders and argument order are preserved. |
| SQL | [Start with a local SQLite table](../../guides/amxx-sqlite-round-counter-crud/) using [SQLX](../../reference/amxx/sqlx/), then [guard threaded writes](../../guides/amxx-guard-threaded-sql-snapshot-writes/) in more advanced projects. | Check the callback on success and on a deliberately unavailable test database. A submitted query is not a successful write. |
| Regular expressions | [Compile and reuse one expression](../../guides/amxx-reuse-compiled-regex/). | Try a match, a non-match, and a bad pattern; release the compiled handle. |
| Entities | [Choose an actual entity base class](../../guides/amxx-choose-entity-base-class/) and [find an entity with a trace](../../guides/amxx-find-entity-under-crosshair/). | Try aiming at a prop, a wall, and empty space; keep those outcomes distinct. |
| Fakemeta | [Observe client entry](../amxx-first-fakemeta-forward/) and [trace the call to its implementation](../../guides/goldsrc-trace-fakemeta-ham-calls/). To observe a player spawning, use the separate [HamSandwich lesson](../amxx-first-ham-spawn-hook/). | Confirm the callback and its timing before replacing a value or blocking a call. |

For timers, use the default one-shot behavior for a single reminder. If you need map-relative timing instead of a delay from the current call, select the [named timing flag](../../reference/amxx/amxconst/SetTaskFlags/) in `.flags`. Do not mix flags or use a client slot as proof that the original player is still connected.

Original: [Advanced Topics](https://www.amxmodx.org/doc/source/scripting/advanced.htm).

## 5. Compile and install deliberately

Build the example in [Pawn Playground](../../tools/pawn-playground/) or [use the stock compiler's options](../../guides/amxx-use-compiler-options/) for repeatable local builds. Know which includes you provided and which modules your server must supply. Copy the resulting `.amxx` to `addons/amxmodx/plugins/`, list it in `addons/amxmodx/configs/plugins.ini`, change maps on the test server, and check `amxx plugins`. If it fails to load, [read the loader error](../../guides/amxx-plugin-wont-load/) before editing the source.

Original: [Compiling Plugins](https://www.amxmodx.org/doc/source/plugins/plugins.htm).

## 6. Debug the behavior, not only the build

[Read a compiler diagnostic](../../guides/amxx-read-compiler-diagnostics/) if there is no usable build. For an error after load, use the [Pawn debugger workflow](../../guides/amxx-debugger-guide/): add `debug` to this plugin's entry on the test server, repeat the smallest action that causes the error, and follow the trace from the failing callback or native. Check the actual array bounds, entity state, or handle ownership before increasing `#pragma dynamic`. Remove unnecessary debug logging and the test plugin when you finish.

Original: [Debugging](https://www.amxmodx.org/doc/source/scripting/debug.htm).
