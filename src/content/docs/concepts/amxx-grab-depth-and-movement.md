---
title: How Grab plugins move an entity along your aim in AMX Mod X
description: Read real Pawn implementations of grabbing and dragging, distinguish view depth from movement, and understand when to drive velocity or set an origin.
---

A Grab tool feels like holding an object on an invisible rod. Turn your view and the far end of the rod follows it. Push and pull change the rod’s length, not the identity of the object or the direction of your aim. The object might follow instantly or catch up through physics. Those are different choices.

This walkthrough reads two actual implementations: [twisterniq’s Grab Modular][mod-core], which can handle players and a short list of non-player classes, and [xPaw’s BaseBuilder][bb-start], which lets a builder move marked map blocks. [Ian Cammarata’s original Grab+ release][grab-plus] documents the familiar hold-to-grab and push/pull controls. The detailed implementation claims below refer to the two Git-pinned code snapshots, not to the current behavior of every Grab+ fork.

## 1. Find a target, then keep it

A [view trace](../../guides/amxx-find-entity-under-crosshair/) needs two positions. Get the eye **E** by adding the view offset to the player's origin, get unit forward **F** from the view angles, then trace from **E** to **E + F × reach**. The requested end is not the impact. A world hit may end the line without identifying a grabbable entity. Test the returned hit against the policy for your tool: a movable prop, an eligible player, or an explicitly marked build block.

Grab Modular starts searching on an authorized `+grab`, tests the ray with a 0.1-second search cooldown, and switches to following a stored target when it acquires one. Its optional non-player path checks a class allowlist; for a missing entity hit, it can also look in a small sphere around the trace endpoint. That second query is selection tolerance, not a proof of visibility for every object it returns. If your feature must not select through thin geometry, separately confirm line of sight to a candidate discovered that way. [Search and acquisition][mod-search] · [Trace and eye calculation][mod-eye]

BaseBuilder instead reads `get_user_aiming`, rejects players, and accepts map objects marked with the `bb_block` targetname. It records both the block being held and who holds it. Changing aim afterward moves that block; it does not select a new target. [BaseBuilder acquisition][bb-start]

![Grab geometry: the current view ray defines the pull, hold and push depths; a separate correction vector points from the held object to its goal](../../../assets/goldsrc-grab-depth.svg)

## 2. Treat push and pull as changes in depth

For a center-following tool, pick a scalar depth **d** and compute **goal = E + F × d**. If the eye is `(100, 40, 16)`, forward is `(1, 0, 0)`, and depth is 80, the goal is `(180, 40, 16)`. Pushing the depth to 96 changes X to 196. Turning to face `(0, 1, 0)` at the original 80-unit depth instead gives `(100, 120, 16)`. If the grabber walks or crouches, recompute the eye as well as forward. Do not recalculate **d** from the lagging object on every update; that makes the object’s tracking error change the intended depth.

The [Grab Modular push][mod-push] and [pull][mod-pull] add-ons add or subtract configured units on the grabbing callback. The [core depth setter][mod-distance] clamps the requested value to configured bounds. The initial capture uses the Euclidean distance **between the two entity origins** and imposes its minimum; following then uses the grabber's **eye** and a chosen target reference point. This is a practical approximation, not the depth at which the ray hit the target. An object can shift on first acquisition, particularly if it was hit off-center.

For a new hold, choose the meaning of depth explicitly:

- **Hit depth:** measure from the same eye used for the trace, using `dot(hit − eye, forward)` for a unit forward, or `reach × fraction` for an ordinary line hit on that segment. This anchors where the ray touched.
- **Center depth:** project the target reference point onto the same ray. This follows the center, not the selected spot; a center off the ray can still snap sideways.
- **World-unit speed:** to make held push/pull feel similar at different command rates, advance depth by `unitsPerSecond × elapsedSeconds` on a bounded cadence. A fixed increment *per callback*, as in these Grab Modular add-ons, is a different policy. A fixed increment with a time gate, as in [BaseBuilder][bb-cadence], is different again.

The search cooldown does not also impose a 10 Hz hold controller. Grab Modular drives follow from command processing: the grabbed player’s command path for player targets, and the grabber’s command path for non-players. Verify the time base before tuning smoothing or depth speed, and avoid re-running large entity scans or writing a movement log on every command. [Search and follow scheduling][mod-search]

## 3. Decide what part of the object you are holding

