---
title: How a third-person camera stays in front of walls
description: Follow the GoldSrc camera math in Nordic Warrior’s Perfect Camera and Hedgehog Fog’s Player Camera API, from view vectors and wall traces to damping and cleanup.
---

A third-person camera is a moving viewpoint, not a second player. The player supplies an eye position and a view direction. The plugin works out a point behind those eyes, moves it closer if there is a wall in the way, and sends that view back to the client. The player can keep a 150-unit distance preference even when the map only leaves 60 units of room.

**Credit:** [Nordic Warrior][nordic] made **Perfect Camera**, a strong example of a server-side camera players can adjust themselves. The especially good decision is to keep the player's chosen distance separate from the distance allowed by the current wall trace. **Hedgehog Fog** takes the same geometry further in [Player Camera API][hedge-docs], separating camera math, per-client presentation, and activation hooks so other plugins can reuse it.

This is a source walkthrough, not a compatibility or in-game test report. The [Perfect Camera release listing][perfect-release] credits Nordic Warrior and documents the menu and saved preferences. The [public 0.2.5 code excerpt][perfect-excerpt] used here is an edited copy, not a verified upstream tarball. The [HLDS.run discussion][hlds-field-notes] references a separately edited 0.2.6. For Player Camera API, the details below refer to [exact commit `1a29ced`][hedge-src].

## Start at the eyes and move backward

Let **E** be the player's eye position and **F** be the unit forward vector built from their view angles. For a requested distance **D**, calculate:

```text
unobstructedCamera = E - F × D
```

Multiplying by the distance scales the direction vector into a displacement. Subtracting it places the camera behind the player. If **E** is `(100, 50, 64)`, **F** is `(1, 0, 0)`, and **D** is `150`, the target is `(-50, 50, 64)`. Turn the mouse left and **F** changes, even when **E** and **D** stay fixed. Move or crouch and the eye position changes too.

The Perfect Camera excerpt builds **E** by adding the Z component of `var_view_ofs` to `var_origin`. It reads `var_v_angle`, calls `angle_vector(..., ANGLEVECTOR_FORWARD, ...)`, and calculates the point with `xs_vec_sub_scaled`. The output camera receives the same view angles; the plugin is not calculating a new point to aim the camera at. See [the GoldSrc pitch convention](../../guides/goldsrc-choose-vector-angle-apis/) if subtracting the vector makes the camera move the opposite way you expected in Z.

## Shorten the actual boom, not the preference

The line trace in Perfect Camera goes **from the eye to the desired camera point**, ignores the owner explicitly, and uses `IGNORE_MONSTERS`. It reads `TR_flFraction`, the fraction of that segment the trace covered before hitting an obstacle. A clear trace returns 1.0; a fraction of 0.40 on a 150-unit segment puts the camera 60 units behind the eyes.

```text
targetDistance = requestedDistance × traceFraction
targetCamera = E - F × targetDistance
```

![Two top-view examples show the same 150-unit setting. In the clear, the camera reaches full distance; against a wall at fraction 0.40 it stops after 60 units.](../../../assets/goldsrc-third-person-camera-trace.svg)

In the excerpt, the menu buttons change the **requested** distance in five-unit steps, bounded by the configured minimum and maximum. The trace never overwrites that setting. It can legitimately allow less than the menu minimum when a player backs into a corner. If the next trace is clear, the target goes straight back to the requested distance. The excerpt writes that position immediately on the next camera think: a short update interval is not the same as a damping filter. This also is not wall sliding; the camera stays on the trace segment instead of moving tangentially along the wall.

Use distance and field of view as separate controls. Moving the view back changes its physical position relative to walls and corners. A narrower FOV changes the view angle without moving the camera. The Perfect Camera excerpt temporarily attaches the view to the player when it sees its supported scoped FOV values, then reattaches to the camera at normal FOV. That is a deliberate handoff, not a change to the player's configured boom length.

## Choose a line trace or a swept hull

A line tests the center ray. It can leave the camera close enough to an edge that the camera still clips nearby geometry on screen. The Player Camera API traces a box along the boom using `EngFunc_TraceHull` and `HULL_HEAD`, then reads `TR_vecEndPos` into the camera position. Despite the name, that preset is a collision hull, not a player head hitbox. It gives the camera more clearance than a ray. The trade-off is that it retracts sooner in tight spaces. The [hull-clearance guide](../../guides/amxx-check-hull-clearance/) explains the geometry behind the presets. [Player Camera trace source][hedge-trace]

