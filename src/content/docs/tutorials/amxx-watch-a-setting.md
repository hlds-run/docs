---
title: Make a server setting report its changes
description: Register a cvar, change it in the server console, and read the old and new values.
sidebar:
  order: 4
---

Add one server setting and see a message each time it changes. Complete [Your first AMX Mod X plugin](../amxx-first-plugin/) and use the same test server with [AMX Mod X 1.10.0.5490](../../reference/amxx/).

## Register the setting and watch it

Save as `tutorial_setting.sma`. Use the public metadata from the [previous lesson](../amxx-count-death-messages/) and add two optional fields: `PluginURL` points to the plugin or project, and `PluginDescription` tells the server operator what the plugin does. AMX Mod X reads all five values when it loads the plugin.

In [`plugin_init`](../../reference/amxx/amxmodx/plugin_init/), [`create_cvar`](../../reference/amxx/cvars/create_cvar/) registers the setting and returns its handle. Give that handle to [`hook_cvar_change`](../../reference/amxx/cvars/hook_cvar_change/) to get both values after a change. [`server_print`](../../reference/amxx/amxmodx/server_print/) writes the result to the server console.

~~~pawn
#include <amxmodx>

public stock const PluginName[] = "Setting change lesson";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run";
public stock const PluginURL[] = "https://hlds.run/";
public stock const PluginDescription[] = "Reports changes to the lesson cvar.";

public plugin_init()
{
    new points = create_cvar("docs_lesson_points", "3");
    hook_cvar_change(points, "on_points_changed");
}

public on_points_changed(pcvar, const oldValue[], const newValue[])
{
    server_print("[lesson] points: %s -> %s", oldValue, newValue);
}
~~~

## Check the full metadata

[Compile and load the plugin](../amxx-first-plugin/#load-and-check-the-plugin). In the **server console**, run `amxx plugins`. This time the `url` column shows `https://hlds.run/`. Use the ID from the `id` column with `amxx plugin <id>` to see the URL and the description together. For example, if the ID is `9`:

~~~text
> amxx plugin 9
   Name: Setting change lesson
   Version: 1.0
   Author: HLDS.run
   URL: https://hlds.run/
   Description: Reports changes to the lesson cvar.
   Filename: tutorial_setting.amxx
   Status: running
~~~

## Change the value twice

1. In the **server** console on a fresh instance, enter `docs_lesson_points` and check its starting value, **3**.
2. Enter `docs_lesson_points 7`. You should see **[lesson] points: 3 -> 7**.
3. Enter `docs_lesson_points 4`. Look for **[lesson] points: 7 -> 4**. You did not need to recompile or reload anything.
4. Enter `docs_lesson_points 3` to restore the value.

You made a server setting visible to the operator and observed changes from Pawn.
