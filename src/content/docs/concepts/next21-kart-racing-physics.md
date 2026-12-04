---
title: How Next21 Kart Racing steers a separate GoldSrc entity
description: Follow Quake’R’s Kart Racing from player buttons to a server-side kart, and see why drift, boosts, and stops depend on two velocity values.
---

In Next21Team’s Kart Racing, the player holds the controls, but a separate entity drives around the track. That split lets the mod give the kart its own momentum and steering without trying to turn Counter-Strike’s walking movement into a car. The most revealing part is what happens after a bump: the engine’s new velocity is **one input** to the next update, not the whole answer.

This case study follows [Kart 0.1 by Quake’R][credit], published in Next21Team’s repository, at commit `5ee1fb04db791d3a33d69ae9e622a4d543318d64`. For lap order and recovery points, see [the checkpoint case study](../next21-kart-racing-checkpoint-state/). To see how the mod renders the race display separately from movement, read [the sprite UI case study](../next21-kart-racing-sprite-ui/).

## The client steers; the kart moves

[Player preparation][player] hides the player, puts them in noclip with a near-zero movement speed, and creates a kart and a camera. The kart is an `info_target` with its own owner, size, and [Think callback][entity]. When it is [ready to race][ready], its movement type is `MOVETYPE_PUSHSTEP` and its solidity is `SOLID_TRIGGER`. GoldSrc still handles movement of that entity; the Pawn code supplies the driving behavior, not a replacement collision engine.

The [ReAPI PlayerPreThink hook][input] reads the rider’s buttons and caches them by player. It can swap left and right when the rider has a dizzy effect. The [kart’s Think][think] resolves the owner, reads those buttons and the entity’s current motion, and computes elapsed game time since its previous update. While a player is recovering from a hit, Think treats the buttons as zero. Each update schedules the next Think using the current game time. This is not a timer that promises a fixed interval; the force and steering changes that use elapsed time do not simply assume each update lasted the same number of milliseconds.

~~~mermaid
flowchart TD
  accTitle: Kart Racing combines rider input and engine velocity in car Think
  Input["Rider buttons from PlayerPreThink"] --> Think["Kart Think reads elapsed time and owner state"]
  Engine["Current entity velocity after engine movement"] --> Mix["Mix horizontal velocity: 20% entity, 80% saved"]
  Saved["Previous plugin velocity"] --> Mix
  Mix --> Think
  Think --> Branch{"Entity flags"}
  Branch -->|"Exactly zero"| Air["Update stunt rotation; no normal drive write"]
  Branch -->|"Water flag and sky contents"| Sky["Step back and bounce"]
  Branch -->|"Otherwise"| Drive["Drive, brake, grip, yaw and jump"]
  Air --> State["Save motion for the next Think"]
  Sky --> State
  Drive --> State
  Sky --> Entity["Write entity velocity"]
  Drive --> Entity
~~~

## Why turning does not snap your direction of travel

Suppose the kart points east but is still sliding northeast. The [driving code][grip] takes its heading from its yaw and its direction of travel from the horizontal velocity. The sine of their difference provides signed sideways slip; the cosine tells the code whether the kart is travelling with or against its heading. This gives it two separate quantities to tune:

- **Where the kart points.** The steering accumulator ramps up or returns toward zero. In the normal driving branch, yaw rate depends on steering, speed, slip, and whether the kart is moving forwards or backwards.
- **Where the kart goes.** Drag works against the current horizontal velocity. Throttle pushes along the heading, braking pushes against the forward or reverse direction, and a capped sideways correction gradually pulls travel back toward the heading.

[Holding brake with forward][controls] raises the steering limit but lowers the grip cap, so the kart can turn more sharply without instantly erasing its sideways slide. The simple [gear bands][grip] also adjust drive and grip. That is an arcade handling model, not a physical tyre simulation. Replacing the whole velocity with “current heading × speed” on every button press would remove exactly the difference between heading and travel that makes the drift possible.

The [normal branch][jump] also builds jump charge while the button is held; releasing past the threshold adds upward velocity. Its custom vertical correction is in this branch, not in the airborne stunt branch. The [air branch][air] checks whether the **entire flags field is zero** and changes pitch and yaw angular velocity instead of writing normal driving velocity. Do not copy that flags check as a general-purpose grounded test: an unrelated flag can change the branch. A separate [sky branch][sky] backs up the origin and reverses velocity at half magnitude when the water flag and sky contents test both match.

## Two kinds of boost, and two places to stop

A map need not know anything about yaw integration to change the driving feel. During [map setup][zones], an ordinary booster trigger with a target takes its impulse direction from the target’s angles. A booster without a target, or a grass trigger, is tagged as a surface effect. On [touch][touch], a surface or power below one sets a short timer and modifier that later alters the drive-force limit; a directional boost uses [the impulse routine][impulse] to replace the saved horizontal velocity when the flags value is nonzero. That routine sets engine force to the normal maximum regardless of that flag condition. A surface modifier therefore is not a direct velocity assignment, and the directional impulse enters through the saved side of the velocity mix.

