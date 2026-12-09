---
title: Read Pawn declarations and tags
description: See what public, stock, const, new, Float, and bool mean in one small AMX Mod X plugin.
---

The words in a Pawn declaration do different jobs. This short example puts them next to each other. The code uses AMX Mod X 1.10's [plugin metadata declarations](https://github.com/alliedmodders/amxmodx/pull/714). The loader [reads the five exact public names](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/CPlugin.cpp#L164-L187), so `plugin_init` does not register metadata manually.

~~~pawn
#include <amxmodx>

public stock const PluginName[] = "Declaration demo";
public stock const PluginVersion[] = "1.0.0";
public stock const PluginAuthor[] = "HLDS.run Docs";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/concepts/amxx-pawn-declarations-and-tags/";
public stock const PluginDescription[] = "Show scalar tags and fixed string declarations in one report.";

public plugin_init()
{
    const MaxPlayers = 32;
    new players = 8;
    new Float:ratio = float(players) / float(MaxPlayers);
    new bool:isFull = players == MaxPlayers;
    new const label[] = "Lobby";

    server_print("%s: %d players, %.2f of capacity, full: %d",
        label, players, ratio, isFull);
}
~~~

The example prints `Lobby: 8 players, 0.25 of capacity, full: 0` to the server console.

| In the example | What it tells you |
| --- | --- |
| `public` | AMX Mod X can look up the declaration by name. That's how it finds the [`plugin_init`](../../reference/amxx/amxmodx/plugin_init/) callback. |
| `stock` | The compiler may leave the declaration out when it isn't used or exported. It doesn't make a declaration public on its own. |
| `const` | The value can't be reassigned through this declaration. `new const label[]` makes the array read-only. |
| `new` | This declares a variable. With no tag, a cell such as `players` is typically used as an integer. |
| `Float:` and `bool:` | These tags tell Pawn how to interpret the cell. `Float:` represents a floating-point value; `bool:` is used for `true` or `false`. A Pawn string is a sequence of cells in an array, not a separate tag here. |

The example calls [`float`](../../reference/amxx/float/float/) before division so it keeps the fractional part. It passes the resulting values to [`server_print`](../../reference/amxx/amxmodx/server_print/); see [format strings](../amxx-pawn-format-strings/) for what `%s`, `%d`, and `%.2f` do.

For a real example using float vectors, see [Find an entity under a player's crosshair](../../guides/amxx-find-entity-under-crosshair/).
