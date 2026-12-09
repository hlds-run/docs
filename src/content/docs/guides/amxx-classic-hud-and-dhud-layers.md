---
title: Use a classic HUD status line and a DHUD notice together
description: Build a two-layer AMX Mod X HUD, replace the status without resending the notice, and diagnose conflicts by channel or display order.
---

Use classic HUD for a line you need to replace in place and director HUD (DHUD) for a short notice that can expire by itself. This guide puts both on the same client, then replaces only the classic line. It tests message lifetime and replacement, not [font or pixel accuracy][fonts].

| Choose | What you control | What can go wrong |
| --- | --- | --- |
| Classic HUD | Four client channels, numbered 1–4. A send on an occupied channel replaces its text. Using `-1` lets AMXX choose a channel. | A fixed channel makes replacement predictable for your own messages, but another plugin can use that channel too. |
| Director HUD | Up to eight visible messages in a stack. New entries beyond eight overwrite the oldest. | There is no channel or handle for clearing one entry. Use it for brief notices, not a repeatedly refreshed status line. |

The [classic HUD setter documentation][set-hud-source] and [director HUD sender documentation][show-dhud-source] describe separate limits per client, not per plugin. Distinct slots do not prevent visual overlap: one classic line and one DHUD notice can still cover each other if they use the same coordinates.

## Build the two-layer probe

Save this as `hud_layers.sma` and follow the [first plugin tutorial][first] to compile and load it on a private AMX Mod X server. Disable unrelated HUD plugins for the first run.

~~~pawn title="hud_layers.sma"
#include <amxmodx>

enum { StatusChannel = 2 };
const Float:StatusY = 0.18;
const Float:NoticeY = 0.28;

public stock const PluginName[] = "HUD Layer Probe";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run Docs";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/guides/amxx-classic-hud-and-dhud-layers/";
public stock const PluginDescription[] = "Refresh a classic HUD status independently of a DHUD notice.";

public plugin_init()
{
    register_clcmd("hud_layers", "ShowLayers");
    register_clcmd("hud_replace", "ReplaceStatus");
}

public ShowLayers(id)
{
    set_hudmessage(90, 190, 255, -1.0, StatusY, .holdtime = 10.0, .channel = StatusChannel);
    show_hudmessage(id, "Practice mode: ready");

    set_dhudmessage(255, 190, 80, -1.0, NoticeY, .holdtime = 3.0);
    show_dhudmessage(id, "Bonus objective");
    return PLUGIN_HANDLED;
}

public ReplaceStatus(id)
{
    set_hudmessage(90, 190, 255, -1.0, StatusY, .holdtime = 10.0, .channel = StatusChannel);
    show_hudmessage(id, "Practice mode: running");
    return PLUGIN_HANDLED;
}
~~~

The `set_*` native sets drawing parameters; the corresponding `show_*` call sends to the client. The parameters persist until another plugin or callback changes them, so set them immediately before each send. Here `-1.0` is centered X. It is not the same as the integer channel argument `-1`, which selects a classic HUD channel automatically.

## Verify the layers on a client

Join the test server and use the **player's game console**, not the server console:

1. Run `hud_layers`. Look for the blue **Practice mode: ready** line and the amber **Bonus objective** below it.
2. Within three seconds, run `hud_replace`. The top line should now say **Practice mode: running**. The notice should keep its original lifetime; the replacement did not send any new DHUD.
3. After the notice expires, run `hud_replace` again. You should only get the top line, not a fresh notice.
4. To demonstrate a classic channel collision, temporarily set the channel of the replacement send to `StatusChannel + 1` in `ReplaceStatus`, recompile, and repeat. The two classic sends will no longer replace the same client slot; with the same X and Y their glyphs can instead overlap. Temporarily moving the replacement to another Y makes the two lines easier to distinguish.

If a fixed channel conflicts with another plugin, first find which send overwrites it. In a real plugin, prefer [a classic HUD sync object][sync-object] for a status area whose messages replace one another. Create it once and use [`ShowSyncHudMsg`][sync-show] instead of assigning a dedicated channel; a sync object is not a reservation for screen space or a way to control DHUD. For DHUD, keep messages short and avoid high-frequency sends. The [DHUD native documentation][show-dhud-source] describes a 128-character maximum; keep translated text comfortably below that limit and check truncation on the client you actually support.

Use the [HUD / DHUD Generator][generator] to sketch placement, but verify the replacement test in the actual game. The browser does not reproduce contention with the other plugins on your server.

[first]: ../../tutorials/amxx-first-plugin/
[fonts]: ../goldsrc-compare-hud-text/
[generator]: ../../tools/cs16-hud-generator/
[sync-object]: ../../reference/amxx/amxmodx/CreateHudSyncObj/
[sync-show]: ../../reference/amxx/amxmodx/ShowSyncHudMsg/
[set-hud-source]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/plugins/include/amxmodx.inc#L656-L689
[show-dhud-source]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/plugins/include/amxmodx.inc#L736-L762
