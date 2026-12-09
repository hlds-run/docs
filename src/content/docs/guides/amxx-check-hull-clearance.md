---
title: Check placement clearance with TraceHull in AMX Mod X
description: Test whether a standing or crouching player hull fits at a candidate point without moving a player or mistaking a clear ray for a clear volume.
---

[Finding a point with the crosshair](../amxx-pick-or-place-at-crosshair/) only tells you where a thin line meets the world. A point can be in empty space while a player-sized box centered there overlaps a wall or ceiling. Use a hull check before offering a player-sized destination or placing something with comparable collision bounds.

## Choose a hull and a center, not just a point

In the [pinned ReHLDS engine][hull-sizes], the standard standing hull is 32 units wide and 72 units high; the crouching hull is 32 wide and 36 high. `HULL_HUMAN` and `HULL_HEAD` select those presets, not a kind of target or a head hitbox. The origin is at the center of the hull. To compare both shapes at the same floor height, put their centers 36 and 18 units above the same feet point, respectively. Using the same center would test different feet heights.

![At the same floor height the 72-unit standing hull clips the low ceiling and the 36-unit crouched hull fits; centers are at +36 and +18](../../../assets/goldsrc-hull-clearance.svg)

The [AlliedModders vacancy discussion][forum] shows the usual stationary trace. It also mixes in `TR_InOpen`. Treat open space, water, sky, a supporting floor, and mod-specific rules as separate placement policies. For this **collision-only** demo, inspect `TR_StartSolid`, `TR_AllSolid` and `TR_flFraction`. A clear hull does not tell you whether there is ground beneath it or whether teleporting there is appropriate.

## Compare standing and crouching clearance without teleporting

Save as `hull_clearance_probe.sma`. On a private test server, run `hull_clearance_probe` in the player console. It checks a candidate 64 units ahead at the player’s current feet height and does not change location or collision state.

```pawn title="hull_clearance_probe.sma"
#include <amxmodx>
#include <fakemeta>
#include <hlsdk_const>
#include <xs>

const Float:PROBE_DISTANCE = 64.0;
const Float:STANDING_HALF_HEIGHT = 36.0;
const Float:CROUCHING_HALF_HEIGHT = 18.0;

public stock const PluginName[] = "Hull clearance probe";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run Docs";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/guides/amxx-check-hull-clearance/";
public stock const PluginDescription[] = "Test standing and crouching hull clearance without moving a player.";

public plugin_init()
{
    register_clcmd("hull_clearance_probe", "CmdProbe");
}

public CmdProbe(id)
{
    if (!is_user_alive(id))
        return PLUGIN_HANDLED;

    new Float:feet[3], Float:mins[3], Float:angles[3], Float:heading[3];
    pev(id, pev_origin, feet);
    pev(id, pev_mins, mins);
    feet[2] += mins[2];
    pev(id, pev_v_angle, angles);
    angles[XS_PITCH] = 0.0;
    angles[XS_ROLL] = 0.0;
    angle_vector(angles, ANGLEVECTOR_FORWARD, heading);
    xs_vec_add_scaled(feet, heading, PROBE_DISTANCE, feet);

    new Float:center[3];
    xs_vec_copy(feet, center);
    center[2] = feet[2] + STANDING_HALF_HEIGHT;
    new bool:standing = FitsAt(center, HULL_HUMAN, id);

    center[2] = feet[2] + CROUCHING_HALF_HEIGHT;
    new bool:crouching = FitsAt(center, HULL_HEAD, id);
    console_print(id, "Standing: %d; crouching: %d", standing, crouching);

    return PLUGIN_HANDLED;
}

stock bool:FitsAt(const Float:center[3], hull, ignore)
{
    new tr = create_tr2();
    if (!tr)
        return false;

    engfunc(EngFunc_TraceHull, center, center, DONT_IGNORE_MONSTERS, hull, ignore, tr);
    new Float:fraction;
    get_tr2(tr, TR_flFraction, fraction);
    new bool:fits = !get_tr2(tr, TR_StartSolid) && !get_tr2(tr, TR_AllSolid) && fraction >= 1.0;
    free_tr2(tr);
    return fits;
}
```

[Use start and end at the same center][hull-trace] to test occupancy. Use different start and end centers to check the swept path; a clear destination does not prove that the path is clear. The `ignore` argument skips the caller’s entity only, and `DONT_IGNORE_MONSTERS` keeps other eligible solid players or monsters in the collision query. Unlike a [`TraceLine`](../../reference/amxx/fakemeta_const/enum-L41/#engfunc_traceline) from the eyes, the hull is tested from the shape’s center.

| Test location on a level test map | Standing | Crouching |
| --- | ---: | ---: |
| Clear floor ahead, with overhead space | 1 | 1 |
| Low passage wide enough for a player | 0 | 1 |
| Candidate overlaps a solid wall | 0 | 0 |

These are expected results for those conditions, not measurements from a live server. If the ground rises or falls between you and the candidate, find the actual support point first. For an arbitrary prop, do not claim a standard player hull represents it. Use a known conservative hull or a clearance check derived from the object’s intended collision bounds and placement rules. Merely choosing the same size as its visible model is not enough.

[Back to placing a debug marker](../amxx-pick-or-place-at-crosshair/) or [review GoldSrc’s local axes](../amxx-local-offsets-and-view-cones/).

[hull-sizes]: https://github.com/rehlds/ReHLDS/blob/196300131858d1e087267fb2fb60cb935f8f8873/rehlds/engine/pr_cmds.cpp#L31-L43
[hull-trace]: https://github.com/rehlds/ReHLDS/blob/196300131858d1e087267fb2fb60cb935f8f8873/rehlds/engine/pr_cmds.cpp#L361-L382
[forum]: https://forums.alliedmods.net/archive/index.php/t-143139.html
