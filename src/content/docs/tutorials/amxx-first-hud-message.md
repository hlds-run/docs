---
title: Put your first HUD message on a GoldSrc screen
description: Use two AMX Mod X natives to show a short message to one player, then change its height and hold time.
---

In this lesson you'll put **Practice is ready** on your own game screen, without sending it to everyone else. You'll then move the message and change how long it stays visible. Use a private GoldSrc server with AMX Mod X and a connected game client. If you haven't installed a plugin before, start with [Your first AMX Mod X plugin][first].

## Add the message

Save this as `first_hud_message.sma`. Compile it using the AMX Mod X base package, install the resulting `.amxx`, and load it using the steps in the first-plugin lesson.

~~~pawn playground title="first_hud_message.sma"
#include <amxmodx>

public stock const PluginName[] = "First HUD Message";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run Docs";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/tutorials/amxx-first-hud-message/";
public stock const PluginDescription[] = "Shows a short HUD message on command.";

public plugin_init()
{
    register_clcmd("docs_hud", "ShowPracticeHud");
}

public ShowPracticeHud(id)
{
    set_hudmessage(90, 190, 255, -1.0, 0.22, .holdtime = 3.0);
    show_hudmessage(id, "Practice is ready");
    return PLUGIN_HANDLED;
}
~~~

*The captured output is from compiling this example with AMX Mod X 1.10.0.5490, not from running it in the game.*

Join the server and enter `docs_hud` in your **game console**. Close the console promptly so you can see the HUD. Look for a blue line centered left to right, a little below the top. It should hold for about three seconds before fading out. If a second client is connected, check that it doesn't see the test message: `id` means the player who ran this command, not all players.

## Move it and change the timing

- Change `0.22` to `0.45`. Rebuild and reload the plugin, then run `docs_hud` again. The message should be lower on the screen. The Y coordinate is a fraction of screen height, not a pixel measurement.
- Change `.holdtime = 3.0` to `.holdtime = 6.0`. Keep the same position. Run the test again and compare how long you see the line.
- Keep the X coordinate at `-1.0` unless you want to move it horizontally. For placement, `-1.0` means “center this axis”; it does not mean “one pixel off screen.”

[`set_hudmessage`][set] controls appearance; it does not put anything on screen. [`show_hudmessage`][show] sends the message with the current settings. Keep the two calls together because another plugin can change those settings between sends. This example leaves channel selection automatic. If your text flashes or disappears on a busy server, repeat the test without other HUD plugins before changing coordinates.

For more styling, try the [HUD / DHUD Generator][generator]. For the underlying coordinate and channel rules, see the [AMX Mod X include at the tested revision][source].

[first]: ../amxx-first-plugin/
[set]: ../../reference/amxx/amxmodx/set_hudmessage/
[show]: ../../reference/amxx/amxmodx/show_hudmessage/
[generator]: ../../tools/cs16-hud-generator/
[source]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/plugins/include/amxmodx.inc#L656-L710
