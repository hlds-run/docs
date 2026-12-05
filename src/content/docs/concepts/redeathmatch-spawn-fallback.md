---
title: How ReDeathmatch falls back to a normal spawn
description: See how ReDeathmatch separates spawn policy from the ReAPI hook, retries candidates, and lets the game handle failures.
---

A map can have a custom spawn list and still have **nowhere suitable to put this player**. The list might be empty, every candidate might be occupied, or the selected style might not apply to the player's team. ReDeathmatch keeps the map's normal spawn path available in all those cases. Its useful design choice is this: **a spawn style reports whether it actually placed the player**, not whether it merely found a candidate.

## The hook doesn't pick the coordinates

[ReDeathmatch's spawn add-on][register] registers two policies by name: `preset` and `random`. The [registration API][register-impl] stores a forward to the callback in the provider plugin. The manager selects a style by name; `none` clears the selection. In the [pre hook][hook], the manager allows the original routine when ReDeathmatch is inactive, the player is marked as just connected, or the chosen callback returns false. Only success takes the custom path.

~~~mermaid
flowchart LR
  accTitle: The custom spawn path takes over only after the player was placed
  A["Game asks for a spawn"] --> B{"Style placed the player?"}
  B -->|"No style, skipped, or failed"| C["Run the game's spawn routine"]
  B -->|"Yes"| D["Keep the custom placement"]
~~~

## A candidate is not a placement

In the [preset implementation][preset], the search starts at a randomized offset in the configured list. It can revisit the list with a smaller distance window for the visibility check. [The candidate checks][checks] still reject a wrong-team spot, a blocked hull, or an opponent inside the fixed minimum distance. If the list is missing or no candidate survives, the provider returns false instead of forcing the last point it checked.

After finding a candidate, the provider returns the result of [setting the player's position][placement]. That helper checks the hull before moving the player and updates angles and velocity as part of placement. For your own mode, [check the entire player hull](../../guides/amxx-check-hull-clearance/) rather than assuming a clear sight line means they fit.

## Don't copy the override outside its call site

**Don't** skip the game routine just because the custom style is enabled. If the style doesn't place the player, no one does the normal placement work. Also don't assume that returning `0` is a general substitute for a spawn entity. The ReDeathmatch hook does that after custom placement. In the [ReGameDLL player code][spawn-call], the regular spawn call ignores the returned entity, but the [observer-entry call][observer-call] uses it to read angles. The [multiplayer Game DLL routine][game-rules] can also fire a map target attached to the original spawn point. Taking over can skip more than moving the player.

**Do** keep “not handled” as an explicit outcome, and check what each caller expects before overriding. On a private server, try a map with a valid custom point and one with no usable custom point. On the first, the custom style should place the player; on the second, the original game path should run. Also test first join and observer entry separately. ReDeathmatch's [just-connected guard][hook] is one reason the same override does not apply to every call.

[register]: https://github.com/ReDeathmatch/ReDeathmatch_AMXX/blob/ab7e43a4a54c876eac789ed2800802203c9fbc34/cstrike/addons/amxmodx/scripting/redm_spawns.sma#L66-L81
[register-impl]: https://github.com/ReDeathmatch/ReDeathmatch_AMXX/blob/ab7e43a4a54c876eac789ed2800802203c9fbc34/cstrike/addons/amxmodx/scripting/ReDeathmatch/ReDM_api.inc#L122-L165
[hook]: https://github.com/ReDeathmatch/ReDeathmatch_AMXX/blob/ab7e43a4a54c876eac789ed2800802203c9fbc34/cstrike/addons/amxmodx/scripting/ReDeathmatch/ReDM_spawn_manager.inc#L39-L83
[preset]: https://github.com/ReDeathmatch/ReDeathmatch_AMXX/blob/ab7e43a4a54c876eac789ed2800802203c9fbc34/cstrike/addons/amxmodx/scripting/redm_spawns.sma#L937-L1008
[checks]: https://github.com/ReDeathmatch/ReDeathmatch_AMXX/blob/ab7e43a4a54c876eac789ed2800802203c9fbc34/cstrike/addons/amxmodx/scripting/redm_spawns.sma#L1010-L1061
[placement]: https://github.com/ReDeathmatch/ReDeathmatch_AMXX/blob/ab7e43a4a54c876eac789ed2800802203c9fbc34/cstrike/addons/amxmodx/scripting/redm_spawns.sma#L514-L540
[spawn-call]: https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/player.cpp#L5904-L5909
[observer-call]: https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/player.cpp#L10694-L10702
[game-rules]: https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/multiplay_gamerules.cpp#L4376-L4392
