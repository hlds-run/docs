---
title: How Kart Racing keeps its model HUD with the chase camera
description: Read Quake’R’s GoldSrc implementation of camera-relative race panels, packed model bodygroups, and an owner-scoped target sprite.
---

There are two different kinds of graphics in **Quake’R’s Kart Racing**, published by **Next21Team**: the race panel is a pair of studio models, while the marker above another kart is a real sprite. They solve different problems. The panel should stay put relative to the camera; the marker should follow the selected kart in the world. The interesting decision is not merely to draw custom artwork, but to give each graphic the right transform and update clock.

This walkthrough reads [Kart Racing at commit `5ee1fb0`][project]; the [plugin metadata][credit] credits Quake’R. It describes the implementation, not a measured guarantee about on-screen jitter. The [checkpoint case study](../next21-kart-racing-checkpoint-state/) covers race progress; here the question is what happens after that state needs to be drawn. For the kart movement itself, see [Kart Racing physics](../next21-kart-racing-physics/).

## One camera pose, two consumers

The plugin [creates a non-solid camera for the driver][create-camera] and switches the player's view to it with [`EngFunc_SetView`][set-view]. During the race the [kart’s think callback][tick] updates the camera. Its [ordinary follow branch][pose] takes the kart’s horizontal forward direction, places the desired camera behind and above the kart, and traces toward that point. If the ray hits geometry, it uses the trace endpoint for X and Y and raises Z based on the hit fraction. It then interpolates the previous camera position toward this desired position by a fixed [`CAMERA_DAMPING` of 0.025][constants] per think.

The HUD foreground gets that **same resulting origin** in the **same function**, not the kart's origin and not the camera's previous position. It receives the derived camera angles with the pitch flipped for the model. The [background is created first][models], a draw-order choice noted in the source, and follows the foreground via `MOVETYPE_FOLLOW` and `aiment`. The two assets are `.mdl` models, with different render modes: the foreground is additive and the background uses alpha blending. Neither is a stream of temporary HUD sprites.

~~~mermaid
flowchart TD
  accTitle: Camera and foreground panel share a pose while the target marker follows another kart
  A["Kart position and heading"] --> B["Trace and smooth the ordinary chase position"]
  B --> C["Write one result to the camera"]
  B --> D["Write the same origin to the HUD foreground"]
  D --> E["Background follows the foreground"]
  F["Select an eligible target kart"] --> G["Separate owner-scoped sprite follows it"]
~~~

A wrong approach is to drive the panel from the kart or update its pose later on an unrelated timer. If the camera is at X = 100 and moves toward X = 140, the simple unobstructed interpolation gives X = 101 on this think. A panel anchored to the raw target jumps to 140 while the camera only moves to 101. Copying 101 to both removes that avoidable difference at the server-pose level. That is the anti-jitter mechanism supported by this source, not a claim that the separate network entities always interpolate identically on every client.

There are other limits. The fixed interpolation factor is not weighted by elapsed time, so smoothing in real seconds depends on think cadence. Look-back uses a separate branch without that trace-and-lerp path. Angular smoothing is commented out, and the look direction is calculated from the prior camera position used for the calculation, not necessarily the final interpolated position. The trace is not a guarantee of collision-free motion between every displayed pose.

## Update the panel’s contents without recreating it

The [bodygroup setters][body] keep the foreground model alive and pack race position, lap and item into its `body` value. Position has 32 slots and lap has 8, so the encoding is:

`body = item × 256 + lapIndex × 32 + positionIndex`

For example, second place, third lap and item index 4 encode as `4 × 256 + 2 × 32 + 1 = 1089`. A position update extracts the old lap and item before writing its new position. Writing the raw place directly to `body` would erase both higher fields. Each number is a model-specific bodygroup index, not a flag; the stock setters are written for the expected input ranges, so validate those ranges when adapting the scheme.

Item ammo changes the model’s `skin` using an index clamped at zero on the low side, and [item pickup][item] starts an animation by changing sequence and frame. These changes do not recompute the camera or create another panel. The foreground starts hidden; the [race-start branch][start] sets the plug-in’s named owner-visibility effect. This is source evidence of intended owner presentation, not a blanket claim that an arbitrary GoldSrc stack implements that effect or that a second client can never receive a related background entity. The pinned project does not rewrite `AddToFullPack` origins for each viewer.

## The sprite is attached to a chosen kart

