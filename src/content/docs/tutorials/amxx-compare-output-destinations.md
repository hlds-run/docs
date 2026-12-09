---
title: Choose where an AMX Mod X message appears
description: Send one message to player chat, one to the center of the game screen, and a diagnostic line to the server console.
---

A message for a player and a diagnostic for a server operator belong in different places. In this lesson one command sends three short pieces of text, so you can compare them without changing any server settings or writing a log file.

## Load the output probe

Use a private GoldSrc server and have both its **server console** and a connected player's **game console** available. Save the example as `output_destinations.sma`, then build and install it using [the first-plugin lesson][first].

~~~pawn playground title="output_destinations.sma"
#include <amxmodx>

public stock const PluginName[] = "Output Destinations";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run Docs";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/tutorials/amxx-compare-output-destinations/";
public stock const PluginDescription[] = "Sends one message to several console and chat destinations.";

public plugin_init()
{
    register_clcmd("docs_output", "ShowOutputDestinations");
}

public ShowOutputDestinations(id)
{
    client_print(id, print_chat, "[Docs] The practice area is open.");
    client_print(id, print_center, "PRACTICE READY");
    server_print("[Docs] Output lesson ran for player slot %d.", id);
    return PLUGIN_HANDLED;
}
~~~

## Find each line

Run `docs_output` in the **player's game console**, then close it promptly to see the screen. Check the server console separately.

| Look here | Expected text | Why choose it |
| --- | --- | --- |
| Player chat | `[Docs] The practice area is open.` | An ordinary update that fits with other chat lines. |
| Center of the game screen | `PRACTICE READY` | A short cue to notice immediately. |
| Server console | A line starting with `[Docs] Output lesson ran for player slot` | A diagnostic for the operator. The number can be different on each server. |

The first two calls use the same [`client_print`][client] native: the second argument chooses the destination, while `id` chooses the recipient. This differs from [`server_print`][server], which prints to the server console without choosing a player. A player slot is only a temporary position on the server and should not be used as a permanent identity. Neither client message is broadcast because both calls target the command sender.

## Try changing just the destination

Change `print_center` to `print_chat`, rebuild, and rerun `docs_output`. You should see both player-facing lines in chat and none in the center. The server diagnostic should still appear where it did before. If you need longer display time, position, or color control, learn how to [draw your own HUD message][hud] rather than treating `print_center` as a customizable HUD.

See the pinned [AMX Mod X client output declarations][source-client] and [server console declaration][source-server].

[first]: ../amxx-first-plugin/
[hud]: ../amxx-first-hud-message/
[client]: ../../reference/amxx/amxmodx/client_print/
[server]: ../../reference/amxx/amxmodx/server_print/
[source-client]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/plugins/include/amxmodx.inc#L391-L413
[source-server]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/plugins/include/amxmodx.inc#L888-L899
