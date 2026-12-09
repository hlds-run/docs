---
title: Read cvars on demand or bind them
description: Choose between reading a cvar through its pointer and keeping a Pawn variable in sync.
---

Both approaches give your plugin the current value of a [ConVar](../amxx-glossary/#cvar) (console variable). The difference is **when** the work happens. A direct read asks for the value each time; a binding updates the Pawn variable when the setting changes. If you haven't used a cvar yet, start with the [setting-change tutorial](../../tutorials/amxx-watch-a-setting/).

## Older pattern: read through a stored pointer

The pointer is an [opaque handle in Pawn](../amxx-cvar-pointer-handles/), not the value of the ConVar.

Older plugins commonly use [`register_cvar`](../../reference/amxx/cvars/register_cvar/) in [`plugin_init`](../../reference/amxx/amxmodx/plugin_init/) and save the pointer it returns. When the plugin needs the integer value, it calls [`get_pcvar_num`](../../reference/amxx/cvars/get_pcvar_num/) with that pointer. This is a live read, not a cached value.

~~~pawn
#include <amxmodx>

new g_pointsCvar;

public stock const PluginName[] = "Direct ConVar read demo";
public stock const PluginVersion[] = "1.0.0";
public stock const PluginAuthor[] = "HLDS.run Docs";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/concepts/amxx-cvar-reading-and-binding/";
public stock const PluginDescription[] = "Read a ConVar through its stored handle.";

public plugin_init()
{
    g_pointsCvar = register_cvar("docs_lesson_points", "3");
}

stock read_lesson_points()
{
    return get_pcvar_num(g_pointsCvar);
}
~~~

## Modern pattern: bind once, then read the Pawn variable

Use [`create_cvar`](../../reference/amxx/cvars/create_cvar/) in new code. It can also describe the setting and enforce bounds. Pass the pointer and a global variable to [`bind_pcvar_num`](../../reference/amxx/cvars/bind_pcvar_num/). AMX Mod X initializes the variable from the current value and updates it when the cvar changes. Plugin code can use the variable directly.

~~~pawn
#include <amxmodx>

new g_lessonPoints;

public stock const PluginName[] = "Bound ConVar read demo";
public stock const PluginVersion[] = "1.0.0";
public stock const PluginAuthor[] = "HLDS.run Docs";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/concepts/amxx-cvar-reading-and-binding/";
public stock const PluginDescription[] = "Bind a ConVar to a Pawn variable and read it directly.";

public plugin_init()
{
    new pointsCvar = create_cvar("docs_lesson_points", "3");
    bind_pcvar_num(pointsCvar, g_lessonPoints);
}
~~~

These snippets show alternative approaches to the same setting, not two plugins to load together.

:::tip[Prefer binding when you read the value often]
A PreThink hook can run repeatedly for each player. If it needs the setting every time, reading `g_lessonPoints` avoids a [`get_pcvar_num`](../../reference/amxx/cvars/get_pcvar_num/) native call on each read. A direct read is still reasonable for a one-off console command. Choose based on where the value is used, not a fixed performance claim.
:::

## A binding is not a change handler

Treat the bound variable as a view of the setting. Assigning to the Pawn variable does not change the engine cvar; use [`set_pcvar_num`](../../reference/amxx/cvars/set_pcvar_num/) to change the setting from Pawn. Use [`hook_cvar_change`](../../reference/amxx/cvars/hook_cvar_change/) if you need to run code when the value changes, for example to show the old and new values. Reading the bound variable does not require that hook.

:::note[Advanced: see when the value updates]
The [AMX Mod X cvar manager](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/CvarManager.cpp#L70-L107) updates bound variables before calling change handlers. The tutorial uses this to show the new integer alongside the old and new strings.
:::

For values set by server or map configs during startup, see [Map startup and config timing](../amxx-map-config-lifecycle/).
