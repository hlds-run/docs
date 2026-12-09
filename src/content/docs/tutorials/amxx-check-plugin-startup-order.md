---
title: See which AMX Mod X plugin starts first
description: Compile two tiny plugins, swap their positions in the same list, and predict what the server console will print.
---

Two Pawn plugins can both start on a map without starting at the same moment. In this exercise you'll compile two tiny plugins, predict which one will print first, and change only their order in the plugin list. Use a private GoldSrc test server with AMX Mod X 1.10.0.5490. For the build steps, follow [Your first AMX Mod X plugin](../amxx-first-plugin/#write-and-compile-the-plugin).

## 1. Build two distinguishable probes

Both plugins print in `plugin_init`, the same startup callback. They have no timers and don't call each other. Each prints a different letter so a console line tells you which plugin ran.

~~~pawn playground title="order_probe_a.sma"
#include <amxmodx>

public stock const PluginName[] = "Order probe A";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/tutorials/amxx-check-plugin-startup-order/";
public stock const PluginDescription[] = "Prints the first startup-order marker.";

public plugin_init()
{
    server_print("[order probe] A initialized");
}
~~~

~~~pawn playground title="order_probe_b.sma"
#include <amxmodx>

public stock const PluginName[] = "Order probe B";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/tutorials/amxx-check-plugin-startup-order/";
public stock const PluginDescription[] = "Prints the second startup-order marker.";

public plugin_init()
{
    server_print("[order probe] B initialized");
}
~~~

Build both from the AMX Mod X scripting directory, then put the respective `.amxx` files in `addons/amxmodx/plugins/`.

~~~sh
./amxxpc order_probe_a.sma
./amxxpc order_probe_b.sma
~~~

## 2. Predict, then observe

Append these lines to the active `plugins.ini` on your test server. This block is an **addition** to your list, not a replacement for it. Keep the two probes out of any other list.

~~~ini
order_probe_a.amxx
order_probe_b.amxx
~~~

Restart the test map using `changelevel` followed by the name of an installed map. Look for both files in the server console with `amxx plugins`. Then check the startup output. The expected order is:

~~~text
[order probe] A initialized
[order probe] B initialized
~~~

Swap just the two lines in `plugins.ini`, save, and reload the same map. What should the console show now? B should print before A. Compare only the newest pair of lines; output from the previous map may still be visible. If a probe never prints, check its row in `amxx plugins`; don't infer order from only one running plugin.

## 3. Know what you proved

You compared two plugins in **one list**, executing the **same callback**, on the **same map**. AMX Mod X 1.10.0.5490 [reads the entries in sequence](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/CPlugin.cpp#L78-L141). A loaded plugin is [added at the end of the manager's list](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/CPlugin.cpp#L22-L31), and the [forward that runs those callbacks](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/CForward.cpp#L22-L53) follows that order.

This does not tell you when a delayed task, HTTP request, or map config is ready. Don't solve those problems by moving random lines in `plugins.ini`. For plugins that require a companion, follow the author's install instructions; for settings that are ready later, see [when map configs run](../../concepts/amxx-map-config-lifecycle/). Remove the two probe lines and reload the map when you are done.

## After the exercise: keep a plugin suite together

For a suite that should load on every map, give it one list such as `addons/amxmodx/configs/plugins-map_manager.ini`. This is a **global** add-on list alongside `plugins.ini`, not a map rule. Keep the matching binaries in `addons/amxmodx/plugins/`, just as before. AMX Mod X reads the group file itself; do not add its name to `plugins.ini`.

For example, [Map Manager Modular by Mistrick](https://github.com/Mistrick/MapManagerModular/tree/6d91acedc0605f5758a6ef3958d3e8109c3c16e5) ships [its own group manifest](https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/configs/plugins-map_manager.ini#L1-L53). Keep the core first, the scheduler next, and installed add-ons below. This excerpt illustrates the structure; it is not a replacement for the release's full manifest and settings:

~~~ini title="addons/amxmodx/configs/plugins-map_manager.ini"
; Required for this setup
map_manager_core.amxx
map_manager_scheduler.amxx

; Optional features
map_manager_rtv.amxx
; map_manager_sounds.amxx
~~~

If you move a suite from `plugins.ini` into a group, move each active line **including its options**, rather than copying it. Keep one active entry per binary and check other group and map lists, too. The stock loader [skips a name it already has](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/CPlugin.cpp#L119-L141), so a duplicate isn't a reliable way to override flags or move the plugin later. A semicolon comments only that one line. An explicit `disabled` entry is different: the [pre-scan adds it to the blocklist for this map load](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/CPlugin.cpp#L757-L779).

### Do not encode dependencies in group filenames

The [actual plugin-load pass in stock AMX Mod X 1.10.0.5490](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/meta_api.cpp#L511-L520) reads the main list, then global add-on lists, then the exact-map list, then the map-prefix list if applicable. This is the plugin-load pass, not the earlier module/cache scan. For a list only for `de_dust2`, the file belongs under `configs/maps/plugins-de_dust2.ini`; for `de_` maps it is `configs/maps/plugins-de.ini`. See [the map-specific exercise](../amxx-first-map-plugin/).

In the [group discovery code](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/meta_api.cpp#L194-L246), Linux and macOS enumerate directory entries and check the literal lowercase `plugins-` prefix and `.ini` suffix. Windows enumerates `*.ini` and applies the same literal prefix check; in this pin its loop advances past the first wildcard result before testing names. The [loader consumes those results without sorting](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/meta_api.cpp#L267-L281). Use lowercase names and verify discovery on the actual host. Don't depend on `plugins-01-core.ini` beating `plugins-02-addons.ini`. Put related files in one list in the upstream order. If a standalone group isn't discovered, keep its entries together in the main list while you diagnose it, with no second active copy.

### Check the move and one optional feature

1. Save a [backup outside the live filename pattern](../../guides/amxx-back-up-plugin-list/); for example, `plugins-map_manager.ini.bak` does not match `plugins-*.ini`.
2. Reload the same private test map. Run `amxx plugins` in the **server** console and check the exact filenames, order, and `running` status. Trigger a normal vote using the suite's documented setup. A manifest entry alone does not establish that the dependency loaded.
3. If you have enabled the optional sounds add-on, comment out only that line and reload the map. Its row should be **absent**, not `bad load`, while the core and scheduler still run. If it is still present, first look for another active entry or an edit to the wrong server instance.
