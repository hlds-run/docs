---
title: Keep per-player AMX Mod X timers separate
description: Use named task ID ranges to schedule, check, and cancel timers by player, without mistaking a reused slot for the original connection.
---

When a plugin schedules more than one kind of timer for a player, using the player slot as the task ID for all of them makes cancellation ambiguous. Give each kind its own range: schedule with `TaskBase + id`, and subtract the same base in the callback to recover the slot.

## Reserve a range for each kind of timer

An AMX Mod X task ID is a number you assign, not a unique handle returned by the scheduler. Scheduling again with the same ID does **not** replace the old task. [`task_exists`][exists] checks whether at least one task matches; [`remove_task`][remove] removes **all** matches in the calling plugin by default. Two different plugins can use the same enum names and the same numeric IDs. Enum names exist in that plugin's source; at runtime these two natives match the numeric ID **and** the calling AMX instance by default. With `outside = 1`, [the natives][native-scope] pass no owner filter to [the task manager][matcher]: a match may belong to another plugin and `remove_task` can cancel matching tasks across plugins. Leave that option off for ordinary per-player timers.

Reserve `MAX_PLAYERS + 1` values per family so that offsets `0` through [`MAX_PLAYERS`][max-players] never overlap the next base. Offset zero is not a player slot. Declare the ranges together with `enum (+= MAX_PLAYERS + 1)`: the first member sets the starting base, and subsequent members advance by the stride. To add another family, append a member; don't give it an explicit value inside an existing range. Use the actual server limit, [`MaxClients`][max-clients], when validating an ID at runtime.

| Timer | Base | IDs for slots 1–32 | ID for slot 7 |
| --- | ---: | --- | ---: |
| HUD reminder | 1000 | 1001–1032 | 1007 |
| Follow-up | 1033 | 1034–1065 | 1040 |

For example, the HUD callback recovers slot `7` with `1007 − 1000`. Removing `1007` does not touch the follow-up at `1040`. Reserve these numbers across the whole plugin, including any non-player timers.

## Schedule, replace, and cancel by player

This example uses [`set_task_ex`][task] from `<amxmisc>`. It accepts [named timing flags][task-flags] instead of flag strings. Both timers are one-shots. The first uses no task payload and looks up a saved connection ID by slot. The second keeps the connection ID in its payload. The two forms show where the task ID ends up:

- Without data: `public Callback(taskId)`.
- With data and a nonzero length: `public Callback(const payload[], taskId)`. The length is in Pawn cells; the array comes first, even if it holds only one integer.

The [AMX Mod X 1.10.0.5490 task dispatcher][dispatcher] calls the forward in exactly this order.

~~~pawn playground title="player_task_ids.sma"
#include <amxmodx>
#include <amxmisc>

public stock const PluginName[] = "Player task IDs";
public stock const PluginVersion[] = "1.0.0";
public stock const PluginAuthor[] = "HLDS.run Docs";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/guides/amxx-player-task-ids/";
public stock const PluginDescription[] = "Schedule and cancel two per-player tasks with disjoint ID ranges.";

enum (+= MAX_PLAYERS + 1)
{
    TaskHud = 1000,
    TaskFollowUp
};

new g_hudUserId[MAX_PLAYERS + 1];

public plugin_init()
{
    register_clcmd("demo_player_tasks", "QueuePlayerTasks");
    register_clcmd("demo_cancel_hud", "CancelHud");
}

public QueuePlayerTasks(id)
{
    if (!IsConnectedSlot(id))
        return PLUGIN_HANDLED;

    new userid = get_user_userid(id);
    if (userid <= 0)
        return PLUGIN_HANDLED;

    // Replace both old one-shots rather than queueing duplicates.
    remove_task(TaskHud + id);
    remove_task(TaskFollowUp + id);

    g_hudUserId[id] = userid;
    set_task_ex(2.0, "OnHudReminder", .id = TaskHud + id);

    new payload[1];
    payload[0] = userid;
    set_task_ex(4.0, "OnFollowUp", .id = TaskFollowUp + id,
        .parameter = payload, .len = sizeof payload);
    return PLUGIN_HANDLED;
}

public CancelHud(id)
{
    if (!IsConnectedSlot(id))
        return PLUGIN_HANDLED;

    new taskId = TaskHud + id;
    if (task_exists(taskId))
    {
        remove_task(taskId);
        g_hudUserId[id] = 0;
        client_print(id, print_console, "HUD timer canceled; follow-up untouched.");
    }
    return PLUGIN_HANDLED;
}

public OnHudReminder(taskId)
{
    new id = taskId - TaskHud;
    if (!IsConnectedSlot(id))
        return;

    new userid = g_hudUserId[id];
    g_hudUserId[id] = 0;
    if (userid > 0 && get_user_userid(id) == userid)
        client_print(id, print_console, "HUD timer fired.");
}

public OnFollowUp(const payload[], taskId)
{
    new id = taskId - TaskFollowUp;
    if (IsConnectedSlot(id) && get_user_userid(id) == payload[0])
        client_print(id, print_console, "Follow-up timer fired.");
}

public client_disconnected(id)
{
    // Do not require the departing player to still be connected here.
    remove_task(TaskHud + id);
    remove_task(TaskFollowUp + id);
    g_hudUserId[id] = 0;
}

bool:IsConnectedSlot(id)
{
    return id >= 1 && id <= MaxClients && is_user_connected(id);
}
~~~

The plugin registers two test commands with [`register_clcmd`][register] and reports each result with [`client_print`][print]. Decode the slot, validate the bounds before indexing arrays, check [`is_user_connected`][connected], and compare [`get_user_userid`][userid] to the value saved when you queued the task. Slot `7` can still be connected four seconds later but now belong to someone else. The task ID lets you address a pending task; the userid tells you whether the original connection is still there. Also cancel both timers in [`client_disconnected`][disconnect].

