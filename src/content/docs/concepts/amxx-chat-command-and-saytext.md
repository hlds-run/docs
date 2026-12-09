---
title: How AMX Mod X chat plugins share the chat pipeline
description: Separate say commands, moderation, recipient selection, and SayText styling. Diagnose why a prefix or slash command disappears.
---

**A player typing a line and a client displaying that line are two different operations.** A chat command such as `say_team` goes **into** the server. A `SayText` message goes **out** to an individual client, after the game or a plugin decides who should see it. Use the command to decide whether someone can speak or run a slash command. Work on the outgoing message when you only need to change what an eligible recipient sees.

## Start here: choose the part you actually need

| I want to… | Use this layer | Don't assume… |
| --- | --- | --- |
| Handle `/help`, enforce a gag, or limit chat attempts | [`register_clcmd`](../../reference/amxx/amxmodx/register_clcmd/) for `say` or `say_team` | That chat handling will reach the game if a command handler consumes the input. |
| Add a prefix or change the color without changing the audience | [`register_message`](../../reference/amxx/messages/register_message/) for a recognized outgoing player-chat `SayText`. Edit the current copy and continue. | That every `SayText` is player chat, or that styling one recipient's copy should produce a broadcast. |
| Observe a matching outbound notice without changing it | [`register_event_ex`](../../reference/amxx/amxmodx/register_event_ex/) with `RegisterEvent_Single` for one-client sends | That one callback means one chat line was typed, or that the client displayed the message. |
| Send a deliberate notice of your own | [`client_print_color`](../../reference/amxx/amxmodx/client_print_color/) with the intended destination | That the notice is a new player command or must enter an existing chat manager. |

~~~mermaid
flowchart TD
    Input["Player enters say or say_team"] --> Command["AMX Mod X command callbacks"]
    Command -->|"Allow stock handling"| Game["Game chooses a chat template and eligible recipients"]
    Command -->|"Consume command"| NoStock["No stock chat for that command"]
    Game --> Packet["One SayText copy per eligible client"]
    Packet --> Hook["Outgoing hook can edit or drop this copy"]
    Packet --> Observe["Event observer can inspect the message attempt"]
    Hook -->|"Continue"| Client["Recipient client renders the chat"]
    Hook -->|"Block"| Dropped["No delivery for this copy"]
    Native["Plugin sends its own notice"] --> Client
~~~

For a cosmetic plugin, keep the game's audience unless you are intentionally building a new chat policy. A team message sent to everyone is a privacy bug, not just a formatting bug. For the general distinction between events and message hooks, see [AMX Mod X events and message hooks](../amxx-events-and-message-hooks/).

## Under the hood: which command handler runs?

