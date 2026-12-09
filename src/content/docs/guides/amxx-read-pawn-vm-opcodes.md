---
title: Read the Pawn VM instructions behind an AMX Mod X plugin
description: Generate a listing with the AMX Mod X 1.10 compiler, trace a bounds-checked array loop, and distinguish VM instructions from native calls and JIT machine code.
---

An AMX Mod X plugin can look simple in Pawn without mapping one-to-one to VM instructions. A short loop can load locals, compare indices, check bounds, compute an address and fetch a cell. Looking at those operations is useful when verifying a compiler change or working out where a runtime failure originated. It does **not** tell you whether the loop is slow on your server.

This exercise uses the official [AMX Mod X 1.10.0.5490 release][release] compiler and includes, and links to the VM at that build's source revision. If you have not used `amxxpc` before, start with [Your first AMX Mod X plugin][first].

## Generate a listing you own

Save the following as `score_cells.sma` in the base package's scripting directory. It adds four small weights; the trusted server operator chooses how many to include. It has no side effects other than a line in the server console.

~~~pawn title="score_cells.sma"
#include <amxmodx>

new g_Weights[4] = {2, 4, 6, 8};

public stock const PluginName[] = "Inspect Pawn VM";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run Docs";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/guides/amxx-read-pawn-vm-opcodes/";
public stock const PluginDescription[] = "Sum fixed weights for a bytecode-listing exercise.";

public plugin_init()
{
    register_srvcmd("docs_vm_score", "InspectScore");
}

public InspectScore()
{
    new limit = read_argv_int(1);
    if (limit < 0 || limit > sizeof g_Weights)
    {
        server_print("Use docs_vm_score 0 through %d.", sizeof g_Weights);
        return PLUGIN_HANDLED;
    }

    new total = 0;
    for (new i = 0; i < limit; i++)
        total += g_Weights[i];

    server_print("cells=%d score=%d", limit, total);
    return PLUGIN_HANDLED;
}
~~~

From the scripting directory run these two commands. On Windows, use `amxxpc.exe`.

~~~sh
./amxxpc score_cells.sma -a -d2
./amxxpc score_cells.sma
~~~