The separate [target marker][sprite] uses `target.spr`, scale 0.2, a non-solid follow entity and an owner. The plugin [creates or removes it][item] according to whether the current item needs a target. The [selection routine][target] filters other karts by race progress and solidity, compares their horizontal direction against the camera’s forward direction with a dot product, and tests for a wall between the camera and candidate. It chooses the best eligible positive alignment; it does not select simply by closest distance or continuously position the sprite at screen center. The selected kart becomes the attachment; if none qualifies, the sprite is hidden.

The [normal selection pass][reticle-tick] is throttled separately from the camera pose. The attachment stores **which kart to follow**, not a position to hold until the next scan. That separation avoids a stale coordinate trail when the selected kart moves between scans. It does not smooth the intentional jump from one selected kart to another or promise a stable target when two candidates have nearly equal alignment.

## Test the layers separately

On an authorized local test server, try a fast turn, a wall beside the chase camera, and the look-back toggle. Watch whether the **panel** drifts relative to the camera, not whether the **world marker** moves when its target changes. Then hold a target-using item while a second kart crosses your view and check that the marker can hide or reattach without disturbing the race panel. Use a second client or spectator to check visibility on the actual server build. Finally, leave the race and rejoin: the [cleanup path][cleanup] removes the car, camera and both panel entities and resets item state, including the target marker. No in-game run was performed for this article.

[project]: https://github.com/Next21Team/Kart-Racing/tree/5ee1fb04db791d3a33d69ae9e622a4d543318d64
[credit]: https://github.com/Next21Team/Kart-Racing/blob/5ee1fb04db791d3a33d69ae9e622a4d543318d64/addons/amxmodx/scripting/next21_kart_racing.sma#L10-L14
[create-camera]: https://github.com/Next21Team/Kart-Racing/blob/5ee1fb04db791d3a33d69ae9e622a4d543318d64/addons/amxmodx/scripting/next21_kart_racing.sma#L2657-L2674
[set-view]: https://github.com/Next21Team/Kart-Racing/blob/5ee1fb04db791d3a33d69ae9e622a4d543318d64/addons/amxmodx/scripting/next21_kart_racing.sma#L4511-L4518
[tick]: https://github.com/Next21Team/Kart-Racing/blob/5ee1fb04db791d3a33d69ae9e622a4d543318d64/addons/amxmodx/scripting/next21_kart_racing.sma#L1957-L1964
[pose]: https://github.com/Next21Team/Kart-Racing/blob/5ee1fb04db791d3a33d69ae9e622a4d543318d64/addons/amxmodx/scripting/next21_kart_racing.sma#L2001-L2092
[constants]: https://github.com/Next21Team/Kart-Racing/blob/5ee1fb04db791d3a33d69ae9e622a4d543318d64/addons/amxmodx/scripting/next21_kart_racing.sma#L145-L153
[models]: https://github.com/Next21Team/Kart-Racing/blob/5ee1fb04db791d3a33d69ae9e622a4d543318d64/addons/amxmodx/scripting/next21_kart_racing.sma#L2676-L2718
[body]: https://github.com/Next21Team/Kart-Racing/blob/5ee1fb04db791d3a33d69ae9e622a4d543318d64/addons/amxmodx/scripting/next21_kart_racing.sma#L4366-L4417
[start]: https://github.com/Next21Team/Kart-Racing/blob/5ee1fb04db791d3a33d69ae9e622a4d543318d64/addons/amxmodx/scripting/next21_kart_racing.sma#L1136-L1155
[sprite]: https://github.com/Next21Team/Kart-Racing/blob/5ee1fb04db791d3a33d69ae9e622a4d543318d64/addons/amxmodx/scripting/next21_kart_racing.sma#L2720-L2737
[item]: https://github.com/Next21Team/Kart-Racing/blob/5ee1fb04db791d3a33d69ae9e622a4d543318d64/addons/amxmodx/scripting/next21_kart_racing.sma#L3022-L3075
[target]: https://github.com/Next21Team/Kart-Racing/blob/5ee1fb04db791d3a33d69ae9e622a4d543318d64/addons/amxmodx/scripting/next21_kart_racing.sma#L2094-L2167
[reticle-tick]: https://github.com/Next21Team/Kart-Racing/blob/5ee1fb04db791d3a33d69ae9e622a4d543318d64/addons/amxmodx/scripting/next21_kart_racing.sma#L1982-L1987
[cleanup]: https://github.com/Next21Team/Kart-Racing/blob/5ee1fb04db791d3a33d69ae9e622a4d543318d64/addons/amxmodx/scripting/next21_kart_racing.sma#L724-L764
