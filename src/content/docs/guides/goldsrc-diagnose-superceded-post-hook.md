---
title: Diagnose a GoldSrc post hook when the original call may be skipped
description: Compare Fakemeta boundary observations with a Ham method probe to tell a post callback from execution of the original Game DLL routine.
---

A Fakemeta post callback tells you that the dispatcher reached its **post phase**, not that the Game DLL ran the original body. If your plugin treats post as proof of a state change inside that body, it can misdiagnose failures when another Metamod plugin (including one using Fakemeta) suppresses the call.

This guide uses `PlayerPreThink` in a private GoldSrc setup with AMX Mod X **Fakemeta** and **Ham Sandwich**. The probe observes only; it does not change player state, call the original directly, or override any return. For the architecture behind it, see [the GoldSrc call path][call-path].

## Compare the boundary and the inner method

The pinned [Metamod dispatcher][dispatcher] invokes pre hooks, considers the original call, and invokes post hooks. Its [game-call macro][game-call] can skip the original for `MRES_SUPERCEDE` without removing the post phase. In the [Valve Half-Life SDK][valve], the outer `PlayerPreThink` wrapper reaches the player's inner `PreThink` method if it has a valid private player object. The two observations are therefore at different boundaries.

Save this as `prethink_boundary_probe.sma`, compile it, and install it on a private server as in the [first-plugin tutorial][first]. The target runtime needs a supported Ham mapping for its specific mod and build.

~~~pawn title="prethink_boundary_probe.sma"
#include <amxmodx>
#include <fakemeta>
#include <hamsandwich>

const SampleLimit = 64;
new g_Target;
new g_TargetUserId;
new g_OuterPre;
new g_InnerPre;
new g_OuterPost;
new bool:g_InOuter;

public stock const PluginName[] = "PreThink Boundary Probe";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run Docs";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/guides/goldsrc-diagnose-superceded-post-hook/";
public stock const PluginDescription[] = "Compare Fakemeta and Ham PreThink callbacks in a boundary probe.";

public plugin_init()
{
    register_srvcmd("docs_prethink_probe", "ArmProbe");
    register_forward(FM_PlayerPreThink, "ObserveOuterPre", 0);
    register_forward(FM_PlayerPreThink, "ObserveOuterPost", 1);

    if (IsHamValid(Ham_Player_PreThink))
        RegisterHam(Ham_Player_PreThink, "player", "ObserveInnerPre");
    else
        set_fail_state("Ham_Player_PreThink unavailable on this mod");
}

public ArmProbe()
{
    new arg[12];
    read_argv(1, arg, charsmax(arg));
    new userid = str_to_num(arg);
    new slot = userid > 0 ? find_player_ex(FindPlayer_MatchUserId, userid) : 0;
    if (slot < 1 || slot > MaxClients || !is_user_connected(slot))
    {
        server_print("Usage: docs_prethink_probe <connected userid>");
        return PLUGIN_HANDLED;
    }

    g_Target = slot;
    g_TargetUserId = userid;
    g_OuterPre = g_InnerPre = g_OuterPost = 0;
    g_InOuter = false;
    return PLUGIN_HANDLED;
}

public ObserveOuterPre(id)
{
    if (id == g_Target)
    {
        g_InOuter = true;
        g_OuterPre++;
    }

    return FMRES_IGNORED;
}

public ObserveInnerPre(id)
{
    if (id == g_Target && g_InOuter)
        g_InnerPre++;

    return HAM_IGNORED;
}

public ObserveOuterPost(id)
{
    if (id != g_Target)
        return FMRES_IGNORED;

    g_InOuter = false;
    if (++g_OuterPost == SampleLimit)
    {
        server_print("userid=%d outer-pre=%d inner-ham-pre=%d outer-post=%d",
            g_TargetUserId, g_OuterPre, g_InnerPre, g_OuterPost);
        g_Target = 0;
    }
    return FMRES_IGNORED;
}

public client_disconnected(id)
{
    if (id == g_Target)
        g_Target = 0;
}
~~~

![An offline C++ harness using Metamod dispatch macros reports pre and post called once in both cases, with the original called only for IGNORED.](../../../assets/advanced-prethink-boundary-harness.webp)

*Actual C++ harness output. It runs the pinned wrapper and game-call macros with stub pre/post callbacks; only the aggregated pre result is injected. It does not execute GoldSrc, Fakemeta or Ham. The separate Pawn probe compiled cleanly with AMX Mod X 1.10.0.5490.*

## Isolate the disagreement

1. **Establish a baseline.** On a private test server, take a human player who can stay connected and active. From the server console, use `status` to find the connected player's **userid**. Run `docs_prethink_probe <userid>`; the probe resolves it to the current AMXX slot and reports the userid with the result. A missing connection is rejected, and a disconnect disarms the sample.
2. **Compare like with like.** On the same mod build, player state, and map, compare one run with optional plugins out and a second with the suspected combination in. Leave the dependencies and probe unchanged. Obtain several windows in each configuration. The probe emits one summary after 64 matching outer post calls, rather than logging each hot-path callback. The boolean boundary marker assumes ordinary, non-recursive calls; disable other experimental hook code or build a depth-aware probe if your setup deliberately re-enters the wrapper.
3. **Interpret missing observations carefully.** If the baseline inner-Ham counter advances and outer post still reaches 64 in the other run but the inner count collapses, the loss lies between the two observations. Check a suspected pre handler's return branch. If you have an existing C/C++ Metamod observer, capture the accumulated result via [`META_RESULT_STATUS`][meta-status] at entry to the first post observer, before any post handler has changed it. Reproduce in a minimal plugin set so the result can be attributed. The Pawn counters alone do not identify which plugin returned a result.
4. **Do not conclude too much from a nonzero inner count.** The Ham pre counter means the method hook was reached, not that Ham let the method body run. Conversely, zero in both configurations could mean an unsupported layout, a different player class or state, or an invalid test path. A post count alone cannot separate those cases.

If neither outer counter advances, check that the client is active and that the registered hook fired in that mod at all; the probe reports nothing until the sample completes. If only some windows disagree, report the target userid, mod and module versions, plugin order, and all three counts. For a production change that depends on a state transition, verify that state directly rather than inferring it from a phase name.

[first]: ../../tutorials/amxx-first-plugin/
[call-path]: ../../concepts/goldsrc-call-path-into-pawn/
[dispatcher]: https://github.com/alliedmodders/metamod-hl1/blob/18a10db686702e8ae9e0fcb5b5febf8881dc9c2d/metamod/dllapi.cpp#L46-L51
[game-call]: https://github.com/alliedmodders/metamod-hl1/blob/18a10db686702e8ae9e0fcb5b5febf8881dc9c2d/metamod/metamod.h#L241-L265
[valve]: https://github.com/ValveSoftware/halflife/blob/b1b5cf5892918535619b2937bb927e46cb097ba1/dlls/client.cpp#L749-L756
[meta-status]: https://github.com/alliedmodders/metamod-hl1/blob/18a10db686702e8ae9e0fcb5b5febf8881dc9c2d/metamod/meta_api.h#L82-L98
