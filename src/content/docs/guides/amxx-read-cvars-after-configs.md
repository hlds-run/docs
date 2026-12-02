---
title: Read AMX Mod X cvars after configuration loads
description: Initialize a plugin from the configured cvar value instead of reading it too early.
---

If a plugin sees a default or a value from the previous map even though a config sets it, check where the plugin reads it. [`plugin_cfg`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/plugin_cfg/) means the plugins have initialized, not that all config commands have run.

Use this recipe to initialize something **once per map** from the configured value. It targets [AMX Mod X 1.10.0.5490](../../reference/amxx/1.10.0.5490/) and uses only [the amxmodx include](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/). See [Your first AMX Mod X plugin](../../tutorials/amxx-first-plugin/) to set up a test server.

## Create the cvar first, then read it

Save as `docs_config_value.sma`. In [`plugin_init`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/plugin_init/), [`register_plugin`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/register_plugin/) supplies the metadata, [`create_cvar`](../../reference/amxx/1.10.0.5490/plugins/include/cvars.inc/create_cvar/) creates the setting, and [`AutoExecConfig`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/AutoExecConfig/) schedules its config file. In [`OnConfigsExecuted`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/OnConfigsExecuted/), [`get_pcvar_num`](../../reference/amxx/1.10.0.5490/plugins/include/cvars.inc/get_pcvar_num/) reads the current value and [`server_print`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/server_print/) shows it.

~~~pawn
#include <amxmodx>

new g_startDelayCvar;

public plugin_init()
{
    register_plugin("Config value example", "1.0", "HLDS.run");
    g_startDelayCvar = create_cvar("docs_start_delay", "10",
        .description = "Example delay in seconds");
    AutoExecConfig(true, "docs_config_value");
}

public OnConfigsExecuted()
{
    new startDelay = get_pcvar_num(g_startDelayCvar);
    server_print("[config example] configured delay: %d seconds", startDelay);
}
~~~

Edit `addons/amxmodx/configs/plugins/docs_config_value.cfg` and set `docs_start_delay "35"`. The first run can generate the file if missing; an existing file is not regenerated.

[`OnConfigsExecuted`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/OnConfigsExecuted/) runs once per map after startup configs. [`OnAutoConfigsBuffered`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/OnAutoConfigsBuffered/) runs when commands are queued, so it is too early. If the value is wrong, check the file path and server console: the later forward can still run when a config fails. For the live value in a later command, use [`get_pcvar_num`](../../reference/amxx/1.10.0.5490/plugins/include/cvars.inc/get_pcvar_num/) again. A startup snapshot does not update itself.

## Check on a test server

[Compile and load the example](../../tutorials/amxx-first-plugin/#load-and-check-the-plugin). On a fresh server with no config, expect **10 seconds** in the console. Set the config to `35` and change map: expect **35 seconds** once. Enter `docs_start_delay 50` without changing map: the live value changes, but there is no new startup message. Removing a config line on a running server does not reliably restore the original default.

This recipe addresses the failure reported in [Startup cvars on AlliedModders](https://forums.alliedmods.net/showthread.php?t=7172) and the execution-order confusion in [a plugin-config question](https://forums.alliedmods.net/showthread.php?t=332973).
