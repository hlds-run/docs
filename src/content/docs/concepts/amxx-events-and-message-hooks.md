---
title: AMX Mod X events and message hooks
description: Choose between observing a GoldSrc user message and intercepting it before it reaches a client.
---

**An event tells you what happened. A message is what the server is about to send.** When a player dies, the death has already happened. With [`register_event_ex`](../../reference/amxx/amxmodx/register_event_ex/), AMX Mod X calls your function when it observes a matching notice, so you can react, for example by updating a counter. With [`register_message`](../../reference/amxx/messages/register_message/), you see the outgoing notice before it goes to the client. You can change or block that notice, but you can't undo the death.

For a real interoperability example, follow [a chat command from say to SayText](../amxx-chat-command-and-saytext/). It distinguishes command dispatch, per-recipient output, and events that observe but do not rewrite delivery.

## One broadcast or 32 personal messages?

- **One broadcast to all 32 players.** ReGameDLL sends the usual Counter-Strike death notice in a single [`MSG_ALL` broadcast](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/multiplay_gamerules.cpp#L5388-L5395). A [`register_message`](../../reference/amxx/messages/register_message/) hook runs once, and a matching event callback with [`RegisterEvent_Global`](../../reference/amxx/amxconst/RegisterEventFlags/#registerevent_global) runs once. The hook changes or blocks the broadcast as a whole; it doesn't get a separate copy for each recipient.
- **32 separate sends, one per player.** If the game sends 32 [`MSG_ONE` messages](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/plugins/include/message_const.inc#L23), the [`register_message`](../../reference/amxx/messages/register_message/) hook runs 32 times. The callback's `msg_entity` tells you who receives that copy, so you can change or block it just for that recipient. An event callback registered with [`RegisterEvent_Single`](../../reference/amxx/amxconst/RegisterEventFlags/#registerevent_single) can also run 32 times if all messages match. A broadcast-only event callback does not see those sends.

:::note[Advanced: what the once flag skips]
[`RegisterEvent_OnceForMultiple`](../../reference/amxx/amxconst/RegisterEventFlags/#registerevent_onceformultiple) can suppress repeated event callbacks. AMX Mod X [compares engine timestamps for that registration](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/CEvent.cpp#L260-L264); it doesn't identify which messages came from the same gameplay action. It doesn't change how often the message hook runs.
:::

~~~mermaid
flowchart TD
    accTitle: Event observers and message hooks solve different problems
    A["The game produces a DeathMsg"] --> B["Event observer: react to the notification"]
    A --> C["Message hook: intercept delivery"]
    C --> D["Send as-is, change, or suppress"]
~~~

## Three names, two jobs

| API | Arguments you pass when registering | What the callback receives |
| --- | --- | --- |
| [`register_event_ex`](../../reference/amxx/amxmodx/register_event_ex/) | Message name, callback name, [named flags](../../reference/amxx/amxconst/RegisterEventFlags/) such as [`RegisterEvent_Global`](../../reference/amxx/amxconst/RegisterEventFlags/#registerevent_global) or [`RegisterEvent_Single`](../../reference/amxx/amxconst/RegisterEventFlags/#registerevent_single), then optional field filters. | No player argument is needed for broadcasts. For a single-client event, declare the recipient's client index as the first argument. Read fields with [`read_data`](../../reference/amxx/amxmodx/read_data/). |
| [`register_message`](../../reference/amxx/messages/register_message/) | Numeric message ID from [`get_user_msgid`](../../reference/amxx/amxmodx/get_user_msgid/) and a callback name. No event flags or filter strings; put your conditions inside the callback. | `msg_id` identifies the message type, `msg_dest` is the [delivery mode](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/plugins/include/message_const.inc), and `msg_entity` is the recipient entity index when there is one. These are not message fields. The victim of a broadcast is in its payload, not in `msg_entity`. |

In older plugins, you may see `register_event` with strings such as `"a"` (broadcast) and `"b"` (single client). The named flags above express the same registration intent for new code.

Message fields are numbered from **1**. The [AlliedModders game-message reference](https://wiki.alliedmods.net/Half-life_1_game_events#DeathMsg) lists their order and wire types by mod. Flags select how a message was sent; they do not tell you which slots appear in the payload. Resolve message IDs by name rather than hardcoding numbers.

Event filters are strings of the form `"<position><operator><value>"`. For example, `"3=1"` matches headshots in Counter-Strike's `DeathMsg`, and `"2=#Game_Commencing"` matches field 2 of `TextMsg` exactly. For strings, `&` tests for a substring, not equality. Multiple filters on the *same* field are alternatives: a single match is enough for that field. See the [operator list and flag caveats](../../reference/amxx/amxmodx/register_event_ex/).

## Observe a headshot without changing the notice

Load this example by itself on a Counter-Strike 1.6 test server with AMX Mod X 1.10. The death notice still appears, and the server console gets a line for headshots only. The [DeathMsg lesson](../../tutorials/amxx-count-death-messages/) shows how to name field positions with an enum.

~~~pawn
#include <amxmodx>

public stock const PluginName[] = "Observe a headshot notice";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/concepts/amxx-events-and-message-hooks/";
public stock const PluginDescription[] = "Observe headshot notices without changing delivery.";

public plugin_init()
{
    register_event_ex("DeathMsg", "on_headshot", RegisterEvent_Global, "3=1");
}

public on_headshot()
{
    const VictimField = 2;
    server_print("[observe] victim slot %d", read_data(VictimField));
}
~~~

[`plugin_init`](../../reference/amxx/amxmodx/plugin_init/) registers the callback. [`read_data`](../../reference/amxx/amxmodx/read_data/) reads the victim, and [`server_print`](../../reference/amxx/amxmodx/server_print/) writes the result. The event callback's return value does not block the notice.

## Intercept a headshot notice before delivery

Now unload the first example and load this one. An ordinary kill still shows in the feed; a headshot still kills the player, but its notice is suppressed. Test without other plugins that edit death notices.

~~~pawn
#include <amxmodx>

public stock const PluginName[] = "Intercept a headshot notice";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/concepts/amxx-events-and-message-hooks/";
public stock const PluginDescription[] = "Intercept a headshot notice before delivery in a test.";

public plugin_init()
{
    new messageId = get_user_msgid("DeathMsg");
    if (messageId != 0)
    {
        register_message(messageId, "on_death_message");
    }
}

public on_death_message(msg_id, msg_dest, msg_entity)
{
    const HeadshotField = 3;
    const DeathMsgFieldCount = 4;
    if (get_msg_args() == DeathMsgFieldCount && get_msg_arg_int(HeadshotField) == 1)
    {
        return PLUGIN_HANDLED;
    }

    return PLUGIN_CONTINUE;
}
~~~

Use [`get_msg_args`](../../reference/amxx/messages/get_msg_args/) to check the payload length and [`get_msg_arg_int`](../../reference/amxx/messages/get_msg_arg_int/) to read an integer field inside this hook, not [`read_data`](../../reference/amxx/amxmodx/read_data/). [`PLUGIN_HANDLED`](../../reference/amxx/amxconst/macros-return-codes-L162/#plugin_handled) blocks delivery. [`PLUGIN_CONTINUE`](../../reference/amxx/amxconst/macros-return-codes-L162/#plugin_continue) lets delivery proceed, including edits made with a setter such as [`set_msg_arg_string`](../../reference/amxx/messages/set_msg_arg_string/).

:::caution[Don't send a message from inside a message hook]
The current message is still being processed. If you need to send a separate game message, schedule it to run after this callback returns.
:::

The number returned by [`register_message`](../../reference/amxx/messages/register_message/) is the hook ID, not the message ID. To detach it, pass **both** IDs to [`unregister_message`](../../reference/amxx/messages/unregister_message/).

## See the distinction in real plugins

- [AMX Mod X StatsX](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/plugins/cstrike/statsx.sma#L163-L172) uses the older event API to react to round and team messages. Its two field-2 filters on `TextMsg` let one handler observe either game start or a pending restart.
- [xPaw's Hide N Seek registrations](https://github.com/xPaw/AMXX-Plugins/blob/894878224e856f6b9b2729d835f7f8ca4c58eeb6/plugins/hns.sma#L70-L82) use both APIs in one plugin. Its [message handlers](https://github.com/xPaw/AMXX-Plugins/blob/894878224e856f6b9b2729d835f7f8ca4c58eeb6/plugins/hns.sma#L300-L321) rename win text and can suppress a buy zone icon. Those are changes to the outgoing UI, not just reactions.
- Two AlliedModders threads show the questions that come up in practice: [why a field filter on `TextMsg` matches](https://forums.alliedmods.net/archive/index.php/t-230055.html), and [why `read_data` is the wrong reader inside a message hook](https://forums.alliedmods.net/archive/index.php/t-91838.html). The threads use older syntax; use the linked API contracts for new code.

See the [glossary](../amxx-glossary/#event) for the terms *event*, *handler*, and *hook*.
