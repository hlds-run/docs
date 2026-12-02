---
title: Send a delayed AMX Mod X message to the right player
description: Cancel a player's timer when they leave and reject callbacks from an earlier connection.
---

Alice joins in slot 4 and you schedule a welcome message. She leaves before it runs, and Bob takes slot 4. Checking only whether the slot is occupied won't tell you that the message was meant for Alice.

This targets [AMX Mod X 1.10.0.5490](../../reference/amxx/1.10.0.5490/) and needs only [the amxmodx include](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/). Use [Your first AMX Mod X plugin](../../tutorials/amxx-first-plugin/) to compile and load it as `delayed_welcome.sma`.

## Save a connection number with the timer

Give each connection a number when the player enters the game. Store it in the slot and copy it into the timer. Cancel the timer and clear the slot's number when the player leaves.

~~~pawn
#include <amxmodx>

const TASK_WELCOME = 1000;

new g_nextConnection;
new g_connectionNumber[MAX_PLAYERS + 1];

public plugin_init()
{
    register_plugin("Delayed welcome", "1.0", "HLDS.run");
}

public client_putinserver(id)
{
    g_connectionNumber[id] = ++g_nextConnection;

    new data[2];
    data[0] = id;
    data[1] = g_connectionNumber[id];
    set_task(10.0, "send_welcome", TASK_WELCOME + id, data, sizeof data);
}

public client_disconnected(id, bool:drop, message[], maxlen)
{
    g_connectionNumber[id] = 0;
    remove_task(TASK_WELCOME + id);
}

public send_welcome(data[])
{
    new id = data[0];

    if (data[1] != g_connectionNumber[id] || !is_user_connected(id))
    {
        return;
    }

    client_print(id, print_chat, "Welcome! You've been here for 10 seconds.");
}
~~~

- [`plugin_init`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/plugin_init/) calls [`register_plugin`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/register_plugin/) to identify the plugin. [`MAX_PLAYERS`](../../reference/amxx/1.10.0.5490/plugins/include/amxconst.inc/MAX_PLAYERS/) sizes the slot array.
- [`client_putinserver`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/client_putinserver/) starts the timer with [`set_task`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/set_task/). [`client_disconnected`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/client_disconnected/) cancels it with [`remove_task`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/remove_task/). A connection that ends before entering the game never starts a timer.
- If Alice's callback does run, Bob's connection number won't match the saved number. Only a matching client who passes [`is_user_connected`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/is_user_connected/) receives the message from [`client_print`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/client_print/) with [`print_chat`](../../reference/amxx/1.10.0.5490/plugins/include/amxconst.inc/enum-L277/#print_chat).

The number belongs to the running plugin; it isn't a permanent account ID. See [Client slots, connections, and account identity](../../concepts/amxx-client-identity/) for why those lifetimes differ.

## Check with two clients

1. Join and stay for ten seconds. Expect one message.
2. Join as Alice and leave early. Have Bob take the same slot before Alice's timer expires. Expect no message at Alice's deadline and one ten seconds after Bob joins.
3. In a test-only copy, comment out [`remove_task`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/remove_task/) and repeat step 2 to exercise the number check. Expect the same result. Restore cancellation afterward.

Slot reuse also shows up in [this AlliedModders report about a stale flag](https://forums.alliedmods.net/showthread.php?t=349161).