The first one asks the Pawn compiler for `score_cells.asm`, a **text listing of VM instructions**. Remove or rename a previous listing before the run so you can verify a fresh output. In the 1.10.0.5490 Linux package tested here, the compiler emitted a fresh listing but the `amxxpc` wrapper reported that it could not find `score_cells.amx` and exited with status 1. The [wrapper's output path][wrapper] explains the mismatch: it attempts to open a binary file for packaging. Accept the listing for inspection only if it was created by this invocation and has the expected code. For a loadable plugin use the second, normal build and require its success; never ignore that build's exit code.

![Actual AMX Mod X compiler output shows the fresh VM listing, the bounds and indexed load instructions, and a separate successful plugin build.](../../../assets/pawn-vm-score-cells-listing.webp)

*Earlier listing capture from the official compiler on Linux. After the metadata move, native indices and image sizes can differ; the array-loop instructions are the focus. No GoldSrc server or JIT was run for this screenshot.*

## Trace one loop iteration

Find `proc ; InspectScore` in the listing, then look for the loop's signed comparison just before `bounds 3`. In this build, the compiler comments place `limit` at frame offset `fffffffc` (−4 bytes), `total` at −8, and `i` at −12. The listing prints hex operands; those offsets are not array indices or host pointers. `PRI` and `ALT` are Pawn VM registers.

| Family | What to locate | What it means here |
| --- | --- | --- |
| Frame, stack and heap | `proc`, `stack`, `push.pri`, `pop.alt`, `heap`, `retn` | `proc` establishes a frame. The loop temporarily preserves the running sum on the stack. The argument for the invalid-input message briefly uses a VM heap cell, which is released immediately after that call. `retn` restores the frame and removes the caller's argument area. |
| Load, store and address | `load.s.pri`, `load.s.alt`, `const.alt`, `lidx`, `stor.s.pri`, `pushaddr` | Frame-relative loads read locals; `const.alt` supplies the global array's data offset. `lidx` reads from base + index × cell size. `stor.s.pri` writes the updated sum back to its local slot. `pushaddr` in the final print prepares a local's address, not its value. |
| Arithmetic and branch | `inc.s`, `add`, `jsgeq`, `jump` | Advance `i`, add the new weight, exit when the signed comparison finds `i >= limit`, or branch back to the loop. |
| Dynamic check | `bounds 3` | Validate the index currently in `PRI` against the last valid index of the four-cell array. The earlier guard checks the **requested count**; this instruction checks the **actual index**. A count of four is valid, an index of four is not. |
| Host boundary | `sysreq.c` with `read_argv_int` or `server_print` in the instruction comment | Invoke a native by the listing's native-table index. These numbers belong to this build, not a global ID across all plugins. Look to the host native for the supplied behavior; this listing does not contain its implementation. |

In this compiler build, a cell is 32 bits (four bytes). The global weights live in the plugin's data segment. Its VM stack grows toward lower offsets, and the VM heap grows toward higher offsets in the available data space. The reported stack/heap allowance is not total server memory and does not include unrelated host allocations made by native APIs. See the pinned handlers for [frame-relative loads][frame-load], [indexed loads][indexed-load], [stack and heap adjustments][memory], [branches][jumps] and [bounds checks / native calls][native].

## Compare a second build, not two screenshots

Generate a separate listing with `./amxxpc score_cells.sma -a -d3 -oscore_cells_d3`. In this build, `-d3` turns off compiler optimization while retaining debug information and dynamic checks. The `-d2` listing used `lidx`; the `-d3` listing used `shl.c.pri 2`, `add` and `load.i` to scale the cell index, add the array's base and load through that address. Both show `bounds 3`. Look for the data flow, not a particular mnemonic, offset, or label.

If you also load the normal build on a private server, run `docs_vm_score 0`, `docs_vm_score 3`, and `docs_vm_score 4` from the server console. Expect scores 0, 12, and 20 respectively. A request for 5 should print the usage line; the test does not require forcing an invalid memory access.

## What this does not establish

- **Listing versus runtime.** The text is compiler output, not a trace of instructions that executed. The [interpreter's dispatch loop][interpreter] executes VM opcodes; a JIT-enabled AMX Mod X build can translate them to host machine code when it loads a plugin. The [plugin loader][loader] distinguishes that path from loading a source-level debug plugin. Compiler options that add symbols to the file do not themselves prove which execution path a server uses.
- **Timing.** This does not measure native calls, interpreter overhead, or JIT speed. If a change is meant to improve server responsiveness, measure the real callback or [server frame stability][measure] under comparable load. Fewer text lines in a listing are not a benchmark.
- **Scope.** The names and examples are for the pinned AMX Mod X compiler and VM. Do not treat local offsets, native-table indices or optimizer choices as a stable interface. For how the `.amxx` container, [AMX image (its binary payload)](../../concepts/amxx-plugin-file-format/#what-is-an-amx-image), and runtime fit together, read [The AMX Mod X compilation pipeline][pipeline].

[release]: https://github.com/alliedmodders/amxmodx/releases/tag/1.10.0.5490
[first]: ../../tutorials/amxx-first-plugin/
[measure]: ../goldsrc-measure-server-frame-stability/
[pipeline]: ../../concepts/amxx-compilation-pipeline/
[wrapper]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/compiler/amxxpc/amxxpc.cpp#L105-L125
[frame-load]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/amx.cpp#L2833-L2840
[indexed-load]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/amx.cpp#L2957-L2970
[memory]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/amx.cpp#L3081-L3117
[jumps]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/amx.cpp#L3126-L3207
[native]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/amx.cpp#L3456-L3501
[interpreter]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/amx.cpp#L2822-L2840
[loader]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/modules.cpp#L252-L285

For the layers around this code, see [what is inside a compiled .amxx plugin](../../concepts/amxx-plugin-file-format/). To see how a source directive can add a VM instruction directly, read [compiler directives and `#emit`](../../concepts/amxx-pawn-compiler-directives/).
