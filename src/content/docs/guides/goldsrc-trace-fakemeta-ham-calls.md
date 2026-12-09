---
title: Trace a GoldSrc call from Pawn to C++
description: Follow a Fakemeta or Ham Sandwich call into its pinned implementation and determine what gets back to Pawn.
---

If you want to see a hook run before tracing the native layers, try [the first Fakemeta forward](../../tutorials/amxx-first-fakemeta-forward/) or [the first HamSandwich spawn hook](../../tutorials/amxx-first-ham-spawn-hook/).

A C++ declaration tells you what the engine or game DLL returns. It doesn't tell you what your Pawn expression receives. To find that out, follow the selector through the AMX Mod X bridge and read how it passes arguments and converts results. This guide uses AMX Mod X **1.10.0.5490**, ReHLDS **3.15.0.896**, and ReGameDLL_CS **5.30.0.814**. The C++ implementations below describe those builds, not every GoldSrc mod.

## 1. Find out who owns the call

| Pawn entry point | Where AMX Mod X sends it | What selects the target |
| --- | --- | --- |
| [`engfunc`](../../reference/amxx/fakemeta/engfunc/) | The engine's `enginefuncs_t` callback table | An `EngFunc_*` selector |
| [`dllfunc`](../../reference/amxx/fakemeta/dllfunc/) | The game DLL's `DLL_FUNCTIONS` callback table | A `DLLFunc_*` selector |
| [`ExecuteHam`](../../reference/amxx/hamsandwich/ExecuteHam/) | A C++ virtual method on the entity's game-DLL object | A `Ham_*` selector, the entity, and AMXX gamedata |

The first two tables are explicit interfaces made of named function pointers: for example, ReHLDS [fills its engine table][engine-table], and ReGameDLL_CS [exports its game table through `GetEntityAPI2`][dll-export]. A C++ **virtual method** is different: a call through the base class can run the override belonging to the actual object. A typical compiler implements this by looking up a slot in the object's virtual table, or **vtable**, and calling the function with the object as `this`. In Ham, the entity index identifies the object. It is not a vtable slot.

ReHLDS is an engine implementation and ReGameDLL_CS is a game-DLL implementation. Their [ReHLDS API][rehlds-api] and [ReGameDLL API][regamedll-api] expose additional interfaces; [ReAPI](../../reference/reapi/) provides separate Pawn bindings. Installing a replacement implementation doesn't turn a Fakemeta or Ham selector into a ReAPI hook. Trace the entry point you actually call.

To repeat the lookup locally, check out the same pinned revision in each repository. Search for the Pawn selector in AMX Mod X, then copy the exact C field or method name from its switch case into the appropriate engine or game checkout. These examples only search tracked source in those checkouts:

```bash
# AMX Mod X
git grep -n -F 'EngFunc_NumberOfEntities' -- modules/fakemeta

# ReHLDS
git grep -n -F 'pfnNumberOfEntities'

# ReGameDLL_CS
git grep -n -F 'GetGameDescription' -- regamedll
```

Look for three different matches: the field's declaration, the table's assigned implementation, and the function body. A typedef alone tells you the types but not the behavior; the wrapper is what tells you where the result arrives in Pawn.

If you need to read a C++ member rather than call a method, follow [Fakemeta’s separate entity-field lookup](../../concepts/amxx-fakemeta-entity-gamedata/).

## 2. Compare the C++ and Pawn results

