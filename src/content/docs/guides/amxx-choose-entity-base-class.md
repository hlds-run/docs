---
title: Choose a base class for a custom GoldSrc entity
description: Pick the right GameDLL factory, give a Pawn entity its own classname, and avoid using virtual hooks or private fields from the wrong C++ class.
---

If you are adding a temporary marker, you probably need a position and a way to find or remove it. If you are adding a push trigger, you need the game’s trigger behavior. These are different jobs. Pick the GameDLL class for the job **before** assigning the name your plugin uses to identify the entity.

## Creation and naming are separate operations

| Operation | What it selects or changes |
| --- | --- |
| Create with a registered name, such as `info_target` | Selects a GameDLL factory and its C++ object. In ReGameDLL_CS, `info_target` selects `CPointEntity`. |
| Set `pev_classname`, `EV_SZ_classname` or `var_classname` | Changes the string in the engine’s entity variables. Name-based searches and game logic that compares this string can change; the C++ object, its virtual table, and its private layout do not. |
| Call `DLLFunc_Spawn` or Engine `DispatchSpawn` | Runs the GameDLL spawn path on the existing object. It does not construct an object matching the new name. Some spawn methods change flags or remove the entity. |

The engine’s `edict_t` is the record behind an entity index. Its `entvars_t` contains common fields such as origin, solidity and classname. The GameDLL object has a separate private layout. A named lookup such as `get_ent_data` avoids a hardcoded offset, but you still have to supply a class that describes the actual object. Renaming a point entity to `player` will not give it `CBasePlayer` fields or make a player-only ReAPI native safe. See [Fakemeta entity gamedata](../../concepts/amxx-fakemeta-entity-gamedata/).

## Pick the least specialized class that does the job

| Need | Starting point | What to watch for |
| --- | --- | --- |
| Ordinary marker or small Pawn-owned helper | A checked `info_target` factory | Its GameDLL spawn is non-solid in the checked CS implementation. Set position, collision and cleanup deliberately; no native behavior is implied by your new classname. |
| Pawn-owned helper with no need for native spawn | `info_null`, if the target GameDLL registers it | ReGameDLL_CS and Valve HLSDK remove it from `Spawn`. Allocate it, configure it yourself, and **do not dispatch spawn**. |
| Native brush trigger, moving door or other game entity | The actual factory for that behavior | Follow the class’s initialization and keyvalue contract. For map brush entities that can include an inline BSP model. A helper renamed to a trigger is not a trigger. |

These mappings are checked against the [ReGameDLL_CS factories][cs-factories] and Valve’s Half-Life SDK ([null entity][hl-null], [point target][hl-target]). Check the GameDLL you ship for another mod. `info_null` is one useful factory, not a requirement for most entities.

~~~mermaid
flowchart LR
  accTitle: Renaming changes the label but not native entity behavior
  A["Factory: info_target"] --> B["Object: CPointEntity"]
  B --> C["New tag: trigger_push"]
  C --> D["Spawn still runs CPointEntity behavior"]
  X["Factory: trigger_push"] --> Y["Object: CTriggerPush"]
  Y --> Z["Spawn initializes a real push trigger"]
~~~

## Compare the tempting shortcut with the correct setup

| Don't do this | Do this instead | What actually goes wrong |
| --- | --- | --- |
| Create `info_target`, rename it to `trigger_push`, then dispatch Spawn. | Create `trigger_push` and initialize its actual trigger inputs. | The renamed object still dispatches `CPointEntity::Spawn`; it does not gain native push behavior. |
| Create `info_null` and dispatch Spawn to “finish” the helper. | Leave Spawn out for an intentionally Pawn-owned null helper, or use `info_target` for a normal point. | The native `CNullEntity::Spawn` removes the object. Later setters may refer to an invalid entity. |
| Create with `rg_create_entity("info_target", true)`, then set a custom classname. | Pass `false` when you intend to rename it; use an unindexed lookup for the custom name. | The old classname can leave a stale entry in the CS hash even after removal. |

## Create a named marker the plugin owns

Save as `entity_base_probe.sma`. From the console on a private test server, run `entity_base_probe`. It creates one non-solid, invisible marker at a fixed origin, finds it by its new name, then removes it. No model or per-frame callback is needed. This example assumes ReGameDLL_CS and its registered `info_target` factory. [Check the result when your plugin can encounter a missing factory](../../concepts/amxx-entity-creation-failure/), such as when it supports other mods. A Pawn return check does not catch edict exhaustion.

```pawn title="entity_base_probe.sma"
#include <amxmodx>
#include <engine>

new const MARKER_CLASS[] = "myplugin_probe_marker";

public stock const PluginName[] = "Entity base probe";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run Docs";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/guides/amxx-choose-entity-base-class/";
public stock const PluginDescription[] = "Create a non-solid entity using a known Game DLL factory.";

public plugin_init()
{
    register_srvcmd("entity_base_probe", "CommandProbeEntity");
}

public CommandProbeEntity()
{
    new marker = create_entity("info_target");
    entity_set_string(marker, EV_SZ_classname, MARKER_CLASS);
    entity_set_int(marker, EV_INT_solid, SOLID_NOT);
    entity_set_int(marker, EV_INT_movetype, MOVETYPE_NONE);
    new const Float:origin[3] = {128.0, 0.0, 0.0};
    entity_set_origin(marker, origin);

    new found = find_ent_by_class(-1, MARKER_CLASS);
    server_print("Created #%d, custom lookup #%d", marker, found);
    remove_entity(marker);
    return PLUGIN_HANDLED;
}
```

On an otherwise clean test server, the two nonzero indices should match. The origin setter updates the engine’s spatial link; writing an origin field is not a substitute when moving a linked entity. For a solid gameplay object, test the [space the object will occupy](../amxx-check-hull-clearance/) before placement.

