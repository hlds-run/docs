---
title: Why a Pawn menu item needs a stable identifier
description: Separate displayed labels, menu item positions, and application identifiers when handling AMX Mod X menu selections.
---

Imagine a settings menu with a page of audio options and another page of display options. The key `1` can select a different item on each page. The translated label changes with the player. Neither key nor label should decide which setting the plugin changes.

~~~mermaid
flowchart LR
    Press["A key on this page"] --> Item["Item index in this menu resource"]
    Item --> Data["Stable item info: audio or display"]
    Data --> Action["Look up the application action"]
    Label["Rendered label"] -. presentation only .-> Item
~~~

## Model three kinds of identity

| Value | Meaning | Use it for |
| --- | --- | --- |
| Key shown on this page | Player input in the current layout | Display and navigation |
| Callback item index | Position in the currently handled menu | Reading that item's data |
| Item info string | Application identifier chosen by the plugin | Deciding which action to dispatch |

Give each item its application identifier through [`menu_additem`](../../reference/amxx/newmenus/menu_additem/). The handler reads it with [`menu_item_getinfo`](../../reference/amxx/newmenus/menu_item_getinfo/). The [pinned native](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/newmenus.cpp#L954-L980) exposes the stored info and the label through distinct outputs. Negative callback statuses are not item indices. In a real menu, also check whether the requested action is *still* available to this player; a menu can outlive the state used to build it.

## Example: put a one-item category on each page

This is a fixed shared menu. It is not destroyed after each player choice, because another player may still be viewing it.

~~~pawn playground title="menu_item_identity.sma"
#include <amxmodx>
#include <newmenus>

new g_Menu;

public stock const PluginName[] = "Menu item identity";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/concepts/amxx-menu-item-identity/";
public stock const PluginDescription[] = "Dispatch choices by stable data, not by a visible key.";

public plugin_init()
{
    g_Menu = menu_create("Settings categories", "HandleSettings");
    menu_setprop(g_Menu, MPROP_PERPAGE, 1);
    menu_additem(g_Menu, "Audio options", "audio");
    menu_additem(g_Menu, "Display options", "display");
    register_clcmd("say /settings_demo", "CommandSettings");
}

public CommandSettings(id)
{
    menu_display(id, g_Menu);
    return PLUGIN_HANDLED;
}

public HandleSettings(id, menu, item)
{
    if (item < 0)
    {
        return PLUGIN_HANDLED;
    }

    new access, category[16];
    if (!menu_item_getinfo(menu, item, access, category, charsmax(category)))
    {
        return PLUGIN_HANDLED;
    }

    if (equal(category, "audio"))
    {
        client_print(id, print_chat, "Selected audio.");
    }
    else if (equal(category, "display"))
    {
        client_print(id, print_chat, "Selected display.");
    }

    return PLUGIN_HANDLED;
}

public plugin_end()
{
    menu_destroy(g_Menu);
}
~~~

On a test server, open `/settings_demo` and pick the entry on the first page. Open it again, move to the next page using the menu's displayed navigation option, then press the same item key. The messages should identify two different categories. Change a visible label or reorder the two `menu_additem` calls: the action should still belong to the same category. For dynamic menus, follow the separate [menu lifetime guide](../../guides/amxx-menu-handle-lifetime/).
