---
title: Find the entity under a player's crosshair
description: Trace from a player's eyes with Fakemeta and distinguish an entity hit from a wall or a miss.
---

Use this recipe when a map-inspection command needs the first selectable entity in front of a living player. It targets [AMX Mod X 1.10.0.5490](../../reference/amxx/) with [Fakemeta](../../reference/amxx/fakemeta/). Set up a private test server using the [first plugin guide](../../tutorials/amxx-first-plugin/).

## Trace from the player's eyes

Save as `inspect_crosshair.sma`. The chat command `/inspect` reports an index and classname, or explains why there is no selectable hit.

~~~pawn
#include <amxmodx>
#include <fakemeta>
#include <hlsdk_const>
#include <vector>

const Float:TRACE_DISTANCE = 2048.0;

public stock const PluginName[] = "Inspect crosshair entity";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/guides/amxx-find-entity-under-crosshair/";
public stock const PluginDescription[] = "Report an entity, wall, or miss from a player eye trace.";

public plugin_init()
{
    register_clcmd("say /inspect", "inspect_crosshair");
}

public inspect_crosshair(id)
{
    if (!is_user_alive(id))
    {
        return PLUGIN_HANDLED;
    }

    new Float:eye[3], Float:viewOffset[3], Float:viewAngles[3];
    new Float:direction[3], Float:end[3];
    pev(id, pev_origin, eye);
    pev(id, pev_view_ofs, viewOffset);
    pev(id, pev_v_angle, viewAngles);
    angle_vector(viewAngles, ANGLEVECTOR_FORWARD, direction);

    for (new axis = 0; axis < 3; axis++)
    {
        eye[axis] += viewOffset[axis];
        end[axis] = eye[axis] + direction[axis] * TRACE_DISTANCE;
    }

    new trace = create_tr2();
    if (!trace)
    {
        client_print(id, print_chat, "Could not allocate a trace.");
        return PLUGIN_HANDLED;
    }

    engfunc(EngFunc_TraceLine, eye, end, DONT_IGNORE_MONSTERS, id, trace);

    new Float:fraction;
    get_tr2(trace, TR_flFraction, fraction);
    new startedInSolid = get_tr2(trace, TR_StartSolid) || get_tr2(trace, TR_AllSolid);
    new hit = get_tr2(trace, TR_pHit);
    free_tr2(trace);

    if (startedInSolid)
    {
        client_print(id, print_chat, "Trace started inside solid geometry.");
    }
    else if (fraction >= 1.0)
    {
        client_print(id, print_chat, "No collision within range.");
    }
    else if (hit <= 0)
    {
        client_print(id, print_chat, "Blocked without a selectable entity.");
    }
    else if (!pev_valid(hit))
    {
        client_print(id, print_chat, "Hit entity is no longer valid.");
    }
    else
    {
        new classname[64];
        pev(hit, pev_classname, classname, charsmax(classname));
        client_print(id, print_chat, "Entity %d (%s)", hit, classname);
    }

    return PLUGIN_HANDLED;
}
~~~

1. **Start at eye level.** In [`plugin_init`](../../reference/amxx/amxmodx/plugin_init/), [`register_clcmd`](../../reference/amxx/amxmodx/register_clcmd/) sets up the command. [`is_user_alive`](../../reference/amxx/amxmodx/is_user_alive/) excludes dead players and spectators. Read [`pev_origin`](../../reference/amxx/fakemeta_const/enum-L196/#pev_origin), [`pev_view_ofs`](../../reference/amxx/fakemeta_const/enum-L196/#pev_view_ofs), and [`pev_v_angle`](../../reference/amxx/fakemeta_const/enum-L196/#pev_v_angle) with [`pev`](../../reference/amxx/fakemeta/pev/). Add the view offset and project the endpoint using [`angle_vector`](../../reference/amxx/vector/angle_vector/) with [`ANGLEVECTOR_FORWARD`](../../reference/amxx/vector/macros-used-for-angle-vector-L22/#anglevector_forward).
2. **Trace once.** [`engfunc`](../../reference/amxx/fakemeta/engfunc/) with [`EngFunc_TraceLine`](../../reference/amxx/fakemeta_const/enum-L41/#engfunc_traceline) skips the calling player, not the target. [`DONT_IGNORE_MONSTERS`](../../reference/amxx/hlsdk_const/macros-valid-constants-for-fnomonsters-parameter-of-engfunc-traceli-L224/#dont_ignore_monsters) keeps players and monsters eligible for collision. This is a server-side view ray, not a model of projectile behavior.
3. **Copy before freeing.** [`create_tr2`](../../reference/amxx/fakemeta/create_tr2/) allocates a private result handle. [`get_tr2`](../../reference/amxx/fakemeta/get_tr2/) reads [`TR_flFraction`](../../reference/amxx/fakemeta_const/TraceResult/#tr_flfraction) by reference and returns [`TR_StartSolid`](../../reference/amxx/fakemeta_const/TraceResult/#tr_startsolid), [`TR_AllSolid`](../../reference/amxx/fakemeta_const/TraceResult/#tr_allsolid), and [`TR_pHit`](../../reference/amxx/fakemeta_const/TraceResult/#tr_phit) directly. Release it once with [`free_tr2`](../../reference/amxx/fakemeta/free_tr2/).
4. **Distinguish a miss from a wall.** A fraction of 1 means no obstruction before the endpoint. A shorter trace with no positive hit can be world geometry. Use [`pev_valid`](../../reference/amxx/fakemeta/pev_valid/) before reading [`pev_classname`](../../reference/amxx/fakemeta_const/enum-L196/#pev_classname); [`charsmax`](../../reference/amxx/string_const/charsmax/) excludes the buffer terminator. [`client_print`](../../reference/amxx/amxmodx/client_print/) with [`print_chat`](../../reference/amxx/amxconst/enum-L277/#print_chat) shows the result; [`PLUGIN_HANDLED`](../../reference/amxx/amxconst/macros-return-codes-L162/#plugin_handled) consumes the command.

## Check on a test server

[Compile and load the example](../../tutorials/amxx-first-plugin/#load-and-check-the-plugin). Aim at another player or solid door: expect a positive index and a classname. Aim at a world wall: expect no selectable entity, even if an entity is behind it. Aim down an unobstructed path longer than the range: expect no collision. Crouch and confirm the ray follows eye height. A dead or spectating player should see no result. Visible but non-solid entities are not necessarily traceable.

The [AlliedModders question about the player's aim trace](https://forums.alliedmods.net/showthread.php?t=67429) motivates this example. [Issue #122](https://github.com/hlds-run/docs/issues/122) tracks the project recipe. The code is original, not copied from the forum.
