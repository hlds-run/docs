---
title: Count a game event on a test server
description: Hook a Counter-Strike game message, read one field, and watch a counter grow.
sidebar:
  order: 3
---

Listen to a game message and print what your plugin received. Complete [Your first AMX Mod X plugin](../amxx-first-plugin/), then use a **Counter-Strike 1.6 test server** with [AMX Mod X 1.10.0.5490](../../reference/amxx/1.10.0.5490/) and two test players. No game-specific AMX Mod X module is needed.

## Listen for a death message

Save as `tutorial_death_counter.sma`. In [`plugin_init`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/plugin_init/), [`register_plugin`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/register_plugin/) names the plugin and [`register_event`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/register_event/) subscribes to the global message. [DeathMsg sends the victim index in field 2](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/multiplay_gamerules.cpp#L5390-L5395). Flag `a` selects global messages.

~~~pawn
#include <amxmodx>

new g_messages;

public plugin_init()
{
    register_plugin("Event counter lesson", "1.0", "HLDS.run");
    register_event("DeathMsg", "on_death_message", "a");
}

public on_death_message()
{
    new victim = read_data(2);
    g_messages++;
    server_print("[lesson] message %d; victim slot %d", g_messages, victim);
}
~~~

[`read_data`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/read_data/) reads the field inside the callback, and [`server_print`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/server_print/) writes the counter to the server console.

## Watch the counter change

1. [Compile and load the plugin](../amxx-first-plugin/#load-and-check-the-plugin). Start a fresh test map and watch the server console. There should be no `[lesson]` line before the first matching message.
2. Let the two players play until the first in-game death. The console should show **message 1** and the victim's slot.
3. Let another in-game death happen. The next line should show **message 2**.
4. Change map and trigger one more death. Expect **message 1**: the counter lives only in the current plugin instance.

You saw the difference between subscribing and handling each message. Next, [watch a setting change](../amxx-watch-a-setting/).