The [Engine module][engine-create] passes the registered name to the named factory. In Fakemeta, pass a string handle with `EngFunc_CreateNamedEntity` and `EngFunc_AllocString`; the stock `fm_create_entity` wraps that sequence. In ReAPI use [`rg_create_entity`][reapi-create]. If you will rename the entity, use `rg_create_entity("info_target", false)` and search custom names without the CS classname hash table. The indexed path is for known names: ReAPI warns that changing the name after insertion leaves stale hash entries on removal.

## Read the factory, virtual hooks and lifetimes in real plugins

- **ServerSide SmokeNade:** for each custom puff, [the factory constant][smoke-base] is `info_null`; [creation][smoke-create] changes the name to `particle_smokegren` and configures model, movement and rendering without calling GameDLL `Spawn`. [The think path][smoke-think] filters by the plugin’s name and schedules work explicitly. The smoke effect is Pawn behavior, not a new GameDLL class.
- **ReDeathmatch:** [the spawn editor][redm-marker] creates `info_target`, renames it to `view_spawn`, and makes it a bounding-box marker. [Aim Barriers][redm-barrier] instead creates a real `trigger_push` and dispatches spawn. [Its Ham hook][redm-touch] targets that class’s touch behavior. In [ReGameDLL_CS][cs-trigger], the native spawn initializes the trigger and installs a Use handler; merely assigning the name would not reproduce that.
- **ChatAdditions:** [DeathMute][chat-ham] is a hook-only example: it hooks spawn and death on actual `player` objects. It does not manufacture an entity or reinterpret a custom classname as a player.

[`RegisterHamFromEntity`][ham-vtable] uses an instance to select a virtual table, not a hook exclusive to that instance. Different factory names can share a C++ class, and all objects with the hooked table can enter the callback. Use an ownership check for your own entities. A renamed object can carry your tag while keeping the original virtual behavior; the new tag also need not be a registered factory name that `RegisterHam` can instantiate. Use name-filtered Pawn callbacks for plugin-owned behavior, or hook the real GameDLL implementation when you intend to intercept engine dispatch.

## Know what costs server time

A class with more methods is not inherently slower. Unused virtual methods do not run on their own. The cost comes from the work you activate: recurring thinks, broad hooks crossing into Pawn, physics and touch checks, and entities reaching client snapshots. For a marker that holds metadata only, consider storing the data directly in Pawn instead of allocating an edict. If you do need an entity, choose the smallest appropriate behavior, schedule only the work it requires, and define cleanup for every exit path. Measure before assigning a performance win to a classname.

[cs-factories]: https://github.com/rehlds/ReGameDLL_CS/blob/1f16a7f25c14225931f8df1abc51f68d18ded839/regamedll/dlls/subs.cpp#L3-L24
[hl-null]: https://github.com/ValveSoftware/halflife/blob/b1b5cf5892918535619b2937bb927e46cb097ba1/dlls/subs.cpp#L44-L57
[hl-target]: https://github.com/ValveSoftware/halflife/blob/b1b5cf5892918535619b2937bb927e46cb097ba1/dlls/effects.cpp#L32
[engine-create]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/modules/engine/entity.cpp#L107-L120
[reapi-create]: https://github.com/rehlds/ReAPI/blob/a9d1eab79466a4db2fa55752fbc4389a2df9ae9c/reapi/extra/amxmodx/scripting/include/reapi_gamedll.inc#L418-L440
[smoke-base]: https://github.com/wopox1337/ServerSide_SmokeNade_AMXX/blob/d169de2b06dc0a4f62344c517dd895eb01a7f9d8/cstrike/addons/amxmodx/scripting/Server-Side_SmokeNade.sma#L108-L109
[smoke-create]: https://github.com/wopox1337/ServerSide_SmokeNade_AMXX/blob/d169de2b06dc0a4f62344c517dd895eb01a7f9d8/cstrike/addons/amxmodx/scripting/Server-Side_SmokeNade.sma#L208-L232
[smoke-think]: https://github.com/wopox1337/ServerSide_SmokeNade_AMXX/blob/d169de2b06dc0a4f62344c517dd895eb01a7f9d8/cstrike/addons/amxmodx/scripting/Server-Side_SmokeNade.sma#L184-L195
[redm-marker]: https://github.com/ReDeathmatch/ReDeathmatch_AMXX/blob/ab7e43a4a54c876eac789ed2800802203c9fbc34/cstrike/addons/amxmodx/scripting/redm_spawns.sma#L542-L549
[redm-barrier]: https://github.com/ReDeathmatch/ReDeathmatch_AMXX/blob/ab7e43a4a54c876eac789ed2800802203c9fbc34/cstrike/addons/amxmodx/scripting/ReDeathmatch/Features/AimBarriers.inc#L112-L120
[redm-touch]: https://github.com/ReDeathmatch/ReDeathmatch_AMXX/blob/ab7e43a4a54c876eac789ed2800802203c9fbc34/cstrike/addons/amxmodx/scripting/ReDeathmatch/Features/AimBarriers.inc#L48-L55
[cs-trigger]: https://github.com/rehlds/ReGameDLL_CS/blob/1f16a7f25c14225931f8df1abc51f68d18ded839/regamedll/dlls/triggers.cpp#L1639-L1669
[chat-ham]: https://github.com/ChatAdditions/ChatAdditions_AMXX/blob/1d864810cf136bca682e22288d9fba74e2b59264/cstrike/addons/amxmodx/scripting/ChatAdditions/Addons/CA_Addon_DeathMute.sma#L43-L49
[ham-vtable]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/plugins/include/hamsandwich.inc#L64-L77
