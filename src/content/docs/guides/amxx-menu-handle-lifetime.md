---
title: Close and free a dynamic AMX Mod X menu
description: Release a per-player menu on selection, cancellation, timeout, replacement, or disconnect.
---

Use this recipe when opening a menu allocates a new resource, for example when its choices depend on that player's current state. Closing a menu and releasing its handle are different. Do not apply a per-view cleanup pattern to a single static menu that you reuse across players.

This targets [AMX Mod X 1.10.0.5490](../../reference/amxx/1.10.0.5490/). Use [Your first AMX Mod X plugin](../../tutorials/amxx-first-plugin/) to set up a private test server.

## Give each displayed menu one owner

1. On open, discard any old owned menu. Build a new one with [`menu_create`](../../reference/amxx/1.10.0.5490/plugins/include/newmenus.inc/menu_create/) and [`menu_additem`](../../reference/amxx/1.10.0.5490/plugins/include/newmenus.inc/menu_additem/).
2. Record ownership. [`menu_display`](../../reference/amxx/1.10.0.5490/plugins/include/newmenus.inc/menu_display/) sets an input deadline, and [`set_task`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/set_task/) releases an idle menu even without a key press. Give the timer a separate task ID range.
3. Clear ownership **before** calling [`menu_destroy`](../../reference/amxx/1.10.0.5490/plugins/include/newmenus.inc/menu_destroy/). Destroying a displayed menu can synchronously call its handler, which must not destroy the same resource again.
4. Negative results such as [`MENU_EXIT`](../../reference/amxx/1.10.0.5490/plugins/include/amxconst.inc/macros-menu-and-menu-item-status-codes-L406/#menu_exit) and [`MENU_TIMEOUT`](../../reference/amxx/1.10.0.5490/plugins/include/amxconst.inc/macros-menu-and-menu-item-status-codes-L406/#menu_timeout) are cleanup paths, not item indexes. Do not display a replacement immediately in a cancellation handler.

Save as `round_tips_menu.sma`.

~~~pawn
#include <amxmodx>

const TASK_CLOSE_MENU = 1700;
const MENU_SECONDS = 20;
const Float:CLEANUP_SECONDS = 21.0;

// Zero means no menu; an actual menu handle can be zero.
new g_ownedMenu[MAX_PLAYERS + 1];

public plugin_init()
{
    register_plugin("Round tips menu", "1.0", "HLDS.run");
    register_clcmd("say /roundtips", "open_round_tips");
}

public open_round_tips(id)
{
    release_round_tips(id);

    new menu = menu_create("Round tips", "handle_round_tips");
    menu_additem(menu, "Show general tip");
    if (is_user_alive(id))
    {
        menu_additem(menu, "Show active-player tip");
    }

    g_ownedMenu[id] = menu + 1;
    set_task(CLEANUP_SECONDS, "expire_round_tips", TASK_CLOSE_MENU + id);
    menu_display(id, menu, 0, MENU_SECONDS);
    return PLUGIN_HANDLED;
}

public handle_round_tips(id, menu, item)
{
    if (g_ownedMenu[id] != menu + 1)
    {
        return PLUGIN_HANDLED;
    }

    release_round_tips(id);
    if (item < 0)
    {
        return PLUGIN_HANDLED;
    }

    if (item == 0)
    {
        client_print(id, print_chat, "Check the scoreboard for the round status.");
    }
    else if (item == 1 && is_user_alive(id))
    {
        client_print(id, print_chat, "Keep track of your teammates' positions.");
    }

    return PLUGIN_HANDLED;
}

public expire_round_tips(taskId)
{
    release_round_tips(taskId - TASK_CLOSE_MENU);
}

public client_disconnected(id, bool:drop, message[], maxlen)
{
    release_round_tips(id);
}

release_round_tips(id)
{
    new ownedMenu = g_ownedMenu[id];
    if (!ownedMenu)
    {
        return;
    }

    g_ownedMenu[id] = 0;
    remove_task(TASK_CLOSE_MENU + id);
    menu_destroy(ownedMenu - 1);
}
~~~

[`plugin_init`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/plugin_init/) calls [`register_plugin`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/register_plugin/) and [`register_clcmd`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/register_clcmd/). [`MAX_PLAYERS`](../../reference/amxx/1.10.0.5490/plugins/include/amxconst.inc/MAX_PLAYERS/) sizes the array; the stored handle is offset by one so that zero can mean “not owned.” Recheck [`is_user_alive`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/is_user_alive/) at selection time. [`client_print`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/client_print/) with [`print_chat`](../../reference/amxx/1.10.0.5490/plugins/include/amxconst.inc/enum-L277/#print_chat) shows the feedback; [`PLUGIN_HANDLED`](../../reference/amxx/1.10.0.5490/plugins/include/amxconst.inc/macros-return-codes-L162/#plugin_handled) consumes the command. [`client_disconnected`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/client_disconnected/) releases any remaining menu and [`remove_task`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/remove_task/) cancels the plugin's timer.

The 20-second input deadline changes how the next selection is handled. The 21-second task bounds how long the plugin holds the resource even if no input arrives. The cleanup only destroys the owned handle, not a menu from another plugin that displaced it.

## Check the cleanup paths

[Compile and load the example](../../tutorials/amxx-first-plugin/#load-and-check-the-plugin). These are expected results:

| Try this | Expected result |
| --- | --- |
| Choose the general tip | The tip appears once. Pressing the old key again does not repeat it. |
| Press Exit, or leave the menu idle for 21 seconds | No tip is printed; the menu can reopen without an invalid-handle error. |
| Open the menu twice or open a different menu in between | Only the latest owned menu can run its action. |
| Disconnect with the menu open and rejoin | The old timer cannot close a menu opened by the new session. |

See the [AlliedModders report about displaced menus](https://forums.alliedmods.net/archive/index.php/t-207172.html) and the [support discussion about destroyed handles](https://forums.alliedmods.net/showthread.php?p=2832789#post2832789). The first report motivates testing replacement paths; the second explains why you must reset your own handle variable.
