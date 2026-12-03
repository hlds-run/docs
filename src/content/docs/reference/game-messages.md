---
title: Counter-Strike 1.6 game messages
description: Look up DeathMsg, ResetHUD, and TeamInfo by recipient and payload field.
---

This catalog answers three questions: when does the game send a message, who receives it, and what fields can a plugin read? The entries below cover the listed send paths in [ReGameDLL_CS 5.30.0.814](../regamedll/). They were checked against that version's source, not a live server trace. The same names can describe different payloads in other GoldSrc games.

| Message | Recipient | Payload at a glance |
| --- | --- | --- |
| [DeathMsg](#deathmsg) | Broadcast | Killer, victim, headshot flag, weapon name; optional extension |
| [ResetHUD](#resethud) | One client | No fields |
| [TeamInfo](#teaminfo) | Broadcast or one client | Player slot, team name |

Field positions start at **1**. The registration size is a byte count, not the number of fields. [The message registrations](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/client.cpp#L143-L169) use `0` for the empty message and `-1` for the variable-length ones. In AMX Mod X, resolve the message ID by name with [`get_user_msgid`](../amxx/amxmodx/get_user_msgid/) instead of hard-coding a number.

**How to check both sides:** Compare the server’s write calls with the client handler’s reads, in order. The client links below are from [FWGS CS16Client](https://github.com/FWGS/cs16-client), a reconstruction of the Counter-Strike 1.6 client, not Valve’s original client source. They show what this implementation reads or does, not what all client builds support.

## DeathMsg

The game broadcasts the death notice. The first four fields are:

| Field | Wire type | Meaning |
| --- | --- | --- |
| 1 | `byte` | Killer's player slot, or `0` when the sender has no player killer |
| 2 | `byte` | Victim's player slot |
| 3 | `byte` | Headshot flag |
| 4 | `string` | Weapon name written to the notice |

**Example:** To count deaths, read field 2 even when field 1 is zero. The [death counter tutorial](../../tutorials/amxx-count-death-messages/) shows how to name those field positions in an enum.

**Client side:** The [FWGS death-notice handler](https://github.com/FWGS/cs16-client/blob/421af6520f669753699546e49cb9ad81f0e86454/cl_dll/death.cpp#L165-L177) reads three bytes and then a string, in the same order as the server’s first four writes. This handler does not read the optional ReGameDLL fields below; the matching base fields do not establish support for that extension.

:::note[Advanced: variable-length extension]
In [the pinned sender](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/multiplay_gamerules.cpp#L5388-L5420), when the `REGAMEDLL_ADD` extension is enabled and extra flags are nonzero, a `long` flag word follows field 4. Selected fields can follow in this order: three `coord` values for position, a `byte` for the assister, and a `long` for rarity. In a message hook, use [`get_msg_args`](../amxx/messages/get_msg_args/) to check the available field count, then interpret the flags before reading optional fields. See [the upstream change](https://github.com/rehlds/ReGameDLL_CS/pull/858).
:::

## ResetHUD

The game sends this to one client with **no payload**. The [HUD update path](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/player.cpp#L7505-L7528) sends it when handling the HUD initialization flag. A [forced client refresh](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/player.cpp#L6639-L6644) can also set that flag.

**Example:** In a [`register_message`](../amxx/messages/register_message/) callback, inspect the recipient to see whose HUD is being reset. There is no field 1 to read, and a HUD reset does not prove that the player just spawned.

**Client side:** The [FWGS HUD reset handler](https://github.com/FWGS/cs16-client/blob/421af6520f669753699546e49cb9ad81f0e86454/cl_dll/hud_msg.cpp#L41-L88) resets local HUD state without reading any fields from the incoming buffer.

## TeamInfo

| Field | Wire type | Meaning |
| --- | --- | --- |
| 1 | `byte` | Slot of the player whose team is being reported |
| 2 | `string` | Team name written to the message |

**Example:** When the server [reports a player's team to one client](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/player.cpp#L6702-L6706), the recipient and field 1 can be different players. The game also [broadcasts team information](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/player.cpp#L6015-L6020). Do not count every `TeamInfo` as a team change.

**Client side:** The [FWGS scoreboard handler](https://github.com/FWGS/cs16-client/blob/421af6520f669753699546e49cb9ad81f0e86454/cl_dll/hud/scoreboard.cpp#L647-L667) reads the player slot first and, if it is valid, reads the team name. That slot identifies the player whose team should be updated in the scoreboard, not necessarily the client receiving the message.

## Generated registry

For more messages, open the [generated registry](./registry/). It covers both Counter-Strike 1.6 and Half-Life and separates source-derived registrations from candidate payloads.

## Where to check for changes

The primary source for these entries is [ReGameDLL_CS upstream](https://github.com/rehlds/ReGameDLL_CS). Each source link in the tables or examples points to the exact commit used here, so you can still inspect it if this page falls behind.

If your server uses a different build, start with the [upstream releases](https://github.com/rehlds/ReGameDLL_CS/releases). Open the source for your release, find the message's registration in `regamedll/dlls/client.cpp`, then follow its message variable to the sending code. The registration gives the name and byte size; the sending code gives the recipient and the ordered fields. For another GoldSrc game, use that game's source if it is available. If it is not, use the AlliedModders catalog below as a lead and check the message on a local server running the exact build you target.

If you find a difference, [report a documentation correction](https://github.com/hlds-run/docs/issues/new/choose) with the game, build, message name, and a source link or a trace. That lets us document the variant without changing the meaning of older entries.

## Related reading

- [AMX Mod X events and message hooks](../../concepts/amxx-events-and-message-hooks/): choose whether to observe or intercept a message.
- [AlliedModders' community-maintained game-message catalog](https://wiki.alliedmods.net/index.php?title=Half-life_1_game_events&oldid=11660): look up other games and find guidance for checking a message on a local server.
