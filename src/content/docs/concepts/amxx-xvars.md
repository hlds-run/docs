---
title: How AMX Mod X xvars share a value between plugins
description: Publish a single Pawn cell, read it from another plugin, and understand name collisions, lifetime, and the limits of shared writable state.
---

An **xvar** lets one AMX Mod X plugin read or write a public global in another plugin. It is useful when one plugin already owns a small piece of live state and another just wants to ask “what is the value right now?” For example, a match plugin can publish its round phase so a separate dashboard plugin can show it without implementing the same round logic.

Think of it as an address book for a **single Pawn cell**, not a configuration setting, a message bus, or a store. There is no automatic conversion, validation, change notification, or persistence.

## What happens at lookup

```mermaid
flowchart TD
    consumer["Consumer asks for the exported name"]
    scan["AMXX scans valid plugins for the first exact public name"]
    miss["No accessible match: return -1"]
    bind["Match: return a slot, possibly 0"]
    readcell["Reads and writes go to that one provider cell"]
    consumer --> scan
    scan --> miss
    scan --> bind
    bind --> readcell
```

With stock AMX Mod X **1.10.0.5490**, [`get_xvar_id`](../../reference/amxx/amxmodx/get_xvar_id/) scans the manager’s plugin list. It selects the first valid plugin with a matching public variable and records **the owning AMX instance and the variable’s address**. Subsequent lookups of that same instance and address reuse the slot. The ID is neither the current value nor a Pawn pointer you should dereference. The [lookup implementation](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/amxmodx.cpp#L26-L79) and [slot allocator](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/CMisc.cpp#L179-L202) show the relationship.

- **Use `id == -1` for failure.** ID `0` is a valid slot. Use the ID lookup directly if you will read anyway; [`xvar_exists`](../../reference/amxx/amxmodx/xvar_exists/) calls the same lookup internally and can reserve a slot too.
- **Define the name only in its owner.** Two plugins that declare the same `public` name have two separate cells. A lookup returns only the first match in the plugin manager’s iteration order; the order of loaded plugins can therefore change which one wins. It does not merge or synchronize them. Use a project prefix and consider a version suffix when changing the contract.
- **The owner can assign its own variable normally.** The consumer reads the actual cell, not a copied snapshot. This does not make a same-named variable in the consumer an alias.
- **An export is not a heartbeat.** Valid plugins [can include paused or stopped ones](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/CPlugin.h#L94-L99); their value might be stale. The [map teardown path clears the xvar table](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/meta_api.cpp#L780-L795). Do not save an ID in a file, carry it between maps, or assume it survives a provider reload. This example resolves the name at the start of each report.
- **Treat engine/metadata pubvars as reserved.** The implementation excludes some specific names, not all internals. That is not a reason to expose or modify other plugins’ data. `public` is visibility, not access control, and xvar setters cannot enforce a read-only contract.

## Try it: a round reporter with an optional provider

This CS 1.6 example exports a small integer contract: **0** means the provider has not seen a round transition yet, **1** means it last observed `Round_Start`, and **2** means it last observed `Round_End`. It is a snapshot of observed log events, not an authoritative match clock or restart detector. For example, the pinned ReGameDLL_CS source logs [`Round_Start`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/multiplay_gamerules.cpp#L2779) and [`Round_End`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/multiplay_gamerules.cpp#L269) as world events. Enable server logging for this demonstration.

The **provider** owns the state and publishes it as a deliberately named `public` global:

~~~pawn playground title="docs_round_provider.sma"
#include <amxmodx>

public stock const PluginName[] = "Docs Round Provider";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run Docs";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/";
public stock const PluginDescription[] = "Publishes the last observed round transition";

public docs_round_phase_v1 = 0;

public plugin_init()
{
    register_logevent("OnRoundStart", 2, "1=Round_Start");
    register_logevent("OnRoundEnd", 2, "1=Round_End");
}

public OnRoundStart()
{
    docs_round_phase_v1 = 1;
}

public OnRoundEnd()
{
    docs_round_phase_v1 = 2;
}
~~~

The **consumer** declares no variable with that name. Its server-console command degrades gracefully when the optional dependency is absent:

~~~pawn playground title="docs_round_reporter.sma"
#include <amxmodx>

public stock const PluginName[] = "Docs Round Reporter";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run Docs";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/";
public stock const PluginDescription[] = "Reads a round status export from another plugin";

public plugin_init()
{
    register_srvcmd("docs_round_report", "ReportRoundPhase");
}

public ReportRoundPhase()
{
    new id = get_xvar_id("docs_round_phase_v1");

    if (id == -1)
    {
        server_print("[round] Provider unavailable");
        return;
    }

    switch (get_xvar_num(id))
    {
        case 0: server_print("[round] No transition observed");
        case 1: server_print("[round] Round_Start observed");
        case 2: server_print("[round] Round_End observed");
        default: server_print("[round] Unexpected phase value");
    }
}
~~~

Compile the two files separately and load them together on a development server. Run `log on` on the server console before the next round. Run `docs_round_report` after a round start and again after a round end but before the next start. Expect the corresponding observations. Disable the provider in the plugin list and change maps, then run the command again: it should say `Provider unavailable`. That is different from having a provider whose current value is `0`. Do not test this by pausing the provider: pause does not remove its exported cell.

## Integer and Float values use the same cell

| Contract declared by the owner | Read | Write only if the owner documents the value as writable |
| --- | --- | --- |
| `public docs_round_phase_v1;` | [`get_xvar_num(id)`](../../reference/amxx/amxmodx/get_xvar_num/) | [`set_xvar_num(id, value)`](../../reference/amxx/amxmodx/set_xvar_num/) |
| `public Float:docs_training_progress_v1 = 0.0;` | [`get_xvar_float(id)`](../../reference/amxx/amxmodx/get_xvar_float/) | [`set_xvar_float(id, 0.5)`](../../reference/amxx/amxmodx/set_xvar_float/) |

For example, if the owner publishes training progress as `0.0` to `1.0`, a display can multiply the returned Float by `100.0` after checking `0.0 <= progress && progress <= 1.0`. Do not read Float progress with the integer getter and expect it to round: the [AMXX native table uses the same getter](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/amxmodx.cpp#L4779-L4781) and [same setter](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/amxmodx.cpp#L4859-L4860) for both forms. The Pawn tags determine how the caller interprets the bits; AMXX does not inspect the provider’s declared type.

With an invalid ID, the [stock getter returns a zero cell](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/CMisc.h#L183-L196) and the [setter raises a native error](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/amxmodx.cpp#L61-L74). Do not use a zero read as proof of absence. The interface supplies no array size or index, so use it only for scalars, never as a string, array, player table, or resource-handle transport.

## When another interface fits better

| Need | Use |
| --- | --- |
| Read a counter, phase, or progress gauge right now | A documented, owner-written xvar is often sufficient. |
| Let another trusted plugin supply an advisory scalar, such as a display hint | A writable xvar is reasonable only with a documented single writer, unit, range, and safe fallback. The receiver still validates the value; a write does not call provider code. |
| Let the administrator set a server policy and keep it in config | A [ConVar](../amxx-cvar-reading-and-binding/), not a mutable xvar. |
| Ask the provider to act, check permissions, enforce an invariant, or return structured data | A [native](../amxx-native-providers/) with an explicit input and output contract. |
| Notify every interested plugin when a round phase changes | A forward. An xvar alone only tells a reader the value when it asks; intermediate transitions can be missed. |

Keep authoritative state behind a provider native when malformed writes could change game or moderation behavior. Remember the useful distinction: **an xvar shares a cell; a native exposes a decision; a forward announces an event.**
