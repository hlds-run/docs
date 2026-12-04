---
title: ReGameDLL_CS entity classes and what to reuse
description: Find the right entity factory for a GoldSrc task, from markers and moving platforms to relays, native pickups and floating armoury items.
---

The practical question is not “How do I make an entity?” It is “Which part of this job does the GameDLL already do?” For a marker, the answer may be nothing beyond storing a position. For a pickup, it can include checking who can take it, moving an item into inventory, hiding it, and bringing it back. Choosing the right base avoids rebuilding those rules in Pawn and avoids intercepting unrelated objects just to make a custom entity behave.

This overview uses **ReGameDLL_CS 5.30.0.814**, the Counter-Strike and Condition Zero GameDLL snapshot pinned by these docs. The [factory index](../regamedll-entity-factory-index/) covers all 206 named bindings in that source and links each one to the declaration. Different mods and builds need their own check. Neither that list nor a successful creation call means an entity is a suitable standalone object for a plugin.

## Read the factory as a contract

The factory name is the first argument of [`LINK_ENTITY_TO_CLASS`][factory]. The second argument is the underlying GameDLL implementation; the third identifies the wrapper the macro asks `GetClassPtr` to allocate. Start with the second to find behavior and follow the third if you need to understand an API hook or wrapper. A classname string is useful for lookup, but changing it after creation does not change the object, its native methods, its virtual table or its private fields. Some native behavior also branches on the string, so treating it as a purely cosmetic label can be wrong.

Trace these five things in order:

1. **Factory:** Does the target GameDLL export that name, and under which build options? Is it intended for maps, for an internal helper, or for an API entry point?
2. **Inputs:** Is the entity a point or does it need a brush model from the map? Which keyvalues, flags, model, target names and resources must already be set?
3. **Initialization:** Read `KeyValue`, `Precache`, `Spawn` and `Activate`. An object allocated mid-round does not automatically pass through map loading and activation. Even a seemingly empty point class can have significant behavior if spawned.
4. **Behavior:** Read the actual `Think`, `Touch` and `Use` implementations and the callbacks installed by spawn. A virtual slot existing is not the same as the class doing useful work in it.
5. **Lifetime:** Check who removes or hides it, what happens on round restart, and whether it can create another entity. When a plugin and the GameDLL both think they own replacement, duplicate pickups are an expected failure mode.

## Markers and spawn points: use the least behavior you need

`info_target` is a good starting point for a custom marker. ReGameDLL maps it to `CPointEntity`, which sets non-solid behavior on spawn. Several factory names share that class, including `info_landmark` and `info_player_start`. Their purpose can still differ because other code looks up names separately. A `CPointEntity` called `info_player_start` may be considered by game rules where a point named `my_plugin_marker` would not. Choose an unambiguous custom name if the point belongs only to your plugin. [Factory mappings and spawn behavior][points]

`info_null` is different: its spawn removes it. It can serve as an allocated helper if you deliberately leave native spawn out and own configuration and cleanup. [ServerSide SmokeNade][smoke] does that for its visual puffs; [ReDeathmatch][redm-marker] uses `info_target` instead for spawn-editor previews. If all you need is a coordinate for later, a Pawn array can avoid allocating any entity. For a real movement destination, an origin and valid floor are separate from [whether a player hull fits](../../guides/amxx-check-hull-clearance/).

## Triggers and moving geometry: do not clone a map feature in Pawn

A touch volume has more than coordinates. `trigger_push` has native trigger setup and a touch path for applying movement. [ReDeathmatch Aim Barriers][redm-barrier] starts from that actual factory and initializes it before setting size. A point renamed to `trigger_push` would still have the point’s behavior. Conversely, an invisible lookup marker does not need push behavior or native touch logic just because another plugin uses that class successfully. [Trigger implementation][push]

A moving platform makes the distinction easier to see. A `func_train` follows a chain of points through target names. A real `path_corner` accepts a `wait` key, stores it in its own private field, and returns it through `GetDelay`. The train calls that method when choosing its next point. A plain `info_target` can carry the same target name and position, but has no `CPathCorner` wait field; renaming it does not add a station stop. On a test map, put a two-second wait at one stop and compare a real path corner with a plain point at the same coordinates. Watch the dwell time, not just whether the train can find the point. Keep the train’s brush model and route the same between runs. [Corner keyvalues][corner], [train route and arrival][train]

`func_rotating` is for rotating brush geometry. It owns start/stop behavior and initialization for a brush model. Do not select it just because you want a point model to spin. `func_illusionary` is another useful contrast: visual brush geometry is not the same job as moving, colliding geometry. Read which solid type the class sets, and supply the inline map model when the contract requires one. [Brush implementations][brushes]

