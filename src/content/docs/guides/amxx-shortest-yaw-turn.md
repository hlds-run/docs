---
title: Turn toward a point using the shortest yaw in Pawn
description: Use atan2 and consistent degree ranges to turn smoothly through zero without spinning the long way around.
---

If a model at 350° needs to face 10°, normal subtraction gives −340°. Turning −340° still reaches the goal, but a smooth rotation normally needs +20°. Compute the destination yaw in the XY plane, then wrap the **difference**, not just the destination.

## Convert a displacement to yaw

Use `target - source` in world coordinates, then `floatatan2(dy, dx, degrees)`. This argument order follows the [native implementation’s call to C `atan2`][atan2] even though the include names its first and second parameters `x` and `y`. Do not replace it with `atan(dy / dx)`: that loses quadrant information and divides by zero when `dx` is zero.

If both horizontal components are essentially zero, yaw is undefined even when the target is above you. Preserve the current yaw or skip the turn. This guide deliberately handles yaw only; to orient a view in 3D, see [the conversion conventions](../goldsrc-choose-vector-angle-apis/).

## Wrap the difference to one signed half-turn

The complete test plugin runs in the server console and does not alter any entities:

```pawn title="yaw_turn_probe.sma"
#include <amxmodx>

const Float:FULL_TURN = 360.0;
const Float:HALF_TURN = 180.0;

public plugin_init()
{
    register_plugin("Yaw turn probe", "1.0", "HLDS.run Docs");
    register_srvcmd("yaw_turn_probe", "CmdProbe");
}

public CmdProbe()
{
    server_print("350 -> 10: %.1f", ShortestYaw(350.0, 10.0));
    server_print("10 -> 350: %.1f", ShortestYaw(10.0, 350.0));
    server_print("10 -> 190: %.1f", ShortestYaw(10.0, 190.0));
    server_print("Northeast yaw: %.1f", floatatan2(4.0, 3.0, degrees));
    return PLUGIN_HANDLED;
}

stock Float:WrapYaw(Float:yaw)
{
    return yaw - FULL_TURN * float(floatround(yaw / FULL_TURN, floatround_floor));
}

stock Float:ShortestYaw(Float:current, Float:target)
{
    return WrapYaw(target - current + HALF_TURN) - HALF_TURN;
}
```

![AMX Mod X 1.10.0.5490 compiler output for yaw_turn_probe.sma](../../../assets/goldsrc-yaw-turn-compiler.webp)

| Input | Expected |
| --- | ---: |
| From 350° to 10° | +20° |
| From 10° to 350° | −20° |
| From 10° to 190° | −180°, the deliberate tie choice |
| Direction `(3, 4, 0)` | About 53.1° |

`WrapYaw` uses floor, so a negative angle wraps without a separate special case and normal game angles can span multiple turns. For a smooth yaw change, clamp the signed difference to your maximum degrees per update, add that step to the current yaw, then wrap if the caller needs a canonical angle. To interpolate, use `start + fraction * ShortestYaw(start, goal)`, not a direct average of the two absolute angles. The screenshot records compilation; the table gives expected output.

A [community Paintball discussion][paintball] is a useful contrast: its code adds 180° to a surface-derived yaw and then subtracts 360° if necessary. Those operations are not interchangeable: the first reverses the horizontal facing, the second leaves it unchanged. The example alone is not evidence that every model, decal or surface normal needs the same correction.

[atan2]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/float.cpp#L412-L424
[paintball]: https://amxx.pl/topic/126390-paintball-pomoc-przy-edycji-kodu/
