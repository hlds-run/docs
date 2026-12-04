---
title: Pawn, AMX Mod X natives, and Metamod C++ performance
description: Understand what Pawn JIT changes, where native boundaries cost time, and when native code is worth testing on a GoldSrc server.
---

A small Pawn callback is often the right tool for a game rule. C++ becomes relevant if you need a hook not exposed by AMX Mod X, a native library, or a hot operation you have actually measured. The language alone doesn't decide whether players feel a stall. Workload, call frequency, data movement, and blocking I/O all matter. Start with [the server frame budget](../goldsrc-server-frame-budget/) before changing layers.

## Pawn is compiled, and this AMX Mod X build has a JIT

The Pawn compiler builds an [AMX image](../amxx-plugin-file-format/#what-is-an-amx-image), the binary payload containing bytecode, initial data, and loader tables. It packages the payload in `.amxx`; it does not produce a standalone native library. See [what compilation produces](../amxx-compilation-pipeline/). AMX Mod X loads the image, resolves its native imports, and invokes its public functions. In [AMX Mod X 1.10.0.5490](https://github.com/alliedmodders/amxmodx/tree/edfa842d75d261bce362d40642a8c9731f75529e), the [core build recipe](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/AMBuilder#L4-L19) enables both `JIT` and `ASM32`. On the ordinary non-debug path of this build, the JIT translates Pawn instructions into x86 machine code **at plugin load**. It's a notable design for a scripting runtime of its era: a small plugin does not inherently have to pay an interpreter dispatch for every instruction. It still has AMX plugin state and a native-call interface.

:::note[Advanced: check the exact build and plugin mode]
The loader [clears the JIT flag for scripts running with the debugger](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/modules.cpp#L252-L270), then [attempts JIT on the normal path](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/modules.cpp#L269-L321). A failed initialization on that path is a load error, not a transparent switch to the interpreter. If both modes are compiled in, the [VM dispatch selects the JIT or the assembly interpreter](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/amx.cpp#L2783-L2806) for the script. The [`amxx version` command](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/srvcmd.cpp#L208-L228) reports what was built into the core, **not** which mode a particular plugin is using. Record the exact AMXX build and whether debugging is active. Don't extrapolate this path to forks, other architectures, or arbitrary package builds.
:::

## Which boundary are you moving?

| Approach | Call path and practical trade-off |
| --- | --- |
| **Pawn plugin using existing natives** | AMX Mod X dispatches the [forward into Pawn](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/CForward.cpp#L322-L330). A native such as [`get_players`](../../reference/amxx/amxmodx/get_players/) already runs a core operation outside Pawn, while the game rule stays in Pawn. Start here and keep hot callbacks small. |
| **Pawn plugin plus a C++ AMX Mod X module** | The Pawn callback still runs. A module exports a native, for example via [`MF_AddNatives`](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/public/sdk/amxxmodule.h#L2382-L2388). A batch API can replace many small Pawn→native calls with one call and one compact result. It can also make things worse if it needlessly copies large arrays or calls back into Pawn for each element. |
| **Standalone C++ Metamod plugin** | Hook the relevant engine or game DLL boundary directly. That callback need not enter AMX Mod X or the Pawn VM at all. The engine's hook dispatch and your code still run on the server thread. Use it when that boundary is needed, or when profiling supports a move. Maintain and test the binary against the exact platform, engine, game DLL, and loader. |

For how hooks nest, see [the GoldSrc call path](../goldsrc-call-path-into-pawn/). For what each loader expects, see [choosing the native or scripting layer](../metamod-sdk-and-module-choices/). A Metamod plugin and an AMX Mod X module don't use the same ABI or deployment workflow.

## Measure the job before rewriting it

Suppose a movement hook loops over all players and asks one native per player for state. First ask whether the rule needs every player on every command. If the task is just to get a list, compare one [`get_players`](../../reference/amxx/amxmodx/get_players/) call with a per-slot scan using [`is_user_connected`](../../reference/amxx/amxmodx/is_user_connected/) where their filtering semantics match. If it needs custom calculations, consider [updating a cache when state changes](../../guides/amxx-cache-hot-hook-inputs/) or doing one bounded batch on demand. Only then compare a C++ implementation against the same algorithm and inputs. Count invocations and transferred bytes, and [compare the p95 and p99 of server frames](../../guides/goldsrc-measure-server-frame-stability/), not just an isolated loop.

A faster tight loop is not a faster database request. A synchronous SQL, file or HTTP call still holds the game thread if it runs inside a C++ hook or native. Worker-backed I/O, bounded queues and small completion handlers address that problem; see [round statistics without stalling play](../../guides/amxx-flush-round-stats/). Similarly, CPU work moved into one native but left unbounded can still exhaust a frame. There is no language speed ranking here: the useful comparison is the same workload, same output, and exact tested builds.
