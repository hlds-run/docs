---
title: Select an entity or place a marker at the crosshair
description: Use one GoldSrc eye ray to inspect an entity or place a non-solid marker just outside a world wall.
---

Use the same trace for two tasks: **choose the first solid entity the player is looking at**, or **place a point on the world where the view ray hits**. The first uses the hit entity index. The second uses the impact point and its surface normal. Neither should use the ray’s requested endpoint as the hit location.

| Trace outcome | Select | Place |
| --- | --- | --- |
| Fraction is 1 | No collision | Do not create a marker |
| Started in solid or all solid | Discard this result | No valid surface for this recipe |
| Positive hit index | Inspect a valid entity; apply your own classname filter if selecting only props | Do not place on it in this world-only example |
| Non-positive hit index with a valid impact and normal | No selectable entity | Accept as world-style geometry in this demo |

GoldSrc uses entity index zero for the world. The pinned [Fakemeta `get_tr2` implementation][tr2] may expose a world hit as `-1` because its null check also treats the world offset as zero. A negative index alone is not proof of a hit: check fraction, solid flags and the plane normal first. This demo treats a usable surface without a positive entity index as world-style geometry; it does not recover the raw edict identity.

[Place Models][place-models] is a real plugin that places models along the player’s aim, and [the AlliedModders wall-angle discussion][wall-thread] points to the trace plane for orientation. This example keeps only the placement math and one reusable marker. It uses a private trace handle and checks for a miss before reading the plane.

## Run one ray and choose what its result means

Save as `aim_pick_place.sma`. On a private test server, run `aim_pick` or `aim_place` from the client console. Placement requires the configuration admin flag and creates or moves one non-solid, invisible `info_target` for debugging. Both commands print the result instead of changing gameplay.

```pawn title="aim_pick_place.sma"
#include <amxmodx>
#include <fakemeta>
#include <hlsdk_const>
#include <xs>

const Float:AIM_RANGE = 2048.0;
const Float:SURFACE_GAP = 2.0;
new const MARKER_CLASS[] = "hlds_docs_aim_marker";
new gPointClass;

public stock const PluginName[] = "Aim pick and place";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run Docs";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/guides/amxx-pick-or-place-at-crosshair/";
public stock const PluginDescription[] = "Inspect the aim target or place a marker on a world hit.";

public plugin_init()
{
    register_clcmd("aim_pick", "CmdAim");
    register_clcmd("aim_place", "CmdAim");
    gPointClass = engfunc(EngFunc_AllocString, "info_target");
}

public CmdAim(id)
{
    if (!is_user_alive(id))
        return PLUGIN_HANDLED;

    new command[16];
    read_argv(0, command, charsmax(command));
    new bool:place = equal(command, "aim_place") != 0;
    if (place && !(get_user_flags(id) & ADMIN_CFG))
        return PLUGIN_HANDLED;

    new Float:impact[3], Float:normal[3], hit;
    if (!TraceAim(id, hit, impact, normal))
    {
        console_print(id, "No usable surface or entity in range.");
        return PLUGIN_HANDLED;
    }

    if (!place && hit > 0 && pev_valid(hit))
    {
        new classname[64];
        pev(hit, pev_classname, classname, charsmax(classname));
        console_print(id, "Selected %d (%s)", hit, classname);
    }
    else if (place && hit <= 0 && xs_vec_dot(normal, normal) > 0.000001)
    {
        new Float:point[3];
        xs_vec_add_scaled(impact, normal, SURFACE_GAP, point);
        new marker = engfunc(EngFunc_FindEntityByString, -1, "classname", MARKER_CLASS);
        if (marker <= 0)
        {
            marker = engfunc(EngFunc_CreateNamedEntity, gPointClass);
            if (marker <= 0)
                return PLUGIN_HANDLED;

            if (dllfunc(DLLFunc_Spawn, marker) < 0 || !pev_valid(marker))
                return PLUGIN_HANDLED;

            set_pev(marker, pev_classname, MARKER_CLASS);
            set_pev(marker, pev_solid, SOLID_NOT);
            set_pev(marker, pev_movetype, MOVETYPE_NONE);
        }
        engfunc(EngFunc_SetOrigin, marker, point);
        console_print(id, "Marker %d at %.1f %.1f %.1f", marker, point[0], point[1], point[2]);
    }
    else
    {
        console_print(id, "Pick a solid entity or place on world geometry.");
    }
    return PLUGIN_HANDLED;
}

stock bool:TraceAim(id, &hit, Float:impact[3], Float:normal[3])
{
    new Float:eye[3], Float:viewOffset[3], Float:angles[3], Float:dir[3], Float:end[3];
    pev(id, pev_origin, eye);
    pev(id, pev_view_ofs, viewOffset);
    pev(id, pev_v_angle, angles);
    xs_vec_add(eye, viewOffset, eye);
    angle_vector(angles, ANGLEVECTOR_FORWARD, dir);
    xs_vec_add_scaled(eye, dir, AIM_RANGE, end);

    new tr = create_tr2();
    if (!tr)
        return false;

    engfunc(EngFunc_TraceLine, eye, end, DONT_IGNORE_MONSTERS, id, tr);
    new Float:fraction;
    get_tr2(tr, TR_flFraction, fraction);
    new bool:usable = fraction < 1.0 && !get_tr2(tr, TR_StartSolid) && !get_tr2(tr, TR_AllSolid);
    if (usable)
    {
        hit = get_tr2(tr, TR_pHit);
        get_tr2(tr, TR_vecEndPos, impact);
        get_tr2(tr, TR_vecPlaneNormal, normal);
    }
    free_tr2(tr);
    return usable;
}
```

![Top-down diagram showing the view ray, its impact on a wall, and a marker moved toward open space along the surface normal](../../../assets/goldsrc-aim-placement-diagram.svg)

## Verify three cases, then choose a real entity type if needed

1. **World floor:** aim at the floor and place. If the hit is `(100, 40, 0)` with normal `(0, 0, 1)`, the marker is `(100, 40, 2)`. On a wall facing −X, clearance changes X, not Z.
2. **Solid entity:** aim at a door or player and pick. You should get an index and classname. Aim at the wall in front of one: the wall blocks the ray, so you should not pick what is behind it. Non-solid decoration may not be traceable at all.
3. **No hit within range:** aim into an unobstructed stretch beyond the set distance. Neither command should treat the projected endpoint as a collision.

For placement, the demo looks up its own marker by classname before moving it rather than storing an edict index indefinitely. Use a unique classname on your test map. A real pickup or prop needs the mod’s entity type, its normal initialization and a space check for its dimensions. Two units along the normal are only clearance for a **point**, not a guarantee that a solid object fits: [test the intended hull or bounds](../amxx-check-hull-clearance/) before spawning it. If an object must follow a moving door, a world coordinate by itself is not enough; use a different placement policy.

For a smaller read-only recipe, use [Find the entity under a player’s crosshair](../amxx-find-entity-under-crosshair/), and use the [view-vector tutorial](../../tutorials/amxx-first-view-vectors/) to check the ray’s direction independently.

[place-models]: https://github.com/igorkfmoura/amxx-plugins/blob/557de9f01a9d29e127edd54143a8fe43c732065b/place_models.sma
[tr2]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/modules/fakemeta/fm_tr2.cpp#L160-L174
[wall-thread]: https://forums.alliedmods.net/archive/index.php/t-340811.html
