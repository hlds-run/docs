---
title: Understand directives in the AMX Mod X Pawn compiler
description: See what the preprocessor selects, what pragmas configure, and what #emit writes into Pawn assembly.
---

In AMX Mod X Pawn, a line starting with `#` is an instruction to the **compiler**, not a statement the GoldSrc server executes. Some directives decide which source is compiled. Others change how the compiler reads that source. `#emit` places a VM instruction in the output instead. That instruction runs if the program reaches it, but the directive itself does not.

This page describes [AMX Mod X 1.10.0.5490](https://github.com/alliedmodders/amxmodx/releases/tag/1.10.0.5490), not SourcePawn or another Pawn compiler.

## Source selection, compiler settings, and code generation

| Directive | What it does |
| --- | --- |
| `#include <file>` | Reads declarations and other source from an include file. It does not install a runtime module. |
| `#define NAME value` | Defines a compile-time substitution. For a typed, named value in Pawn code, consider a `const` instead. |
| `#if`, `#else`, `#endif` | Select ordinary source according to a compile-time expression. Use ordinary `if` when the decision depends on a player, map, or ConVar at runtime. |
| `#pragma semicolon 1` | Requires semicolons on Pawn statements that need a terminator. This does not add a semicolon to the end of each directive. |
| `#emit opcode operand` | Adds a Pawn VM mnemonic and, optionally, one operand to the intermediate assembly. Normal Pawn is clearer for production plugins. |

These are different effects, not separate syntax universes. The pinned compiler handles [conditionals and includes](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/compiler/libpc300/sc2.c#L877-L960), [the semicolon pragma](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/compiler/libpc300/sc2.c#L1152-L1155), and [the emission directive](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/compiler/libpc300/sc2.c#L1214-L1269) in the same directive dispatcher. For the larger build pipeline, see [What AMX Mod X compilation produces](../amxx-compilation-pipeline/).

## Trace one harmless instruction pair

Save this as `directives_demo.sma` in the packaged `scripting/` directory. The flag controls a diagnostic statement at build time. The VM example itself writes only to a declared local variable.

```pawn title="directives_demo.sma"
#include <amxmodx>

#define REPORT_VALUE 1
#pragma semicolon 1

public stock const PluginName[] = "Directives demo";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/concepts/amxx-pawn-compiler-directives/";
public stock const PluginDescription[] = "Print a value supplied by an emitted VM instruction.";

public plugin_init()
{

#if REPORT_VALUE
    server_print("[directives] value=%d", demo_value());
#endif
}

stock demo_value()
{
    new value = 0;
    #emit const.pri 42
    #emit stor.s.pri value
    return value;
}
```

`const.pri` puts 42 in the VM's primary working register, `PRI`. `stor.s.pri` stores it in the stack slot for the local `value`. The operand `value` becomes the compiler-generated offset; it is not the variable's current contents. The compiler generates the load and return from ordinary Pawn. See the [VM implementations](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/amx.cpp#L1849-L1874).

```sh
./amxxpc directives_demo.sma
./amxxpc directives_demo.sma -a
```

The first command builds `directives_demo.amxx`. The second requests a `.asm` listing. In the verified Linux 1.10.0.5490 package, `-a` writes the listing but the launcher still looks for `directives_demo.amx` and reports it missing. The [core listing option](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/compiler/libpc300/sc1.c#L1088-L1092) skips binary assembly; that is separate from the [launcher's file check](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/compiler/amxxpc/amxxpc.cpp#L105-L122). Check that the listing is fresh and that there were no source diagnostics. To ship a plugin, run a separate normal compile.

![Actual AMX Mod X assembly showing const.pri 2a, a store and load at the same stack offset, and retn.](../../../assets/amxx-pawn-directives-listing.webp)

*The output comes from compiling the exact fixture and reading its generated assembly. In the listing, `2a` is hexadecimal for 42. The store and subsequent load refer to the same local offset. This is not a server-console capture.*

Change `REPORT_VALUE` to `0` and regenerate the listing: there is no `server_print` call in `plugin_init`. Restore `REPORT_VALUE` to `1`, remove the semicolon after `return value`, and compile normally: the compiler reports the missing terminator. Restore that semicolon before rebuilding.

## Keep inline instructions out of conditional branches

This compiler's `#emit` handler doesn't test the conditional skip flag before processing operands. In an isolated test, it still emitted a harmless constant load from inside a false branch. Don't rely on a false `#if` to exclude it. If you genuinely need separate build-time implementations, put the entire instruction-emitting implementation behind a **conditional include**, whose handler honors that flag, or use ordinary Pawn for both builds.

In production, the equivalent of the sample is simply `return 42;`. The instruction pair is useful here only because it makes the difference between source selection and instruction emission visible.

Continue with [the structure of a compiled .amxx file](../amxx-plugin-file-format/) and [the VM instructions behind a compiled Pawn function](../../guides/amxx-read-pawn-vm-opcodes/).
