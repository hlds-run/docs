---
title: Send a delayed AMX Mod X message to the right player
description: Save the server-assigned user ID and find the current player slot when the callback runs.
---

Alice joins in slot 4 and you schedule a welcome message. She leaves before it runs, and Bob takes slot 4. Checking that the slot is occupied won't tell you that the message was meant for Alice.

Save the engine-assigned `userid` instead of the slot. When the callback runs, use it to find the original connection. If that connection is gone, do nothing.

This targets [AMX Mod X 1.10.0.5490](../../reference/amxx/). Use [Your first AMX Mod X plugin](../../tutorials/amxx-first-plugin/) to compile and load `delayed_welcome.sma`.

## Save the user ID, then find the player in the callback

~~~pawn playground title="delayed_welcome.sma"
#include <amxmodx>
#include <amxmisc>

public stock const PluginName[] = "Delayed welcome";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/guides/amxx-player-session-state/";
public stock const PluginDescription[] = "Send a delayed welcome only to the same player session.";

public plugin_init()
{
}

public client_putinserver(id)
{
    new context[1];
    context[0] = get_user_userid(id);
    if (context[0] <= 0)
    {
        return;
    }

    set_task_ex(10.0, "send_welcome", .parameter = context, .len = sizeof context);
}

public send_welcome(const context[])
{
    new id = find_player_ex(FindPlayer_MatchUserId | FindPlayer_ExcludeBots, context[0]);
    if (id == 0)
    {
        return;
    }

    client_print(id, print_chat, "Welcome! You've been here for 10 seconds.");
}
~~~

- [`client_putinserver`](../../reference/amxx/amxmodx/client_putinserver/) captures [`get_user_userid`](../../reference/amxx/amxmodx/get_user_userid/) and passes the positive ID, not the slot, to [`set_task_ex`](../../reference/amxx/amxmisc/set_task_ex/) from `<amxmisc>`. The task runs once by default, and `.len` is a count of Pawn cells. This callback only uses the payload, so it leaves its trailing task ID parameter out.
- [`find_player_ex`](../../reference/amxx/amxmodx/find_player_ex/) with [`FindPlayer_MatchUserId`](../../reference/amxx/amxconst/FindPlayerFlags/#findplayer_matchuserid) searches for that connection, and [`FindPlayer_ExcludeBots`](../../reference/amxx/amxconst/FindPlayerFlags/#findplayer_excludebots) limits the welcome to non-bot clients. A zero result means no match; otherwise [`client_print`](../../reference/amxx/amxmodx/client_print/) with [`print_chat`](../../reference/amxx/amxconst/enum-L277/#print_chat) sends the message to the resolved slot.

~~~mermaid
flowchart TD
    accTitle: Resolve the original player when the reply arrives
    A["Start request: save the user ID"] --> B["Callback receives the reply"]
    B --> C{"Does that user ID still resolve?"}
    C -->|Yes| D["Use the returned slot"]
    C -->|No| E["Discard the player update"]
~~~

## Apply the same check to HTTP and MySQL callbacks

The timer reproduces the problem without a network service or a database. In a real plugin, Alice might disconnect while you fetch her profile over HTTP or load her stats from MySQL. The result can arrive after Bob takes her slot.

1. Before sending the request, save the positive ID from [`get_user_userid`](../../reference/amxx/amxmodx/get_user_userid/) in that request's context, not in an array indexed by player slot.
   - **Easy HTTP:** attach the context to the request options with [`ezhttp_option_set_user_data`](../../reference/amxxeasyhttp/easy_http/ezhttp_option_set_user_data/). Read it back in the completion callback with [`ezhttp_get_user_data`](../../reference/amxxeasyhttp/easy_http/ezhttp_get_user_data/). See [Check an HTTP health endpoint](../amxx-check-http-response/) for handling network and HTTP errors.
   - **MySQL (SQLx):** pass the context array and its length to [`SQL_ThreadQuery`](../../reference/amxx/sqlx/SQL_ThreadQuery/). The query handler receives them in its `data[]` and `size` arguments.
2. Before applying a successful result to a player, call [`find_player_ex`](../../reference/amxx/amxmodx/find_player_ex/) with [`FindPlayer_MatchUserId`](../../reference/amxx/amxconst/FindPlayerFlags/#findplayer_matchuserid) and the saved ID. If it returns zero, skip the in-game update. Otherwise use the slot it returns, not the slot you started with.

The user ID identifies a connection, not a persistent account. Use the account's identifier to fetch or save persistent data; use the connection's user ID to decide whether to apply the result in-game. See [Client slots, connections, and account identity](../../concepts/amxx-client-identity/).

## Try the same pattern with a REST POST

The [Easy HTTP POST example](../amxx-easy-http-post-to-player/) sends a fake user's JSON to a public test API, then reads the returned post ID and echoed text from the response body. The engine's `userid` is saved separately in local request context, never sent to the public API. If the original player is gone when the reply arrives, the new occupant of the slot gets nothing.

## Check with two clients

1. Join and stay for ten seconds. Expect one message.
2. Join as Alice and leave early. Have Bob take the same slot before Alice's timer expires. The old timer still runs, but it finds no match. Bob sees only his own welcome, ten seconds after he joins.
3. Reconnect as Alice before the original timer runs. Expect only the new connection's welcome.

## Related reports and real-world code

- [AlliedModders: a stale bot flag after slot reuse](https://forums.alliedmods.net/showthread.php?mode=hybrid&t=349161). This is an example of old slot state affecting the next occupant, not an HTTP or SQL callback.
- [AMXX.pl: loading a player's time from MySQL](https://amxx.pl/topic/65601-zapisanie-czasu-gracza-do-zmiennej/). The posted plugin passes only the slot into the SQL callback. That illustrates the risk, but the thread doesn't establish slot reuse as the cause of the reported reset.

[ChatAdditions_AMXX stores the user ID in the mute menu](https://github.com/ChatAdditions/ChatAdditions_AMXX/blob/1d864810cf136bca682e22288d9fba74e2b59264/cstrike/addons/amxmodx/scripting/ChatAdditions/CA_Mute.sma#L125-L139), then [resolves it in the selection handler and handles no match](https://github.com/ChatAdditions/ChatAdditions_AMXX/blob/1d864810cf136bca682e22288d9fba74e2b59264/cstrike/addons/amxmodx/scripting/ChatAdditions/CA_Mute.sma#L191-L211). The same pattern works whether a callback follows menu input, a timer, or an HTTP or SQL result.