## Relay, sequence, and effects: give the map a job it already knows

For pressing a button and activating a map target, look at `trigger_relay`. Its native Use handler relays a configured state to its targets and can remove a one-shot relay. Choose `multi_manager` when you need several targets activated at separate delays. It keeps its own timing state and schedules work when activated. This is a useful split for opening a door, displaying a message and then starting a platform. It is not a generic Pawn job queue; when the delayed action calls back into your plugin or belongs to a player session, use [plugin task ownership](../../guides/amxx-player-task-ids/) instead. [Relay][relay], [multi-manager sequencing][manager]

An `env_sprite` is more than a point holding a model name. The GameDLL prepares the sprite’s frame range and can turn it on and advance frames when animation is configured. Pick it for a switchable map sign or ambient visual with native sprite animation. Do not treat it as a replacement for every short-lived visual: where supported, a transient visual message can avoid keeping an entity alive. Check which clients need the effect and whether it must still be visible to someone who connects later. [Sprite initialization][sprite], [sprite activation][sprite-on]

## Pickups: native collection, physics, and cosmetics are different jobs

| You need | Start here | Native behavior you get |
| --- | --- | --- |
| A placed pickup chosen by the map | `armoury_entity` | Selects its world model and item, handles touch and item count, and participates in armoury round handling. |
| A floating armoury pickup | `item_airbox` | Reuses the armoury pickup, uses no-clip motion, can bob vertically and can attach a sprite. |
| A dropped item container | `weaponbox` or the supported creation helper | Holds actual inventory items; the box’s touch path handles transfer. An empty box with a model is not a pickup containing a weapon. |
| A respawning health, equipment, weapon or ammo placement | The actual supported `item_*`, `weapon_*` or `ammo_*` factory | Goes through the relevant GameRules respawn path when eligible. An armoury reset is not the same mechanism. |

`item_airbox` is the useful example for a display pickup that hangs in the air and spins. Its `Spawn` calls the armoury spawn first, then picks `MOVETYPE_NOCLIP`. With positive `flyup` and a sufficient `delay`, its think alternates vertical velocity. Rotation is independent: the [editor definition][airbox-fgd] supplies angular velocity through the `avelocity` key, and [ReHLDS no-clip physics][noclip] advances the angles. Those editor defaults are not automatically inserted when Pawn allocates the factory at runtime. Set the applicable keyvalues before native spawn and ensure any custom sprite is precached. The class handles the bobbing, and the engine handles rotating; a Pawn loop that updates origin and angles every tick would duplicate existing work. [Airbox implementation][airbox]

A plain `weaponbox` does not come with that hover preset. Its spawn selects toss physics and trigger solidity; the class also has a specific touch and inventory path. Start with the correct gameplay object if the player needs to pick up a real item. A purely decorative preview does not need an inventory container. [Weapon box spawn and touch][box]

### Case study: let GameRules respawn the items

