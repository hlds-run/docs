---
title: Build a greeting command with one argument
description: Read input from a client console command and reply to the caller.
sidebar:
  order: 2
---

Build a greeting command, try it without an argument, then supply a name. Start with [Your first AMX Mod X plugin](../amxx-first-plugin/) and use the same test server and [AMX Mod X 1.10.0.5490](../../reference/amxx/) compiler.

## Add the command

Save as `tutorial_greet.sma`. [`plugin_init`](../../reference/amxx/amxmodx/plugin_init/) uses [`register_plugin`](../../reference/amxx/amxmodx/register_plugin/) to set the plugin metadata and [`register_clcmd`](../../reference/amxx/amxmodx/register_clcmd/) to add the command. The three `#define` lines are the traditional way to keep the name, version, and author together at the top of the file. The Pawn preprocessor substitutes the string literals when compiling; the macros don’t register anything on their own. [`read_argc`](../../reference/amxx/amxmodx/read_argc/) includes the command itself, so a count of one means nothing followed it.

~~~pawn playground title="tutorial_greet.sma" note="9-10: Register the plugin metadata and connect lesson_greet to its handler." note="15-18: The command itself counts as argument 0. With no name, print usage and stop." note="21-24: Read argument 1 into the name buffer and reply in the caller’s console."
#include <amxmodx>

#define PLUGIN_NAME "Greeting lesson"
#define PLUGIN_VERSION "1.0"
#define PLUGIN_AUTHOR "HLDS.run"

public plugin_init()
{
    register_plugin(PLUGIN_NAME, PLUGIN_VERSION, PLUGIN_AUTHOR);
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

[`read_argv`](../../reference/amxx/amxmodx/read_argv/) copies argument 1; argument 0 is the command. [`charsmax`](../../reference/amxx/string_const/charsmax/) reserves room for the string terminator. [`client_print`](../../reference/amxx/amxmodx/client_print/) with [`print_console`](../../reference/amxx/amxconst/enum-L277/#print_console) writes back to the caller. [`PLUGIN_HANDLED`](../../reference/amxx/amxconst/macros-return-codes-L162/#plugin_handled) consumes the command.

## Verify the plugin metadata

[Compile and load the plugin](../amxx-first-plugin/#load-and-check-the-plugin). In the **server console**, run `amxx plugins` and find the row for this plugin. The example below shows only the relevant columns:

~~~text
> amxx plugins
       id  name                  version  author    status
[8]  7   Greeting lesson         1.0      HLDS.run  running
~~~

Use the value in the `id` column, not the row number in brackets, with `amxx plugin <id>`. Replace `7` with the ID on your server:

~~~text
> amxx plugin 7
   Name: Greeting lesson
   Version: 1.0
   Author: HLDS.run
   Filename: tutorial_greet.amxx
   Status: running
~~~

## Try three inputs

1. Join the test server and open **your own game console**, not the server console.
2. Enter `lesson_greet`. You should see **Usage: lesson_greet <name>**.
3. Enter `lesson_greet Gordon`. You should see **Hello, Gordon!**.
4. Enter `lesson_greet "Gordon Freeman"`. The quotes keep both words in one argument; you should see **Hello, Gordon Freeman!**.

You handled both missing and present input. In the [next lesson](../amxx-count-death-messages/), you’ll listen to a game event and switch to metadata that AMX Mod X 1.10 reads automatically.
