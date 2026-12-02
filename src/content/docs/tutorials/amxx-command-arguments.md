---
title: Build a greeting command with one argument
description: Read input from a client console command and reply to the caller.
sidebar:
  order: 2
---

Build a greeting command, try it without an argument, then supply a name. Start with [Your first AMX Mod X plugin](../amxx-first-plugin/) and use the same test server and [AMX Mod X 1.10.0.5490](../../reference/amxx/1.10.0.5490/) compiler.

## Add the command

Save as `tutorial_greet.sma`. [`plugin_init`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/plugin_init/) calls [`register_plugin`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/register_plugin/) and [`register_clcmd`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/register_clcmd/). [`read_argc`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/read_argc/) includes the command itself, so a count of one means nothing followed it.

~~~pawn
#include <amxmodx>

public plugin_init()
{
    register_plugin("Greeting lesson", "1.0", "HLDS.run");
    register_clcmd("lesson_greet", "greet");
}

public greet(id)
{
    if (read_argc() < 2)
    {
        client_print(id, print_console, "Usage: lesson_greet <name>");
        return PLUGIN_HANDLED;
    }

    new name[32];
    read_argv(1, name, charsmax(name));
    client_print(id, print_console, "Hello, %s!", name);
    return PLUGIN_HANDLED;
}
~~~

[`read_argv`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/read_argv/) copies argument 1; argument 0 is the command. [`charsmax`](../../reference/amxx/1.10.0.5490/plugins/include/string_const.inc/charsmax/) reserves room for the string terminator. [`client_print`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/client_print/) with [`print_console`](../../reference/amxx/1.10.0.5490/plugins/include/amxconst.inc/enum-L277/#print_console) writes back to the caller. [`PLUGIN_HANDLED`](../../reference/amxx/1.10.0.5490/plugins/include/amxconst.inc/macros-return-codes-L162/#plugin_handled) consumes the command.

## Try three inputs

1. [Compile and load the plugin](../amxx-first-plugin/#load-and-check-the-plugin), join, and open **your own game console**, not the server console.
2. Enter `lesson_greet`. You should see **Usage: lesson_greet <name>**.
3. Enter `lesson_greet Gordon`. You should see **Hello, Gordon!**.
4. Enter `lesson_greet "Gordon Freeman"`. The quotes keep both words in one argument; you should see **Hello, Gordon Freeman!**.

You handled both missing and present input. Next, [listen to a game event](../amxx-count-death-messages/).