That same mix explains a subtle reset bug you can avoid in your own mod. In the [blend][think], if the saved horizontal X velocity is 500 and the live entity X velocity is zero, the next blended X is **400 before the driving forces are applied**. A small bump does not immediately kill all momentum, but a deliberate stop would also fail to clear it if you zeroed only the entity field.

| Instead of | Do this when reusing the pattern |
| --- | --- |
| Zero only the GoldSrc velocity when a hit or reset should wipe momentum. | Clear the live velocity and the saved velocity. [Kart Racing’s hit routine][hit] clears both plus the engine-force accumulator; its [full reset][reset] also resets the steering, jump state, and last update time. |
| Treat the 80:20 blend as an all-purpose wall fix or a time-invariant filter. | Decide how much collision response should survive into the next update and test varying frame intervals. The mix weights are per update, even though several later force calculations multiply by elapsed seconds. |

To inspect a change in a local test, capture a short window of heading, live and saved horizontal velocity, elapsed time, and flags around three cases: steering across an open stretch, clipping a low obstacle, and taking a hit. Compare the vectors before and after each transition rather than judging by camera movement alone. A development-only buffer sampled in a short window is less intrusive than a console print on every Think. This walkthrough traces source; it does not report an in-game handling test.

[credit]: https://github.com/Next21Team/Kart-Racing/blob/5ee1fb04db791d3a33d69ae9e622a4d543318d64/addons/amxmodx/scripting/next21_kart_racing.sma#L1-L14
[player]: https://github.com/Next21Team/Kart-Racing/blob/5ee1fb04db791d3a33d69ae9e622a4d543318d64/addons/amxmodx/scripting/next21_kart_racing.sma#L1238-L1257
[entity]: https://github.com/Next21Team/Kart-Racing/blob/5ee1fb04db791d3a33d69ae9e622a4d543318d64/addons/amxmodx/scripting/next21_kart_racing.sma#L2441-L2474
[ready]: https://github.com/Next21Team/Kart-Racing/blob/5ee1fb04db791d3a33d69ae9e622a4d543318d64/addons/amxmodx/scripting/next21_kart_racing.sma#L2508-L2521
[input]: https://github.com/Next21Team/Kart-Racing/blob/5ee1fb04db791d3a33d69ae9e622a4d543318d64/addons/amxmodx/scripting/next21_kart_racing.sma#L1549-L1599
[think]: https://github.com/Next21Team/Kart-Racing/blob/5ee1fb04db791d3a33d69ae9e622a4d543318d64/addons/amxmodx/scripting/next21_kart_racing.sma#L1602-L1651
[controls]: https://github.com/Next21Team/Kart-Racing/blob/5ee1fb04db791d3a33d69ae9e622a4d543318d64/addons/amxmodx/scripting/next21_kart_racing.sma#L1653-L1746
[air]: https://github.com/Next21Team/Kart-Racing/blob/5ee1fb04db791d3a33d69ae9e622a4d543318d64/addons/amxmodx/scripting/next21_kart_racing.sma#L1748-L1795
[sky]: https://github.com/Next21Team/Kart-Racing/blob/5ee1fb04db791d3a33d69ae9e622a4d543318d64/addons/amxmodx/scripting/next21_kart_racing.sma#L1796-L1809
[grip]: https://github.com/Next21Team/Kart-Racing/blob/5ee1fb04db791d3a33d69ae9e622a4d543318d64/addons/amxmodx/scripting/next21_kart_racing.sma#L1825-L1875
[jump]: https://github.com/Next21Team/Kart-Racing/blob/5ee1fb04db791d3a33d69ae9e622a4d543318d64/addons/amxmodx/scripting/next21_kart_racing.sma#L1877-L1907
[zones]: https://github.com/Next21Team/Kart-Racing/blob/5ee1fb04db791d3a33d69ae9e622a4d543318d64/addons/amxmodx/scripting/next21_kart_racing.sma#L576-L605
[touch]: https://github.com/Next21Team/Kart-Racing/blob/5ee1fb04db791d3a33d69ae9e622a4d543318d64/addons/amxmodx/scripting/next21_kart_racing.sma#L4072-L4093
[impulse]: https://github.com/Next21Team/Kart-Racing/blob/5ee1fb04db791d3a33d69ae9e622a4d543318d64/addons/amxmodx/scripting/next21_kart_racing.sma#L2571-L2588
[hit]: https://github.com/Next21Team/Kart-Racing/blob/5ee1fb04db791d3a33d69ae9e622a4d543318d64/addons/amxmodx/scripting/next21_kart_racing.sma#L2556-L2568
[reset]: https://github.com/Next21Team/Kart-Racing/blob/5ee1fb04db791d3a33d69ae9e622a4d543318d64/addons/amxmodx/scripting/next21_kart_racing.sma#L2599-L2609
