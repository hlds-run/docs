---
title: Make a server setting report its changes
description: Register a console variable, change it in the server console, and read the old and new values.
sidebar:
  order: 5
---

Add one server setting and see a message each time it changes. A [**ConVar**](../../concepts/amxx-glossary/#cvar), short for **console variable**, is a named engine setting: you can type its name in the server console to read it, or add a value to change it. AMX Mod X also spells this **cvar**, as in [`create_cvar`](../../reference/amxx/cvars/create_cvar/). Complete [Your first AMX Mod X plugin](../amxx-first-plugin/) and use the same test server with [AMX Mod X 1.10.0.5490](../../reference/amxx/).

## Register, bind, and watch the setting

Save as `tutorial_setting.sma`. Use the same five public metadata fields as in the [previous lesson](../amxx-count-death-messages/): `PluginURL` points to the plugin or project, and `PluginDescription` tells the server operator what the plugin does. AMX Mod X reads all five values when it loads the plugin.

In [`plugin_init`](../../reference/amxx/amxmodx/plugin_init/), [`create_cvar`](../../reference/amxx/cvars/create_cvar/) registers the setting and returns its pointer. Pass it to [`bind_pcvar_num`](../../reference/amxx/cvars/bind_pcvar_num/) to initialize a Pawn variable and keep it in sync when the ConVar changes. Give the same pointer to [`hook_cvar_change`](../../reference/amxx/cvars/hook_cvar_change/) if you also need to react to a change and read the old and new values. The binding is for reading; the hook is for reacting. [`server_print`](../../reference/amxx/amxmodx/server_print/) writes the result to the server console.

~~~pawn playground title="tutorial_setting.sma"
#include <amxmodx>


public stock const PluginName[] = "Setting change lesson";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/tutorials/amxx-watch-a-setting/";
public stock const PluginDescription[] = "Reports changes to the lesson ConVar.";

new g_lessonPoints;

public plugin_init()
{
    new pointsCvar = create_cvar("docs_lesson_points", "3");
    bind_pcvar_num(pointsCvar, g_lessonPoints);
    hook_cvar_change(pointsCvar, "on_points_changed");
}

public on_points_changed(pcvar, const oldValue[], const newValue[])
{
    server_print("[lesson] points: %s -> %s (bound value: %d)", oldValue, newValue, g_lessonPoints);
}
~~~

## Check the full metadata

[Compile and load the plugin](../amxx-first-plugin/#load-and-check-the-plugin). In the **server console**, run `amxx plugins`. Use the ID from the `id` column with `amxx plugin <id>` to see the full URL and description. For example, if the ID is `9`:

~~~text
> amxx plugin 9
   Name: Setting change lesson
   Version: 1.0
   Author: HLDS.run
   URL: https://hlds-run.github.io/docs/tutorials/amxx-watch-a-setting/
   Description: Reports changes to the lesson ConVar.
   Filename: tutorial_setting.amxx
   Status: running
~~~

## Change the value twice

1. In the **server** console on a fresh instance, enter `docs_lesson_points` and check its starting value, **3**.
2. Enter `docs_lesson_points 7`. You should see **[lesson] points: 3 -> 7 (bound value: 7)**.
3. Enter `docs_lesson_points 4`. Look for **[lesson] points: 7 -> 4 (bound value: 4)**. You did not need to recompile or reload anything.
4. Enter `docs_lesson_points 3` to restore the value.

You made a server setting visible to the operator and observed changes from Pawn. To compare the older pointer-based approach with binding, read [Read cvars on demand or bind them](../../concepts/amxx-cvar-reading-and-binding/).
