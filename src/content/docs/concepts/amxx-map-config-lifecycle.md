---
title: Map startup and configuration timing in AMX Mod X
description: Why registering a cvar, queuing a config, and seeing its startup value are separate events.
---

A map opening is not a single event. Plugins come online, configuration commands are queued, and the engine executes them. A [ConVar](../amxx-glossary/#cvar) read during that sequence can return a plausible value from the engine and still be too early: the default, last map's value, or a value before an override.

## Three boundaries, three guarantees

[`plugin_init`](../../reference/amxx/amxmodx/plugin_init/) is a registration point. [`create_cvar`](../../reference/amxx/cvars/create_cvar/) establishes a setting the engine knows about. The default applies on the first registration since server start; registering it again need not reset its current value.

[`plugin_cfg`](../../reference/amxx/amxmodx/plugin_cfg/) means the plugins have initialized. [`AutoExecConfig`](../../reference/amxx/amxmodx/AutoExecConfig/) schedules a file, rather than executing it synchronously. [`OnAutoConfigsBuffered`](../../reference/amxx/amxmodx/OnAutoConfigsBuffered/) describes queued commands, not their effects.

[`OnConfigsExecuted`](../../reference/amxx/amxmodx/OnConfigsExecuted/) is the startup boundary for configuration-dependent work. Its contract includes server, AMX Mod X, plugin, and per-map configs. The forward can still run when a requested config fails; reaching it does not certify that a specific file was applied.

## A startup value is a snapshot

An action set up once per map can reasonably use the value observed after startup. A command that promises to honor later changes needs the live value when it acts. Copying a cvar value into a Pawn variable does not make the copy follow the engine's future updates.

Waiting a guessed number of seconds confuses elapsed time with a lifecycle guarantee. The [pinned configuration implementation](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/CoreConfig.cpp) distinguishes queuing from map configuration. See [Read cvars after configuration loads](../../guides/amxx-read-cvars-after-configs/) for the startup pattern.

For deciding whether a setting should be a cvar or structured data, see [Choose cvars or a separate configuration file](../amxx-cvars-or-config-files/).

For the bigger picture, see the [plugin and player timelines](../amxx-forward-lifecycle/).