**Engine: integer return.** Start at [`EF_NumberOfEntities`](../../reference/amxx/fakemeta_stocks/EF_NumberOfEntities/). The [stock][count-stock] delegates to [`EngFunc_NumberOfEntities`](../../reference/amxx/fakemeta_const/enum-L41/#engfunc_numberofentities). Its [AMXX switch case][count-case] returns the `int` from [`pfnNumberOfEntities`][count-decl] directly. In the [ReHLDS implementation][count-impl], the loop starts at 1 and counts non-free edicts. That rules out two easy misreadings: the result is neither the highest entity index nor a count that includes the world edict at index 0.

**Game DLL: pointer in C++, output buffer in Pawn.** [`DLLFunc_GetGameDescription`](../../reference/amxx/fakemeta_const/enum-L134/#dllfunc_getgamedescription) corresponds to [a callback declared as `const char *(*)(void)`][description-decl]. In ReGameDLL_CS, the [table entry][description-table] points to [`GetGameDescription`][description-impl]. Now read the [AMXX switch case][description-case]: it copies the returned C string into a Pawn buffer and returns `1`. The string isn't the Pawn return value, and `1` isn't its length.

This is also why you should check a convenience stock rather than infer its contract from its name. In this pin, [`DF_GetGameDescription`](../../reference/amxx/fakemeta_stocks/DF_GetGameDescription/) [passes no buffer or length][description-stock], although the native branch reads both. Use the native with both arguments for this selector.

**Ham: the target object and ABI matter.** [`Ham_IsPlayer`](../../reference/amxx/ham_const/Ham/#ham_isplayer) is [mapped to the `Int_Void` bridge][ham-selector]. `Void` here means no explicit C++ arguments after the implicit object; it does not mean that the Pawn call omits the entity index. AMXX loads the matching [gamedata entry][ham-gamedata] and [resolves the virtual method on the object's vtable][ham-lookup]. Its [bridge][ham-bridge] passes the object using the appropriate platform calling convention and returns an integer cell. Compare [`CBaseEntity::IsPlayer`][base-isplayer], which returns false, with [`CBasePlayer::IsPlayer`][player-isplayer], which checks the spectator flag. This is a game-logic predicate, not a connection check. A slot can be connected without satisfying the predicate.

If you later trace a hook callback, follow the registration and hook bridge too. Its Pawn arguments and return protocol aren't derived from the apparent C++ declaration alone: see [`RegisterHam`](../../reference/amxx/hamsandwich/RegisterHam/), [`GetHamReturnInteger`](../../reference/amxx/hamsandwich/GetHamReturnInteger/), and the [pinned integer hook bridge][ham-hook]. In particular, a hook's action and the target method's integer result are separate values.

## 3. Check all three on a test server

The command below reads a snapshot and prints to the server console. [`register_srvcmd`](../../reference/amxx/amxmodx/register_srvcmd/) keeps the probe out of client chat; [`server_print`](../../reference/amxx/amxmodx/server_print/) shows the Pawn results. It limits the Ham check to a slot reported as connected by [`is_user_connected`](../../reference/amxx/amxmodx/is_user_connected/) and first checks selector availability with [`IsHamValid`](../../reference/amxx/hamsandwich/IsHamValid/). Availability isn't proof of compatibility between arbitrary binaries and gamedata: run this on a matching test setup.

~~~pawn title="trace_goldsrc_calls.sma"
#include <amxmodx>
#include <fakemeta>
#include <fakemeta_stocks>
#include <hamsandwich>

public stock const PluginName[] = "GoldSrc call trace";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/guides/goldsrc-trace-fakemeta-ham-calls/";
public stock const PluginDescription[] = "Report selected engine, Game DLL, and Ham outcomes.";

public plugin_init()
{
    register_srvcmd("trace_goldsrc_calls", "command_trace_goldsrc_calls");
}

public command_trace_goldsrc_calls()
{
    new description[96];
    new descriptionStatus = dllfunc(DLLFunc_GetGameDescription, description, charsmax(description));
    new rawCount = engfunc(EngFunc_NumberOfEntities);
    new stockCount = EF_NumberOfEntities();

    server_print("[trace] count raw=%d stock=%d; description rc=%d text=[%s]",
        rawCount, stockCount, descriptionStatus, description);

    if (IsHamValid(Ham_IsPlayer))
    {
        for (new id = 1; id <= MaxClients; id++)
        {
            if (is_user_connected(id))
            {
                server_print("[trace] slot=%d game IsPlayer=%d", id, ExecuteHam(Ham_IsPlayer, id));
                break;
            }
        }
    }

    return PLUGIN_HANDLED;
}
~~~

*Output from compiling the exact probe above. It verifies the Pawn build, not the behavior of a running server.*

After [compiling and loading the probe](../../tutorials/amxx-first-plugin/), run `trace_goldsrc_calls` from the server console. The raw and stock counts should match, and the description should appear as text alongside `rc=1`. Run again with one ordinary player fully in the game and confirm that the Ham line appears with a nonzero result. With no connected players, there should be no Ham line. The code only inspects the first connected slot. These are test-server checks; successful compilation alone cannot verify the server's binary interfaces.

[`plugin_init`](../../reference/amxx/amxmodx/plugin_init/) is the initialization forward used above. [`charsmax`](../../reference/amxx/string_const/charsmax/) leaves room for the string terminator; [`MaxClients`](../../reference/amxx/amxconst/MaxClients/) bounds the slot scan, and [`PLUGIN_HANDLED`](../../reference/amxx/amxconst/macros-return-codes-L162/#plugin_handled) is the command handler's result, not a native return value.

If you need to verify return handling in a hook first, use [Read return values from Fakemeta and Ham](../amxx-fakemeta-ham-returns/).

[count-stock]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/plugins/include/fakemeta_stocks.inc#L201-L203
[count-case]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/modules/fakemeta/engfunc.cpp#L801-L803
[count-decl]: https://github.com/rehlds/ReHLDS/blob/196300131858d1e087267fb2fb60cb935f8f8873/rehlds/public/rehlds/eiface.h#L213
[count-impl]: https://github.com/rehlds/ReHLDS/blob/196300131858d1e087267fb2fb60cb935f8f8873/rehlds/engine/pr_cmds.cpp#L1574-L1584
[engine-table]: https://github.com/rehlds/ReHLDS/blob/196300131858d1e087267fb2fb60cb935f8f8873/rehlds/engine/sys_dll.cpp#L139-L157
[dll-export]: https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/cbase.cpp#L291-L301
[description-table]: https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/cbase.cpp#L25-L36
[description-decl]: https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/engine/eiface.h#L473
[description-impl]: https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/client.cpp#L4360-L4372
[description-case]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/modules/fakemeta/dllfunc.cpp#L179-L184
[description-stock]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/plugins/include/fakemeta_stocks.inc#L342-L344
[ham-selector]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/modules/hamsandwich/hook_native.cpp#L79-L85
[ham-gamedata]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/modules/hamsandwich/config_parser.cpp#L22-L53
[ham-lookup]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/modules/hamsandwich/call_funcs.cpp#L30-L43
[ham-bridge]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/modules/hamsandwich/call_funcs.cpp#L100-L109
[ham-hook]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/modules/hamsandwich/hook_callbacks.cpp#L168-L195
[base-isplayer]: https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/cbase.h#L107
[player-isplayer]: https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/player.h#L371
[rehlds-api]: https://github.com/rehlds/ReHLDS/blob/196300131858d1e087267fb2fb60cb935f8f8873/rehlds/public/rehlds/rehlds_api.h#L442-L454
[regamedll-api]: https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/public/regamedll/regamedll_api.h#L838-L852
