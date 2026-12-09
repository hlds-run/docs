---
title: Verify a ReAPI hook's Pawn callback signature
description: Trace a named Pawn callback from RegisterHookChain through the pinned ReAPI adapter, and distinguish hook control from the game's return value.
---

A clean Pawn build doesn't prove that a [`RegisterHookChain`](../../reference/reapi/reapi/RegisterHookChain/) callback receives the arguments you expect. The registration call names a public function in a string. The compiler checks the native's parameters, not whether the function behind that string matches the arguments the adapter sends.

This guide uses **ReAPI 5.29.0.358** and `RG_RoundEnd` on a Counter-Strike server with ReGameDLL_CS. Don't treat this game-DLL hook as a portable Half-Life forward.

## Trace the argument list before writing the handler

Open [`RG_RoundEnd`](../../reference/reapi/reapi_gamedll_const/GamedllFunc/#rg_roundend), then follow the [include's source comment](https://github.com/rehlds/ReAPI/blob/1c448d06e8c1cebaea061d6b81b94e85f6262649/reapi/extra/amxmodx/scripting/include/reapi_gamedll_const.inc#L308-L312). It gives three Pawn arguments: `WinStatus:status`, `ScenarioEventEndRound:event`, and `Float:tmDelay`, in that order. The [pinned C++ adapter](https://github.com/rehlds/ReAPI/blob/1c448d06e8c1cebaea061d6b81b94e85f6262649/reapi/src/hook_callback.cpp#L712-L720) confirms the order and types. Its first C++ argument, `chain`, is an internal dispatch object; it isn't a fourth Pawn argument.

The [registration implementation](https://github.com/rehlds/ReAPI/blob/1c448d06e8c1cebaea061d6b81b94e85f6262649/reapi/src/natives/natives_hookchains.cpp#L15-L49) checks that the hook exists, its dependency is available, and a public function with the requested name can be found. That name lookup does not prove that the declared Pawn arguments agree with the adapter. Changing the callback's `Float:` argument to an untagged integer, for instance, changes how Pawn interprets the value; it doesn't ask the adapter for an integer.

![The ReAPI hook adapter's callForward line lists RG_RoundEnd, original, winStatus, event, and tmDelay.](../../../assets/reapi-round-end-adapter.webp)

*The pinned ReAPI source excerpt shown in a log viewer. The Pawn argument list starts at `winStatus`, after the hook identifier and the internal `original` callback.*

## Start with a read-only observation

This example uses a post hook to record the arguments without changing round behavior. It stays off the per-frame hot path.

~~~pawn title="reapi_round_end_probe.sma"
#include <amxmodx>
#include <reapi>

public stock const PluginName[] = "ReAPI Round End Probe";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/guides/reapi-audit-hook-signature/";
public stock const PluginDescription[] = "Observe round-end hook arguments without changing the result.";

public plugin_init()
{
    if (RegisterHookChain(RG_RoundEnd, "OnRoundEndPost", true) == INVALID_HOOKCHAIN)
    {
        set_fail_state("Could not register the ReAPI round end hook");
    }
}

public OnRoundEndPost(WinStatus:status, ScenarioEventEndRound:event,
    Float:delay)
{
    server_print("[round hook] status=%d event=%d delay=%.2f",
        _:status, _:event, delay);

    return HC_CONTINUE;
}
~~~

The C++ adapter's `bool` is the game function's return type. `HC_CONTINUE` from the Pawn public callback is a **hook control** result, not the game's Boolean. The underscore tag overrides in the log call print the two enum values as integers; the delay stays tagged and is formatted as a float.

## Separate compilation, registration and behavior

1. **Compile** with the pinned ReAPI release includes and AMX Mod X 1.10.0.5490. Fix diagnostics first, but don't treat a successful build as a signature check.
2. **Register** on a private server with matching ReAPI and ReGameDLL_CS. An invalid hook handle is a registration failure; inspect the server log for the missing hook, dependency or function name.
3. **Observe** a normal round end. Expect a single log line per invocation of that game function, with a meaningful outcome, reason and delay for that invocation. Do not equate hook calls with a guaranteed count of completed rounds without checking the game code and server settings.

If a hook has an array, a reference, or a return value that you intend to change, repeat the source comparison for that specific hook. Don't infer its Pawn signature by copying a similarly named C++ function or a callback from another module.
