---
title: Read return values from Fakemeta and Ham
description: Use a read-only test plugin to tell apart Pawn native status, output parameters, Game DLL results and hook decisions.
---

When a trace prints `1`, it is tempting to conclude it hit something. With [`engfunc(EngFunc_TraceLine, …)`][trace-selector], that `1` comes from the Pawn wrapper, not from GoldSrc collision detection. The engine entry point returns `void` and writes the actual result into a `TraceResult`. A post hook adds another distinction: the value the game calculated and the status your Pawn handler returns serve different purposes.

## Identify what each call returns

| Operation | Where to read the result in Pawn |
| --- | --- |
| [`engfunc(EngFunc_TraceLine, …)`][trace-selector] | Pass a trace handle. Read the collision data with [`get_tr2`][get-tr2]. The wrapper's `1` is not a hit. |
| [`dllfunc(DLLFunc_GetGameDescription, …)`][description-selector] | Pass a string buffer and its maximum length. The wrapper returns `1` after copying the string, not a pointer, string length or game ID. |
| [`ExecuteHamB(Ham_IsAlive, client)`][execute-hamb] | The call returns the integer/boolean result of the hooked Game DLL method. A registered Ham callback still returns a `HAM_*` decision, not that boolean. |

These rules are **selector-specific**. For example, the C trace takes two `const float *` vectors, an integer flags argument, an `edict_t *` to skip, and a `TraceResult *` for output. [Fakemeta's wrapper][engine-wrapper] reads two Pawn three-cell float arrays, converts the skip index to an entity pointer, and uses the handle you pass as the output object. Don't turn all C pointers into Pawn integers: [`dllfunc`][dll-wrapper] handles the C string pointer by copying into a Pawn buffer, not by exposing the pointer.

A convenience native or stock is preferable when it answers the whole question. Use [`is_user_alive`][alive] if you only need a live-player check, or [`fm_trace_line`][trace-stock] if you only need the struck entity and the trace endpoint. The direct calls below are useful because they expose the difference between the interfaces.

## Run a read-only probe

Save as `return_probe.sma`, compile it and load it on a **local Counter-Strike 1.6 test server** with Fakemeta and Ham Sandwich available. Run `amxx_return_probe` in your **client console** while standing on a normal map floor. The plugin traces down from your player origin, reads the Game DLL's description, and calls `Ham_IsAlive` on your own player entity without changing the result.

```pawn title="return_probe.sma"
#include <amxmodx>
#include <fakemeta>
#include <hamsandwich>
#include <hlsdk_const>

public stock const PluginName[] = "Return probe";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run Docs";

const Float:ProbeDepth = 128.0;
new bool:g_ProbeActive[MAX_PLAYERS + 1];

public plugin_init()
{
    register_clcmd("amxx_return_probe", "ClCmd_ReturnProbe");

    if (IsHamValid(Ham_IsAlive))
        RegisterHam(Ham_IsAlive, "player", "OnIsAlive_Post", 1);
}

public ClCmd_ReturnProbe(client)
{
    if (client < 1 || client > MaxClients || !is_user_connected(client))
        return PLUGIN_HANDLED;

    new Float:start[3], Float:end[3], Float:fraction;
    pev(client, pev_origin, start);
    end[0] = start[0];
    end[1] = start[1];
    end[2] = start[2] - ProbeDepth;

    new trace = create_tr2();
    engfunc(EngFunc_TraceLine, start, end, IGNORE_MONSTERS, client, trace);
    get_tr2(trace, TR_flFraction, fraction);
    new hitEntity = get_tr2(trace, TR_pHit);
    new startSolid = get_tr2(trace, TR_StartSolid);
    free_tr2(trace);

    new game[64];
    new copied = dllfunc(DLLFunc_GetGameDescription, game, charsmax(game));
    console_print(client, "game copied=%d, description=%s", copied, game);
    console_print(client, "trace fraction=%.3f, hit entity=%d, start solid=%d", fraction, hitEntity, startSolid);

    if (IsHamValid(Ham_IsAlive))
    {
        g_ProbeActive[client] = true;
        new alive = ExecuteHamB(Ham_IsAlive, client);
        g_ProbeActive[client] = false;
        console_print(client, "Ham call result=%d", alive);
    }
    else
    {
        console_print(client, "Ham_IsAlive is unavailable for this mod.");
    }

    return PLUGIN_HANDLED;
}

public OnIsAlive_Post(client)
{
    if (client < 1 || client > MaxClients || !g_ProbeActive[client])
        return HAM_IGNORED;

    new status = GetHamReturnStatus();
    if (status >= HAM_SUPERCEDE)
    {
        console_print(client, "Ham post: original not verified; hook status=%d", status);
        return HAM_IGNORED;
    }

    new original;
    GetOrigHamReturnInteger(original);
    console_print(client, "Ham post: original=%d, hook status=%d", original, status);
    return HAM_IGNORED;
}
```

Look at the three results separately:

- **Trace:** A fraction below `1.0` means the trace stopped short of its endpoint. Check `TR_StartSolid` separately; a trace that starts inside solid geometry is not a clean measurement of floor distance. The entity result is a separate field: `-1` means Fakemeta did not report an entity, and does not by itself prove the trace was unobstructed. The trace handle belongs to this command and is freed after the reads. The player index is an argument to the trace, not the trace handle.
- **Description:** `copied=1` is the status of the Pawn wrapper; the actual text is in `game`. The string content depends on the loaded Game DLL.
- **Ham:** In a stock setup, the original and the call result should agree. A live player normally returns `1`. If another plugin changes or blocks the original, you may see different output. [`IsHamValid`][ham-valid] checks whether the method is configured for the current mod; this example does not substitute other mods' selectors.

The sample compiled with AMX Mod X **1.10.0.5490**, with no warnings. The screenshot shows the compiler output, not a game-server test.

![AMX Mod X 1.10.0.5490 compiler output for return_probe.sma, ending in Done without warnings.](../../../assets/amxx-fakemeta-ham-return-probe.webp)

## Observe a hook without overriding it

**Fakemeta:** `FM_GetGameDescription` is the *hook selector*, not the direct-call selector. Register it with [`register_forward(FM_GetGameDescription, "OnDescription_Post", 1)`][register-forward]. Its Pawn handler takes **no arguments**: the original string is not an implicit argument. Inside the post handler, read it with [`get_orig_retval(game, charsmax(game))`][orig-fm] and return `FMRES_IGNORED` to observe only. To change the return of a compatible **pre** hook, the replacement value is set through [`forward_return`][fm-return] and the handler returns the appropriate `FMRES_*` status. The pinned include [warns against relying on Fakemeta's `FMRES_OVERRIDE`][fm-status]; `FMRES_SUPERCEDE` can skip the original's side effects entirely. Neither belongs in a diagnostic observer.

**Ham:** The `IsAlive` handler receives `client` because that is the method's `this` object represented as an entity index. It does not receive the method's result as a parameter. [`GetOrigHamReturnInteger(original)`][orig-ham] fills a Pawn output variable from the original-return slot. Its native return is not the boolean being inspected. [`GetHamReturnInteger`][ham-override-slot] reads a **different slot**, used for replacement values, so it is not a general way to ask what the caller will receive. To change a compatible integer result, set a replacement using `SetHamReturnInteger` and return a matching `HAM_*` decision, rather than returning `0` or `1` as if the handler were the game method.

A post handler does not prove that the original ran. In the [pinned Ham dispatcher][ham-dispatch], a pre `HAM_SUPERCEDE` skips the original but can still be followed by post callbacks. The status seen in a post handler also includes decisions from earlier post handlers, so `status >= HAM_SUPERCEDE` does not prove that the original was skipped. The example conservatively reports that the original result could not be verified and leaves the original-return slot unread. The sample uses `ExecuteHamB` to include Ham forwards deliberately. Do not call `ExecuteHamB` for the same method from its own hook; it can invoke that handler again. Use [`ExecuteHam`][execute-ham] when you specifically want to call the method without running its Ham hooks.

New to these calls? Start with [your first engine and Game DLL calls in Pawn](../../tutorials/amxx-first-engine-and-game-dll-calls/). To see how the values move through C++ code, continue with [Trace a GoldSrc call from Pawn to C++](../goldsrc-trace-fakemeta-ham-calls/).

[trace-selector]: ../../reference/amxx/fakemeta_const/enum-L41/#engfunc_traceline
[get-tr2]: ../../reference/amxx/fakemeta/get_tr2/
[description-selector]: ../../reference/amxx/fakemeta_const/enum-L134/#dllfunc_getgamedescription
[execute-hamb]: ../../reference/amxx/hamsandwich/ExecuteHamB/
[execute-ham]: ../../reference/amxx/hamsandwich/ExecuteHam/
[engine-wrapper]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/modules/fakemeta/engfunc.cpp#L387-L412
[dll-wrapper]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/modules/fakemeta/dllfunc.cpp#L180-L184
[alive]: ../../reference/amxx/amxmodx/is_user_alive/
[trace-stock]: ../../reference/amxx/fakemeta_util/fm_trace_line/
[ham-valid]: ../../reference/amxx/hamsandwich/IsHamValid/
[register-forward]: ../../reference/amxx/fakemeta/register_forward/
[orig-fm]: ../../reference/amxx/fakemeta/get_orig_retval/
[fm-return]: ../../reference/amxx/fakemeta/forward_return/
[fm-status]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/plugins/include/fakemeta_const.inc#L29-L33
[orig-ham]: ../../reference/amxx/hamsandwich/GetOrigHamReturnInteger/
[ham-override-slot]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/modules/hamsandwich/DataHandler.cpp#L59-L74
[ham-dispatch]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/modules/hamsandwich/hook_callbacks.cpp#L80-L194