In **AMX Mod X 1.10.0.5490**, the [incoming command dispatcher](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/meta_api.cpp#L1136-L1156) calls the general `client_command` forward first. If that forward returns a positive result, this path stops before registered command callbacks. The `client_command` forward is [registered with `ET_STOP`](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/meta_api.cpp#L520-L529); don't assume its contract equals the command registration loop below.

For matching registered client-command callbacks, dispatch records a request to stop the game path separately from a request to stop the callback loop. This is the difference:

| Return from a registered command callback | Later matching Pawn command handlers | Original Game DLL command |
| --- | --- | --- |
| `PLUGIN_CONTINUE` | Still eligible | Still eligible if no earlier or later handler blocks it. |
| `PLUGIN_HANDLED_MAIN` | Still eligible | Suppressed, even if a later callback returns `PLUGIN_CONTINUE`. |
| `PLUGIN_HANDLED` | Not reached by this dispatcher | Suppressed. |

The dispatch lists [append entries](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/CCmd.cpp#L123-L175), so consider **actual registration order**, not only the order of filenames in `plugins.ini`. A plugin that registers later in a timer can change the order. Reordering two plugins may expose the conflict on a test server, but it does not make two independent chat replacements agree on routing. A downstream handler that never ran is not the same as a handler that ran and saw an unexpected field. An earlier callback that already ran is not undone by a later return value.

## Under the hood: which message and which recipient?

On the pinned ReGameDLL_CS build, [the Game DLL dispatches `say` and `say_team` to `Host_Say`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/client.cpp#L2645-L2665). The game selects formats such as `#Cstrike_Chat_All`, `#Cstrike_Chat_T_Dead`, and team-location formats. It considers team relationship, alive/dead state, and receiver ignore rules before [sending separate `MSG_ONE` copies and a sender echo](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/client.cpp#L1016-L1093). Respect those decisions unless your plugin explicitly owns a different policy.

| Field in this game-generated player-chat message | Meaning |
| --- | --- |
| 1: byte | Sender index. This is **not** the message callback's recipient argument. |
| 2: string | Format token or a format string. A token here is not the player's text. |
| 3: string | Name placeholder slot, commonly sent empty by the game. |
| 4: string | Player's chat text. |
| 5: string, optional | Place name in a location format. |

The [team-location fallback templates](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/client.cpp#L880-L910) show `%s1` for name, `%s2` for text and `%s3` for place. These are client-side substitutions, not Pawn's server-side format arguments. Don't use a localization token as a rendered nickname or a layout string as user input. An AMXX-colored notice uses a different message shape; other game notices can also share the same message ID. Look up the ID with [`get_user_msgid`](../../reference/amxx/amxmodx/get_user_msgid/) and verify destination, payload shape, and a narrow allowlist of formats before changing it.

A **prefix** is text supplied by your plugin. A **color** is a control byte interpreted by the client: `^1` restores default, `^3` uses team color from the sender, and `^4` uses green. In the [stock CS 1.6 color native](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/plugins/include/amxmodx.inc#L415-L431), a `print_team_*` value can supply a synthetic color sender. The recipient remains a separate argument. Match supported layouts, keep the sender meaningful, reset color after the prefix, and leave room for every message field and terminator. Don't truncate through a UTF-8 character or use player text as a format string. When you need one trusted substitution, use a fixed server-side format such as `"%s"` and pass the text as data.

### A message hook and an observer are not an acknowledgment

For a captured `SayText` copy, AMX Mod X [calls registered message hooks before sending it](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/messages.cpp#L328-L370). Return `PLUGIN_CONTINUE` to keep the current fields, including any [edits](../../reference/amxx/messages/set_msg_arg_string/), or `PLUGIN_HANDLED` to suppress the copy. The [message-hook dispatcher](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/messages.h#L115-L142) runs the registered callbacks and collects their maximum return value; it does not use the incoming command loop or its `PLUGIN_HANDLED_MAIN` contract. Two stylers can act on the same captured copy. Don't send another game message from inside the hook.

The [event callbacks](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/CEvent.cpp#L448-L477) read the parser's view of the message, and their returns are not used to control delivery. The [AMXX post hooks](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/meta_api.cpp#L1435-L1456) can still run for intercepted engine calls: the [pinned Metamod wrapper](https://github.com/alliedmodders/metamod-hl1/blob/18a10db686702e8ae9e0fcb5b5febf8881dc9c2d/metamod/engine_api.cpp#L49-L55) runs post callbacks even when a pre hook [stops the engine call](https://github.com/alliedmodders/metamod-hl1/blob/18a10db686702e8ae9e0fcb5b5febf8881dc9c2d/metamod/metamod.h#L267-L279). An event can observe a message attempt even when a message hook blocks the send. It is not proof of final rendered text or of receipt.

### Why blocking SayText may leave native notices visible

In the pinned AMXX build, [`client_print_color`](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/amxmodx.cpp#L438-L468) uses [`UTIL_ClientSayText`](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/util.cpp#L294-L311) to emit a separate `MSG_ONE` message. On the inspected **Metamod 1.21.1-am** stack, the [plugin engine table](https://github.com/alliedmodders/metamod-hl1/blob/18a10db686702e8ae9e0fcb5b5febf8881dc9c2d/metamod/metamod.cpp#L189-L200) passes message functions through directly, unlike [the wrapped table supplied to the game](https://github.com/alliedmodders/metamod-hl1/blob/18a10db686702e8ae9e0fcb5b5febf8881dc9c2d/metamod/metamod.cpp#L355-L364). AMXX deliberately uses the wrapped hook table for [`emessage_begin`](../../reference/amxx/messages/emessage_begin/) and the matching [`ewrite_*` functions](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/messages.cpp#L766-L806).

Consequently, a Pawn `SayText` hook or `set_msg_block` is not a universal chat blocker: it can see game output and hook-aware sends on that stack, while the standard colored notice can bypass that AMXX hook path. This is about **where the producer sends the packet**, not about the data having a different message name. Verify the behavior when switching Metamod forks, engine builds, or sending libraries.

## What older chat managers demonstrate

- **neygomon's Lite Translit 2.8:** the [archived release listing](https://goldsrc.ru/resources/92/) credits neygomon and describes tags, colors and commands. The [preserved 2.8 source in a community thread](https://c-s.net.ua/forum/topic57561s60.html) is an attributed copy with discussion edits, not a verified match for every distributed binary. It hooks `say` and `say_team`, builds its own recipient list and replacement chat, and returns `PLUGIN_HANDLED` on some paths, including ordinary replacement. The empty/slash branch shown there returns `PLUGIN_HANDLED_MAIN`. That's a concrete mechanism for some later commands not firing, but not a diagnosis of a particular tag or color problem without the installed revision and settings.
- **OciXCrom's Chat Manager:** the author's [pinned registrations](https://github.com/OciXCrom/ChatManager/blob/fb604fddb4feea7ddfd4b4cc3740d1270f6da218/scripting/crx_chatmanager.sma#L238-L255) support either command or message mode. Its [message-mode adapter](https://github.com/OciXCrom/ChatManager/blob/fb604fddb4feea7ddfd4b4cc3740d1270f6da218/scripting/crx_chatmanager.sma#L806-L829) checks the format prefix and reads field 4 before calling its formatter. The formatter can [choose recipients and send replacements](https://github.com/OciXCrom/ChatManager/blob/fb604fddb4feea7ddfd4b4cc3740d1270f6da218/scripting/crx_chatmanager.sma#L872-L930), so selecting message mode is not the same as a styling-only in-place edit.
- **Mistrick's Chat Manager** is a [different release](https://goldsrc.ru/threads/125/) with its own extension points and configuration. Identify the plugin by filename, version and source, not a generic name in the output of `amxx plugins`.

For plugins that must cooperate, give one component ownership of accepting, routing and sending chat. Other plugins can contribute moderation rules, badges or name decoration through that manager's API, or through ordinary functions in the same plugin. If using separate stock hooks, make the moderator's veto explicit at command input and scope the styler to known outbound messages. Don't make a resender and a suppressor compete for the same line.

## Test only a synthetic chat marker

On a private server with the pinned AMXX and Metamod builds, load this probe without other chat plugins first. It writes no player message, name or ID to the server log. The command callbacks test one exact fixture word. The separate transport command sends two known notices to the caller, one through each sending path.

~~~pawn playground title="chat_pipeline_probe.sma"
#include <amxmodx>

new g_probeMode;
new g_sayText;
new const g_marker[] = "hlds-chat-probe";
new const g_wrappedText[] = "[hlds-chat] wrapped";

public stock const PluginName[] = "Chat pipeline probe";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/concepts/amxx-chat-command-and-saytext/";
public stock const PluginDescription[] = "Inspect chat command and SayText delivery on a private server.";

public plugin_init()
{

    g_sayText = get_user_msgid("SayText");
    if (g_sayText == 0)
    {
        set_fail_state("SayText was not registered by the game");
        return;
    }

    g_probeMode = create_cvar("hlds_chat_probe_mode", "0");
    register_clcmd("say", "trace_first");
    register_clcmd("say_team", "trace_first");
    register_clcmd("say", "trace_second");
    register_clcmd("say_team", "trace_second");
    register_clcmd("hlds_chat_transport_probe", "send_probe");

    register_message(g_sayText, "trace_wrapped_message");
    register_event_ex("SayText", "observe_probe",
        RegisterEvent_Single, "2=%s", "3=[hlds-chat] wrapped");
}

stock bool:is_probe_command()
{
    new argument[48];
    return read_argc() == 2
        && read_argv(1, argument, charsmax(argument)) > 0
        && equal(argument, g_marker);
}

public trace_first()
{
    if (!is_probe_command())
    {
        return PLUGIN_CONTINUE;
    }

    server_print("[hlds-chat] first command callback");
    switch (get_pcvar_num(g_probeMode))
    {
        case 1: return PLUGIN_HANDLED;
        case 2: return PLUGIN_HANDLED_MAIN;
    }

    return PLUGIN_CONTINUE;
}

public trace_second()
{
    if (is_probe_command())
    {
        server_print("[hlds-chat] second command callback");
    }

    return PLUGIN_CONTINUE;
}

public send_probe(id)
{
    if (!is_user_connected(id) || is_user_bot(id))
    {
        return PLUGIN_HANDLED;
    }

    emessage_begin(MSG_ONE, g_sayText, .player = id);
    ewrite_byte(id);
    ewrite_string("%s");
    ewrite_string(g_wrappedText);
    emessage_end();

    client_print_color(id, print_team_default, "^4[hlds-chat] native");

    return PLUGIN_HANDLED;
}

public trace_wrapped_message(messageId, destination, recipient)
{
    if (messageId != g_sayText || destination != MSG_ONE
        || recipient < 1 || get_msg_args() != 3)
    {
        return PLUGIN_CONTINUE;
    }

    new format[16], text[32];
    get_msg_arg_string(2, format, charsmax(format));
    get_msg_arg_string(3, text, charsmax(text));

    if (!equal(format, "%s") || !equal(text, g_wrappedText))
    {
        return PLUGIN_CONTINUE;
    }

    server_print("[hlds-chat] wrapped message hook");
    return get_pcvar_num(g_probeMode) == 1 ? PLUGIN_HANDLED : PLUGIN_CONTINUE;
}

public observe_probe()
{
    server_print("[hlds-chat] wrapped message event");
}
~~~

| Try on a private server | What to check |
| --- | --- |
| With `hlds_chat_probe_mode 0`, enter `say "hlds-chat-probe"` in the client console. | Both callback markers appear in order. With ordinary game chat enabled, the fixture displays normally. |
| Repeat separately with modes `1` and `2`. | Mode 1 logs only the first callback, and mode 2 logs both. Neither produces stock chat for the marker. Allow normal chat cooldown between attempts. |
| Enter `hlds_chat_transport_probe` with modes `0` and `1`. | Mode 0 shows both notices. On the inspected stack, mode 1 suppresses the wrapped notice but not the native one. The wrapped hook and event markers can still appear in the server console. |
| Test one chat plugin at a time, then the suspected pair. | Use the same synthetic marker and note filename, version, registrations and handled results. Compare both clients' views for all-chat and team-chat in alive, dead or spectator cases. If command traces work but styling doesn't, compare the selected template, sender, and recipient before changing load order. |

These are expected outcomes from the pinned source. A compile only checks the Pawn calls and types, not the live dispatch or how a specific CS client renders colors.
