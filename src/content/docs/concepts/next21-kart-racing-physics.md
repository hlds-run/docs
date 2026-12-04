---
title: How Next21 Kart Racing drifts in GoldSrc
description: See how Kart Racing separates steering from momentum, and why stopping the kart means clearing two velocities.
---

Point a kart east while it’s sliding northeast. It doesn’t snap east when you turn the wheel: the body turns first, and grip gradually pulls its motion around. That gap between where it **points** and where it **goes** is what makes [Kart Racing by Quake’R / Next21Team][credit] feel like a kart rather than a player with a different model.

## How the kart drifts

The player supplies [button input][input], but the server moves a [separate kart entity][entity]. The kart uses [yaw and horizontal velocity][grip] for different jobs:

- **Yaw** tells the plugin where to apply throttle.
- **Horizontal velocity** tells it where the kart is actually going. Grip applies a limited sideways correction instead of replacing that velocity.

[Braking while holding forward][controls] raises the steering limit and lowers the grip cap, so the body can turn more sharply while the kart is still sliding. If you replace velocity with `heading × speed` on every update, you erase the sideways motion that makes the drift possible.

## Why zero velocity isn’t always a stop

Before applying driving forces, the [kart’s update][think] blends **80% of the previous horizontal velocity saved by the plugin** with **20% of the live horizontal velocity from GoldSrc**. If the saved X component is 500 and the live X component is zero, the next update starts at **400**, before the forces are applied. A bump doesn’t immediately erase the kart’s momentum, but clearing only the live velocity won’t reliably stop it either.

**Don’t** zero just the entity’s velocity when resetting a vehicle that also stores momentum. **Do** clear both the live and saved values. [Kart Racing’s hit handler][hit] clears both, plus the engine-force accumulator. The 80:20 split is a tuning choice per update, not a general rule for collision handling.

More from the same mod: [checkpoint and recovery logic](../next21-kart-racing-checkpoint-state/) and [how the sprite UI follows the camera](../next21-kart-racing-sprite-ui/).

[credit]: https://github.com/Next21Team/Kart-Racing/blob/5ee1fb04db791d3a33d69ae9e622a4d543318d64/addons/amxmodx/scripting/next21_kart_racing.sma#L1-L14
[entity]: https://github.com/Next21Team/Kart-Racing/blob/5ee1fb04db791d3a33d69ae9e622a4d543318d64/addons/amxmodx/scripting/next21_kart_racing.sma#L2441-L2474
[input]: https://github.com/Next21Team/Kart-Racing/blob/5ee1fb04db791d3a33d69ae9e622a4d543318d64/addons/amxmodx/scripting/next21_kart_racing.sma#L1549-L1599
[think]: https://github.com/Next21Team/Kart-Racing/blob/5ee1fb04db791d3a33d69ae9e622a4d543318d64/addons/amxmodx/scripting/next21_kart_racing.sma#L1602-L1651
[controls]: https://github.com/Next21Team/Kart-Racing/blob/5ee1fb04db791d3a33d69ae9e622a4d543318d64/addons/amxmodx/scripting/next21_kart_racing.sma#L1653-L1746
[grip]: https://github.com/Next21Team/Kart-Racing/blob/5ee1fb04db791d3a33d69ae9e622a4d543318d64/addons/amxmodx/scripting/next21_kart_racing.sma#L1825-L1875
[hit]: https://github.com/Next21Team/Kart-Racing/blob/5ee1fb04db791d3a33d69ae9e622a4d543318d64/addons/amxmodx/scripting/next21_kart_racing.sma#L2556-L2568
