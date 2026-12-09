---
title: Close and free a dynamic AMX Mod X menu
description: Release a per-player menu on selection, cancellation, timeout, replacement, or disconnect.
---

Use this recipe when opening a menu allocates a new resource, for example when its choices depend on that player's current state. Closing a menu and releasing its handle are different.

:::caution[Do not free a shared menu when one player closes it]
This recipe creates a separate menu for each view. Applying the same cleanup to a shared static menu can affect other players.
:::

This targets [AMX Mod X 1.10.0.5490](../../reference/amxx/). Use [Your first AMX Mod X plugin](../../tutorials/amxx-first-plugin/) to set up a private test server.

## Why a closed menu can still leak

If you create a new menu on every open, you have a new allocation each time. Pressing Exit or being shown a different menu only changes what the player sees. It does not by itself release the old allocation. A single shared menu created once is different: keep it until its owner is finished with it.

In the [original AlliedModders report](https://forums.alliedmods.net/archive/index.php/t-207172.html), a plugin created a new menu on each command and freed it only from its handler. When a built-in radio menu displaced it, the author found that the handler did not run. A [later discussion](https://forums.alliedmods.net/showthread.php?p=2764280#post2764280) reports the same missing exit notification for built-in radio menus. These reports establish a path that can skip cleanup, not a measured crash or a universal handle limit.

:::note[Advanced: where the allocation stays]
The [1.10 allocator](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/newmenus.cpp#L691-L727) creates a menu object and takes a slot from an internal table. Some [native game menu messages](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/emsg.cpp#L39-L74) only clear which menu the player is viewing. [`menu_destroy`](../../reference/amxx/newmenus/menu_destroy/) deletes the object and returns its slot for reuse. Without that release, repeated openings keep allocating objects and slots until the map-wide cleanup. This is not the operating system's file-descriptor limit.
:::

## Give each displayed menu one owner

1. On open, discard any old owned menu. Build a new one with [`menu_create`](../../reference/amxx/newmenus/menu_create/) and [`menu_additem`](../../reference/amxx/newmenus/menu_additem/).
2. Record ownership. [`menu_display`](../../reference/amxx/newmenus/menu_display/) sets an input deadline, and [`set_task_ex`](../../reference/amxx/amxmisc/set_task_ex/) releases an idle menu even without a key press. Give the timer a separate task ID range.
3. Clear ownership **before** calling [`menu_destroy`](../../reference/amxx/newmenus/menu_destroy/). Destroying a displayed menu can synchronously call its handler, which must not destroy the same resource again.
4. Negative results such as [`MENU_EXIT`](../../reference/amxx/amxconst/macros-menu-and-menu-item-status-codes-L406/#menu_exit) and [`MENU_TIMEOUT`](../../reference/amxx/amxconst/macros-menu-and-menu-item-status-codes-L406/#menu_timeout) are cleanup paths, not item indexes. Do not display a replacement immediately in a cancellation handler.

Save as `round_tips_menu.sma`.

~~~pawn playground title="round_tips_menu.sma"
#include <amxmodx>
#include <amxmisc>

const TASK_CLOSE_MENU = 1700;
const MENU_SECONDS = 20;
const Float:CLEANUP_SECONDS = 21.0;

// Zero means no menu; an actual menu handle can be zero.
new g_ownedMenu[MAX_PLAYERS + 1];

public stock const PluginName[] = "Round tips menu";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/guides/amxx-menu-handle-lifetime/";
public stock const PluginDescription[] = "Show a per-player menu and release its handle on every exit path.";

public plugin_init()
{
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
    set_task_ex(CLEANUP_SECONDS, "expire_round_tips", .id = TASK_CLOSE_MENU + id);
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

public plugin_end()
{
    for (new id = 1; id <= MAX_PLAYERS; id++)
    {
        release_round_tips(id);
    }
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

### What keeps the cleanup safe?

- **One owned handle per player slot.** AMX Mod X can return handle `0` from [`menu_create`](../../reference/amxx/newmenus/menu_create/). The array stores `handle + 1` so its initial zero still means “nothing to release.” The handler compares its handle with the current entry; a callback for a menu the plugin no longer owns must do nothing.
- **Clear ownership before releasing.** [`menu_destroy`](../../reference/amxx/newmenus/menu_destroy/) can call the handler before returning. Clearing the slot first makes that nested callback fail the ownership check instead of destroying the handle twice. [`remove_task`](../../reference/amxx/amxmodx/remove_task/) also cancels the old slot timer before another menu can take its place.
- **Expiry and release are different.** The 20-second [`menu_display`](../../reference/amxx/newmenus/menu_display/) deadline makes subsequent input report a timeout; it does not have to call the handler at the 20-second mark. The 21-second [`set_task_ex`](../../reference/amxx/amxmisc/set_task_ex/) callback releases an idle or displaced menu even if no key press arrives. It targets the stored handle, never whichever menu is currently on screen.
- **Validate again when the action runs.** A negative item value means cancellation or timeout, not a choice. The player might also have died after opening the menu, so recheck [`is_user_alive`](../../reference/amxx/amxmodx/is_user_alive/) before printing the active-player tip. Tear down the old slot's menu and timer in [`client_disconnected`](../../reference/amxx/amxmodx/client_disconnected/) so they cannot affect a new occupant; [`plugin_end`](../../reference/amxx/amxmodx/plugin_end/) handles any leftovers.

Only the command setup belongs at startup. Allocating the menu when the player opens it keeps the choices tied to that player's current state and avoids allocating anything for players who never use the command. For the standard registration and chat output calls, see [Your first AMX Mod X plugin](../../tutorials/amxx-first-plugin/).

~~~mermaid
flowchart TD
    accTitle: Release a menu before acting on the selected item
    A["Menu handler runs"] --> B{"Still owns this handle?"}
    B -->|No| C["Return without releasing anything"]
    B -->|Yes| D["Clear ownership, cancel timer, destroy menu"]
    D --> E{"Item selected?"}
    E -->|No| F["Return without running an action"]
    E -->|Yes| G["Recheck preconditions and handle the item"]
~~~

## Check the cleanup paths

[Compile and load the example](../../tutorials/amxx-first-plugin/#load-and-check-the-plugin). These are expected results:

| Try this | Expected result |
| --- | --- |
| Choose the general tip | The tip appears once. Pressing the old key again does not repeat it. |
| Press Exit, or leave the menu idle for 21 seconds | No tip is printed; the menu can reopen without an invalid-handle error. |
| Open the menu twice or open a different menu in between | Only the latest owned menu can run its action. |
| Disconnect with the menu open and rejoin | The old timer cannot close a menu opened by the new session. |

The [support discussion about destroyed handles](https://forums.alliedmods.net/showthread.php?p=2832789#post2832789) explains why you must reset your own handle variable. For cleanup timing across resource types, see [Resource ownership and handle lifetimes](../../concepts/amxx-resource-ownership/#what-map-cleanup-does-and-does-not-free).