For a chosen target player, Hedgehog Fog uses `Ham_EyePosition` and `pev_v_angle`; for an ordinary target entity, it reads `pev_origin` and `pev_angles`. Before tracing it adds the configured offset to the pivot in world axes, optionally replaces selected components of the inherited angles with zero, and adds the configured angles. A shoulder offset that rotates with the player is a different calculation: transform the [offset along forward, right, and up](../../guides/amxx-local-offsets-and-view-cones/) before adding it.

The pinned source contains a specific workaround for player obstructions. If the hull result hits a client slot, it saves that player's solid type, temporarily sets it to `SOLID_NOT`, retraces, then restores every saved value. That is how this implementation separates other players from map walls; do not assume the trace flag makes the workaround unnecessary on every engine configuration. Do not copy the temporary solidity mutation blindly. Other callbacks can observe temporary state, and any implementation that alters it must guarantee bounded retries and restoration on every exit. For any camera, decide whether doors and players should obstruct it, and verify those cases against the actual game build and trace flags.

A trace fraction also is not a complete recovery policy. When the start is already solid, a zero or short fraction alone does not give a good camera point. In a new implementation, inspect the start/all-solid flags and explicitly choose a safe fallback, such as the valid first-person view. Neither source excerpt should be read as a guarantee against every BSP corner or near-plane artifact.

## Smooth the retreat without crossing a wall

Player Camera API records the previous origin, takes the hull endpoint, adds a fixed `0.01 × targetVelocity` displacement, then interpolates the **world position** from its previous value. Its damping value is a per-update blend, clamped to 0–1:

```text
newPosition = oldPosition + (candidatePosition - oldPosition) × blend
```

At 1 it accepts the candidate now; at 0.5 it covers half the remaining difference per update. It copies angles directly, without applying that distance blend to the rotation. The fixed velocity term is a positional lead, not a timestep for the entire smoothing calculation. Because damping is applied per update, changing the think interval also changes how quickly the camera settles. [Position update and blend][hedge-blend]

For another implementation, there is a useful safer rule: **retract immediately when clearance shrinks; extend gradually when clearance returns**. Blend your current distance toward the permissible distance and clamp the result to the newly traced limit every update. Reconstruct the camera from the **current** eye position and direction. An old world-space position can be on the wrong side of a moving door or corner even if the current trace target is valid. If you also apply velocity lead or interpolate world position, revalidate the final position, not just the unmodified trace endpoint. This is a recommended design to test, not a claim that either plugin already implements asymmetric easing.

## The same wall math can run on the client

[GoldSrc Monitor][monitor-forum] is the likely match if you remember these controls specifically from its HLDS.run resource page. **SNMetamorph** implemented it as a client-side diagnostic tool, not an AMX Mod X server plugin. Its concise implementation is worth reading: it takes the local view origin, traces backward by `gsm_thirdperson_dist`, and returns the distance times the trace fraction. The [camera-offset hook][monitor-offset] supplies that distance to the client’s camera rather than allocating and attaching a server entity. [Client trace and distance calculation][monitor-trace]

That is the same idea as the Perfect Camera example, in a different place. SNMetamorph’s choice is particularly clear because it reuses the client’s existing camera path and changes only the allowed distance. Use the server-side examples above when you need an AMXX feature for players who have not installed a client tool.

## Follow who owns the view

| Aspect | Perfect Camera, public 0.2.5 excerpt | Player Camera API, pinned source |
| --- | --- | --- |
| Camera entity | Allocates a `trigger_camera` for the owner and drives it with a custom `SetThink` callback. | Uses one shared `trigger_camera` and keeps computed positions and angles per client. |
| View handoff | Calls `engset_view` to attach; restores the player's view on applicable stop paths. | Uses `EngFunc_SetView`; writes client-specific origin and angles into the shared camera's outgoing entity state. |
| Native camera behavior | Configures fields and schedules its own callback; not the ordinary map camera sequence. | Allocates the backing entity and configures it; the plugin controls its update and client representation. |
| Reset | Killed/respawn hooks and disconnect paths coordinate runtime camera lifetime separately from saved preferences. | Reattaches on spawn. Disconnect goes through deactivation, and when no viewers remain it unregisters forwards and removes the shared entity. |

