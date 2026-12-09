---
title: Build a greeting command with one argument
description: Read input from a client console command and reply to the caller.
sidebar:
  order: 2
---

Build a greeting command, try it without an argument, then supply a name. Start with [Your first AMX Mod X plugin](../amxx-first-plugin/) and use the same test server and [AMX Mod X 1.10.0.5490](../../reference/amxx/) compiler.

## Add the command

Save as `tutorial_greet.sma`. Use the same [public metadata as the first plugin](../amxx-first-plugin/#write-and-compile-the-plugin). [`plugin_init`](../../reference/amxx/amxmodx/plugin_init/) calls [`register_clcmd`](../../reference/amxx/amxmodx/register_clcmd/) to add the command. [`read_argc`](../../reference/amxx/amxmodx/read_argc/) includes the command itself, so a count of one means nothing followed it.

~~~pawn playground title="tutorial_greet.sma" note="3-7: AMX Mod X reads these public strings when it loads the plugin." note="11: Connect lesson_greet to its handler." note="16-19: The command itself counts as argument 0. With no name, print usage and stop." note="22-25: Read argument 1 into the name buffer and reply in the caller’s console."
#include <amxmodx>

public stock const PluginName[] = "Greeting lesson";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/tutorials/amxx-command-arguments/";
public stock const PluginDescription[] = "Greets a name supplied in the client console.";

public plugin_init()
{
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
   URL: https://hlds-run.github.io/docs/tutorials/amxx-command-arguments/
   Description: Greets a name supplied in the client console.
   Filename: tutorial_greet.amxx
   Status: running
~~~

## Try three inputs

1. Join the test server and open **your own game console**, not the server console.
2. Enter `lesson_greet`. You should see **Usage: lesson_greet <name>**.
3. Enter `lesson_greet Gordon`. You should see **Hello, Gordon!**.
4. Enter `lesson_greet "Gordon Freeman"`. The quotes keep both words in one argument; you should see **Hello, Gordon Freeman!**.

You handled both missing and present input. In the [next lesson](../amxx-count-death-messages/), you’ll listen to a game event and keep the same metadata declarations.