### Verify on a test server

1. Run `demo_player_tasks` in your **client console**. Expect two messages, after about two and four seconds.
2. Run `demo_player_tasks` again, then immediately run `demo_cancel_hud`. Expect the cancellation message and the follow-up, but not the HUD message.
3. Queue both again, then disconnect before they fire. If another client takes your slot, neither message should go to that client. For a manual test, temporarily lengthen the delays so you have time to reconnect or send a second client.

## Recognize it in existing plugins

- **TCS Automix:** [schedules its HUD refresh at `id + TASK_HUD`][mix-queue]. The [`ID_HUD` macro subtracts `TASK_HUD`][mix-inverse] and [the callback uses the decoded slot][mix-callback].
- **Zombie Plague CSO Remade:** [queues a model update at `id + TASK_MODEL`][zp-queue]. The [callback chain passes on the same task ID][zp-callback], and the [`ID_MODEL` macro subtracts `TASK_MODEL`][zp-inverse] to recover the player slot.

**Map Manager Modular** shows a different use for the same notation. Mistrick's [scheduler](https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/map_manager_scheduler.sma#L29-L33) groups named **server-wide** timers with `enum (+=100)`. It [checks the pending change task to avoid scheduling intermission twice](https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/map_manager_scheduler.sma#L440-L448) and [cancels the empty-server fallback when a player joins](https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/map_manager_scheduler.sma#L313-L324). The [separate core plugin](https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/map_manager_core.sma#L24-L29) also uses numeric ID 100. That reuse is safe for these plugin-local task lookups; neither example needs to decode a player slot.

The Zombie Plague source also [declares many bases together with `enum (+= 100)`][zp-enum]. These sources use the older `set_task` API for the calls shown. They show the naming pattern, not a guarantee that every timer in either codebase uses disjoint ranges or checks session identity.

## When a range is unnecessary

A single plugin-wide timer just needs one named ID. For example, [ReDeathmatch Tickets][redm-single] uses one constant to replace its HUD refresh task, which updates all players. If a plugin has exactly one timer kind per player and reserves the slot numbers for it, the task ID can just be `id`. [ChatAdditions' DeathMute add-on][chat-direct] uses the slot directly for its mute delay. If you only need identity or other data in a one-shot callback and never need to find or cancel the task by player, passing the userid in a payload can be simpler than inventing task ID ranges. Resolve it back to a live player before delivering the result, as in [the player session guide](../amxx-player-session-state/). For the underlying timing model, see [callbacks and deferred work](../../concepts/goldsrc-callbacks-and-deferred-work/).

[task]: ../../reference/amxx/amxmisc/set_task_ex/
[task-flags]: ../../reference/amxx/amxconst/SetTaskFlags/
[exists]: ../../reference/amxx/amxmodx/task_exists/
[remove]: ../../reference/amxx/amxmodx/remove_task/
[max-players]: ../../reference/amxx/amxconst/MAX_PLAYERS/
[max-clients]: ../../reference/amxx/amxconst/MaxClients/
[register]: ../../reference/amxx/amxmodx/register_clcmd/
[print]: ../../reference/amxx/amxmodx/client_print/
[connected]: ../../reference/amxx/amxmodx/is_user_connected/
[userid]: ../../reference/amxx/amxmodx/get_user_userid/
[disconnect]: ../../reference/amxx/amxmodx/client_disconnected/
[dispatcher]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/CTask.cpp#L121-L131
[native-scope]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/amxmodx.cpp#L2716-L2742
[matcher]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/CTask.h#L55-L58
[mix-queue]: https://github.com/EAX94/AMXX-Plugins/blob/ec7642088c9b73ac99eda8e46da31712e12c53d4/AUTOMIX/SERVER/addons/amxmodx/scripting/tcs_mix.sma#L301-L304
[mix-inverse]: https://github.com/EAX94/AMXX-Plugins/blob/ec7642088c9b73ac99eda8e46da31712e12c53d4/AUTOMIX/SERVER/addons/amxmodx/scripting/tcs_mix.sma#L51-L55
[mix-callback]: https://github.com/EAX94/AMXX-Plugins/blob/ec7642088c9b73ac99eda8e46da31712e12c53d4/AUTOMIX/SERVER/addons/amxmodx/scripting/tcs_mix.sma#L1342-L1355
[zp-queue]: https://github.com/Filiq-dev/zp-cso-remade/blob/e81f4a66c6a6549f71b50287faef3a24bf041a51/zombie_plague40.sma#L1893-L1898
[zp-inverse]: https://github.com/Filiq-dev/zp-cso-remade/blob/e81f4a66c6a6549f71b50287faef3a24bf041a51/zombie_plague40.sma#L103-L108
[zp-callback]: https://github.com/Filiq-dev/zp-cso-remade/blob/e81f4a66c6a6549f71b50287faef3a24bf041a51/zombie_plague40.sma#L11208-L11235
[zp-enum]: https://github.com/Filiq-dev/zp-cso-remade/blob/e81f4a66c6a6549f71b50287faef3a24bf041a51/zombie_plague40.sma#L85-L104
[redm-single]: https://github.com/ReDeathmatch/ReDeathmatch_AMXX/blob/ab7e43a4a54c876eac789ed2800802203c9fbc34/cstrike/addons/amxmodx/scripting/ReDeathmatch/Features/Tickets.inc#L161-L173
[chat-direct]: https://github.com/ChatAdditions/ChatAdditions_AMXX/blob/1d864810cf136bca682e22288d9fba74e2b59264/cstrike/addons/amxmodx/scripting/ChatAdditions/Addons/CA_Addon_DeathMute.sma#L140-L148
