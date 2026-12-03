---
title: Follow a GoldSrc server call into Pawn
description: Trace a server frame and a player command through Metamod, AMX Mod X, Fakemeta, and HamSandwich.
---

[The layer overview](../goldsrc-server-plugin-layers/) explains who loads whom. Here the question is what happens on the call stack: where a native server call becomes a Pawn callback, and which original code a hook can change or skip. The trace uses [ReHLDS 3.15.0.896](https://github.com/rehlds/ReHLDS/tree/196300131858d1e087267fb2fb60cb935f8f8873), a pinned [ReGameDLL_CS revision](https://github.com/rehlds/ReGameDLL_CS/tree/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9), Metamod 1.21.1-am, and AMX Mod X 1.10.0.5490. ReHLDS is an inspectable reimplementation with fixes, not source for every original Valve server binary.

## At startup: the engine and game exchange function tables

The game supplies a [`DLL_FUNCTIONS` table](../../reference/hlsdk/eiface/#type-dll_functions) for engine-to-game calls such as `StartFrame` and `PlayerPreThink`. In the opposite direction the engine supplies [`enginefuncs_t`](../../reference/hlsdk/eiface/#type-enginefuncs_t), the services the game can call. With Metamod installed, the engine loads Metamod at this boundary. Metamod then loads the real Game DLL and connects it to wrapped engine functions.

:::note[Advanced: where those tables enter the chain]
ReHLDS [hands over the engine table](https://github.com/rehlds/ReHLDS/blob/196300131858d1e087267fb2fb60cb935f8f8873/rehlds/engine/sys_dll.cpp#L1067-L1090) and [requests the DLL table](https://github.com/rehlds/ReHLDS/blob/196300131858d1e087267fb2fb60cb935f8f8873/rehlds/engine/sys_dll.cpp#L996-L1024). Metamod [loads the actual Game DLL](https://github.com/alliedmodders/metamod-hl1/blob/18a10db686702e8ae9e0fcb5b5febf8881dc9c2d/metamod/metamod.cpp#L348-L364) and [returns its own wrapper table to the engine](https://github.com/alliedmodders/metamod-hl1/blob/18a10db686702e8ae9e0fcb5b5febf8881dc9c2d/metamod/dllapi.cpp#L444-L463). That is what lets native Metamod plugins receive a pre or post hook around the real call.
:::

## Two paths through a server frame

[The admitted host frame calls the server frame](https://github.com/rehlds/ReHLDS/blob/196300131858d1e087267fb2fb60cb935f8f8873/rehlds/engine/host.cpp#L865-L897). Inside [the server frame](https://github.com/rehlds/ReHLDS/blob/196300131858d1e087267fb2fb60cb935f8f8873/rehlds/engine/sv_main.cpp#L8117-L8149), receiving player commands and stepping world physics are different work:

- **World physics:** At the beginning of a [physics pass](https://github.com/rehlds/ReHLDS/blob/196300131858d1e087267fb2fb60cb935f8f8873/rehlds/engine/sv_phys.cpp#L1472-L1495), the engine calls `pfnStartFrame`. Metamod runs pre hooks, the game callback if not superceded, then post hooks. AMX Mod X's [core StartFrame post hook](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/meta_api.cpp#L1351-L1360) services its task manager. A due [`set_task`](../../reference/amxx/amxmodx/set_task/) callback runs there; it isn't a worker thread. This is post-*StartFrame*, not the end of the entire server frame.
- **Player input:** [Movement parsing processes a batch of user commands](https://github.com/rehlds/ReHLDS/blob/196300131858d1e087267fb2fb60cb935f8f8873/rehlds/engine/sv_user.cpp#L1699-L1731). [Running a command reaches the DLL's PlayerPreThink slot](https://github.com/rehlds/ReHLDS/blob/196300131858d1e087267fb2fb60cb935f8f8873/rehlds/engine/sv_user.cpp#L659-L668). A player can therefore get multiple calls during one host frame, or none. It is not a fixed “once per connected client per frame” timer. Packet processing can occur before the regular world physics pass.

## Follow one PlayerPreThink call

In the pinned Counter-Strike game DLL, the [`PlayerPreThink` entry point looks up the player and calls its `PreThink` method](https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/dlls/client.cpp#L3880-L3889). When that call goes through the hooked virtual slot, the two types of hook can nest like this:

~~~text
Player movement command
  Engine: DLL_FUNCTIONS.pfnPlayerPreThink
    Metamod pre    → Fakemeta pre   → Pawn
    Game DLL PlayerPreThink wrapper
      Virtual CBasePlayer::PreThink dispatch
        Ham pre    → Pawn
        Original entity method (unless skipped)
        Ham post   → Pawn
    Metamod post   → Fakemeta post  → Pawn
~~~

That's the normal path with both hooks installed and no suppression. Metamod's [pre/original/post dispatch](https://github.com/alliedmodders/metamod-hl1/blob/18a10db686702e8ae9e0fcb5b5febf8881dc9c2d/metamod/dllapi.cpp#L47-L59) surrounds the outer callback. Fakemeta [registers a named Pawn forward at that DLL slot](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/modules/fakemeta/forward.cpp#L1371-L1384). HamSandwich [selects the game class and method slot](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/modules/hamsandwich/hook_native.cpp#L605-L684) and [interposes the virtual method](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/modules/hamsandwich/hook.h#L43-L63). Both reach AMX Mod X's forward dispatcher, which [pushes the arguments and calls the Pawn VM](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/CForward.cpp#L322-L330).

## What the hook can change

| Choose | What you intercept | What the return means |
| --- | --- | --- |
| **Fakemeta**: [`register_forward`](../../reference/amxx/fakemeta/register_forward/) with [`FM_PlayerPreThink`](../../reference/amxx/fakemeta_const/enum-L398/#fm_playerprethink) or [`FM_StartFrame`](../../reference/amxx/fakemeta_const/enum-L398/#fm_startframe) | A callback at the engine/Game DLL boundary, not a C++ entity method. Fakemeta has engine-side forwards too; their call direction is reversed. | Return [`FMRES_IGNORED`](../../reference/amxx/fakemeta_const/macros-the-actual-return-value-of-the-function-use-these-instead-of-L29/#fmres_ignored) to observe. [`FMRES_SUPERCEDE`](../../reference/amxx/fakemeta_const/FMRES_SUPERCEDE/) in a pre hook can skip the outer game callback. In this example that means the inner Ham method is not reached through this call. For non-void forwards, a replacement value is separate from the hook status: see [`forward_return`](../../reference/amxx/fakemeta/forward_return/). The pinned constants warn that [`FMRES_OVERRIDE`](../../reference/amxx/fakemeta_const/macros-the-actual-return-value-of-the-function-use-these-instead-of-L29/#fmres_override) does not work properly with Metamod. |
| **HamSandwich**: [`RegisterHam`](../../reference/amxx/hamsandwich/RegisterHam/) with [`Ham_Player_PreThink`](../../reference/amxx/ham_const/Ham/#ham_player_prethink) | An entity class's virtual method when the game calls through that slot. [`RegisterHamFromEntity`](../../reference/amxx/hamsandwich/RegisterHamFromEntity/) resolves the entity's class; it does not target only that instance. | [`HAM_IGNORED`](../../reference/amxx/ham_const/macros-ham-return-types-L26/#ham_ignored) observes. [`HAM_SUPERCEDE`](../../reference/amxx/ham_const/macros-ham-return-types-L26/#ham_supercede) in pre can skip the original method, not the surrounding game callback. [`HAM_OVERRIDE`](../../reference/amxx/ham_const/macros-ham-return-types-L26/#ham_override) concerns the return value; use the appropriate typed setter for non-void methods, such as [`SetHamReturnInteger`](../../reference/amxx/hamsandwich/SetHamReturnInteger/). Player pre-think is void, so there is no integer return to replace here. |

A post hook runs after the original call **point**, not necessarily after the original code executed. Metamod can [skip the original and still process post hooks](https://github.com/alliedmodders/metamod-hl1/blob/18a10db686702e8ae9e0fcb5b5febf8881dc9c2d/metamod/metamod.h#L212-L263); Ham's [dispatcher](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/modules/hamsandwich/hook_callbacks.cpp#L77-L129) makes the same distinction for its virtual method. Hook status is not the game's return value, and it is not the [`PLUGIN_HANDLED`](../../reference/amxx/amxconst/macros-return-codes-L162/#plugin_handled) convention for commands.

:::caution[Observe before changing the call path]
In a high-frequency hook, start by testing with an ignored return and a counter, not per-call prints, file I/O, or a skipped game callback. Ham uses mod- and platform-specific [game data](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/modules/hamsandwich/config_parser.cpp#L22-L53); [`IsHamValid`](../../reference/amxx/hamsandwich/IsHamValid/) checks whether the method is configured, not whether a given entity or callback signature is correct.
:::

To observe a game message rather than the function that produced it, see [AMX Mod X events and message hooks](../amxx-events-and-message-hooks/). For work that continues later, see [GoldSrc callbacks and deferred work](../goldsrc-callbacks-and-deferred-work/).
