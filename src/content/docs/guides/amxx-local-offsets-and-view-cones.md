---
title: Use local offsets and test view cones in Pawn
description: Translate forward, right, and up into world coordinates, then test a field of view with a dot product instead of subtracting Euler angles.
---

“32 units to my right” is not “add 32 to world Y.” Right depends on where the player is facing. Similarly, “is this point inside my view cone?” is not “do two yaw numbers look close?” The basis and the dot product answer these directly.

## Convert a local offset to a world point

Build a basis from the view angles, then compose it with the eye position:

`point = eye + forward × ahead + right × sideways + up × height`

At yaw 0° and pitch 0°, `forward` is +X and `right` is −Y. For an offset parallel to the floor, use a **yaw-only basis**: set pitch and roll to zero before computing it. For an offset relative to the camera, keep them. A [community question about rotating an offset with the player’s aim][offset-thread] illustrates why adding world axes only seems to work while the player faces one way.

![Three local steps from the eye reach (164, 68, 32): forward 64 along +X, right 32 along −Y and up 16 along +Z](../../../assets/goldsrc-local-offset.svg)

With the GoldSrc basis, `forward × up` points right at zero angles. Switching the operands reverses the result. For a signed turn around a unit normal `n`, use `atan2(n · (a × b), a · b)` on directions projected into that plane; in the XY plane with +Z as the normal, positive yaw takes +X toward +Y. Use separate output storage for [`xs_vec_cross`](../../reference/amxx/xs/xs_vec_cross/): the stock does not allow reusing either input array as its output.

## Test a circular cone without an inverse cosine

Normalize the vector from the eye to the target. For unit vectors, `forward · toward` equals the cosine of their separation. If the **full** cone angle is 90°, compare the dot with `cos(45°)`, about 0.707. With a normalized direction, a dot of 1 is straight ahead, 0 is sideways and −1 is behind. It does not tell you left from right: compare with the local right vector for that, or use the signed cross-product component when you have chosen a plane and its normal.

![Slice of a 90° cone: one target between the 45° edges passes and a target beyond an edge fails the cosine threshold](../../../assets/goldsrc-view-cone.svg)

The example uses a fixed eye and yaw to make its outputs easy to check:

```pawn title="view_cone_probe.sma"
#include <amxmodx>
#include <xs>

public stock const PluginName[] = "View cone probe";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run Docs";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/guides/amxx-local-offsets-and-view-cones/";
public stock const PluginDescription[] = "Compare local offsets and view-cone membership.";

public plugin_init()
{
    register_srvcmd("view_cone_probe", "CmdProbe");
}

public CmdProbe()
{
    new Float:eye[3] = { 100.0, 100.0, 16.0 };
    new Float:angles[3] = { 0.0, 0.0, 0.0 };
    new Float:target[3] = { 140.0, 120.0, 16.0 };
    new Float:forwardVec[3], Float:right[3], Float:up[3], Float:point[3];

    xs_anglevectors(angles, forwardVec, right, up);
    xs_vec_add_scaled(eye, forwardVec, 64.0, point);
    xs_vec_add_scaled(point, right, 32.0, point);
    xs_vec_add_scaled(point, up, 16.0, point);

    new Float:minimumDot = floatcos(45.0, degrees);
    server_print("Local marker: %.1f %.1f %.1f", point[0], point[1], point[2]);
    server_print("Target in 90-degree cone: %d",
        IsInsideViewCone(eye, target, forwardVec, minimumDot));
    return PLUGIN_HANDLED;
}

stock bool:IsInsideViewCone(const Float:eye[3], const Float:target[3],
    const Float:forwardVec[3], Float:minimumDot)
{
    new Float:toward[3];
    xs_vec_sub(target, eye, toward);
    if (xs_vec_sqdistance(eye, target) < 0.000001)
        return false;

    xs_vec_normalize(toward, toward);
    return xs_vec_dot(forwardVec, toward) >= minimumDot;
}
```

Expected: the marker is `(164, 68, 32)` and the target passes. An eye and target at the same position return false by policy. This is a geometric cone, not exact screen projection or proof of visibility. A wall still requires a trace. If you only need a horizontal cone, drop Z and normalize again; a target directly above then has no horizontal direction.

An older [Fakemeta view-cone stock posted on AlliedModders][cone-thread] shows a common trap: it flattens the target and the forward vector, but normalizes only the target. For a pitched orientation the flattened forward can be shorter than one, so the dot threshold no longer describes the intended horizontal cone. Build a yaw-only forward vector, or normalize **both** projected directions before comparing.

If you actually need to display the angle, use `floatacos(floatclamp(dot, -1.0, 1.0), degrees)` after normalizing both inputs. Clamping absorbs small roundoff, not incorrect inputs. In pinned AMXX, [`xs_vec_angle` applies acos directly to the dot][xs-angle], so normalize its inputs first. In a frequently called filter, compute the cosine threshold when configuration changes, and reject invalid or out-of-range candidates before any trace.

See [how the engine builds its basis](../goldsrc-choose-vector-angle-apis/) and [trace from the crosshair](../amxx-find-entity-under-crosshair/) for the next step.

[cone-thread]: https://forums.alliedmods.net/showthread.php?p=1443339
[offset-thread]: https://forums.alliedmods.net/showthread.php?t=286040
[xs-angle]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/plugins/include/xs.inc#L737-L748
