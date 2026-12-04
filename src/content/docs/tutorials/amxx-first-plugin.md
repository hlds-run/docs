---
title: Your first AMX Mod X plugin
discussion: docs/guides/amxx-first-plugin
sidebar:
  order: 1
description: Compile a Pawn plugin and test a chat command on a GoldSrc server.
---

If you have not saved a Pawn source file before, [prepare your editor and verify the .sma extension](../amxx-before-your-first-plugin/). VS Code is optional.

Use a test server with [Metamod and AMX Mod X installed](https://wiki.alliedmods.net/Installing_AMX_Mod_X_Manually). This example uses the compiler and includes from the [AMX Mod X 1.10.0.5490 base package](https://github.com/alliedmodders/amxmodx/releases/tag/1.10.0.5490). Use the base package for your platform.

## What compilation does

You write Pawn code in a text file ending in `.sma`. The **compiler** reads that file and the files it brings in with `#include`, checks the code, and translates it into instructions AMX Mod X can run. This translation is **compilation**. For this plugin the path is:

~~~text
announce_ready.sma → amxxpc → announce_ready.amxx
~~~

Keep the `.sma` to edit later. Install the `.amxx` on the server. Changing the extension of a text file is not compilation.

## Write and compile the plugin

Save this as `announce_ready.sma` in the package's `addons/amxmodx/scripting` directory.

```pawn title="announce_ready.sma"
#include <amxmodx>

public plugin_init()
{
    register_plugin("Ready announcement", "1.0", "HLDS.run");
    register_clcmd("say /ready", "announce_ready");
}

public announce_ready(id)
{
    client_print(id, print_chat, "You are ready.");
    return PLUGIN_HANDLED;
}
```

AMX Mod X calls [`plugin_init`](../../reference/amxx/amxmodx/plugin_init/) after server activation. The plugin calls [`register_plugin`](../../reference/amxx/amxmodx/register_plugin/) and registers a chat command with [`register_clcmd`](../../reference/amxx/amxmodx/register_clcmd/). Its handler passes the caller's client index to [`client_print`](../../reference/amxx/amxmodx/client_print/), which sends the reply to that player using [`print_chat`](../../reference/amxx/amxconst/enum-L277/#print_chat). [`PLUGIN_HANDLED`](../../reference/amxx/amxconst/macros-return-codes-L162/#plugin_handled) consumes the command.

Run the compiler from the scripting directory so it can find the packaged includes.

```sh
./amxxpc announce_ready.sma
```

On Windows, use `amxxpc.exe announce_ready.sma` from the same directory. The [upstream compilation guide](https://wiki.alliedmods.net/Compiling_Plugins_%28AMX_Mod_X%29) covers batch compilation as well.

### Check the compiler result

A successful run ends with **Done.** and produces `announce_ready.amxx`.

![AMX Mod X Compiler 1.10.0.5490 output for announce_ready.sma ending with Done.](../../../assets/announce-ready-amxxpc.webp)

*The output from compiling this exact example with AMX Mod X 1.10.0.5490 on Linux, shown in a log viewer. Look for `Done.` in the output and `announce_ready.amxx` in the scripting directory.*

If you see an error instead, start with the first line that reports one. For example, a typo such as `client_prnt` instead of [`client_print`](../../reference/amxx/amxmodx/client_print/) produces a message like:

~~~text
announce_ready.sma(11) : error 017: undefined symbol "client_prnt"
~~~

The file name and number in parentheses point to the line to inspect. Here the compiler cannot find a function with that spelling. Fix it, save the source, and run the compiler again. A missing include or an unmatched bracket can also stop a build. Warnings are different: the compiler may still produce an output, but read them before installing it. Don't use an older `.amxx` left in the folder as proof this build worked.

For an example split across two source files, and what the VM actually loads, see [What AMX Mod X compilation produces](../../concepts/amxx-compilation-pipeline/).

~~~mermaid
flowchart TD
    accTitle: From the compiled plugin to a game check
    A["Copy .amxx into plugins"] --> B["List it in plugins.ini"]
    B --> C["Change the map or restart"]
    C --> D["Check amxx plugins"]
    D --> E["Join the server and type /ready"]
~~~

## Load and check the plugin

1. Copy `announce_ready.amxx` into the server mod's `addons/amxmodx/plugins` directory.
2. Add `announce_ready.amxx` on its own line in `addons/amxmodx/configs/plugins.ini`.
3. Restart the test server or change map. Run `amxx plugins` in the server console and look for **Ready announcement**.
4. Join the server and type `/ready` in chat. Your client should see **You are ready.**

Use the [1.10.0.5490 API reference](../../reference/amxx/) to look up other declarations and their original include lines.

Next, [run this plugin on just one map](../amxx-first-map-plugin/) or [build a greeting command with one argument](../amxx-command-arguments/).
