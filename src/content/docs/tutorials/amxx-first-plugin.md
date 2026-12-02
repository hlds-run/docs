---
title: Your first AMX Mod X plugin
discussion: docs/guides/amxx-first-plugin
sidebar:
  order: 1
description: Compile a Pawn plugin and test a chat command on a GoldSrc server.
---

Use a test server with [Metamod and AMX Mod X installed](https://wiki.alliedmods.net/Installing_AMX_Mod_X_Manually). This example uses the compiler and includes from the [AMX Mod X 1.10.0.5490 base package](https://github.com/alliedmodders/amxmodx/releases/tag/1.10.0.5490). Use the base package for your platform.

## Write and compile the plugin

Save this as `announce_ready.sma` in the package's `addons/amxmodx/scripting` directory.

```pawn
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

AMX Mod X calls [`plugin_init`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/plugin_init/) after server activation. The plugin calls [`register_plugin`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/register_plugin/) and registers a chat command with [`register_clcmd`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/register_clcmd/). Its handler passes the caller's client index to [`client_print`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/client_print/), which sends the reply to that player using [`print_chat`](../../reference/amxx/1.10.0.5490/plugins/include/amxconst.inc/enum-L277/#print_chat). [`PLUGIN_HANDLED`](../../reference/amxx/1.10.0.5490/plugins/include/amxconst.inc/macros-return-codes-L162/#plugin_handled) consumes the command.

Run the compiler from the scripting directory so it can find the packaged includes.

```sh
./amxxpc announce_ready.sma
```

On Windows, use `amxxpc.exe announce_ready.sma` from the same directory. The [upstream compilation guide](https://wiki.alliedmods.net/Compiling_Plugins_%28AMX_Mod_X%29) covers batch compilation as well.

## Load and check the plugin

1. Copy `announce_ready.amxx` into the server mod's `addons/amxmodx/plugins` directory.
2. Add `announce_ready.amxx` on its own line in `addons/amxmodx/configs/plugins.ini`.
3. Restart the test server or change map. Run `amxx plugins` in the server console and look for **Ready announcement**.
4. Join the server and type `/ready` in chat. Your client should see **You are ready.**

Use the [1.10.0.5490 API reference](../../reference/amxx/1.10.0.5490/) to look up other declarations and their original include lines.

Next, [build a greeting command with one argument](../amxx-command-arguments/).