If the user picks a block at its edge, putting its origin directly on the ray can jump the block sideways. Save **offset = original origin − original hit**, then add that offset to the new aim point. With a fixed world-space offset, the same spot follows the ray as long as the entity does not rotate. For a rotating object, store the contact in the object’s local coordinates and transform it with the object’s **current** orientation before deriving the new origin. That uses the [same basis idea as a view-relative offset](../../guides/amxx-local-offsets-and-view-cones/), but the object's basis and the player's basis are not interchangeable.

BaseBuilder saves a world-space offset at pickup and adds it to the reprojected aim point while moving the block. It uses integer aim/origin samples and normalizes their difference to apply the selected depth. A fresh aim sample supplies direction, but not a fresh target. If you have float eye and view angles available, deriving a unit direction directly avoids quantizing the aim point or depending on the current traced surface. [BaseBuilder move calculation][bb-move]

Grab Modular takes another approach: for a non-player entity whose minimum Z bound is zero, it adds half the maximum Z to its sampled origin when steering velocity. Its stationary branch applies the inverse correction when placing the origin. This is a specific bottom-to-center heuristic, not arbitrary pivot handling and not a saved grab point. If an axis-aligned box is known and bounds are relative to the origin, the general center offset is `(mins + maxs) / 2` per axis. A rotated brush, asymmetric model or special GameDLL object may need a different spatial contract. [Grab Modular reference-point correction][mod-anchor] · [Stationary-origin path][mod-follow]

## 4. Pick a movement method that suits the entity

**Steer a physics-movable target.** Grab Modular writes a proportional correction velocity for players and movable non-players: **velocity = gain × (goal − referencePoint)**. If the goal is 12 units farther in +X and 4 in +Y than the target reference point, a gain of 5 per second requests `(60, 20, 0)` map units per second. It overwrites the requested velocity on each update, not merely adds an impulse. The achieved movement still depends on collision, movement type, gravity and for players the command simulation. For a new tool, cap speed, use a small dead zone if needed, and avoid high gains that cause jitter at your actual update interval. [Grab Modular motion][mod-follow]

**Place an editor object.** BaseBuilder calls Engine `entity_set_origin`; Grab Modular's stationary non-player branch calls `EngFunc_SetOrigin`. These setters update spatial linking. They are not swept movement. Directly writing an origin field is not a substitute for the engine relinking that the native performs. If you offer position snaps to a building tool, make the allowed overlap policy explicit; if you need collision-safe movement, test first. Neither pinned placement loop does a swept hull trace for each move. [BaseBuilder movement][bb-move] · [AMXX origin setter contract][origin]

These choices are not a guarantee of safe wall behavior. A sight ray tests a line, not the target's size. A [stationary hull query](../../guides/amxx-check-hull-clearance/) checks occupancy at a destination; a swept query checks the route from the current center to a proposed center. Separate those cases. Use the actual player's stance hull for a player, and an appropriate collision shape for a prop; a stock crouched hull is not a generic box. Near a wall, try retaining the last safe point or stop before contact. Do not silently turn collision off because the placement did not fit.

## 5. End ownership as deliberately as you start it

A Grab tool needs an owner on both sides: the issuing player is holding a target, and that target must not be controlled simultaneously by another owner. Grab Modular checks existing holds when choosing a target, validates target liveness or entity existence before following, and clears stored ownership and distance on release. It can temporarily disable ladder climbing for a held player and clear that restriction when releasing a player target. The disconnect handler explicitly stops the other grabber if the disconnecting player was the target, then resets the disconnected slot’s own state. That is not equivalent to routing *every* disconnect or state change through the same restoration path. [Ownership and validation][mod-ownership] · [Release and disconnect][mod-release]

For an administrative or editor tool, check permission, target immunity or team policy as appropriate, and release if the policy stops allowing the hold. Do not use a raw slot or edict index as long-lived identity: check player session identity and track removed or recreated entities. Make the release path idempotent and call it on key-up, target or grabber death and disconnect, permission loss, round or map reset, and plugin teardown where relevant. Restore only attributes you changed and still own, such as a highlight or movement restriction; cooperative plugins may have changed them during the hold. Decide separately whether release preserves momentum, stops the object, or intentionally throws it. See [player session state](../../guides/amxx-player-session-state/) for slot reuse and [admin command restrictions](../../guides/amxx-restrict-admin-commands/) for explicit access checks.

