---
title: Client slots, connections, and account identity
description: Understand why a client index cannot identify the same person over time.
---

A client index tells AMX Mod X **where a client is now**, not **who was there when work began**. The server reuses a small pool of slots when players leave and join. A slot-indexed array is convenient, but its entries do not reset themselves when the occupants change.

## Three different lifetimes

| Identity | What it describes | What it cannot prove |
| --- | --- | --- |
| Slot index | Where to address a client in the current server state. | That the current occupant held the slot earlier. |
| Engine user ID | One connection to this server, exposed by [`get_user_userid`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/get_user_userid/). | That two connections belong to the same account. |
| Account identity | A SteamID available through [`get_user_authid`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/get_user_authid/) after [`client_authorized`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/client_authorized/). | That the account is still on the same connection. Bots share the value `BOT`, which is not an individual account key. |

Being in the game and having an authenticated identity are distinct: [`client_authorized`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/client_authorized/) can run before or after [`client_putinserver`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/client_putinserver/). During [`client_disconnected`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/client_disconnected/) the entity can still look connected although the client no longer receives networked commands.

## Why a delayed result needs the right ID

Alice requests a profile in slot 7, disconnects, and Bob takes slot 7. [`is_user_connected`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/is_user_connected/) can still be true when the result arrives. That tells you the slot is occupied. Checking [`find_player_ex`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/find_player_ex/) with [`FindPlayer_MatchUserId`](../../reference/amxx/1.10.0.5490/plugins/include/amxconst.inc/FindPlayerFlags/#findplayer_matchuserid) answers the separate question: is the original connection still here? Even if Alice reconnects herself, a result meant for the previous connection may no longer apply.

An account key makes sense for information that should survive reconnects. A connection key makes sense for deciding whether a current client should receive an old result. A single operation may need both. See [Send a delayed message to the right player](../../guides/amxx-player-session-state/) for a small example.
