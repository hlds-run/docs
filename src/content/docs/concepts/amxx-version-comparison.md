---
title: "AMX Mod X 1.8.2, 1.8.3, 1.9 and 1.10: what actually changed"
description: "Compare four AMX Mod X builds, see which Pawn examples compile, and choose a minimum supported version for plugins and GoldSrc servers."
---

The biggest jump for a Pawn author is **from 1.8.2 to the development line that became 1.9**. That is where typed timer flags, configuration helpers, JSON, and a more useful disconnect callback arrive. **1.8.3 was the old name of that development line, not a separate stable release.** The jump to 1.10 matters for different reasons: new features such as published plugin metadata, plus fixes to the server runtime and game-specific integration that a compiler test alone cannot show.

## Which versions are we comparing?

| Version | What it is | When to target it |
| --- | --- | --- |
| [1.8.2][announce182] | A February 2013 compatibility release for the HLDS transition to SteamCMD. | When you explicitly support an existing installation on 1.8.2. Test against the actual engine and mod as well. |
| [1.8.3-dev+5201][src183] | One exact snapshot from the period when the next development line was still called 1.8.3. | Reproduce an old setup or identify what an old plugin author meant by “1.8.3+.” Do not choose it as a new baseline. |
| [1.9.0.5303][dl19] | A build of the renamed 1.9 line, listed in the official stable channel. | When your users run 1.9 and you want to use modern APIs without requiring 1.10. |
| [1.10.0.5490][src110] | The exact 1.10 development build used for the tests below, not a claim that it is the newest build. | The baseline for new examples on this site; deploy a tested, pinned build rather than relying on the minor version alone. |

The maintainers explicitly explained the rename in the [2018 development announcement][rename]. That does **not** make every 1.8.3 snapshot equivalent to every 1.9 build. For an old server, ask for the full build from `amxx version`, especially if the version string contains a fork label. For a fresh install, check the [official downloads][dl110] and verify the build against your mod. There is no reason to install an old snapshot as an intermediate step just because its number sits between 1.8.2 and 1.9.

## API comparison at a glance

Use the timeline to place the labels. To pick a minimum version, check the compiler with its matching includes and also check the server loader and modules: a successful compile alone does not establish server compatibility.

~~~mermaid
timeline
    accTitle: What each AMX Mod X version label represents
    accDescr: 1.8.2 was a compatibility release. 1.8.3 was a development name later changed to 1.9. The 1.10 build is the tested baseline for the newer metadata. The table below separates those version labels from compatibility guarantees.
    1.8.2 : SteamCMD-era compatibility release
    1.8.3-dev : Development snapshots, not a stable release
    1.9 : Renamed development line
    1.10 : Tested build reads named plugin metadata
~~~


Here, “yes” means the API is present in the stock headers of the **four builds above**. It does not stipulate when it first landed in development or guarantee that a given module is running on your server.

| API or compiler capability | 1.8.2 | 1.8.3-dev+5201 | 1.9.0.5303 | 1.10.0.5490 |
| --- | --- | --- | --- | --- |
| `set_task`, `client_disconnect`, three-argument `register_plugin` | yes | yes | yes | yes |
| `set_task_ex`, `RequestFrame`, `register_event_ex` | no | yes | yes | yes |
| `create_cvar`, `bind_pcvar_num`, `AutoExecConfig` | no | yes | yes | yes |
| `client_disconnected`; `client_authorized` supplies the auth ID | no | yes | yes | yes |
| Built-in `client_print_color`, JSON module API | no | yes | yes | yes |
| `RegisterHamFromEntity` | yes | yes | yes | yes |
| `RegisterHamPlayer`; fifth `specialbot` argument to `RegisterHam` | no | yes | yes | yes |
| `is_user_authorized` | no | no | yes | yes |
| Optional URL and description arguments in `register_plugin` | no | no | no | yes |
| Compile the public-array example below | no | yes | yes | yes |
| Core reads exported `PluginName` / `PluginVersion` / `PluginAuthor` / `PluginURL` / `PluginDescription` | no | no | no | yes |

Compare the pinned headers for [1.8.2][src182], [1.8.3-dev+5201][src183], [1.9.0.5303][src19], and [1.10.0.5490][src110]. See also the [1.9 release notes][notes19] for changes to native modules, stock plugins, UTF-8 handling, configurations, and support for ReHLDS/ReGameDLL.

## 1.8.2: what to keep when you really need legacy support

The 2013 release fixed issues exposed by the SteamCMD-era HLDS transition. It did not ship the later Pawn conveniences. For a legacy-compatible plugin, stick to the old signatures in the 1.8.2 include pack. This tiny timer is intentionally written in the old style, with its three-argument registration and a plain `set_task` call:

```pawn title="legacy_timer.sma"
#include <amxmodx>

public plugin_init()
{
    register_plugin("Legacy timer", "1.0", "HLDS.run");
    set_task(2.0, "Announce");
}

public Announce()
{
    server_print("[version demo] timer fired");
}
```

This example compiles on all four targets. If you have third-party stocks that define names like `client_print_color`, check for collisions with the newer SDK when migrating. For player cleanup on 1.8.2, use `client_disconnect(id)` and don't assume it covers every route that the newer forward covers.

## 1.8.3: why old plugins say “1.8.3+”

By build 5201, a lot of what people now call the 1.9 API was already present. New timer flags replace the need to remember option letters; `AutoExecConfig` and bound ConVars give plugin settings a clearer lifecycle; and `client_disconnected(id, bool:drop, message[], maxlen)` covers disconnects that can occur before a player is fully in game. That callback isn't an invitation to send a final message to the departing client: use it to release the server's own state. See the [timer API](../../reference/amxx/amxmisc/set_task_ex/) and the [configuration lifecycle guide](../../guides/amxx-read-cvars-after-configs/).

Here is a timer whose delay comes from a plugin config. The registration metadata is deliberately kept in the old form so the demo isolates the APIs already present in build 5201.

```pawn title="configured_timer.sma"
#include <amxmodx>
#include <amxmisc>

new Float:g_Delay;

public plugin_init()
{
    register_plugin("Configured timer", "1.0", "HLDS.run");
    bind_pcvar_float(create_cvar("version_demo_delay", "2.0"), g_Delay);
    AutoExecConfig();
}

public OnConfigsExecuted()
{
    if (g_Delay > 0.0)
    {
        set_task_ex(g_Delay, "Announce", .flags = SetTask_Once);
    }
}

public Announce()
{
    server_print("[version demo] configured timer fired");
}
```

It compiles on the tested 1.8.3, 1.9 and 1.10, but not on 1.8.2. `set_task_ex` itself is a **stock wrapper**, not a new timer engine. Here it uses the ordinary AMXX task scheduler; `RequestFrame` instead schedules work for a next frame, not for an interval expressed in seconds. By contrast, `create_cvar` and `AutoExecConfig` are natives: copying newer headers into a 1.8.2 compiler does not put those APIs on the server.

## 1.9: don't confuse a historical snapshot with the supported baseline

The 1.9 line includes the changes already in late 1.8.3 snapshots, but continues beyond them. One difference you can easily verify is `is_user_authorized`: 5201 already passes `authid[]` to `client_authorized`, but does not expose the separate check. Build 5303 does. Use the callback when you want to react to authorization; use the check if you need to query it from some other event. Being connected or alive is not the same as being authorized.

```pawn title="authorization_check.sma"
#include <amxmodx>

public plugin_init()
{
    register_plugin("Authorization check", "1.0", "HLDS.run");
}

public client_putinserver(id)
{
    if (is_user_authorized(id))
    {
        server_print("[version demo] slot %d is already authorized", id);
    }
}
```

This compiles on the tested 1.9 and 1.10, not on 1.8.2 or the tested 1.8.3 snapshot. The example is a point-in-time query; if authorization happens later, it prints nothing for that player. For migrating a server, give the [1.9 compatibility notes][notes19] a read: existing AMX Mod X plugins and modules were intended to continue working, but older **AMX Mod** plugins, without the X, do not have the same compatibility promise. Nor does an arbitrary third-party native module become compatible just because the core can load older Pawn bytecode.

## 1.10: metadata, API additions, and server-side fixes

The distinction between 1.9 and 1.10 is not “old timers vs new timers.” Most of that API already exists in 1.9. A visible difference in 1.10 is **public plugin metadata**. The core [reads the five named fields][metadata] when loading a plugin. Both the tested 1.8.3 and 1.9 compilers already accept this syntax, but their loaders do not read these fields as plugin metadata. There is also a [five-argument form of `register_plugin`][register] if you use the native explicitly. The forms are related but not identical: public fields let the loader obtain metadata without a redundant registration call. Build 5491 documents the existing metadata feature; the [official build history][dl110] records the underlying change at build 5398.

```pawn title="modern_metadata.sma"
#include <amxmodx>

public stock const PluginName[] = "Version demo";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/";
public stock const PluginDescription[] = "Demonstrates exported plugin metadata.";

public plugin_init()
{
    server_print("[version demo] loaded");
}
```

This example targets the **1.10 runtime** on purpose. The stock 1.8.2 compiler rejects the array declarations with error 056. The 1.8.3 and 1.9 compilers accept them, but a plugin relying solely on these fields will not report that metadata on their servers. If you have to support 1.9, use three-argument registration in the 1.9 build. To see a difference in the compiler and headers as well, try this separate 1.10 example:

Examples of other 1.10 changes from the official build history include [menu item access][menu], [gamedata selected by CRC][gamedata], and [game DLL signatures for both legacy and Half-Life 25th-anniversary servers][hl25]. These are different kinds of change: the first is Pawn API; the second and third affect the runtime and game-specific lookups. The [`%l` format-target fix][langfix] is another example of why the exact build matters, even when two SDKs accept the same Pawn source.


```pawn title="extended_registration.sma"
#include <amxmodx>

new const PluginName[] = "Version demo";
new const PluginVersion[] = "1.0";
new const PluginAuthor[] = "HLDS.run";
new const PluginURL[] = "https://hlds-run.github.io/docs/";
new const PluginDescription[] = "Demonstrates optional registration fields.";

public plugin_init()
{
    register_plugin(PluginName, PluginVersion, PluginAuthor, PluginURL, PluginDescription);
}
```

## Reproduce the compiler comparison

Open [Pawn Playground](../../tools/pawn-playground/), paste a complete example into `plugin.sma`, then open compiler settings and select the target or enable comparison. Use the matching SDK headers, without extra includes, and keep warnings-as-errors off for the 1.8.2 comparison because that wrapper does not offer `-E` for it.

| Source | 1.8.2 | 1.8.3-dev+5201 | 1.9.0.5303 | 1.10.0.5490 |
| --- | --- | --- | --- | --- |
| `legacy_timer.sma` | compiles | compiles | compiles | compiles |
| `configured_timer.sma` | missing API | compiles | compiles | compiles |
| `authorization_check.sma` | missing native | missing native | compiles | compiles |
| `modern_metadata.sma` | public array rejected | compiles; no loader support for metadata | compiles; no loader support for metadata | compiles |
| `extended_registration.sma` | too many arguments | too many arguments | too many arguments | compiles |

These results are for **compilation**, not execution on four servers. A `.sma` may fail due to a missing declaration; a precompiled `.amxx` may fail at load due to a missing native or module; a plugin that loads may still behave differently in a hook or callback. When a plugin calls an API provided by a module such as Ham Sandwich or JSON, check that module in addition to the core. ReAPI is a separate dependency; changing the AMXX version does not install it or turn HLDS into ReHLDS.

For conditional source, don't guess from the label: the tested SDKs define `AMXX_VERSION_NUM` as **182, 183, 190, 200**, respectively. In particular, 1.10 is **not** 110 or 1100. A version guard sees only the SDK used at compile time. If you claim support for two targets, build and test both rather than treating a preprocessor condition as a server feature check.

## A practical upgrade checklist

1. **Inventory the target.** Record `amxx version`, `amxx modules`, `amxx plugins`, and `meta list`; note the engine, GameDLL, mod, and platform. Keep a working copy of the old server or a rollback snapshot.
2. **Update the distribution as a set.** Start with the matching base package and mod addon, if applicable. Compare configs, language files, gamedata, and stock plugins before copying local changes forward. Avoid mixing a newer core with old bundled modules or compiling with mismatched headers.
3. **Compile against your declared minimum.** This catches newer natives, incompatible signatures and syntax. Keep separate artifacts where different APIs really are required.
4. **Test on a non-production instance.** Check ordinary and bot connections, reconnects and map changes, configuration execution, translations, and the mod-specific hooks that the plugin actually uses.
5. **Publish the actual requirement.** “AMXX 1.9.0.5303 plus Ham Sandwich” is more useful than “1.8.3+” when nobody knows which snapshot was tested.

[announce182]: https://www.amxmodx.org/index-real.php
[rename]: https://forums.alliedmods.net/showthread.php?t=310564
[notes19]: https://wiki.alliedmods.net/AMX_Mod_X_1.9_Release_Notes
[src182]: https://github.com/alliedmodders/amxmodx/tree/3db718799fe42796475e90a7a95df6a3100c53d5/plugins/include
[src183]: https://github.com/alliedmodders/amxmodx/tree/8c0f97d6bbf7290641eb7c49c4f7f2c4cf322610/plugins/include
[src19]: https://github.com/alliedmodders/amxmodx/tree/b88b763a63bc7165f48e326c226eb05f9db0e54a/plugins/include
[src110]: https://github.com/alliedmodders/amxmodx/tree/edfa842d75d261bce362d40642a8c9731f75529e/plugins/include
[dl19]: https://www.amxmodx.org/downloads-new.php?branch=stable
[dl110]: https://www.amxmodx.org/downloads-new.php?all=1&branch=master
[metadata]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/CPlugin.cpp#L156-L189
[register]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/plugins/include/amxmodx.inc
[menu]: https://github.com/alliedmodders/amxmodx/pull/826
[gamedata]: https://github.com/alliedmodders/amxmodx/pull/1131
[hl25]: https://github.com/alliedmodders/amxmodx/pull/1137
[langfix]: https://github.com/alliedmodders/amxmodx/pull/1133
