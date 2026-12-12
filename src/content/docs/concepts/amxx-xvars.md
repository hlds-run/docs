---
title: How AMX Mod X xvars share a value between plugins
description: Publish a single Pawn cell, read it from another plugin, and understand name collisions, lifetime, and the limits of shared writable state.
---

An **xvar** lets one AMX Mod X plugin read or write a public global in another plugin. It is useful when one plugin already owns a small piece of live state and another just wants to ask “what is the value right now?” For example, a match plugin can publish its round phase so a separate dashboard plugin can show it without implementing the same round logic.

Think of it as an address book for a **single Pawn cell**, not a configuration setting, a message bus, or a store. There is no automatic conversion, validation, change notification, or persistence.

## What happens at lookup

```mermaid
sequenceDiagram
    accTitle: An xvar ID routes reads and writes to a provider's public cell
    participant Consumer as Consumer plugin
    participant Core as AMXX core
    participant Provider as Provider cell
    Consumer->>Core: get_xvar_id by public name
    Core->>Core: Search valid plugins for the first exact match
    alt No match
        Core-->>Consumer: Return -1
    else First match found
        Core-->>Consumer: Return slot ID, possibly 0
        Consumer->>Core: Read by slot ID
        Core->>Provider: Read the cell
        Core-->>Consumer: Return the value
        Consumer->>Core: Write by the same ID
        Core->>Provider: Replace the cell value
    end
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

## Try it: let another plugin choose a display theme

A writable xvar is appropriate for a **hint**, not a privileged request. Here the owner is a HUD adapter; a separate controller changes the adapter's theme for a broadcast layout. The controller does not change match state or give anyone access. Both plugins deliberately agree to the write, and a bad value only resets the presentation to defaults.

Put the entire theme in one cell. This ensures a reader does not have to assemble related fields from four separate variables.

| Bits | Field | Contract |
| --- | --- | --- |
| 31 | `THEME_MUTED` | `1` means use a subdued presentation; `0` means use the normal presentation. |
| 30–24 | Reserved | Must be zero in version 1. An unknown flag triggers fallback, not partial decoding. |
| 23–16 | Red | An unsigned channel, 0 to 255. |
| 15–8 | Green | An unsigned channel, 0 to 255. |
| 7–0 | Blue | An unsigned channel, 0 to 255. |

The provider's console command demonstrates how a HUD adapter would consume the validated theme. It does not need the controller to load. After startup, the controller is the one intended writer; the provider still decides what it renders.

~~~pawn playground title="docs_theme_provider.sma"
#include <amxmodx>

public stock const PluginName[] = "Docs Theme Provider";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run Docs";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/";
public stock const PluginDescription[] = "Reads a validated advisory display theme";

#define THEME_MUTED 0x80000000
#define THEME_RESERVED 0x7F000000
#define THEME_DEFAULT 0x00FFFFFF

public docs_hud_theme_v1 = THEME_DEFAULT;

public plugin_init()
{
    register_srvcmd("docs_theme_show", "ShowTheme");
}

public ShowTheme()
{
    // The owner reads its own variable directly.
    new theme = docs_hud_theme_v1;
    if ((theme & THEME_RESERVED) != 0)
    {
        server_print("[theme] Unsupported flags; using defaults");
        theme = THEME_DEFAULT;
    }

    new red = (theme >>> 16) & 0xFF;
    new green = (theme >>> 8) & 0xFF;
    new blue = theme & 0xFF;

    if ((theme & THEME_MUTED) != 0)
    {
        server_print("[theme] muted rgb=%d,%d,%d", red, green, blue);
    }
    else
    {
        server_print("[theme] normal rgb=%d,%d,%d", red, green, blue);
    }
}
~~~

The writer is a server-console command, not a client command. It accepts a named presentation mode and three validated decimal channels. Ask for the xvar only after input is valid; never write a missing ID. The native returns `1` on success, and the stock implementation logs a native error for an invalid ID; a setter call is not a way to probe whether a dependency exists.

~~~pawn playground title="docs_theme_controller.sma"
#include <amxmodx>

public stock const PluginName[] = "Docs Theme Controller";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run Docs";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/";
public stock const PluginDescription[] = "Writes a bounded display theme by agreement";

#define THEME_MUTED 0x80000000

public plugin_init()
{
    register_srvcmd("docs_theme_set", "SetTheme");
}

public SetTheme()
{
    if (read_argc() != 5)
    {
        ShowUsage();
        return;
    }

    new mode[16];
    read_argv(1, mode, charsmax(mode));

    new flags;
    if (equal(mode, "muted"))
    {
        flags = THEME_MUTED;
    }
    else if (!equal(mode, "normal"))
    {
        ShowUsage();
        return;
    }

    new red, green, blue;
    if (!ReadByte(2, red) || !ReadByte(3, green) || !ReadByte(4, blue))
    {
        ShowUsage();
        return;
    }

    new id = get_xvar_id("docs_hud_theme_v1");
    if (id == -1)
    {
        server_print("[theme] Provider unavailable; nothing changed");
        return;
    }

    new theme = flags | (red << 16) | (green << 8) | blue;
    set_xvar_num(id, theme);
    server_print("[theme] Stored 0x%08X", get_xvar_num(id));
}

bool:ReadByte(argument, &value)
{
    new text[8];
    new length = read_argv(argument, text, charsmax(text));

    if (length < 1 || length > 3)
    {
        return false;
    }

    value = 0;
    for (new i = 0; i < length; i++)
    {
        if (text[i] < '0' || text[i] > '9')
        {
            return false;
        }
        value = value * 10 + text[i] - '0';
    }

    return value <= 255;
}

ShowUsage()
{
    server_print("Usage: docs_theme_set <normal|muted> <r:0-255> <g:0-255> <b:0-255>");
}
~~~

On a private development server, compile and enable both plugins separately. Try each command in this order:

| Console command | Expected outcome |
| --- | --- |
| `docs_theme_show` | `[theme] normal rgb=255,255,255` |
| `docs_theme_set muted 64 128 255` | `[theme] Stored 0x804080FF` |
| `docs_theme_show` | `[theme] muted rgb=64,128,255` |
| `docs_theme_set normal 256 128 255` | Usage; no write. The next show still reports the muted theme. |
| `docs_theme_set normal 0 0 0` | `[theme] Stored 0x00000000`. The next show reports normal black; zero is meaningful. |
| Disable the provider, change maps, then run `docs_theme_set normal 0 0 0` | `[theme] Provider unavailable; nothing changed`. |

For a controlled fallback test, use a throwaway copy of the provider, set the initializer to `0x01000000` and rebuild it. When you load that copy on a new map and call `docs_theme_show`, expect the unsupported-flags message followed by normal white. The fallback changes the **local value selected for display**; it does not rewrite the shared cell or grant the controller permission to use reserved bits.

### Why negative integers can still be valid themes

The stock AMXX example uses 32-bit cells. With bit 31 set, the same word looks negative when printed with `%d`. That does not make the **value** invalid. `0x804080FF` has bit 31 set and still decodes to the RGB values above. Only the **ID** lookup uses `-1` as a sentinel. Use a logical right shift `>>>` to avoid sign extension, then mask to one byte; do not compare a packed word against arbitrary signed bounds.

The controller constructs a whole replacement rather than doing a read-modify-write on bits it doesn't own. A setter only assigns the cell; it does not run the provider's validation, print a change, call a callback, or coordinate several variables together. That is why the provider takes a snapshot into a local and validates at the point of use. No locking or broader transaction guarantee follows from packing values like this.

## Choose a shape for the state

| Shape | Good fit | Point to agree on |
| --- | --- | --- |
| Enum or integer code | A round phase, server mode, or current training step | Document the meaning of each number. Let consumers recognize unknown values as unknown instead of guessing. |
| Named flags | Independent presentation preferences such as muted styling or abbreviated labels | Specify each bit and reserve the rest. Do not mix independently owned flags in a writable cell. |
| Packed fields | A fixed RGB tuple or similarly small set of bounded values | Specify each range and bit offset, signed interpretation, and how to handle unsupported layouts. |
| Float | A progress gauge, UI scale factor, or confidence indicator | Agree on units, range and missing fallback. For a normalized fraction, `0.0 <= value && value <= 1.0` rejects out-of-range values and NaN. |

For a deliberately writable Float cell, use `set_xvar_float(id, 0.75)` and `get_xvar_float(id)` rather than converting it to an integer. A display can show 75% by multiplying the validated result by `100.0`. Reading the same exact cell with `get_xvar_num(id)` would give `0x3F400000`, the bit pattern for `0.75`, not `75` or `0`. Unlike RGB packing, this uses the entire cell as one Float; do not mix the two interpretations in the same contract. If a reader sees missing or invalid data, it can omit the progress indicator rather than silently displaying a misleading 0%.

### Real text and arrays: copy through a native instead

A Pawn string is a sequence of cells with a terminator. A three-element array has three addressable cells. The xvar getter only dereferences **one** cell at the recorded address and never returns the enclosing array, its length, or a portable address in the consumer's AMX memory. For a live caption such as “Match point” or an array of three per-team totals, use a provider native with a caller-owned output buffer.

For example, the following snippets extend the native-provider pattern. The provider [registers these handlers in `plugin_natives`](../amxx-native-providers/) with the default native style. It writes into the caller's buffers with [`set_string`](../../reference/amxx/amxmodx/set_string/) and [`set_array`](../../reference/amxx/amxmodx/set_array/). Its own storage stays private. The demo values could just as well come from state computed by the provider.

~~~pawn
new g_Caption[] = "Match point";
new const g_TeamTotals[3] = { 12, 9, 0 };

public NativeGetCaption(pluginId, argc)
{
    new maxLength = get_param(2);
    if (maxLength < 0)
    {
        return -1;
    }

    return set_string(1, g_Caption, maxLength);
}

public NativeGetTeamTotals(pluginId, argc)
{
    new capacity = get_param(2);
    if (capacity < sizeof g_TeamTotals)
    {
        return 0;
    }

    set_array(1, g_TeamTotals, sizeof g_TeamTotals);
    return sizeof g_TeamTotals;
}
~~~

The consumer's include declares `native docs_get_caption(output[], maxLength)` and `native docs_get_team_totals(output[], capacity)` (with the project's usual dependency declaration). In the provider, register these names to `NativeGetCaption` and `NativeGetTeamTotals` respectively. The consumer passes the actual available size, not a guess:

~~~pawn
new caption[32], totals[3];
new length = docs_get_caption(caption, charsmax(caption));
new count = docs_get_team_totals(totals, sizeof totals);

if (length >= 0 && count == sizeof totals)
{
    server_print("%s: %d / %d / %d", caption, totals[0], totals[1], totals[2]);
}
~~~

This prints `Match point: 12 / 9 / 0`. A five-cell caption buffer would copy four characters plus the terminator. An array with capacity two is rejected without writing; the receiver can choose whether to retry with more space or omit the figures. As with other Pawn buffer APIs, the caller must honestly supply its capacity; the provider cannot infer the size of an arbitrary buffer from its address. If listeners should hear about a change without polling, have the provider announce it in a forward and let interested consumers request the current payload.

## Same round phase, three interfaces

Start with the question the other plugin needs to ask. These interfaces are not upgrades you have to adopt in order.

| What the consumer needs | Use | What it costs |
| --- | --- | --- |
| “What phase is it when I run this command?” | **xvar** for a tiny, optional read-only-by-convention integration. | A public name and a scalar contract. No header or required dependency, but no protection from other plugins writing the cell. |
| “What phase is it?” or “Can I request a restart?” | **Native** for a deliberate API. A getter can return a computed value without exposing storage. An action can validate input and reject invalid transitions. | A shared `.inc`, a provider that registers the native, and an explicit dependency strategy. |
| “Tell me every time the phase changes.” | **Forward** for notifications. The provider calls interested plugins instead of making them poll. | A named callback and an agreed signature. It notifies listeners when executed; it doesn't replay earlier transitions. |
| “Let an admin configure the round limit.” | [**ConVar**](../amxx-cvar-reading-and-binding/) for server configuration. | A named setting the admin can manage in config; it isn't a feed of live match events. |

A small debug reporter can stop at xvar. A match suite with a HUD and a stats plugin can use **native + forward**: the HUD asks for the current phase when it first draws; the stats plugin reacts to subsequent transitions as they happen. They do not need a public writable cell or a timer to poll it.

### Native plus forward: the same phase without public storage

Use this version **instead of** the xvar provider above. The provider keeps the phase private. It registers a getter in [`plugin_natives`](../../reference/amxx/amxmodx/plugin_natives/), then creates a [global forward](../../reference/amxx/amxmodx/CreateMultiForward/) with two integer arguments. `ET_IGNORE` makes this a notification, not a vote: listeners can't veto the change with a return value.

~~~pawn title="docs_round_api.sma"
#include <amxmodx>

public stock const PluginName[] = "Docs Round API";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run Docs";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/";
public stock const PluginDescription[] = "Exposes a round phase query and change notification";

new g_phase;
new g_phaseChanged = -1;

public plugin_natives()
{
    register_library("docs_round_api");
    register_native("docs_get_round_phase", "NativeGetRoundPhase");
}

public NativeGetRoundPhase(pluginId, argc)
{
    return g_phase;
}

public plugin_init()
{
    g_phaseChanged = CreateMultiForward("docs_round_phase_changed", ET_IGNORE, FP_CELL, FP_CELL);
    register_logevent("OnRoundStart", 2, "1=Round_Start");
    register_logevent("OnRoundEnd", 2, "1=Round_End");
}

public OnRoundStart()
{
    SetRoundPhase(1);
}

public OnRoundEnd()
{
    SetRoundPhase(2);
}

SetRoundPhase(nextPhase)
{
    if (g_phase == nextPhase)
    {
        return;
    }

    new previousPhase = g_phase;
    g_phase = nextPhase;

    if (g_phaseChanged != -1)
    {
        new ignored;
        ExecuteForward(g_phaseChanged, ignored, previousPhase, nextPhase);
    }
}

public plugin_end()
{
    if (g_phaseChanged != -1)
    {
        DestroyForward(g_phaseChanged);
    }
}
~~~

Put the contract in your compiler's include directory. It tells consumers the valid values and signatures; it does not implement either interface.

~~~pawn title="docs_round_api.inc"
#if defined _docs_round_api_included
    #endinput
#endif
#define _docs_round_api_included

#pragma reqlib docs_round_api

// 0 = no transition observed, 1 = Round_Start, 2 = Round_End.
native docs_get_round_phase();

// Runs after the provider stores a new phase.
forward docs_round_phase_changed(previousPhase, nextPhase);
~~~

The reporter declares the dependency by including that header. The console command **pulls** a snapshot; the public callback receives each **pushed** update even if nobody runs the command.

~~~pawn title="docs_round_api_reporter.sma"
#include <amxmodx>
#include <docs_round_api>

public stock const PluginName[] = "Docs Round API Reporter";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run Docs";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/";
public stock const PluginDescription[] = "Queries round state and reports changes";

public plugin_init()
{
    register_srvcmd("docs_round_api_report", "ReportRoundPhase");
}

public ReportRoundPhase()
{
    server_print("[round] Current phase: %d", docs_get_round_phase());
}

public docs_round_phase_changed(previousPhase, nextPhase)
{
    server_print("[round] Phase changed: %d -> %d", previousPhase, nextPhase);
}
~~~

Compile the two `.sma` files separately. Enable both on a CS 1.6 test server with the provider listed first, and run `log on`. Before the first observed event the command can report `0`; after `Round_Start`, expect `0 -> 1` from the callback and `1` from the command. After `Round_End`, expect `1 -> 2` and `2`. These numbers describe the same observed log events as the xvar example above.

Unlike the xvar reporter, this reporter **requires** the provider. If you remove the provider and change maps, expect a load error, not a fallback. For a genuinely optional native, use an explicit strategy for [optional dependencies in the native-provider guide](../amxx-native-providers/). A plugin that only reacts to notifications can instead implement the same public callback without importing this required include or calling the native; without the provider, there is simply no notification.

**Choose by the job:** xvar shares a cell, a native lets the consumer ask the owner, and a forward lets the owner notify listeners. Only add the parts you need.
