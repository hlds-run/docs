---
title: Build your first view vectors in AMX Mod X
description: Convert a player’s view angles to forward, right, and up, then calculate a point in front of their eyes without moving the player.
---

A map coordinate says **where**. A view angle says **which way**. This read-only AMX Mod X plugin computes a point 64 map units in front of a player’s eyes and prints the vectors so you can check each step. It works with GoldSrc player view angles and does not require ReAPI or Ham.

## 1. Predict the result before testing in game

For pitch 0°, yaw 0°, roll 0°, GoldSrc’s basis is forward `(1, 0, 0)`, right `(0, -1, 0)`, up `(0, 0, 1)`. The sign on right is intentional. At yaw 90° the forward vector is approximately `(0, 1, 0)`. At positive pitch with yaw and roll zero, the forward Z component is **negative** in [GoldSrc’s angle-to-basis convention][basis].

AMX Mod X’s [`angle_vector`](../../reference/amxx/vector/angle_vector/) returns the chosen axis. This example uses the [`xs_anglevectors`](../../reference/amxx/xs/xs_anglevectors/) stock to obtain all three in one call. It does not need the shared engine direction globals.

## 2. Build the read-only example

Save this as `view_vectors_probe.sma`, compile it, and load it on your test server:

```pawn title="view_vectors_probe.sma"
#include <amxmodx>
#include <fakemeta>
#include <xs>

public plugin_init()
{
    register_plugin("View vectors probe", "1.0", "HLDS.run Docs");
    register_clcmd("view_vectors_probe", "CmdProbe");
}

public CmdProbe(id)
{
    if (!is_user_alive(id))
        return PLUGIN_HANDLED;

    new Float:angles[3], Float:origin[3], Float:viewOffset[3], Float:eye[3];
    new Float:forwardVec[3], Float:right[3], Float:up[3], Float:point[3];

    pev(id, pev_v_angle, angles);
    pev(id, pev_origin, origin);
    pev(id, pev_view_ofs, viewOffset);
    xs_vec_add(origin, viewOffset, eye);

    xs_anglevectors(angles, forwardVec, right, up);
    xs_vec_add_scaled(eye, forwardVec, 64.0, point);

    PrintVector(id, "Eye", eye);
    PrintVector(id, "Forward", forwardVec);
    PrintVector(id, "Right", right);
    PrintVector(id, "Up", up);
    PrintVector(id, "64 units ahead", point);
    return PLUGIN_HANDLED;
}

stock PrintVector(id, const label[], const Float:value[3])
{
    console_print(id, "%s: (%.3f, %.3f, %.3f)", label, value[0], value[1], value[2]);
}
```

![AMX Mod X 1.10.0.5490 compiler output for view_vectors_probe.sma](../../../assets/goldsrc-view-vectors-compiler.webp)

## 3. Check what changes when you look around

Run `view_vectors_probe` in the player console. Stand still, look around and run it again. The eye position should stay roughly the same, and the forward vector and point ahead should change. Then look sharply up; forward Z should be positive. Compare values with a tolerance instead of requiring an exact zero after a quarter turn.

`pev_v_angle` here describes the player view. For an ordinary model’s orientation, inspect `pev_angles` and that model’s forward convention. The result is a **calculated point**, not a hit location: it may be behind a wall. To test a line to the point, use a trace; see [Find the entity under a player’s crosshair](../../guides/amxx-find-entity-under-crosshair/). If the only output you need is a velocity vector, [`velocity_by_aim`](../../reference/amxx/vector/velocity_by_aim/) computes it but does not apply it to the entity.

For a longer community walkthrough, see the [AlliedModders player-view vector tutorial](https://forums.alliedmods.net/archive/index.php/t-262138.html). For these exact conventions, this page follows the pinned engine implementation.

For an actual impact point or a placed marker, try [select or place at the crosshair](../../guides/amxx-pick-or-place-at-crosshair/).

Return to the [vector and angle explanation](../../concepts/goldsrc-vectors-and-angle-units/) or continue with [local offsets and field-of-view tests](../../guides/amxx-local-offsets-and-view-cones/). The screenshot shows compilation, not a live game test.

[basis]: https://github.com/rehlds/ReHLDS/blob/196300131858d1e087267fb2fb60cb935f8f8873/rehlds/engine/mathlib.cpp#L208-L243