For a legacy CSDM-style item mode, a sensible boundary is for the plugin to load placement data and choose which entities to create, while ReGameDLL performs the ordinary pickup and respawn. The [BAILOPAN CSDM 2.1.2 release][csdm] is the historical context. The native migration depends on two distinct changes: [PR #982][respawn-fix] corrects weapon and ammo respawn behavior, and [Sergey Shorokhov’s PR #983][cvars-pr] exposes three timing controls, as documented in the 5.28.0.756 changelog:

| ConVar | Shipped default | Applies to |
| --- | ---: | --- |
| `mp_item_respawn_time` | 30 seconds | Items that use the item respawn path, such as health or armor |
| `mp_weapon_respawn_time` | 20 seconds | Weapons that use the weapon respawn path |
| `mp_ammo_respawn_time` | 20 seconds | Ammo entities that use the ammo respawn path |

[Shipped configuration][config], [multiplayer GameRules][respawn]

A value of zero removes the configured delay; it is not a general “never respawn” setting. Eligibility is a separate check, including `SF_NORESPAWN`. The ConVars are global per category, not settings for one specific map entity. They do not substitute for the armoury’s own count and round-reset behavior or change the lifetime of every dropped weapon box. A plugin that already owns respawn must stop scheduling its own replacement for the placements moved to GameRules. When a respawn path uses the entity’s classname to recreate it, keep that classname valid and store your plugin-identifying metadata separately. [Weapon recreation][weapon-respawn]

To check a migration, put one standard item in a test area, pick it up, and watch it return once at the configured interval. Repeat with a weapon and ammo separately; try one no-respawn placement and a round restart. Compare on the exact build and game mode you ship. The purpose is to keep one owner for each behavior, not to infer a performance gain without measuring.

~~~mermaid
flowchart TD
  accTitle: A map pickup should have one owner for respawn
  A["Plugin chooses a placement"] --> B["Create the real pickup class"]
  B --> C["GameDLL handles pickup and checks eligibility"]
  C --> D["GameRules schedules eligible respawn using its ConVar"]
  C -.-> E["Do not also schedule a Pawn replacement"]
~~~

## What not to rebuild in Pawn

- **Floating pickup:** Don't invent a periodic position-and-angle loop for a standard floating armoury pickup. Use `item_airbox` with its bob settings and `avelocity`. A temporary visual with no item to collect is a different job; it need not have inventory behavior.
- **Respawning pickup:** Don't start a replacement timer while the same placement is eligible for native respawn. Configure the relevant ConVar or explicitly own replacement through your plugin, not both. On the test map a duplicate pickup after one collection means both owners acted.
- **Train waypoint:** Don't rename `info_target` to `path_corner` and expect the `wait` key to work. Use the real path-corner factory when the train must pause. On a paired route test the plain point can still be found by targetname, but it does not supply the desired dwell time.

## Find the right entry without guessing from its prefix

For the Pawn creation and lookup sequence, see [Choose an entity base class](../../guides/amxx-choose-entity-base-class/).

The [complete index](../regamedll-entity-factory-index/) lists every source binding in the pinned snapshot, including aliases, training and legacy entries, and build-conditional symbols. It intentionally excludes C++ types with no named factory and does not present internal types such as `worldspawn`, `player`, `bot` or `DelayedUse` as plugin spawn recipes. The [FGD][fgd] is useful for seeing what the map editor exposes; it is not automatic initialization, and missing editor metadata does not prove a name is unavailable.

If you remember what should happen rather than what it is called, start with the family that owns the behavior: triggers for contact or sequences, path and brush entities for map movement, sprite or sound classes for visual and audio effects, and GameRules-backed pickups for inventory. Read the source before deciding to write a new callback.

[factory]: https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/util.h#L99-L104
[points]: https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/subs.cpp#L3-L24
[smoke]: https://github.com/wopox1337/ServerSide_SmokeNade_AMXX/blob/d169de2b06dc0a4f62344c517dd895eb01a7f9d8/cstrike/addons/amxmodx/scripting/Server-Side_SmokeNade.sma#L208-L232
[redm-marker]: https://github.com/ReDeathmatch/ReDeathmatch_AMXX/blob/ab7e43a4a54c876eac789ed2800802203c9fbc34/cstrike/addons/amxmodx/scripting/redm_spawns.sma#L542-L549
[redm-barrier]: https://github.com/ReDeathmatch/ReDeathmatch_AMXX/blob/ab7e43a4a54c876eac789ed2800802203c9fbc34/cstrike/addons/amxmodx/scripting/ReDeathmatch/Features/AimBarriers.inc#L112-L120
[push]: https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/triggers.cpp#L1639-L1692
[corner]: https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/pathcorner.cpp#L8-L40
[train]: https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/plats.cpp#L619-L726
[brushes]: https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/bmodels.cpp
[relay]: https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/triggers.cpp#L127-L181
[manager]: https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/triggers.cpp#L289-L400
[sprite]: https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/effects.cpp#L1180-L1225
[sprite-on]: https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/effects.cpp#L1320-L1347
[airbox-fgd]: https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/extra/Toolkit/GameDefinitionFile/regamedll-cs.fgd#L3084-L3089
[airbox]: https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/addons/item_airbox.cpp
[noclip]: https://github.com/rehlds/ReHLDS/blob/196300131858d1e087267fb2fb60cb935f8f8873/rehlds/engine/sv_phys.cpp#L959-L973
[box]: https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/weapons.cpp#L1894-L2029
[csdm]: https://forums.alliedmods.net/archive/index.php/t-79583.html
[cvars-pr]: https://github.com/rehlds/ReGameDLL_CS/pull/983
[respawn-fix]: https://github.com/rehlds/ReGameDLL_CS/pull/982
[config]: https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/dist/game.cfg#L607-L623
[respawn]: https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/multiplay_gamerules.cpp#L4212-L4335
[weapon-respawn]: https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/weapons.cpp
[fgd]: https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/extra/Toolkit/GameDefinitionFile/regamedll-cs.fgd
