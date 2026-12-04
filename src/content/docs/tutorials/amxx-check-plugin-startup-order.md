---
title: See which AMX Mod X plugin starts first
description: Compile two tiny plugins, swap their positions in the same list, and predict what the server console will print.
---

Two Pawn plugins can both start on a map without starting at the same moment. In this exercise you'll compile two tiny plugins, predict which one will print first, and change only their order in the plugin list. Use a private GoldSrc test server with AMX Mod X 1.10.0.5490. For the build steps, follow [Your first AMX Mod X plugin](../amxx-first-plugin/#write-and-compile-the-plugin).

## 1. Build two distinguishable probes

Both plugins print in `plugin_init`, the same startup callback. They have no timers and don't call each other. Each prints a different letter so a console line tells you which plugin ran.

~~~pawn title="order_probe_a.sma"
#include <amxmodx>

public plugin_init()
{
    register_plugin("Order probe A", "1.0", "HLDS.run");
    server_print("[order probe] A initialized");
}
~~~

~~~pawn title="order_probe_b.sma"
#include <amxmodx>

public plugin_init()
{
    register_plugin("Order probe B", "1.0", "HLDS.run");
    server_print("[order probe] B initialized");
}
~~~

Build both from the AMX Mod X scripting directory, then put the respective `.amxx` files in `addons/amxmodx/plugins/`.

~~~sh
./amxxpc order_probe_a.sma
./amxxpc order_probe_b.sma
~~~

![Two successful builds of order_probe_a.sma and order_probe_b.sma, with the two resulting AMXX files listed separately.](../../../assets/amxx-plugin-startup-order-build.webp)

*Actual build output from AMX Mod X 1.10.0.5490 and an offline file size check. The screenshot does not show startup output.*

## 2. Predict, then observe

Append these lines to the active `plugins.ini` on your test server. This block is an **addition** to your list, not a replacement for it. Keep the two probes out of any other list.

~~~ini
order_probe_a.amxx
order_probe_b.amxx
~~~

Restart the test map using `changelevel` followed by the name of an installed map. Look for both files in the server console with `amxx plugins`. Then check the startup output. The expected order is:

~~~text
[order probe] A initialized
[order probe] B initialized
~~~

Swap just the two lines in `plugins.ini`, save, and reload the same map. What should the console show now? B should print before A. Compare only the newest pair of lines; output from the previous map may still be visible. If a probe never prints, check its row in `amxx plugins`; don't infer order from only one running plugin.

## 3. Know what you proved

You compared two plugins in **one list**, executing the **same callback**, on the **same map**. AMX Mod X 1.10.0.5490 [reads the entries in sequence](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/CPlugin.cpp#L78-L141). A loaded plugin is [added at the end of the manager's list](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/CPlugin.cpp#L22-L31), and the [forward that runs those callbacks](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/CForward.cpp#L22-L53) follows that order.

This does not tell you when a delayed task, HTTP request, or map config is ready. Don't solve those problems by moving random lines in `plugins.ini`. For plugins that require a companion, follow the author's install instructions; for settings that are ready later, see [when map configs run](../../concepts/amxx-map-config-lifecycle/). Remove the two probe lines and reload the map when you are done.
