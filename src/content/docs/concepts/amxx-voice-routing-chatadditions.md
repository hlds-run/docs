---
title: How ChatAdditions filters voice by listener
description: Follow the Fakemeta voice setter through ChatAdditions and learn how to preserve the game's own listening rules.
---

If Alice mutes Bob, Alice should stop hearing Bob. Bob can still hear Alice if the game's rules permit it. The two directions are separate. **ChatAdditions**, whose core credits Sergey Shorokhov, makes that distinction explicit: its [Fakemeta-based core][register] receives a `receiver, sender` pair and lets add-ons veto that one route.

## The setter is not a speaking event

[ReGameDLL_CS builds a game-rules mask for a listener][rules], combines it with that listener's native mute mask, and [passes a listening decision to the engine][apply] for each potential sender. This happens during a voice-mask refresh. It isn't a microphone-start event, a text message, or a hook for audio frames.

| Fakemeta interface | What it means |
| --- | --- |
| [`FM_Voice_SetClientListening`](../../reference/amxx/fakemeta_const/enum-L398/#fm_voice_setclientlistening) | Hook attempts to write a route: `(receiver, sender, listen)`. The Boolean argument is the proposed setting, not proof anyone is speaking. |
| [`FM_Voice_GetClientListening`](../../reference/amxx/fakemeta_const/enum-L398/#fm_voice_getclientlistening) | Hook attempts to read a route: `(receiver, sender)`. The return describes the stored route, not whether audio is currently flowing. |

Use `register_forward()` with the `FM_Voice_*` names to hook the engine calls. The [`EngFunc_GetClientListening`](../../reference/amxx/fakemeta_const/enum-L41/#engfunc_getclientlistening) and [`EngFunc_SetClientListening`](../../reference/amxx/fakemeta_const/enum-L41/#engfunc_setclientlistening) selectors instead **call** those operations through `engfunc()`. In the [pinned ReHLDS setter][engine], the return indicates whether the update succeeded, not whether the route was enabled. Setting it to false can still succeed.

## Let plugins deny a route, not grant it

The [ChatAdditions pre-hook][pre] ignores self-pairs, listeners who haven't enabled voice in the mod, and disconnected endpoints. For the remaining pairs, it calls `CA_Client_Voice(receiver, sender)`. Its [registration][register] uses `ET_STOP`: an add-on can veto a route with `CA_SUPERCEDE`. On that exact result the core writes false through `engfunc(EngFunc_SetClientListening, ...)` and returns `FMRES_SUPERCEDE` to skip the original setter. On other results, the original setter runs with its original setting.

~~~mermaid
flowchart TD
  accTitle: ChatAdditions either vetoes one directed route or leaves the original voice decision in place
  A["Game proposes: can the receiver hear the sender?"] --> B{"Does an add-on veto this pair?"}
  B -->|"Yes"| C["Write false for this pair"]
  B -->|"No"| D["Keep the game's proposed setting"]
~~~

**Don't** force true for every unmuted pair. That could reopen a route the game closed for team, alive/dead, or other rules. **Do** apply a deny-only rule: if your code has nothing to block, let the original decision go through. Also don't copy this into a getter hook and expect it to change the stored route.

This is the path in the linked source snapshot, not an assumption about every ChatAdditions build. The [v1.9.4 release][old] instead registers ReAPI's `RG_CSGameRules_CanPlayerHearPlayer`. Check the registration in the version you run. In both cases, the core handles text separately: [`say` and `say_team` go to `CA_Client_Say`][text], not to the voice forward.

## Keep the pair check cheap

The [mute add-on][mute] reads an in-memory `g_playersMute[listener][sender]` entry and per-player global mute flags. It doesn't load storage on each route update. Keep database work and policy changes where mutes are configured or loaded; don't run a query, parse strings, or log every pair inside the forward. If policy uses a ConVar, update a cached value when the setting changes.

A separate [core path][masks] parses the client's hexadecimal `vban` command into one mask per receiver. There, sender slot `n` corresponds to `1 << (n - 1)`. The [native checks the bounds first][testbit] and tests one bit; the mute add-on can [consult that native separately][menu]. Don't confuse it with the mute add-on's Boolean matrix. If you choose a bitmask for your own plugin on a 32-slot server, use a nonzero bit test, not a positive-value test: the bit for slot 32 occupies the sign bit of a Pawn cell. A matrix is also fine when it keeps the policy clearer. In either representation, clear both incoming and outgoing slot state on disconnect, as [the mute add-on does][slots].

For a private-server check, start with two teammates who can hear each other. Mute Bob from Alice's side only; check both directions, then unmute and verify the game's normal restrictions still apply. Reconnect a client into a previously muted slot and check that a different player doesn't inherit that slot's mute. Check text chat separately if your add-on claims to handle it too.

[register]: https://github.com/ChatAdditions/ChatAdditions_AMXX/blob/1d864810cf136bca682e22288d9fba74e2b59264/cstrike/addons/amxmodx/scripting/ChatAdditions/ChatAdditions_Core.sma#L60-L72
[pre]: https://github.com/ChatAdditions/ChatAdditions_AMXX/blob/1d864810cf136bca682e22288d9fba74e2b59264/cstrike/addons/amxmodx/scripting/ChatAdditions/ChatAdditions_Core.sma#L237-L254
[old]: https://github.com/ChatAdditions/ChatAdditions_AMXX/blob/dbc71a5ed79ba149a751d073918ab4fd3015ccea/cstrike/addons/amxmodx/scripting/ChatAdditions_Core.sma#L64-L76
[text]: https://github.com/ChatAdditions/ChatAdditions_AMXX/blob/1d864810cf136bca682e22288d9fba74e2b59264/cstrike/addons/amxmodx/scripting/ChatAdditions/ChatAdditions_Core.sma#L225-L235
[masks]: https://github.com/ChatAdditions/ChatAdditions_AMXX/blob/1d864810cf136bca682e22288d9fba74e2b59264/cstrike/addons/amxmodx/scripting/ChatAdditions/ChatAdditions_Core.sma#L274-L290
[testbit]: https://github.com/ChatAdditions/ChatAdditions_AMXX/blob/1d864810cf136bca682e22288d9fba74e2b59264/cstrike/addons/amxmodx/scripting/ChatAdditions/ChatAdditions_Core.sma#L361-L369
[mute]: https://github.com/ChatAdditions/ChatAdditions_AMXX/blob/1d864810cf136bca682e22288d9fba74e2b59264/cstrike/addons/amxmodx/scripting/ChatAdditions/CA_Mute.sma#L243-L257
[slots]: https://github.com/ChatAdditions/ChatAdditions_AMXX/blob/1d864810cf136bca682e22288d9fba74e2b59264/cstrike/addons/amxmodx/scripting/ChatAdditions/CA_Mute.sma#L230-L241
[menu]: https://github.com/ChatAdditions/ChatAdditions_AMXX/blob/1d864810cf136bca682e22288d9fba74e2b59264/cstrike/addons/amxmodx/scripting/ChatAdditions/CA_Mute.sma#L126-L135
[rules]: https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/game_shared/voice_gamemgr.cpp#L164-L200
[apply]: https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/game_shared/voice_gamemgr.cpp#L219-L225
[engine]: https://github.com/rehlds/ReHLDS/blob/196300131858d1e087267fb2fb60cb935f8f8873/rehlds/engine/sys_dll.cpp#L643-L677
