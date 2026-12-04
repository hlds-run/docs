---
title: Understand GoldSrc vectors, angles, and radians
description: Distinguish points, directions, velocity and angles in Pawn, and see why a turn can be written as 180 degrees, 360 degrees, π or 2π.
---

In Pawn, a position, a velocity and an angle can all be written as `Float:value[3]`. They are not interchangeable. The three numbers describe different things, and the engine native you call decides how to read them.

| What you have | Components | Typical unit or meaning |
| --- | --- | --- |
| World position | X, Y, Z | Map units, measured from the world origin |
| Displacement | ΔX, ΔY, ΔZ | Map units from one point to another |
| Direction | X, Y, Z | Often unit length, with no speed or distance yet |
| Velocity | X, Y, Z | Map units per second |
| Orientation | Pitch, yaw, roll | Degrees at the GoldSrc engine boundary |

## A direction needs a start and a destination

If A is `(100, 40, 16)` and B is `(103, 44, 16)`, then **B − A** is `(3, 4, 0)`. Its length is 5, so the unit vector is `(0.6, 0.8, 0)`. Reversing the subtraction gives the opposite direction. Multiplying the unit vector by 20 gives a displacement of `(12, 16, 0)`. Put that displacement somewhere by adding it to a point; a direction itself is not a map coordinate.

![Top-down diagram showing A, B and their displacement of three units in X and four in Y](../../../assets/goldsrc-vector-displacement.svg)

Use [`xs_vec_sub`](../../reference/amxx/xs/xs_vec_sub/) for subtraction and [`xs_vec_add_scaled`](../../reference/amxx/xs/xs_vec_add_scaled/) for `point + direction × distance`. Check for a zero or nearly zero length before normalizing. Two coincident points have no direction; choosing an arbitrary heading is a gameplay policy, not a result of the math.

You can measure closeness without an expensive square root: compare squared length with squared distance. Do not compare squared length with a plain distance or confuse a 2D footprint with full 3D distance.

## Degrees and radians measure the same turn

A radian is the angle whose arc length equals the radius. Since a circle’s circumference is `2πr`, a full turn is `2π` radians. Degrees divide the same turn into 360 parts. Multiply degrees by `π / 180` to get radians; multiply radians by `180 / π` to get degrees.

| Turn | Degrees | Radians |
| --- | ---: | ---: |
| No turn | 0° | 0 |
| Quarter | 90° | π/2 |
| Half | 180° | π |
| Full | 360° | 2π |

![Turn wheel with equivalent degree and radian labels for zero, quarter, half, three-quarter and full turns](../../../assets/goldsrc-degree-radian-wheel.svg)

GoldSrc’s [`AngleVectors` implementation][basis] takes degrees and converts to radians before calling sine and cosine. Pawn’s [`floatcos`](../../reference/amxx/float/floatcos/) and `floatsin` default to radians. If the value came from an engine angle, select `degrees` explicitly. `floatcos(90.0, degrees)` is approximately 0; `floatcos(90.0)` means 90 **radians**, a different direction. In inverse functions, such as [`floatacos`](../../reference/amxx/float/floatacos/), the unit flag controls the **result**. Its input is a cosine, not an angle.

The AMXX float API also names `grades` (gradians): a full turn is 400 gon, a right angle is 100 gon. That mode is available in the math natives, not the unit of GoldSrc entity angles.

## Why both 180° and 360° matter

- An **absolute yaw** may use `[0°, 360°)`: 0° and 360° face the same way, and 180° is opposite to 0°.
- A **signed shortest turn** may use `[-180°, 180°)`: choose either direction at an exact half-turn and document the tie rule. From 350° to 10°, the shortest signed turn is +20°, not −340°.
- The **unsigned angle between two nonzero vectors** is in `[0°, 180°]`: a dot product tells you separation, not which way to turn.
- A **full cone width** is measured across both sides. A 90° cone extends 45° away from its centerline on each side.

These are different questions. Do not paste a 180° addition from a model-facing fix into a normalization function. Adding 180° flips a horizontal heading; adding or subtracting 360° preserves it. A model that faces backward at yaw zero can need a 180° **asset correction**, not different trigonometry.

Next: [build a vector from player view](../../tutorials/amxx-first-view-vectors/) or [compute a shortest signed yaw turn](../../guides/amxx-shortest-yaw-turn/).

[basis]: https://github.com/rehlds/ReHLDS/blob/196300131858d1e087267fb2fb60cb935f8f8873/rehlds/engine/mathlib.cpp#L208-L243
