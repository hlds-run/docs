---
title: Bit operations in Pawn are a tool, not a speed rule
description: Use bit masks for flags and packed values, and test whether replacing ordinary arithmetic with bit tricks is worthwhile in AMX Mod X.
---

Write `count * 8` when you mean “eight cells per record.” Write `mask & Flag` when you mean “is this bit set?” These expressions describe different intentions. Bit operations are still the right representation for flags and packed data, but replacing ordinary arithmetic with shifts or masks by default is not a useful performance rule for a modern AMX Mod X plugin.

## Where bits still help

| Operator | What it expresses | Typical use |
| --- | --- | --- |
| `&` | Bits set in both operands | Test a flag or extract a field. |
| `\|` | Bits set in either operand | Add one or more options without disturbing the rest. |
| `^` | Bits set in exactly one operand | Toggle a bit when toggling, rather than setting, is intended. |
| `~` | Flip every bit in the cell | Use `mask &= ~flag` to clear one option. |
| `<<` | Move bits left | Put a field at a specified bit offset. |
| `>>` / `>>>` | Shift right with sign extension / zero fill | Choose explicitly when decoding a signed field or a raw bit pattern. |

Use the [existing flag guide](../../guides/amxx-pawn-bit-flags/) for a complete `GetPlayersFlags` example. The bits there are useful because the [AMX Mod X API defines their layout][flags], not because the same data in another shape would necessarily be slower. A fixed-size set that you often union or intersect is another good use. If you only need one flag per client, `bool:g_WantsNotices[MAX_PLAYERS + 1]` is often clearer than a homemade mask with an index-to-bit conversion. With a mask, validate indices before shifting and distinguish a player slot from a player session. Merely storing 32 slots in one cell does not fix reconnect cleanup.

~~~mermaid
flowchart TD
    Start["What is the operation for?"] --> Intent{"The data really is a set of bits?"}
    Intent -->|"Yes"| Mask["Use a named mask or field"]
    Intent -->|"No"| Arithmetic["Write the arithmetic directly"]
    Arithmetic --> Hot{"Cost measured in a hot path?"}
    Hot -->|"No"| Keep["Keep the clearer expression"]
    Hot -->|"Yes"| Compare["Check input boundaries and measure an alternative"]
~~~

## What stock AMXX actually emits

On stock AMX Mod X 1.10.0.5490, with normal compiler optimization, the complete example below produced this assembly. The table omits loads, argument passing, and other surrounding instructions except where needed to show the operand.

| Expression | Relevant VM instructions |
| --- | --- |
| `x * 8` | `smul.c 8` |
| `x << 3` | `const.alt 3`, then `shl` |
| `x / 8` | `sdiv.alt` |
| `x >> 3` / `x >>> 3` | `sshr` / `shr` |
| `x % 8` | `sdiv.alt`, then `move.pri` to get the remainder |
| `x & 7` | `const.alt 7`, then `and` |

The [compiler peephole table][peephole] folds a constant load and multiply into `smul.c`. It **did not** turn the multiplication into a shift in this example. The explicit left shift actually has one more instruction in the excerpt. Neither fact measures elapsed time: a VM instruction is not one processor cycle, and the [pinned VM implementation][vm] gives its multiply, divide, and shifts different work. Do not copy performance assumptions from C, another Pawn fork, or a JIT onto this build.

## Check the math before timing it

For a nonnegative index, `x & 7` wraps into eight positions. It does not wrap into an arbitrary number of positions: `12 % 10` is `2` while `12 & 9` is `8`. If a buffer size can change from a power of two to another value, the mask would silently change the algorithm. Prefer `% size` when “remainder by the current size” is the contract.

For negative numbers, read the semantics of the actual VM rather than assuming C's signed division rules. The AMX Mod X implementation [rounds integer division down][vm]. In this build, `-9 / 8` and `-9 >> 3` both produce `-2`; `-9 >>> 3` instead zero-fills and produces `536870910` in a 32-bit cell. These are three meaningful operations, not interchangeable spellings.

## Reproduce the comparison

Compile the file with AMX Mod X 1.10.0.5490 and [load it on a test server](../../tutorials/amxx-first-plugin/). Run `docs_bit_ops 12` and then `docs_bit_ops -9` from the server console. Use the command to compare results, **not** to benchmark: formatting and console output are part of every call.

~~~pawn title="bit_operation_probe.sma"
#include <amxmodx>

public stock const PluginName[] = "Bit operation probe";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/concepts/pawn-bit-operations-performance/";
public stock const PluginDescription[] = "Compare ordinary arithmetic with bit operations.";

public plugin_init()
{
    register_srvcmd("docs_bit_ops", "CommandBitOps");
}

public CommandBitOps()
{
    new input[16];
    read_argv(1, input, charsmax(input));
    new x = str_to_num(input);

    // Keep x small so multiplication and the left shift fit in a signed cell.
    if (x < -1000 || x > 1000)
    {
        server_print("Try an integer from -1000 to 1000.");
        return;
    }

    if (x >= 0)
    {
        server_print("x=%d; multiply=%d; left shift=%d", x, x * 8, x << 3);
    }
    server_print("division=%d; signed shift=%d; zero-fill shift=%d", x / 8, x >> 3, x >>> 3);
    server_print("modulo 8=%d; mask 7=%d; modulo 10=%d; mask 9=%d", x % 8, x & 7, x % 10, x & 9);
}
~~~

The first run should show `96` for multiplication and left shift, `4` for the modulo-eight comparison, and the `2` versus `8` mismatch for ten. The second run shows the signed versus zero-fill right shift. The sample was compiled with warnings treated as errors; the console values above are expected results from the VM contract, not captured server logs.

If an operation really is hot, measure the whole hook with the same map, player count, configuration, and input. Compare frame or callback timings, not isolated console prints. See [measure server frame stability](../../guides/goldsrc-measure-server-frame-stability/) and [cache inputs in a hot hook](../../guides/amxx-cache-hot-hook-inputs/). Avoiding needless work in that hook is a better first experiment than replacing readable arithmetic everywhere.

[flags]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/plugins/include/amxconst.inc#L531-L543
[peephole]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/compiler/libpc300/sc7-in.scp#L700-L723
[vm]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/amx.cpp#L3207-L3305
