---
title: Gate an optional Pawn native without hiding load errors
description: Let a GoldSrc plugin start without an optional provider, reject unrelated unresolved imports, and test the absent, old, and compatible provider cases.
---

Use this pattern when a GoldSrc plugin has a usable core feature but can add something when a companion plugin is installed. The example's points lookup is optional. If points are required for correctness, keep the load error instead of using a filter.

The [native providers overview](../../concepts/amxx-native-providers/) explains the loader. This guide makes one import optional on AMX Mod X 1.10.0.5490, even when an older provider advertises the same library but doesn't implement that import.

## 1. Give the optional interface a name

A library identifies the provider contract. A native name identifies the function the consumer needs. Choose a prefix unique to your project, and publish a new name if you change the argument or return contract incompatibly. For this test provider, the integer result is fixed so a tester knows exactly what a successful native call should print.

~~~pawn title="points_provider.sma"
#include <amxmodx>

public plugin_natives()
{
    register_library("hldsrun_doc_points_v1");
    register_native("hldsrun_doc_points_read_v1", "native_points_read");
}

public stock const PluginName[] = "Optional points provider";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/guides/amxx-gate-optional-native/";
public stock const PluginDescription[] = "Provide the optional points native for the consumer probe.";

public plugin_init()
{
}

public native_points_read(plugin, params)
{
    return 17;
}
~~~

The example deliberately uses a plain `native` declaration without a required-library pragma. If your real dependency's include emits `#pragma reqlib`, the native filter alone cannot suppress the required-library check: [finalization checks modules and libraries first](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/CPlugin.cpp#L400-L429). Prefer an optional integration include designed by the provider. If you also need a [module filter](../../reference/amxx/amxmodx/set_module_filter/), match the exact library **and** library type; don't turn off required checks globally.

## 2. Accept this one missing import, not a bad call

Register the [native filter](../../reference/amxx/amxmodx/set_native_filter/) in [`plugin_natives`](../../reference/amxx/amxmodx/plugin_natives/), before the loader finalizes imports.

~~~pawn title="optional_points.sma"
#include <amxmodx>

// No required-library pragma: this one dependency is deliberately optional.
native hldsrun_doc_points_read_v1();

new bool:g_missingPointsNative;
new bool:g_canReadPoints;

public plugin_natives()
{
    set_native_filter("filter_optional_points");
}

public filter_optional_points(const name[], index, trap)
{
    if (!trap && equal(name, "hldsrun_doc_points_read_v1"))
    {
        g_missingPointsNative = true;
        return PLUGIN_HANDLED;
    }

    return PLUGIN_CONTINUE;
}

public stock const PluginName[] = "Optional points consumer";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/guides/amxx-gate-optional-native/";
public stock const PluginDescription[] = "Check for an optional native before calling the points provider.";

public plugin_init()
{
    g_canReadPoints = !g_missingPointsNative
        && bool:LibraryExists("hldsrun_doc_points_v1", LibType_Library);
    register_srvcmd("hldsrun_doc_points_probe", "command_points_probe");
}

public command_points_probe()
{
    if (!g_canReadPoints)
    {
        server_print("[points] optional integration unavailable");
        return PLUGIN_HANDLED;
    }

    server_print("[points] total: %d", hldsrun_doc_points_read_v1());
    return PLUGIN_HANDLED;
}
~~~

The filter answers two different questions:

- **`trap == 0`**: “May this plugin load without this native?” Only the exact optional name gets permission. Remember that binding failed and leave all other missing imports as errors.
- **`trap == 1`**: “The plugin tried to make an invalid call. Should it proceed?” Do **not** accept it. The [pinned invalid-native path](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/CPlugin.cpp#L349-L397) doesn't call a real implementation, and returning a zero as though it were a valid points total would hide the bug.

In `plugin_init`, combine the binding result with [`LibraryExists`](../../reference/amxx/amxmodx/LibraryExists/). A library match alone misses older providers that don't export this native. Cache the result for this startup; the example is not a lifetime protocol for providers that can disappear during a map. When a provider has a separate readiness stage, gate on its documented readiness too. Keep all calls to the optional native behind the same check, including calls from code added later.

![Standalone VM output shows zero points-native calls when the provider is absent or outdated, and one call returning 17 when both checks pass.](../../../assets/amxx-optional-native-gate.webp)

*The compiled consumer actually ran in a standalone 32-bit Pawn VM. A test harness supplied provider discovery, filter inputs, and a known native result. It verified the consumer's branches, not GoldSrc's real loader.*

## 3. Check all three installations

Compile both files against the target includes and put the `.amxx` builds in `addons/amxmodx/plugins/`. Use a throwaway test server and reload the map after each change. Keep the consumer in its active list throughout; use `amxx plugins` to make sure it remains running.

| Test installation | How to set it up | Expected `hldsrun_doc_points_probe` output |
| --- | --- | --- |
| No provider | Leave `points_provider.amxx` unlisted. | `[points] optional integration unavailable` |
| Old provider | Rebuild a **test copy** of the provider with only its `register_native` line removed; keep `register_library`. | `[points] optional integration unavailable` |
| Compatible provider | Restore the original provider and list it on the map. | `[points] total: 17` |

If the consumer instead shows `bad load`, inspect the *first* load error: it may be a required library still declared by an include, or an import other than the one the filter accepts. See [Diagnose a plugin with bad load](../amxx-plugin-wont-load/). Remove both probes when the test is over.
