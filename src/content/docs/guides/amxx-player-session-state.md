---
title: Keep AMX Mod X state tied to a player session
description: Reset slot-owned state and reject delayed work from a previous connection.
---

A client index tells you which slot to address right now. It does not identify a player across disconnects. If player A leaves and player B takes the same slot, a stale flag can carry over, and an old callback can pass [`is_user_connected(id)`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/is_user_connected/) even though it now points to B.

Use this recipe for **temporary state that should reset on every connection**. It targets [AMX Mod X 1.10.0.5490](../../reference/amxx/1.10.0.5490/) and needs only [`<amxmodx>`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/). If you have not compiled or installed a Pawn plugin before, start with [Your first AMX Mod X plugin](../amxx-first-plugin/).

## Reset the slot and capture the session

This example starts a short warm-up when a player enters the game. It stores a ready flag per slot and gives each connection a new generation number. The timer receives both the slot and the generation that started it.

```pawn
#include <amxmodx>

const TASK_SESSION_READY = 1000;

new g_sessionGeneration[MAX_PLAYERS + 1];
new bool:g_inServer[MAX_PLAYERS + 1];
new bool:g_ready[MAX_PLAYERS + 1];

public plugin_init()
{
    register_plugin("Session warm-up", "1.0", "HLDS.run");
    register_clcmd("say /warmup", "show_warmup_status");
}

public client_connect(id)
{
    reset_slot(id);
    g_sessionGeneration[id]++;
}

public client_putinserver(id)
{
    g_inServer[id] = true;

    new data[2];
    data[0] = id;
    data[1] = g_sessionGeneration[id];
    set_task(10.0, "finish_warmup", TASK_SESSION_READY + id, data, sizeof data);
}

public client_disconnected(id, bool:drop, message[], maxlen)
{
    reset_slot(id);
}

reset_slot(id)
{
    g_inServer[id] = false;
    g_ready[id] = false;
    remove_task(TASK_SESSION_READY + id);
}

public finish_warmup(data[])
{
    new id = data[0];

    if (!g_inServer[id] || data[1] != g_sessionGeneration[id] || !is_user_connected(id))
    {
        return;
    }

    g_ready[id] = true;
    client_print(id, print_chat, "Warm-up finished.");
}

public show_warmup_status(id)
{
    if (!g_inServer[id])
    {
        return PLUGIN_HANDLED;
    }

    if (g_ready[id])
    {
        client_print(id, print_chat, "Ready.");
    }
    else
    {
        client_print(id, print_chat, "Still warming up.");
    }

    return PLUGIN_HANDLED;
}
```

**API used in the example.** [`plugin_init`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/plugin_init/) uses [`register_plugin`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/register_plugin/) to declare plugin metadata and [`register_clcmd`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/register_clcmd/) to register the chat command. [`MAX_PLAYERS`](../../reference/amxx/1.10.0.5490/plugins/include/amxconst.inc/MAX_PLAYERS/) sizes the slot arrays. [`client_print`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/client_print/) uses [`print_chat`](../../reference/amxx/1.10.0.5490/plugins/include/amxconst.inc/enum-L277/#print_chat) to send feedback, and [`PLUGIN_HANDLED`](../../reference/amxx/1.10.0.5490/plugins/include/amxconst.inc/macros-return-codes-L162/#plugin_handled) consumes the command. The lifecycle and timer APIs are linked below.

## Why both cancellation and a generation check matter

- [`client_connect`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/client_connect/) clears anything left in the slot and advances the generation. [`client_putinserver`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/client_putinserver/) marks the slot as in game and starts work for that generation.
- [`client_disconnected`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/client_disconnected/) also covers aborted connections. AMX Mod X can still report the slot as connected inside that forward, so clear your own state without waiting for [`is_user_connected`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/is_user_connected/) to turn false.
- [`set_task`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/set_task/) carries the saved generation into the callback. [`remove_task`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/remove_task/) stops the plugin's timer for that slot. For work you cannot cancel, such as a database query already in flight via [`SQL_ThreadQuery`](../../reference/amxx/1.10.0.5490/plugins/include/sqlx.inc/SQL_ThreadQuery/), pass the same pair in its callback data and compare it **before** applying the result. Reserve a different task ID range for each timer purpose within your plugin.

The generation identifies a connection within the plugin's lifetime, not a persistent account. Do not store it in a database as a player identifier.

## Check on a test server

Compile as `session_warmup.sma` using the pinned base package and load it using the [first plugin guide](../amxx-first-plugin/#load-and-check-the-plugin).

| Scenario | Expected result |
| --- | --- |
| A joins and stays past the ten-second timer | A receives one completion message. `/warmup` changes from **Still warming up.** to **Ready.** |
| A becomes ready, then B joins in A's slot | B starts at **Still warming up.**, not **Ready.** |
| A leaves before the timer, then B takes the same slot | No message arrives at A's original deadline. B's own timer finishes ten seconds after B joins. Log the client index in a test build if needed to confirm that the slot really was reused. |
| A connection aborts before entering the game | No warm-up timer starts. A subsequent player in that slot starts with cleared state. |

To exercise the generation check independently of timer cancellation, use a **test-only** copy with the [`remove_task`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/remove_task/) call commented out. Delay the timer if needed to make slot reuse observable. B must still receive only B's message. Restore cancellation afterward.

## Where the scenarios came from

[An AlliedModders thread](https://forums.alliedmods.net/showthread.php?t=349161) reports a stale bot flag after slot reuse. [An AMXX.pl question about asynchronous player data](https://amxx.pl/topic/65601-zapisanie-czasu-gracza-do-zmiennej/) passes only the slot into a SQL callback; it illustrates the risk, but does not establish that slot reuse caused the reported problem. The example above is original and uses the pinned AMX Mod X API contracts rather than copying forum code.
