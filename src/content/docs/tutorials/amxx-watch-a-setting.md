---
title: Make a server setting report its changes
description: Register a cvar, change it in the server console, and read the old and new values.
sidebar:
  order: 4
---

Add one server setting and see a message each time it changes. Complete [Your first AMX Mod X plugin](../amxx-first-plugin/) and use the same test server with [AMX Mod X 1.10.0.5490](../../reference/amxx/).

## The older pattern: keep the pointer and read on demand

Older plugins often call [`register_cvar`](../../reference/amxx/cvars/register_cvar/) in [`plugin_init`](../../reference/amxx/amxmodx/plugin_init/) and save the returned pointer. Each time they need the current integer, they call [`get_pcvar_num`](../../reference/amxx/cvars/get_pcvar_num/) with that pointer. This still works; it reads the live setting, not a stale copy.

~~~pawn
#include <amxmodx>

new g_pointsCvar;

public plugin_init()
{
    g_pointsCvar = register_cvar("docs_lesson_points", "3");
}

stock read_lesson_points()
{
    return get_pcvar_num(g_pointsCvar);
}
~~~

This is a comparison snippet. For the exercise, load only the full example below.

## Register, bind, and watch the setting

Save as `tutorial_setting.sma`. Use the public metadata from the [previous lesson](../amxx-count-death-messages/) and add two optional fields: `PluginURL` points to the plugin or project, and `PluginDescription` tells the server operator what the plugin does. AMX Mod X reads all five values when it loads the plugin.

In [`plugin_init`](../../reference/amxx/amxmodx/plugin_init/), [`create_cvar`](../../reference/amxx/cvars/create_cvar/) registers the setting and returns its pointer. Pass it to [`bind_pcvar_num`](../../reference/amxx/cvars/bind_pcvar_num/) to initialize a Pawn variable and keep it in sync when the cvar changes. Give the same pointer to [`hook_cvar_change`](../../reference/amxx/cvars/hook_cvar_change/) if you also need to react to a change and read the old and new values. The binding is for reading; the hook is for reacting. [`server_print`](../../reference/amxx/amxmodx/server_print/) writes the result to the server console.

~~~pawn
#include <amxmodx>

public stock const PluginName[] = "Setting change lesson";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run";
public stock const PluginURL[] = "https://hlds.run/";
public stock const PluginDescription[] = "Reports changes to the lesson cvar.";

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

:::tip[Prefer binding when you read a cvar often]
A per-player PreThink hook can run many times a second. If it only needs the current setting, read `g_lessonPoints` directly instead of calling [`get_pcvar_num`](../../reference/amxx/cvars/get_pcvar_num/) each time. This avoids a native call per read; the binding updates when the cvar changes. An occasional console command can still read on demand.
:::

:::note[Advanced: see when the value updates]
The [AMX Mod X cvar manager](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/CvarManager.cpp#L70-L107) updates bound variables before calling change handlers. That is why the handler above can already print the new integer alongside the old and new strings.
:::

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
2. Enter `docs_lesson_points 7`. You should see **[lesson] points: 3 -> 7 (bound value: 7)**.
3. Enter `docs_lesson_points 4`. Look for **[lesson] points: 7 -> 4 (bound value: 4)**. You did not need to recompile or reload anything.
4. Enter `docs_lesson_points 3` to restore the value.

You made a server setting visible to the operator and observed changes from Pawn.
