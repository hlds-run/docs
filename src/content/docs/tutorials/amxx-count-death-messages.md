---
title: Count a game event on a test server
description: Hook a Counter-Strike game message, read one field, and watch a counter grow.
sidebar:
  order: 4
---

Listen to a game message and print what your plugin received. Complete [Your first AMX Mod X plugin](../amxx-first-plugin/), then use a **Counter-Strike 1.6 test server** with [AMX Mod X 1.10.0.5490](../../reference/amxx/) and two test players. No game-specific AMX Mod X module is needed.

## Listen for a death message

Save as `tutorial_death_counter.sma`. In the [previous lesson](../amxx-command-arguments/), the Pawn preprocessor substituted the `#define` values, and the plugin passed them to [`register_plugin`](../../reference/amxx/amxmodx/register_plugin/) when it initialized. AMX Mod X 1.10 added support for reading plugin metadata from public variables at load time. Declare three `public stock const` strings at file scope using the exact names `PluginName`, `PluginVersion`, and `PluginAuthor`. AMX Mod X reads them when it loads the plugin, so there’s no registration call for the metadata.

[`plugin_init`](../../reference/amxx/amxmodx/plugin_init/) is still where [`register_event_ex`](../../reference/amxx/amxmodx/register_event_ex/) subscribes to the [`DeathMsg` event](../../concepts/amxx-glossary/#event). The named flag [`RegisterEvent_Global`](../../reference/amxx/amxconst/RegisterEventFlags/#registerevent_global) listens for messages broadcast to all clients.

The [AlliedModders game-message reference](https://wiki.alliedmods.net/Half-life_1_game_events#DeathMsg) lists the fields in the order the game sends them. Use the **Counter-Strike** entry: killer, victim, headshot flag, then weapon name. Other mods may send a different layout for a message with the same name.

:::note[Advanced: see how the loader and game implement this]
- [AMX Mod X PR #714](https://github.com/alliedmodders/amxmodx/pull/714) shows the public metadata declarations, why they were added, and the discussion behind the change.
- The [ReGameDLL code that writes DeathMsg](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/multiplay_gamerules.cpp#L5390-L5395) writes the killer first and the victim second. Each write adds one field to the outgoing message. The wiki table is all you need for the lesson.
:::

The Pawn `enum` gives those field positions names. Set the first one to `1` because message fields start at 1; Pawn assigns `2`, `3`, and `4` to the next three. `DeathMsg_Victim` is still field 2, but the code now says what it reads.

~~~pawn playground title="tutorial_death_counter.sma"
#include <amxmodx>

public stock const PluginName[] = "Event counter lesson";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run";

enum
{
    DeathMsg_Killer = 1,
    DeathMsg_Victim,
    DeathMsg_Headshot,
    DeathMsg_Weapon
};

new g_messages;

public plugin_init()
{
    register_event_ex("DeathMsg", "on_death_message", RegisterEvent_Global);
}

public on_death_message()
{
    new victim = read_data(DeathMsg_Victim);
    g_messages++;
    server_print("[lesson] message %d; victim slot %d", g_messages, victim);
}
~~~

[`read_data`](../../reference/amxx/amxmodx/read_data/) reads the field inside the [callback](../../concepts/amxx-glossary/#callback), and [`server_print`](../../reference/amxx/amxmodx/server_print/) writes the counter to the server console.

See the [versioned DeathMsg payload](../../reference/game-messages/#deathmsg) for the full field order and the optional ReGameDLL extension.

## Verify the plugin metadata

[Compile and load the plugin](../amxx-first-plugin/#load-and-check-the-plugin). In the **server console**, run `amxx plugins` and find the row for this plugin. The example below shows only the relevant columns:

~~~text
> amxx plugins
       id  name                  version  author    status
[9]  8   Event counter lesson    1.0      HLDS.run  running
~~~

Use the value in the `id` column, not the row number in brackets, with `amxx plugin <id>`. Replace `8` with the ID on your server:

~~~text
> amxx plugin 8
   Name: Event counter lesson
   Version: 1.0
   Author: HLDS.run
   Filename: tutorial_death_counter.amxx
   Status: running
~~~

The commands display the same fields as in the previous lesson, even though this plugin does not call [`register_plugin`](../../reference/amxx/amxmodx/register_plugin/).

[Search for register_event_ex](../../search/?q=register_event_ex&scope=sdk%2Famxx) and open the [native's reference](../../reference/amxx/amxmodx/register_event_ex/). Find the named broadcast flag used here and see how a fourth argument would filter the event by a message field. This is how you find the options when the example uses only one of them.

## Watch the counter change

1. Start a fresh test map and watch the server console. There should be no `[lesson]` line before the first matching message.
2. Let the two players play until the first in-game death. The console should show **message 1** and the victim's slot.
3. Let another in-game death happen. The next line should show **message 2**.
4. Change map and trigger one more death. Expect **message 1**: the counter lives only in the current plugin instance.

You saw the difference between subscribing and handling each message. From here on, the AMX Mod X tutorials use public metadata instead of the older macro-and-registration pattern. In the [next lesson](../amxx-watch-a-setting/#check-the-full-metadata), you’ll see the complete form, including `PluginURL` and `PluginDescription`. To see when to observe a message and when to intercept it, read [AMX Mod X events and message hooks](../../concepts/amxx-events-and-message-hooks/).
