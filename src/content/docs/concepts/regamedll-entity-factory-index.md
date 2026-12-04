---
title: ReGameDLL_CS entity factory index
description: All 206 named entity factories in the pinned ReGameDLL_CS snapshot, with class mappings, purpose and source links.
tableOfContents:
  maxHeadingLevel: 2
---

Use the [entity class overview](../regamedll-entity-classes/) to choose a class by behavior. This companion index is for looking up an exact name. It covers **206 bindings / 189 underlying classes** found in `LINK_ENTITY_TO_CLASS` calls in the [5.30.0.814 source snapshot](https://github.com/rehlds/ReGameDLL_CS/tree/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll). The two C++ names are the macro's implementation and wrapper arguments, not two separate entities.

These are named source bindings, not a promise that they're safe to instantiate or callable on every build. The `bot` binding is guarded by `REGAMEDLL_ADD`; several entries are internal helpers, legacy compatibility entities, or depend on map geometry or resources. Types allocated directly in C++ without a named binding are not listed. Verify the actual build, initialization and ownership before using a factory.

## World, markers and map setup

| Classname | GameDLL class / wrapper | Role |
| --- | --- | --- |
| [`info_bomb_target`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/subs.cpp#L24) | `CPointEntity` / `CCSPointEntity` | Point bomb target; separate from the brush bomb target. |
| [`info_hostage_rescue`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/subs.cpp#L23) | `CPointEntity` / `CCSPointEntity` | Point marker for hostage rescue; not the brush rescue volume. |
| [`info_intermission`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/effects.cpp#L2106) | `CInfoIntermission` / `CCSInfoIntermission` | Viewpoint for the intermission camera. |
| [`info_landmark`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/subs.cpp#L21) | `CPointEntity` / `CCSPointEntity` | Named point used by connected-map logic. |
| [`info_map_parameters`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/mapinfo.cpp#L93) | `CMapInfo` / `CCSMapInfo` | Map-level buying and bomb radius parameters. |
| [`info_null`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/subs.cpp#L15) | `CNullEntity` / `CCSNullEntity` | Removes itself on native spawn; an unspawned helper is a separate use. |
| [`info_player_deathmatch`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/subs.cpp#L18) | `CBaseDMStart` / `CCSDMStart` | Terrorist start position in CS. |
| [`info_player_start`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/subs.cpp#L19) | `CPointEntity` / `CCSPointEntity` | Counter-Terrorist start position in CS. |
| [`info_spawn_point`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/bot/cs_bot_manager.cpp#L1159) | `CPointEntity` / `CCSPointEntity` | Internal point used in the bot manager’s spawning code; not the ordinary CT/T map start. |
| [`info_target`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/subs.cpp#L22) | `CPointEntity` / `CCSPointEntity` | Generic named point for lookup or targeting. |
| [`info_teleport_destination`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/triggers.cpp#L1868) | `CPointEntity` / `CCSPointEntity` | Named point and orientation for a teleport destination. |
| [`info_vip_start`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/subs.cpp#L20) | `CBaseDMStart` / `CCSDMStart` | VIP starting position. |
| [`worldspawn`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/world.cpp#L208) | `CWorld` / `CCSWorld` | Initializes the BSP world and its resources; engine-owned. |

## Moving geometry and paths

| Classname | GameDLL class / wrapper | Role |
| --- | --- | --- |
| [`func_breakable`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/func_break.cpp#L89) | `CBreakable` / `CCSBreakable` | Breakable brush with material-specific effects and target output. |
| [`func_conveyor`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/bmodels.cpp#L105) | `CFuncConveyor` / `CCSFuncConveyor` | Brush with conveyor direction and speed. |
| [`func_door`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/doors.cpp#L187) | `CBaseDoor` / `CCSDoor` | Sliding door with travel and return logic. |
| [`func_door_rotating`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/doors.cpp#L876) | `CRotDoor` / `CCSRotDoor` | Door rotating around a pivot. |
| [`func_friction`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/triggers.cpp#L9) | `CFrictionModifier` / `CCSFrictionModifier` | Volume that changes movement friction on contact. |
| [`func_guntarget`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/plats.cpp#L2045) | `CGunTarget` / `CCSGunTarget` | Damageable moving map target following a path. |
| [`func_illusionary`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/bmodels.cpp#L152) | `CFuncIllusionary` / `CCSFuncIllusionary` | Visible brush without solid collision. |
| [`func_ladder`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/triggers.cpp#L1607) | `CLadder` / `CCSLadder` | Brush volume defining a ladder. |
| [`func_monsterclip`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/bmodels.cpp#L184) | `CFuncMonsterClip` / `CCSFuncMonsterClip` | Collision brush intended for monsters, not players. |
| [`func_pendulum`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/bmodels.cpp#L694) | `CPendulum` / `CCSPendulum` | Swinging brush with native rotation behavior. |
| [`func_plat`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/plats.cpp#L192) | `CFuncPlat` / `CCSFuncPlat` | Moving lift. |
| [`func_platrot`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/plats.cpp#L477) | `CFuncPlatRot` / `CCSFuncPlatRot` | Lift with rotation during its travel. |
| [`func_pushable`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/func_break.cpp#L883) | `CPushable` / `CCSPushable` | Movable brush with push behavior and optional breakability. |
| [`func_rotating`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/bmodels.cpp#L207) | `CFuncRotating` / `CCSFuncRotating` | Reusable rotating brush with axis and speed controls. |
| [`func_trackautochange`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/plats.cpp#L1949) | `CFuncTrackAuto` / `CCSFuncTrackAuto` | Automatically operated track transfer platform. |
| [`func_trackchange`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/plats.cpp#L1610) | `CFuncTrackChange` / `CCSFuncTrackChange` | Moving transfer platform for a track train. |
| [`func_tracktrain`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/plats.cpp#L910) | `CFuncTrackTrain` / `CCSFuncTrackTrain` | Track-following vehicle driven by path tracks. |
| [`func_train`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/plats.cpp#L561) | `CFuncTrain` / `CCSFuncTrain` | Brush mover following a chain of named path corners. |
| [`func_traincontrols`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/plats.cpp#L1563) | `CFuncTrainControls` / `CCSFuncTrainControls` | Defines the control area for a track train. |
| [`func_vehicle`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/vehicle.cpp#L20) | `CFuncVehicle` / `CCSFuncVehicle` | Player-controlled CS vehicle. |
| [`func_vehiclecontrols`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/vehicle.cpp#L983) | `CFuncVehicleControls` / `CCSFuncVehicleControls` | Defines the control area for a vehicle. |
| [`func_wall`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/bmodels.cpp#L9) | `CFuncWall` / `CCSFuncWall` | Solid brush driven by map inputs for texture toggling. |
| [`func_wall_toggle`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/bmodels.cpp#L33) | `CFuncWallToggle` / `CCSFuncWallToggle` | Brush wall that can be hidden and made non-solid. |
| [`func_water`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/doors.cpp#L190) | `CBaseDoor` / `CCSDoor` | Water brush driven by the door implementation; classname can affect behavior. |
| [`momentary_door`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/doors.cpp#L995) | `CMomentaryDoor` / `CCSMomentaryDoor` | Door positioned by a proportional control signal. |
| [`path_corner`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/pathcorner.cpp#L8) | `CPathCorner` / `CCSPathCorner` | Route waypoint carrying its own dwell time and next target. |
| [`path_track`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/pathcorner.cpp#L39) | `CPathTrack` / `CCSPathTrack` | Linked route node with alternate-path and enable state. |

## Buttons, triggers and map logic

| Classname | GameDLL class / wrapper | Role |
| --- | --- | --- |
| [`button_target`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/buttons.cpp#L1279) | `CButtonTarget` / `CCSButtonTarget` | Brush target activated through use or damage. |
| [`DelayedUse`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/subs.cpp#L170) | `CBaseDelay` / `CCSDelay` | GameDLL helper that carries a delayed target activation. |
| [`env_global`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/buttons.cpp#L18) | `CEnvGlobal` / `CCSEnvGlobal` | Stores or changes a named global state. |
| [`fireanddie`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/triggers.cpp#L1174) | `CFireAndDie` / `CCSFireAndDie` | Helper for delayed target firing across a level transition. |
| [`func_button`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/buttons.cpp#L438) | `CBaseButton` / `CCSButton` | Brush button with native travel and target activation. |
| [`func_rot_button`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/buttons.cpp#L843) | `CRotButton` / `CCSRotButton` | Rotating variant of a brush button. |
| [`momentary_rot_button`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/buttons.cpp#L931) | `CMomentaryRotButton` / `CCSMomentaryRotButton` | Rotary control producing a proportional signal. |
| [`multi_manager`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/triggers.cpp#L179) | `CMultiManager` / `CCSMultiManager` | Schedules multiple map-target activations from one input. |
| [`multisource`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/buttons.cpp#L111) | `CMultiSource` / `CCSMultiSource` | Combines multiple input states into a map master. |
| [`point_clientcommand`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/addons/point_command.cpp#L43) | `CPointClientCommand` / `CCSPointClientCommand` | Dispatches map-configured client commands; not a general plugin helper. |
| [`point_servercommand`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/addons/point_command.cpp#L81) | `CPointServerCommand` / `CCSPointServerCommand` | Dispatches map-configured server commands; trusted maps only. |
| [`target_cdaudio`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/triggers.cpp#L661) | `CTargetCDAudio` / `CCSTargetCDAudio` | Point-based CD track control. |
| [`trigger`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/triggers.cpp#L456) | `CBaseTrigger` / `CCSTrigger` | Base brush-trigger binding; use a concrete trigger for a specific behavior. |
| [`trigger_auto`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/triggers.cpp#L52) | `CAutoTrigger` / `CCSAutoTrigger` | Triggers map targets automatically during initialization. |
| [`trigger_autosave`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/triggers.cpp#L2074) | `CTriggerSave` / `CCSTriggerSave` | Legacy touch volume for saving game progress. |
| [`trigger_camera`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/triggers.cpp#L2242) | `CTriggerCamera` / `CCSTriggerCamera` | Changes a player’s view to a map camera. |
| [`trigger_cdaudio`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/triggers.cpp#L563) | `CTriggerCDAudio` / `CCSTriggerCDAudio` | Touch-triggered CD track control. |
| [`trigger_changelevel`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/triggers.cpp#L1202) | `CChangeLevel` / `CCSChangeLevel` | Starts a named level transition, optionally with a landmark. |
| [`trigger_changetarget`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/triggers.cpp#L2188) | `CTriggerChangeTarget` / `CCSTriggerChangeTarget` | Changes another entity’s target link when used. |
| [`trigger_counter`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/triggers.cpp#L1143) | `CTriggerCounter` / `CCSTriggerCounter` | Fires after a configured number of activations. |
| [`trigger_endsection`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/triggers.cpp#L2102) | `CTriggerEndSection` / `CCSTriggerEndSection` | Legacy touch volume that ends a game section. |
| [`trigger_gravity`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/triggers.cpp#L2166) | `CTriggerGravity` / `CCSTriggerGravity` | Sets gravity on a qualifying player touch. |
| [`trigger_hurt`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/triggers.cpp#L716) | `CTriggerHurt` / `CCSTriggerHurt` | Touch volume applying damage or healing according to setup. |
| [`trigger_monsterjump`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/triggers.cpp#L506) | `CTriggerMonsterJump` / `CCSTriggerMonsterJump` | Jump volume for monsters. |
| [`trigger_multiple`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/triggers.cpp#L963) | `CTriggerMultiple` / `CCSTriggerMultiple` | Repeatable touch activation volume. |
| [`trigger_once`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/triggers.cpp#L1005) | `CTriggerOnce` / `CCSTriggerOnce` | Single-use touch activation volume. |
| [`trigger_push`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/triggers.cpp#L1639) | `CTriggerPush` / `CCSTriggerPush` | Applies native push movement to qualifying touches. |
| [`trigger_random`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/addons/trigger_random.cpp#L30) | `CTriggerRandom` / `CCSTriggerRandom` | Selects targets through the random trigger implementation. |
| [`trigger_random_time`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/addons/trigger_random.cpp#L31) | `CTriggerRandom` / `CCSTriggerRandom` | Enables timed random firing through classname-specific spawn setup. |
| [`trigger_random_unique`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/addons/trigger_random.cpp#L32) | `CTriggerRandom` / `CCSTriggerRandom` | Enables unique random selections through classname-specific spawn setup. |
| [`trigger_relay`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/triggers.cpp#L127) | `CTriggerRelay` / `CCSTriggerRelay` | Forwards a configured use state to map targets. |
| [`trigger_setorigin`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/addons/trigger_setorigin.cpp#L21) | `CTriggerSetOrigin` / `CCSTriggerSetOrigin` | Moves or rotates target entities relative to a reference. |
| [`trigger_teleport`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/triggers.cpp#L1840) | `CTriggerTeleport` / `CCSTriggerTeleport` | Teleports qualifying touches to its named destination. |
| [`trigger_transition`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/triggers.cpp#L1159) | `CTriggerVolume` / `CCSTriggerVolume` | Marks a map transition volume. |

## Counter-Strike objectives, actors and game rules

| Classname | GameDLL class / wrapper | Role |
| --- | --- | --- |
| [`bot`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/bot/cs_bot.cpp#L35) | `CCSBot` / `CAPI_CSBot` | Bot virtual-table access for integrations; exposed under REGAMEDLL_ADD. |
| [`func_bomb_target`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/triggers.cpp#L1906) | `CBombTarget` / `CCSBombTarget` | Brush bomb-plant zone. |
| [`func_buyzone`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/triggers.cpp#L1869) | `CBuyZone` / `CCSBuyZone` | Brush buy zone. |
| [`func_escapezone`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/triggers.cpp#L2000) | `CEscapeZone` / `CCSEscapeZone` | Escape-scenario volume. |
| [`func_grencatch`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/training_gamerules.cpp#L297) | `CBaseGrenCatch` / `CCSGrenCatch` | Training-mode grenade detection volume. |
| [`func_hostage_rescue`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/triggers.cpp#L1979) | `CHostageRescue` / `CCSHostageRescue` | Brush hostage rescue zone. |
| [`func_vip_safetyzone`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/triggers.cpp#L2046) | `CVIP_SafetyZone` / `CCSVIP_SafetyZone` | VIP escape volume. |
| [`func_weaponcheck`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/training_gamerules.cpp#L426) | `CFuncWeaponCheck` / `CCSFuncWeaponCheck` | Training logic that checks a player’s held equipment. |
| [`game_counter`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/maprules.cpp#L479) | `CGameCounter` / `CCSGameCounter` | Tracks a value and triggers targets at its limit. |
| [`game_counter_set`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/maprules.cpp#L525) | `CGameCounterSet` / `CCSGameCounterSet` | Sends a configured value to another game rule entity. |
| [`game_end`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/maprules.cpp#L92) | `CGameEnd` / `CCSGameEnd` | Requests the end of the game. |
| [`game_player_equip`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/maprules.cpp#L540) | `CGamePlayerEquip` / `CCSGamePlayerEquip` | Gives map-configured items to a player. |
| [`game_player_hurt`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/maprules.cpp#L456) | `CGamePlayerHurt` / `CCSGamePlayerHurt` | Applies a configured health change to a player on use. |
| [`game_player_team`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/maprules.cpp#L609) | `CGamePlayerTeam` / `CCSGamePlayerTeam` | Changes a player’s team through map logic. |
| [`game_score`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/maprules.cpp#L53) | `CGameScore` / `CCSGameScore` | Changes a player or team score on use. |
| [`game_team_master`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/maprules.cpp#L228) | `CGameTeamMaster` / `CCSGameTeamMaster` | Master condition based on team affiliation. |
| [`game_team_set`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/maprules.cpp#L338) | `CGameTeamSet` / `CCSGameTeamSet` | Changes team selection used by a team master. |
| [`game_text`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/maprules.cpp#L109) | `CGameText` / `CCSGameText` | Displays map-defined HUD text. |
| [`game_zone_player`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/maprules.cpp#L370) | `CGamePlayerZone` / `CCSGamePlayerZone` | Checks which players are inside its volume and fires outputs. |
| [`hostage_entity`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/hostage/hostage.cpp#L195) | `CHostage` / `CCSHostage` | Counter-Strike hostage behavior. |
| [`monster_hevsuit_dead`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/player.cpp#L8760) | `CDeadHEV` / `CCSDeadHEV` | Decorative HEV corpse, not a live actor. |
| [`monster_scientist`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/hostage/hostage.cpp#L196) | `CHostage` / `CCSHostage` | Alias for the CS hostage implementation, not Half-Life scientist AI. |
| [`player`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/player.cpp#L85) | `CBasePlayer` / `CCSPlayer` | Player object created through the engine’s client lifecycle. |
| [`player_loadsaved`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/revert_saved.cpp#L37) | `CRevertSaved` / `CCSRevertSaved` | Legacy saved-game revert sequence. |
| [`player_weaponstrip`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/player.cpp#L8801) | `CStripWeapons` / `CCSStripWeapons` | Removes equipment from a selected player. |

## Inventory, pickups and chargers

| Classname | GameDLL class / wrapper | Role |
| --- | --- | --- |
| [`ammo_338magnum`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/ammo.cpp#L208) | `C338MagnumAmmo` / `CCS338MagnumAmmo` | Native 338magnum ammo pickup. |
| [`ammo_357sig`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/ammo.cpp#L238) | `C357SIGAmmo` / `CCS357SIGAmmo` | Native 357sig ammo pickup. |
| [`ammo_45acp`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/ammo.cpp#L178) | `C45ACPAmmo` / `CCS45ACPAmmo` | Native 45acp ammo pickup. |
| [`ammo_50ae`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/ammo.cpp#L193) | `C50AEAmmo` / `CCS50AEAmmo` | Native 50ae ammo pickup. |
| [`ammo_556nato`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/ammo.cpp#L133) | `C556NatoAmmo` / `CCS556NatoAmmo` | Native 556 NATO ammo pickup. |
| [`ammo_556natobox`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/ammo.cpp#L148) | `C556NatoBoxAmmo` / `CCS556NatoBoxAmmo` | Native 556 NATO box ammo pickup. |
| [`ammo_57mm`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/ammo.cpp#L223) | `C57MMAmmo` / `CCS57MMAmmo` | Native 57mm ammo pickup. |
| [`ammo_762nato`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/ammo.cpp#L163) | `C762NatoAmmo` / `CCS762NatoAmmo` | Native 762 NATO ammo pickup. |
| [`ammo_9mm`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/ammo.cpp#L103) | `C9MMAmmo` / `CCS9MMAmmo` | Native 9mm ammo pickup. |
| [`ammo_buckshot`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/ammo.cpp#L118) | `CBuckShotAmmo` / `CCSBuckShotAmmo` | Native buckshot ammo pickup. |
| [`armoury_entity`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/weapons.cpp#L2853) | `CArmoury` / `CCSArmoury` | Finite-stock CS pickup with map-selected item type. |
| [`env_beverage`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/effects.cpp#L2000) | `CEnvBeverage` / `CCSEnvBeverage` | Dispenses a soda item on use. |
| [`func_healthcharger`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/healthkit.cpp#L63) | `CWallHealth` / `CCSWallHealth` | Wall-mounted health charger. |
| [`func_recharge`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/h_battery.cpp#L13) | `CRecharge` / `CCSRecharge` | Wall-mounted suit charger. |
| [`grenade`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/ggrenade.cpp#L22) | `CGrenade` / `CCSGrenade` | Thrown object implementation; distinct from the inventory grenade factories. |
| [`item_airbox`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/addons/item_airbox.cpp#L21) | `CItemAirBox` / `CCSItemAirBox` | Floating armoury pickup with optional bobbing and attached sprite. |
| [`item_airtank`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/airtank.cpp#L8) | `CAirtank` / `CCSAirtank` | Legacy refillable air tank. |
| [`item_antidote`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/items.cpp#L276) | `CItemAntidote` / `CCSItemAntidote` | Legacy antidote pickup. |
| [`item_assaultsuit`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/items.cpp#L460) | `CItemAssaultSuit` / `CCSItemAssaultSuit` | CS armor and helmet pickup. |
| [`item_battery`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/items.cpp#L249) | `CItemBattery` / `CCSItemBattery` | Armor battery pickup. |
| [`item_healthkit`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/healthkit.cpp#L3) | `CHealthKit` / `CCSHealthKit` | Health pickup with native touch and respawn contract. |
| [`item_kevlar`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/items.cpp#L411) | `CItemKevlar` / `CCSItemKevlar` | CS armor pickup. |
| [`item_longjump`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/items.cpp#L357) | `CItemLongJump` / `CCSItemLongJump` | Legacy long-jump module pickup. |
| [`item_security`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/items.cpp#L315) | `CItemSecurity` / `CCSItemSecurity` | Legacy security item pickup. |
| [`item_sodacan`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/effects.cpp#L2042) | `CItemSoda` / `CCSItemSoda` | Dispensed pickup linked to its beverage source. |
| [`item_suit`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/items.cpp#L187) | `CItemSuit` / `CCSItemSuit` | HEV suit pickup from the inherited Half-Life item family. |
| [`item_thighpack`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/items.cpp#L497) | `CItemThighPack` / `CCSItemThighPack` | CS defuse kit pickup. |
| [`weapon_ak47`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/wpn_shared/wpn_ak47.cpp#L3) | `CAK47` / `CCSAK47` | Native CS inventory item; use this factory rather than retagging a different item. |
| [`weapon_aug`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/wpn_shared/wpn_aug.cpp#L3) | `CAUG` / `CCSAUG` | Native CS inventory item; use this factory rather than retagging a different item. |
| [`weapon_awp`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/wpn_shared/wpn_awp.cpp#L3) | `CAWP` / `CCSAWP` | Native CS inventory item; use this factory rather than retagging a different item. |
| [`weapon_c4`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/wpn_shared/wpn_c4.cpp#L3) | `CC4` / `CCSC4` | Native CS inventory item; use this factory rather than retagging a different item. |
| [`weapon_deagle`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/wpn_shared/wpn_deagle.cpp#L3) | `CDEAGLE` / `CCSDEAGLE` | Native CS inventory item; use this factory rather than retagging a different item. |
| [`weapon_elite`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/wpn_shared/wpn_elite.cpp#L3) | `CELITE` / `CCSELITE` | Native CS inventory item; use this factory rather than retagging a different item. |
| [`weapon_famas`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/wpn_shared/wpn_famas.cpp#L3) | `CFamas` / `CCSFamas` | Native CS inventory item; use this factory rather than retagging a different item. |
| [`weapon_fiveseven`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/wpn_shared/wpn_fiveseven.cpp#L3) | `CFiveSeven` / `CCSFiveSeven` | Native CS inventory item; use this factory rather than retagging a different item. |
| [`weapon_flashbang`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/wpn_shared/wpn_flashbang.cpp#L3) | `CFlashbang` / `CCSFlashbang` | Native CS inventory item; use this factory rather than retagging a different item. |
| [`weapon_g3sg1`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/wpn_shared/wpn_g3sg1.cpp#L3) | `CG3SG1` / `CCSG3SG1` | Native CS inventory item; use this factory rather than retagging a different item. |
| [`weapon_galil`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/wpn_shared/wpn_galil.cpp#L3) | `CGalil` / `CCSGalil` | Native CS inventory item; use this factory rather than retagging a different item. |
| [`weapon_glock18`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/wpn_shared/wpn_glock18.cpp#L3) | `CGLOCK18` / `CCSGLOCK18` | Native CS inventory item; use this factory rather than retagging a different item. |
| [`weapon_hegrenade`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/wpn_shared/wpn_hegrenade.cpp#L3) | `CHEGrenade` / `CCSHEGrenade` | Native CS inventory item; use this factory rather than retagging a different item. |
| [`weapon_knife`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/wpn_shared/wpn_knife.cpp#L3) | `CKnife` / `CCSKnife` | Native CS inventory item; use this factory rather than retagging a different item. |
| [`weapon_m249`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/wpn_shared/wpn_m249.cpp#L3) | `CM249` / `CCSM249` | Native CS inventory item; use this factory rather than retagging a different item. |
| [`weapon_m3`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/wpn_shared/wpn_m3.cpp#L5) | `CM3` / `CCSM3` | Native CS inventory item; use this factory rather than retagging a different item. |
| [`weapon_m4a1`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/wpn_shared/wpn_m4a1.cpp#L3) | `CM4A1` / `CCSM4A1` | Native CS inventory item; use this factory rather than retagging a different item. |
| [`weapon_mac10`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/wpn_shared/wpn_mac10.cpp#L3) | `CMAC10` / `CCSMAC10` | Native CS inventory item; use this factory rather than retagging a different item. |
| [`weapon_mp5navy`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/wpn_shared/wpn_mp5navy.cpp#L3) | `CMP5N` / `CCSMP5N` | Native CS inventory item; use this factory rather than retagging a different item. |
| [`weapon_p228`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/wpn_shared/wpn_p228.cpp#L3) | `CP228` / `CCSP228` | Native CS inventory item; use this factory rather than retagging a different item. |
| [`weapon_p90`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/wpn_shared/wpn_p90.cpp#L3) | `CP90` / `CCSP90` | Native CS inventory item; use this factory rather than retagging a different item. |
| [`weapon_scout`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/wpn_shared/wpn_scout.cpp#L3) | `CSCOUT` / `CCSSCOUT` | Native CS inventory item; use this factory rather than retagging a different item. |
| [`weapon_sg550`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/wpn_shared/wpn_sg550.cpp#L3) | `CSG550` / `CCSSG550` | Native CS inventory item; use this factory rather than retagging a different item. |
| [`weapon_sg552`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/wpn_shared/wpn_sg552.cpp#L3) | `CSG552` / `CCSSG552` | Native CS inventory item; use this factory rather than retagging a different item. |
| [`weapon_shield`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/player.cpp#L3326) | `CWShield` / `CCSShield` | CS shield pickup, with a different implementation from ordinary weapons. |
| [`weapon_smokegrenade`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/wpn_shared/wpn_smokegrenade.cpp#L3) | `CSmokeGrenade` / `CCSSmokeGrenade` | Native CS inventory item; use this factory rather than retagging a different item. |
| [`weapon_tmp`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/wpn_shared/wpn_tmp.cpp#L3) | `CTMP` / `CCSTMP` | Native CS inventory item; use this factory rather than retagging a different item. |
| [`weapon_ump45`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/wpn_shared/wpn_ump45.cpp#L3) | `CUMP45` / `CCSUMP45` | Native CS inventory item; use this factory rather than retagging a different item. |
| [`weapon_usp`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/wpn_shared/wpn_usp.cpp#L3) | `CUSP` / `CCSUSP` | Native CS inventory item; use this factory rather than retagging a different item. |
| [`weapon_xm1014`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/wpn_shared/wpn_xm1014.cpp#L5) | `CXM1014` / `CCSXM1014` | Native CS inventory item; use this factory rather than retagging a different item. |
| [`weaponbox`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/weapons.cpp#L1833) | `CWeaponBox` / `CCSWeaponBox` | Dropped inventory container; transfers packed items on valid touch. |
| [`world_items`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/items.cpp#L45) | `CWorldItem` / `CCSWorldItem` | Compatibility factory selecting a legacy item type. |

## Visual, audio and system helpers

| Classname | GameDLL class / wrapper | Role |
| --- | --- | --- |
| [`ambient_generic`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/sound.cpp#L67) | `CAmbientGeneric` / `CCSAmbientGeneric` | Map-driven ambient sound, with start/stop and optional modulation. |
| [`beam`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/effects.cpp#L104) | `CBeam` / `CCSBeam` | Low-level beam object used by other effects. |
| [`bodyque`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/world.cpp#L162) | `CCorpse` / `CCSCorpse` | Engine-managed corpse queue object. |
| [`cycler`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/h_cycler.cpp#L15) | `CGenericCycler` / `CCSGenericCycler` | Map/debug entity for cycling studio-model sequences. |
| [`cycler_prdroid`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/h_cycler.cpp#L16) | `CCyclerProbe` / `CCSCyclerProbe` | Cycler-derived probe model. |
| [`cycler_sprite`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/h_cycler.cpp#L152) | `CCyclerSprite` / `CCSCyclerSprite` | Sprite cycler for examining frames. |
| [`cycler_weapon`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/h_cycler.cpp#L233) | `CWeaponCycler` / `CCSWeaponCycler` | Model-preview class with weapon-style controls; not a normal CS item. |
| [`cycler_wreckage`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/h_cycler.cpp#L299) | `CWreckage` / `CCSWreckage` | Wreckage model with visual effect behavior. |
| [`env_beam`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/effects.cpp#L318) | `CLightning` / `CCSLightning` | Map-configurable beam; shares the CLightning implementation. |
| [`env_blood`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/effects.cpp#L1670) | `CBlood` / `CCSBlood` | Map-controlled blood visual. |
| [`env_bombglow`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/effects.cpp#L1122) | `CBombGlow` / `CCSBombGlow` | CS bomb glow effect. |
| [`env_bubbles`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/effects.cpp#L10) | `CBubbling` / `CCSBubbling` | Bubble volume effect. |
| [`env_debris`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/buttons.cpp#L1154) | `CEnvSpark` / `CCSEnvSpark` | Alternate name for the map spark-effect implementation. |
| [`env_explosion`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/explode.cpp#L64) | `CEnvExplosion` / `CCSEnvExplosion` | Map explosion effect and associated game behavior. |
| [`env_fade`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/effects.cpp#L1808) | `CFade` / `CCSFade` | Screen fade effect. |
| [`env_fog`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/triggers.cpp#L2561) | `CClientFog` / `CCSClientFog` | Client fog parameters. |
| [`env_funnel`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/effects.cpp#L1954) | `CEnvFunnel` / `CCSEnvFunnel` | Client particle funnel effect. |
| [`env_glow`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/effects.cpp#L1083) | `CGlow` / `CCSGlow` | Sprite glow visual. |
| [`env_laser`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/effects.cpp#L885) | `CLaser` / `CCSLaser` | Controllable laser visual linked to a target. |
| [`env_lightning`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/effects.cpp#L317) | `CLightning` / `CCSLightning` | Map-configurable lightning or beam; shares the CLightning implementation. |
| [`env_message`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/effects.cpp#L1859) | `CMessage` / `CCSMessage` | Map message and optional sound. |
| [`env_rain`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/triggers.cpp#L2515) | `CWeather` / `CCSWeather` | Rain presentation binding. |
| [`env_render`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/triggers.cpp#L365) | `CRenderFxManager` / `CCSRenderFxManager` | Applies rendering parameters to target entities. |
| [`env_shake`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/effects.cpp#L1762) | `CShake` / `CCSShake` | Screen shake effect. |
| [`env_shooter`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/effects.cpp#L1522) | `CEnvShooter` / `CCSEnvShooter` | Configurable variant emitting a selected model. |
| [`env_snow`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/triggers.cpp#L2513) | `CWeather` / `CCSWeather` | Snow presentation binding. |
| [`env_sound`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/sound.cpp#L850) | `CEnvSound` / `CCSEnvSound` | Sets a room audio effect for players in range. |
| [`env_spark`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/buttons.cpp#L1153) | `CEnvSpark` / `CCSEnvSpark` | Periodic sparks, with optional map-controlled switching. |
| [`env_sprite`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/effects.cpp#L1180) | `CSprite` / `CCSSprite` | Switchable sprite with native frame animation. |
| [`func_mortar_field`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/mortar.cpp#L13) | `CFuncMortarField` / `CCSFuncMortarField` | Map encounter controller targeting a configured area. |
| [`func_rain`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/triggers.cpp#L2516) | `CWeather` / `CCSWeather` | Rain alias using the same weather implementation. |
| [`func_snow`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/triggers.cpp#L2514) | `CWeather` / `CCSWeather` | Snow alias using the same weather implementation. |
| [`func_tank`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/func_tank.cpp#L653) | `CFuncTankGun` / `CCSFuncTankGun` | Brush-controlled map emplacement. |
| [`func_tankcontrols`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/func_tank.cpp#L870) | `CFuncTankControls` / `CCSFuncTankControls` | Control volume for map emplacements. |
| [`func_tanklaser`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/func_tank.cpp#L701) | `CFuncTankLaser` / `CCSFuncTankLaser` | Laser variant of a map emplacement. |
| [`func_tankmortar`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/func_tank.cpp#L825) | `CFuncTankMortar` / `CCSFuncTankMortar` | Mortar variant of a map emplacement. |
| [`func_tankrocket`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/func_tank.cpp#L796) | `CFuncTankRocket` / `CCSFuncTankRocket` | Projectile variant of a map emplacement. |
| [`gib`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/gib.cpp#L3) | `CGib` / `CCSGib` | Debris effect object used by other GameDLL behaviors. |
| [`gibshooter`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/effects.cpp#L1368) | `CGibShooter` / `CCSGibShooter` | Map effect that emits debris pieces. |
| [`infodecal`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/world.cpp#L67) | `CDecal` / `CCSDecal` | Map decal placement. |
| [`light`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/lights.cpp#L9) | `CLight` / `CCSLight` | Map light, including named lights with style control. |
| [`light_environment`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/lights.cpp#L105) | `CEnvLight` / `CCSEnvLight` | Environment lighting definition. |
| [`light_spot`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/lights.cpp#L104) | `CLight` / `CCSLight` | Spotlight map binding sharing the CLight implementation. |
| [`monster_mortar`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/mortar.cpp#L149) | `CMortar` / `CCSMortar` | Internal delayed effect created by a mortar field. |
| [`soundent`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/soundent.cpp#L7) | `CSoundEnt` / `CCSSoundEnt` | GameDLL sound-event bookkeeping, not a general audio emitter. |
| [`spark_shower`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/explode.cpp#L3) | `CShower` / `CCSShower` | Short-lived spark effect helper. |
| [`speaker`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/sound.cpp#L1800) | `CSpeaker` / `CCSSpeaker` | Plays configured announcements or sentences. |
| [`test_effect`](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/effects.cpp#L1596) | `CTestEffect` / `CCSTestEffect` | Internal/debug beam effect. |