## Observe the differences on a test server

Use a private map with a harmless movable prop or test block and a consenting test player if needed. Sample a few hold transitions rather than logging each command. Useful fields are the target ID, the eye, the depth, current origin, requested goal, and requested versus actual movement.

| Action | What to check |
| --- | --- |
| Hold a block by its upper edge | Does acquisition jump to the center, or does it keep the selected point? Watch the first update, then rotate the view. |
| Hold push for the same interval at two command rates | Compare change in depth, not the object’s displacement; the latter includes physics lag. |
| Move the cursor past a second eligible target | The active target ID stays the same until release. |
| Try a low doorway, then a point just beyond a wall | Compare ray hit, destination fit, and swept clearance; do not infer one from the others. |
| Remove the prop or have a test client disconnect and reconnect | The old hold ends, temporary effects are restored, and the new entity or player does not inherit it. |
| Release and start a new hold immediately | Repeated release is harmless; a second player can acquire the old target only after ownership is cleared. |

If you already select the target in your own game logic, the [Modding Kit Entity Grab API][kit-grab] is another entry point. Its documented attachment call takes a player, an entity and a distance; choosing and authorizing the target is still a separate decision.

For the same view-vector geometry behind the player, see [how a third-person camera stays in front of walls](../amxx-third-person-camera-collision/).

[kit-grab]: https://github.com/hedgefog/amxx-modding-kit/blob/1a29ced127e3e93c5f0cdcae22651a782c5c55c0/api/entity-grab/README.md
[grab-plus]: https://forums.alliedmods.net/printthread.php?t=61910
[mod-core]: https://github.com/twisterniq/amxx-grab-modular/blob/b5f7033affc87a0c3799012400a6f27a4e4b4f46/amxmodx/scripting/grab_modular.sma
[mod-search]: https://github.com/twisterniq/amxx-grab-modular/blob/b5f7033affc87a0c3799012400a6f27a4e4b4f46/amxmodx/scripting/grab_modular.sma#L374-L474
[mod-eye]: https://github.com/twisterniq/amxx-grab-modular/blob/b5f7033affc87a0c3799012400a6f27a4e4b4f46/amxmodx/scripting/grab_modular.sma#L607-L619
[mod-push]: https://github.com/twisterniq/amxx-grab-modular/blob/b5f7033affc87a0c3799012400a6f27a4e4b4f46/amxmodx/scripting/grab_push.sma#L185-L232
[mod-pull]: https://github.com/twisterniq/amxx-grab-modular/blob/b5f7033affc87a0c3799012400a6f27a4e4b4f46/amxmodx/scripting/grab_pull.sma#L153-L190
[mod-distance]: https://github.com/twisterniq/amxx-grab-modular/blob/b5f7033affc87a0c3799012400a6f27a4e4b4f46/amxmodx/scripting/grab_modular.sma#L268-L287
[mod-anchor]: https://github.com/twisterniq/amxx-grab-modular/blob/b5f7033affc87a0c3799012400a6f27a4e4b4f46/amxmodx/scripting/grab_modular.sma#L638-L657
[mod-follow]: https://github.com/twisterniq/amxx-grab-modular/blob/b5f7033affc87a0c3799012400a6f27a4e4b4f46/amxmodx/scripting/grab_modular.sma#L533-L597
[mod-ownership]: https://github.com/twisterniq/amxx-grab-modular/blob/b5f7033affc87a0c3799012400a6f27a4e4b4f46/amxmodx/scripting/grab_modular.sma#L423-L545
[mod-release]: https://github.com/twisterniq/amxx-grab-modular/blob/b5f7033affc87a0c3799012400a6f27a4e4b4f46/amxmodx/scripting/grab_modular.sma#L311-L372
[bb-start]: https://github.com/xPaw/AMXX-Plugins/blob/894878224e856f6b9b2729d835f7f8ca4c58eeb6/plugins/BaseBuilder.sma#L377-L427
[bb-cadence]: https://github.com/xPaw/AMXX-Plugins/blob/894878224e856f6b9b2729d835f7f8ca4c58eeb6/plugins/BaseBuilder.sma#L480-L505
[bb-move]: https://github.com/xPaw/AMXX-Plugins/blob/894878224e856f6b9b2729d835f7f8ca4c58eeb6/plugins/BaseBuilder.sma#L576-L599
[origin]: ../../reference/amxx/engine/entity_set_origin/
