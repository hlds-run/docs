---
title: Send a delayed AMX Mod X message to the right player
description: Save the server-assigned user ID and find the current player slot when the callback runs.
---

Alice joins in slot 4 and you schedule a welcome message. She leaves before it runs, and Bob takes slot 4. Checking that the slot is occupied won't tell you that the message was meant for Alice.

Save the engine-assigned `userid` instead of the slot. When the callback runs, use it to find the original connection. If that connection is gone, do nothing.

This targets [AMX Mod X 1.10.0.5490](../../reference/amxx/1.10.0.5490/). Use [Your first AMX Mod X plugin](../../tutorials/amxx-first-plugin/) to compile and load `delayed_welcome.sma`.

## Save the user ID, then find the player in the callback

~~~pawn
#include <amxmodx>

public plugin_init()
{
    register_plugin("Delayed welcome", "1.0", "HLDS.run");
}

public client_putinserver(id)
{
    new context[1];
    context[0] = get_user_userid(id);
    if (context[0] <= 0)
    {
        return;
    }

    set_task(10.0, "send_welcome", 0, context, sizeof context);
}

public send_welcome(context[])
{
    new id = find_player_ex(FindPlayer_MatchUserId | FindPlayer_ExcludeBots, context[0]);
    if (id == 0)
    {
        return;
    }

    client_print(id, print_chat, "Welcome! You've been here for 10 seconds.");
}
~~~

- [`plugin_init`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/plugin_init/) calls [`register_plugin`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/register_plugin/). [`client_putinserver`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/client_putinserver/) captures [`get_user_userid`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/get_user_userid/) and passes the positive ID, not the slot, to [`set_task`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/set_task/).
- [`find_player_ex`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/find_player_ex/) with [`FindPlayer_MatchUserId`](../../reference/amxx/1.10.0.5490/plugins/include/amxconst.inc/FindPlayerFlags/#findplayer_matchuserid) searches for that connection, and [`FindPlayer_ExcludeBots`](../../reference/amxx/1.10.0.5490/plugins/include/amxconst.inc/FindPlayerFlags/#findplayer_excludebots) limits the welcome to non-bot clients. A zero result means no match; otherwise [`client_print`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/client_print/) with [`print_chat`](../../reference/amxx/1.10.0.5490/plugins/include/amxconst.inc/enum-L277/#print_chat) sends the message to the resolved slot.

The timer makes this easy to try without a database. Apply the same lookup to the result of [`SQL_ThreadQuery`](../../reference/amxx/1.10.0.5490/plugins/include/sqlx.inc/SQL_ThreadQuery/) before updating in-game state. The user ID identifies a connection, not a persistent account. See [Client slots, connections, and account identity](../../concepts/amxx-client-identity/).

## Check with two clients

1. Join and stay for ten seconds. Expect one message.
2. Join as Alice and leave early. Have Bob take the same slot before Alice's timer expires. The old timer still runs, but it finds no match. Bob sees only his own welcome, ten seconds after he joins.
3. Reconnect as Alice before the original timer runs. Expect only the new connection's welcome.

[ChatAdditions_AMXX stores the user ID in the mute menu](https://github.com/ChatAdditions/ChatAdditions_AMXX/blob/1d864810cf136bca682e22288d9fba74e2b59264/cstrike/addons/amxmodx/scripting/ChatAdditions/CA_Mute.sma#L125-L139), then [resolves it in the selection handler and handles no match](https://github.com/ChatAdditions/ChatAdditions_AMXX/blob/1d864810cf136bca682e22288d9fba74e2b59264/cstrike/addons/amxmodx/scripting/ChatAdditions/CA_Mute.sma#L191-L211). The same pattern works whether a callback follows menu input, a timer, or a query result.