[Perfect Camera lifecycle excerpt][perfect-excerpt], [Player Camera activation and cleanup][hedge-lifecycle], [per-client camera state][hedge-pack]

Nordic Warrior's excerpt changes transparency in the recipient's entity snapshot instead of making the player globally translucent. It handles the viewer's own model and attached entities, so a close camera can remain readable without changing what the other players see. Hedgehog Fog's use of one shared backing entity is a different application of the same lesson: state can be different **per recipient** even when one edict backs the feature.

Restore first-person view before removing a connected client's camera, and clear the stored runtime reference unconditionally once ownership ends. A numeric slot alone does not prove that the current player or entity is the one you attached to last time. The [HLDS.run report][hlds-field-notes] is a concrete reminder: the reporter traced a problem in their own edited Perfect Camera version to stale camera state at connect/disconnect. That is not evidence that the author’s original release had the same bug. If another plugin can also take over a player's view, define who may restore it; otherwise two well-meaning cleanup paths can override each other.

## What to try on a test map

- **Open room:** Set the distance twice. The camera moves along the backward vector, not along a fixed map axis. Turn and crouch to verify the direction and pivot independently.
- **Wall behind you:** Keep the setting at 150 and back into a wall. Record the trace fraction and effective distance. Turn away or step clear. Compare an immediate return with an explicitly damped extension.
- **Corner and moving door:** Compare line and hull results. Check the final rendered view after smoothing, not just the desired and hit points.
- **Another player next to the wall:** Observe whether they shorten the boom and whether that behavior is intended. If using a filter workaround, verify their original solidity is unchanged afterward.
- **Scope, death, spawn, disconnect:** Check both the view and camera ownership. Try a slot reuse and make sure the new connection does not inherit the previous camera. If using a shared edict, test two viewers with different distances at the same time.

Log a handful of samples on demand, not every camera update. The three useful numbers are the requested distance, the obstruction-limited distance, and the final applied distance. If walls look wrong, those numbers tell you whether the problem is the direction math, the trace, or what happens after the trace.

For the same position-versus-distance idea in front of the player, see [how Grab plugins move entities along the aim](../amxx-grab-depth-and-movement/).

[nordic]: https://hlds.run/members/53/
[perfect-release]: https://www.csserv.ru/cs/plugins/reapi/perfect_camera_0.2.5
[perfect-excerpt]: https://forums.alliedmods.net/archive/index.php/t-342429.html
[hlds-field-notes]: https://hlds.run/threads/488/
[hedge-docs]: https://github.com/hedgefog/amxx-modding-kit/blob/1a29ced127e3e93c5f0cdcae22651a782c5c55c0/api/player-camera/README.md
[hedge-src]: https://github.com/hedgefog/amxx-modding-kit/blob/1a29ced127e3e93c5f0cdcae22651a782c5c55c0/api/player-camera/api_player_camera.sma
[hedge-trace]: https://github.com/hedgefog/amxx-modding-kit/blob/1a29ced127e3e93c5f0cdcae22651a782c5c55c0/api/player-camera/api_player_camera.sma#L362-L430
[hedge-blend]: https://github.com/hedgefog/amxx-modding-kit/blob/1a29ced127e3e93c5f0cdcae22651a782c5c55c0/api/player-camera/api_player_camera.sma#L430-L454
[hedge-lifecycle]: https://github.com/hedgefog/amxx-modding-kit/blob/1a29ced127e3e93c5f0cdcae22651a782c5c55c0/api/player-camera/api_player_camera.sma#L231-L301
[hedge-pack]: https://github.com/hedgefog/amxx-modding-kit/blob/1a29ced127e3e93c5f0cdcae22651a782c5c55c0/api/player-camera/api_player_camera.sma#L204-L229
[monitor-forum]: https://hlds.run/resources/201/
[monitor-offset]: https://github.com/SNMetamorph/goldsrc-monitor/blob/486a4072e77ec4d1afb663d6c1f91ad9fefa9f84/sources/library/hooks.cpp#L51-L73
[monitor-trace]: https://github.com/SNMetamorph/goldsrc-monitor/blob/486a4072e77ec4d1afb663d6c1f91ad9fefa9f84/sources/library/local_player.cpp#L241-L255
