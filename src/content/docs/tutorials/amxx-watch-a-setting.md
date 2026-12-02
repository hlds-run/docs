---
title: Make a server setting report its changes
description: Register a cvar, change it in the server console, and read the old and new values.
sidebar:
  order: 4
---

Add one server setting and see a message each time it changes. Complete [Your first AMX Mod X plugin](../amxx-first-plugin/) and use the same test server with [AMX Mod X 1.10.0.5490](../../reference/amxx/1.10.0.5490/).

## Register the setting and watch it

Save as `tutorial_setting.sma`. In [`plugin_init`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/plugin_init/), [`register_plugin`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/register_plugin/) names the plugin. [`create_cvar`](../../reference/amxx/1.10.0.5490/plugins/include/cvars.inc/create_cvar/) registers the setting and returns its handle. Give that handle to [`hook_cvar_change`](../../reference/amxx/1.10.0.5490/plugins/include/cvars.inc/hook_cvar_change/) to get both values after a change. [`server_print`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/server_print/) writes the result to the server console.

~~~pawn
#include <amxmodx>

public plugin_init()
{
    register_plugin("Setting change lesson", "1.0", "HLDS.run");
    new points = create_cvar("docs_lesson_points", "3");
    hook_cvar_change(points, "on_points_changed");
}

public on_points_changed(pcvar, const oldValue[], const newValue[])
{
    server_print("[lesson] points: %s -> %s", oldValue, newValue);
}
~~~

## Change the value twice

1. [Compile and load the plugin](../amxx-first-plugin/#load-and-check-the-plugin). In the **server** console on a fresh instance, enter `docs_lesson_points` and check its starting value, **3**.
2. Enter `docs_lesson_points 7`. You should see **[lesson] points: 3 -> 7**.
3. Enter `docs_lesson_points 4`. Look for **[lesson] points: 7 -> 4**. You did not need to recompile or reload anything.
4. Enter `docs_lesson_points 3` to restore the value.

You made a server setting visible to the operator and observed changes from Pawn.
