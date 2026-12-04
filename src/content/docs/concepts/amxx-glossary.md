---
title: AMX Mod X glossary
description: Plain-English definitions for GoldSrc and AMX Mod X terms used in these docs.
sidebar:
  label: Glossary
  order: 0
---

Look up a term you ran into while reading a lesson, guide, or API page. For exact arguments and return values, follow the linked [API Reference](../../reference/).

**Quick distinction:** an event is what happened; a handler is what your code does about it; a callback is a function that another piece of code calls for you. In the [DeathMsg lesson](../../tutorials/amxx-count-death-messages/), the game sends a death message and AMX Mod X calls your handler. That handler is also a callback.

## AMX image

The compiled binary payload packaged inside an `.amxx` file. It holds Pawn bytecode, initial data, and tables the loader reads. Here, *image* means a particular layout of bytes, not a picture or a snapshot of a running server. See [What is an AMX image?](../amxx-plugin-file-format/#what-is-an-amx-image).

## Asynchronous work

Work you start now and get the result of later. For example, [`ezhttp_get`](../../reference/amxxeasyhttp/easy_http/ezhttp_get/) starts an HTTP request; your plugin gets a callback when it finishes rather than making the game wait for the response. A [timer](#timer) also runs later, but it does not move your Pawn code to a worker thread. See [Callbacks and deferred work](../goldsrc-callbacks-and-deferred-work/).

## Callback

A function that another piece of code calls for you at a particular point. For example, you give [`set_task`](../../reference/amxx/amxmodx/set_task/) a function name, and AMX Mod X calls that function when the timer is due. A [handler](#handler) often runs as a callback. For functions AMX Mod X looks up by name, see [public callbacks and names starting with @](../goldsrc-callbacks-and-deferred-work/#public-callbacks-and-at-sign-names).

## Callback context

Extra information you save when you start work and read when the callback runs. It answers “which request or player was this for?” In the [delayed message guide](../../guides/amxx-player-session-state/), the context carries a [user ID](#user-id-userid), not the player's old slot.

## Client slot (client index)

A numbered place a client occupies on the server. If Alice leaves slot 4, Bob can take slot 4. Use the slot to address whoever is there now, not to remember who started an earlier action. See [Client slots, connections, and account identity](../amxx-client-identity/).

## Cvar

A **ConVar** (short for **console variable**, often written **cvar** in AMX Mod X) is a named setting the engine keeps, such as a plugin's delay in seconds. Type its name in the server console to read it, or add a new value to change it. Use a config file if you want to apply the value again on future starts. A plugin can declare one with [`create_cvar`](../../reference/amxx/cvars/create_cvar/). Try the [setting lesson](../../tutorials/amxx-watch-a-setting/).

## Event

Something that happens during the game. A game message is one way the game reports it: for example, Counter-Strike sends `DeathMsg` when a player dies. [`register_event_ex`](../../reference/amxx/amxmodx/register_event_ex/) tells AMX Mod X which handler to call for a matching message.

## Forward

A callback with a name and arguments defined by AMX Mod X, a module, or another plugin. For example, AMX Mod X calls [`plugin_init`](../../reference/amxx/amxmodx/plugin_init/) when your plugin initializes. You implement the function; you don't call it yourself to make initialization happen.

## Handle

A value that identifies a live resource, not the resource itself. For example, [`menu_create`](../../reference/amxx/newmenus/menu_create/) returns a menu handle. After [`menu_destroy`](../../reference/amxx/newmenus/menu_destroy/), an old copy of that number doesn't keep the menu alive. See [Resource ownership and lifetime](../amxx-resource-ownership/).

## Handler

The function that handles a specific event, command, or result. In the [greeting lesson](../../tutorials/amxx-command-arguments/), the handler reads the name and replies. It is also a [callback](#callback) because AMX Mod X calls it when the player enters the command. “Handler” describes its job; “callback” describes how it gets called.

## Hook

A way to run your code at a point in work already happening in the game or engine. In the [death-message lesson](../../tutorials/amxx-count-death-messages/), the hook observes a message; it doesn't stop it. Some other hooks can affect what happens next. Check the API for what each one allows.

## Module

A native AMX Mod X extension that can add features for Pawn plugins, such as HTTP support. Having its [include file](#pawn-include) is enough to compile against its declarations, not enough to run the plugin on the server. See [GoldSrc server plugin layers](../goldsrc-server-plugin-layers/).

## Native

A function that Pawn code calls but AMX Mod X, a module, or another plugin provides. [`register_clcmd`](../../reference/amxx/amxmodx/register_clcmd/) is a native you call to add a command; [`plugin_init`](../../reference/amxx/amxmodx/plugin_init/) is a [forward](#forward) that AMX Mod X calls in your code.

## Pawn include

An `.inc` file the Pawn compiler reads through `#include`. It can provide function declarations, constants, and helper code. For example, [`<amxmodx>`](../../reference/amxx/amxmodx/) makes the core API declarations available to your plugin. See [Your first AMX Mod X plugin](../../tutorials/amxx-first-plugin/).

## Timer

A request to call a function after a delay or at an interval. [`set_task`](../../reference/amxx/amxmodx/set_task/) schedules the callback; it does not pause your current function or start a new thread.

## User ID (userid)

A number the engine assigns to a connection. [`get_user_userid`](../../reference/amxx/amxmodx/get_user_userid/) gets it; [`find_player_ex`](../../reference/amxx/amxmodx/find_player_ex/) with [`FindPlayer_MatchUserId`](../../reference/amxx/amxconst/FindPlayerFlags/#findplayer_matchuserid) resolves it back to a slot if that connection is still there. Reconnecting gives the player a new user ID. It is not a Steam ID or a permanent account identifier.
